import { exists } from '../../helpers/custom-validators/misc'
import { logger } from '../../helpers/logger'
import { client } from '../../helpers/meilisearch'
import { buildUrl, sanitizeHttpUrl, sanitizePath } from '../../helpers/utils'
import {
  CONFIG,
  PAGINATION_COUNT,
  VIDEO_AI_USAGE_DEFAULT,
  VIDEO_AI_USAGES,
  VIDEO_COMMERCIAL_CONTENT_DEFAULT,
  VIDEO_COMMERCIAL_CONTENTS,
  VIDEO_RECOMMENDATION_SCOPE_DEFAULT,
  VIDEO_RECOMMENDATION_SCOPES
} from '../../initializers/constants'
import { VideosSearchQuery } from '../../types/search-query/video-search.model'
import { APIVideo, DBVideo, DBVideoDetails, IndexableVideo, IndexableVideoDetails } from '../../types/video.model'
import {
  addExcludedHostsFilter,
  buildEqualQuery,
  buildInQuery,
  buildInValuesArray,
  buildSort,
  extractSearchQueryResult
} from './meilisearch-queries'
import { buildProxiedImageUrl } from '../images-proxy/images-proxy-url'
import { addUUIDFilters, buildDBPrimaryKey, filterSafeFileUrls, proxyFileUrls } from './shared'
import { formatActorForDB, formatActorSummaryForAPI } from './shared/meilisearch-actor'

export async function queryVideos (search: VideosSearchQuery) {
  const filter: string[] = []

  addExcludedHostsFilter(filter)

  if (search.blockedAccounts && search.blockedAccounts.length !== 0) {
    filter.push(`account.handle NOT IN ${buildInValuesArray(search.blockedAccounts)}`)
  }

  if (search.blockedHosts && search.blockedHosts.length !== 0) {
    filter.push(`host NOT IN ${buildInValuesArray(search.blockedHosts)}`)
  }

  if (search.startDate) filter.push(`publishedAt >= ${new Date(search.startDate).getTime()}`)
  if (search.endDate) filter.push(`publishedAt <= ${new Date(search.endDate).getTime()}`)

  if (search.originallyPublishedStartDate) {
    filter.push(`originallyPublishedAt >= ${new Date(search.originallyPublishedStartDate).getTime()}`)
  }
  if (search.originallyPublishedEndDate) {
    filter.push(`originallyPublishedAt <= ${new Date(search.originallyPublishedEndDate).getTime()}`)
  }

  if (search.categoryOneOf && search.categoryOneOf.length !== 0) {
    filter.push(`category.id IN ${buildInValuesArray(search.categoryOneOf)}`)
  }

  if (search.licenceOneOf && search.licenceOneOf.length !== 0) {
    filter.push(`licence.id IN ${buildInValuesArray(search.licenceOneOf)}`)
  }

  if (search.durationMin) filter.push(`duration >= ${parseInt(search.durationMin + '', 10)}`)
  if (search.durationMax) filter.push(`duration <= ${parseInt(search.durationMax + '', 10)}`)

  if (search.nsfw === 'true') {
    let nsfwFilter = `nsfw = true`

    const nsfwFlagsExcluded = nsfwFlagsToArray(search.nsfwFlagsExcluded)
    if (nsfwFlagsExcluded.length !== 0) {
      nsfwFilter += ` AND nsfwFlagsArray NOT IN ${buildInValuesArray(nsfwFlagsExcluded)}`
    }

    filter.push(nsfwFilter)
  } else if (search.nsfw === 'false') {
    let nsfwFilter = `nsfw = false`

    const nsfwFlagsIncluded = nsfwFlagsToArray(search.nsfwFlagsIncluded)
    if (nsfwFlagsIncluded.length !== 0) {
      nsfwFilter += ` OR nsfwFlagsArray IN ${buildInValuesArray(nsfwFlagsIncluded)}`
    }

    filter.push(nsfwFilter)
  } else if (search.nsfwFlagsExcluded) {
    const nsfwFlagsExcluded = nsfwFlagsToArray(search.nsfwFlagsExcluded)

    if (nsfwFlagsExcluded.length !== 0) {
      filter.push(`nsfwFlagsArray NOT IN ${buildInValuesArray(nsfwFlagsExcluded)}`)
    }
  }

  if (exists(search.isLive)) filter.push(`isLive = ${search.isLive === true}`)
  if (search.host) filter.push(buildEqualQuery('host', search.host))
  if (search.uuids) addUUIDFilters(filter, search.uuids)

  if (search.tagsOneOf && search.tagsOneOf.length !== 0) {
    const tagsOneOf = search.tagsOneOf.map(t => t.toLowerCase())
    filter.push(`tags IN ${buildInValuesArray(tagsOneOf)}`)
  }

  if (search.tagsAllOf && search.tagsAllOf.length !== 0) {
    const tagsAllOf = search.tagsAllOf.map(t => t.toLowerCase())
    const clause = tagsAllOf.map(tag => buildEqualQuery('tags', tag)).join(' AND ')

    filter.push(clause)
  }

  if (search.hosts && search.hosts.length !== 0) {
    filter.push(`host IN ${buildInValuesArray(search.hosts)}`)
  }

  if (search.aiUsageOneOf && search.aiUsageOneOf.length !== 0) {
    let aiUsageFilter = `aiUsage.id IN ${buildInValuesArray(search.aiUsageOneOf)}`

    // Documents indexed before this field was added are considered as not specified
    if (search.aiUsageOneOf.includes(VIDEO_AI_USAGE_DEFAULT)) aiUsageFilter += ' OR aiUsage.id NOT EXISTS'

    filter.push(aiUsageFilter)
  }

  const languageOneOf = (search.languageOneOf || []).filter(l => !!l)
  const boostLanguages = (search.boostLanguages || []).filter(l => !!l)

  const offset = search.start || 0
  const limit = search.count || PAGINATION_COUNT.DEFAULT
  const sort = search.sort || '-match'

  if (languageOneOf.length !== 0) {
    filter.push(buildLanguageOneOfFilter(languageOneOf))
  } else if (boostLanguages.length !== 0 && isRelevanceSort(sort)) {
    // Boosting only makes sense when sorting by relevance. Other sorts ignore boostLanguages
    return queryVideosWithBoostedLanguages({ search: search.search, filter, boostLanguages, offset, limit })
  }

  logger.debug({ filter, search }, 'Will query Meilisearch for videos.')

  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).search(search.search, {
    offset,
    limit,
    sort: buildSort(sort),
    showRankingScore: true,
    filter
  })

  return extractSearchQueryResult(result)
}

// Increase the relevance score of videos in boosted languages using multi search
async function queryVideosWithBoostedLanguages (options: {
  search?: string
  filter: string[]
  boostLanguages: string[]
  offset: number
  limit: number
}) {
  const { search, filter, boostLanguages, offset, limit } = options

  const matchingFilter = `(${buildLanguageOneOfFilter(boostLanguages)})`
  // Videos with no linguistic content (zxx) or without language (_unknown)
  const neutralFilter = `(${buildLanguageOneOfFilter([ 'zxx', '_unknown' ])})`

  const buckets = [
    { filter: [ ...filter, matchingFilter ], weight: CONFIG.API.BOOST_LANGUAGES.MATCHING_WEIGHT },
    { filter: [ ...filter, `NOT ${matchingFilter}`, neutralFilter ], weight: CONFIG.API.BOOST_LANGUAGES.NEUTRAL_WEIGHT },
    { filter: [ ...filter, `NOT ${matchingFilter}`, `NOT ${neutralFilter}` ], weight: 1 }
  ]

  logger.debug({ buckets, search, boostLanguages }, 'Will query Meilisearch for videos with boosted languages.')

  const result = await client.multiSearch({
    federation: { offset, limit },
    queries: buckets.map(b => ({
      indexUid: CONFIG.MEILISEARCH.INDEXES.VIDEOS,
      q: search,
      filter: b.filter,
      showRankingScore: true,
      federationOptions: { weight: b.weight }
    }))
  })

  return extractSearchQueryResult(result)
}

// '-match' and its '-_rankingScore' alias
function isRelevanceSort (sort: string) {
  const sortKeys = buildSort(sort)

  return sortKeys.length !== 0 && sortKeys.every(k => k === '_rankingScore:desc')
}

export async function listVideosOfHost (options: {
  start: number
  limit: number
  host: string
  sort: string
}) {
  const { start, limit, host, sort } = options

  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).getDocuments({
    offset: start,
    limit,
    filter: buildEqualQuery('host', host),
    sort: buildSort(sort)
  })

  return result.results as DBVideoDetails[]
}

export async function getVideosUpdatedAt (host: string, uuids: string[]): Promise<{ updatedAt: number, uuid: string }[]> {
  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).getDocuments({
    fields: [ 'updatedAt', 'uuid' ],
    filter: [ buildInQuery('uuid', uuids), buildEqualQuery('host', host) ],
    limit: uuids.length
  })

  return result.results
}

export async function batchUpdateNSFW (): Promise<void> {
  const overrideVideos = CONFIG.API.OVERRIDE_NSFW.VIDEO_UUIDS || []
  const overrideAccounts = CONFIG.API.OVERRIDE_NSFW.ACCOUNT_HANDLES || []

  if (overrideVideos.length === 0 && overrideAccounts.length === 0) {
    logger.info('No NSFW override configured, skipping batch update.')
    return
  }

  logger.info('Running NSFW override batch update for %d videos and %d accounts.', overrideVideos.length, overrideAccounts.length)

  const tasks: Promise<any>[] = []

  const filters: string[] = []
  if (overrideVideos.length !== 0) filters.push(buildInQuery('uuid', overrideVideos))
  for (const accountHandle of overrideAccounts) {
    filters.push(buildEqualQuery('account.handle', accountHandle))
  }

  for (const filter of filters) {
    let offset = 0
    const pageSize = 1000

    while (true) {
      const result = await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).getDocuments<Pick<DBVideo, 'primaryKey'>>({
        offset,
        limit: pageSize,
        filter,
        fields: [ 'primaryKey' ]
      })

      if (result.results.length === 0) break

      tasks.push(
        client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).updateDocuments(
          result.results.map(({ primaryKey }) => ({ primaryKey, nsfw: true })),
          { primaryKey: 'primaryKey' }
        )
      )

      offset += pageSize
    }
  }

  await Promise.all(tasks)
  logger.info('NSFW override batch update completed.')
}

export function formatVideoForDB (v: IndexableVideo | IndexableVideoDetails): DBVideo | DBVideoDetails | undefined {
  if (!v.category) return undefined
  if (!v.licence) return undefined
  if (!v.language) return undefined
  if (!v.privacy) return undefined

  const hotScore = buildHotScore(v)

  const video = {
    primaryKey: buildDBVideoPrimaryKey(v),

    id: v.id,
    uuid: v.uuid,
    shortUUID: v.shortUUID,

    indexedAt: new Date().getTime(),
    createdAt: new Date(v.createdAt).getTime(),
    updatedAt: new Date(v.updatedAt).getTime(),
    publishedAt: new Date(v.publishedAt).getTime(),
    originallyPublishedAt: v.originallyPublishedAt
      ? new Date(v.originallyPublishedAt).getTime()
      : null,

    category: {
      id: v.category.id,
      label: v.category.label
    },
    licence: {
      id: v.licence.id,
      label: v.licence.label
    },
    language: {
      id: v.language.id,
      label: v.language.label
    },
    privacy: {
      id: v.privacy.id,
      label: v.privacy.label
    },

    name: v.name,

    truncatedDescription: v.truncatedDescription,
    description: v.description,
    searchableDescription: (v.description || v.truncatedDescription || '').slice(0, CONFIG.INDEXER.VIDEOS.MAX_DESCRIPTION_CHARACTERS),

    duration: v.duration,

    // oxlint-disable-next-line typescript-eslint(no-deprecated)
    thumbnailPath: v.thumbnailPath,
    thumbnails: filterSafeFileUrls(v.thumbnails, v.host),
    // oxlint-disable-next-line typescript-eslint(no-deprecated)
    previewPath: v.previewPath,
    embedPath: v.embedPath,

    views: v.views,
    viewers: v.viewers,
    // Not provided by PeerTube < 8.2 instances, nor by documents indexed before this field was added
    downloads: v.downloads ?? 0,
    likes: v.likes,
    dislikes: v.dislikes,
    comments: v.comments,

    rawHot: hotScore,

    isLive: v.isLive || false,
    nsfw: buildNSFWOverride(v),
    nsfwFlagsArray: nsfwFlagsToArray(v.nsfwFlags),
    nsfwSummary: v.nsfwSummary,

    host: v.host,
    url: v.url,

    account: formatActorForDB(v.account, { host: v.host, type: 'account' }),
    channel: formatActorForDB(v.channel, { host: v.host, type: 'channel' }),

    aspectRatio: v.aspectRatio,

    aiUsage: buildConstantLabel(v.aiUsage, VIDEO_AI_USAGES, VIDEO_AI_USAGE_DEFAULT),
    commercialContent: buildConstantLabel(v.commercialContent, VIDEO_COMMERCIAL_CONTENTS, VIDEO_COMMERCIAL_CONTENT_DEFAULT),
    recommendationScope: buildConstantLabel(v.recommendationScope, VIDEO_RECOMMENDATION_SCOPES, VIDEO_RECOMMENDATION_SCOPE_DEFAULT),

    // Only provided by the videos list endpoint: keep it undefined otherwise so the document update doesn't erase it
    captionLanguages: sanitizeCaptionLanguages(v.captionLanguages)
  } satisfies DBVideo

  if (isVideoDetails(v)) {
    return {
      ...video,

      trackerUrls: v.trackerUrls,

      support: v.support,

      tags: v.tags,

      commentsPolicy: v.commentsPolicy
        ? { id: v.commentsPolicy.id, label: v.commentsPolicy.label }
        : null,

      downloadEnabled: v.downloadEnabled,

      state: v.state,
      embedPrivacyPolicy: v.embedPrivacyPolicy,

      waitTranscoding: v.waitTranscoding,

      inputFileUpdatedAt: v.inputFileUpdatedAt
        ? new Date(v.inputFileUpdatedAt).getTime()
        : null,

      files: v.files,
      streamingPlaylists: v.streamingPlaylists
    } satisfies DBVideoDetails
  }

  return video
}

function buildHotScore (video: IndexableVideo) {
  const weights = {
    like: 3 * 50,
    dislike: -3 * 50,
    view: Math.floor((1 / 3) * 50),
    comment: 2 * 50
  }

  const likes = video.likes || 0
  const dislikes = video.dislikes || 0
  const views = video.views || 0
  const comments = video.comments || 0

  return Math.log(Math.max(1, likes - 1)) * weights.like + // likes (+)
    Math.log(Math.max(1, dislikes - 1)) * weights.dislike + // dislikes (-)
    Math.log(Math.max(1, comments)) * weights.comment + // comments (+)
    Math.log(views + 1) * weights.view + // views (+)
    (((new Date(video.publishedAt).getTime() / 1000) - 1446156582) / 47000) // base score (in number of half-days)
}

export function formatVideoForAPI (v: DBVideoDetails, fromHost?: string): APIVideo {
  // Also filtered at indexation, but keep it for documents indexed before
  const thumbnails = filterSafeFileUrls(v.thumbnails, v.host)

  return {
    id: v.id,
    uuid: v.uuid,
    shortUUID: v.shortUUID,

    // Keep the raw ranking score (between 0 and 1) even for boosted searches, so it can be compared with other results
    score: v._rankingScore ?? 0,

    createdAt: new Date(v.createdAt),
    updatedAt: new Date(v.updatedAt),
    publishedAt: new Date(v.publishedAt),

    originallyPublishedAt: v.originallyPublishedAt ?
      new Date(v.originallyPublishedAt)
      : null,

    category: {
      id: v.category.id,
      label: v.category.label
    },
    licence: {
      id: v.licence.id,
      label: v.licence.label
    },
    language: {
      id: v.language.id,
      label: v.language.label
    },
    privacy: {
      id: v.privacy.id,
      label: v.privacy.label
    },

    name: v.name,
    description: v.description,
    truncatedDescription: v.truncatedDescription,
    duration: v.duration,

    tags: v.tags,

    thumbnailPath: sanitizePath(v.thumbnailPath),
    thumbnailUrl: buildProxiedImageUrl(buildUrl(v.host, v.thumbnailPath), v.host),

    previewPath: sanitizePath(v.previewPath),
    previewUrl: buildProxiedImageUrl(buildUrl(v.host, v.previewPath), v.host),

    thumbnails: proxyFileUrls(
      thumbnails.length !== 0
        ? thumbnails
        : [
          {
            aspectRatio: '16:9',
            width: 280,
            height: 157,
            fileUrl: buildUrl(v.host, v.thumbnailPath)
          },
          {
            aspectRatio: '16:9',
            width: 850,
            height: 480,
            fileUrl: buildUrl(v.host, v.previewPath)
          }
        ],
      v.host
    ),

    embedPath: sanitizePath(v.embedPath),
    embedUrl: buildUrl(v.host, v.embedPath),

    url: sanitizeHttpUrl(v.url),

    isLocal: !!fromHost && fromHost === v.host,

    views: v.views,
    viewers: v.viewers,
    // Not provided by PeerTube < 8.2 instances, nor by documents indexed before this field was added
    downloads: v.downloads ?? 0,
    likes: v.likes,
    dislikes: v.dislikes,
    comments: v.comments,

    isLive: v.isLive,
    nsfw: v.nsfw,
    nsfwFlags: arrayToNSFWFlags(v.nsfwFlagsArray),
    nsfwSummary: v.nsfwSummary,

    aspectRatio: v.aspectRatio,

    aiUsage: buildConstantLabel(v.aiUsage, VIDEO_AI_USAGES, VIDEO_AI_USAGE_DEFAULT),
    commercialContent: buildConstantLabel(v.commercialContent, VIDEO_COMMERCIAL_CONTENTS, VIDEO_COMMERCIAL_CONTENT_DEFAULT),
    recommendationScope: buildConstantLabel(v.recommendationScope, VIDEO_RECOMMENDATION_SCOPES, VIDEO_RECOMMENDATION_SCOPE_DEFAULT),

    captionLanguages: v.captionLanguages || [],

    account: formatActorSummaryForAPI(v.account),
    channel: formatActorSummaryForAPI(v.channel),

    hotScore: v.hot,
    rawHotScore: v.rawHot
  }
}

// ---------------------------------------------------------------------------

export function buildDBVideoPrimaryKey (v: { uuid: string, host: string }) {
  return buildDBPrimaryKey({ id: v.uuid, host: v.host })
}

export function isVideoDetails (video: IndexableVideo | IndexableVideoDetails): video is IndexableVideoDetails {
  return (video as IndexableVideoDetails).support !== undefined
}

// Same behaviour as PeerTube: match the video language or one of its caption languages:
//  * "_unknown" matches videos without language
//  * languageOneOf must not be empty, nor contain empty values
function buildLanguageOneOfFilter (languageOneOf: string[]) {
  const languages = languageOneOf.filter(l => l !== '_unknown')
  const parts: string[] = []

  if (languages.length !== 0) {
    const values = buildInValuesArray(languages)

    parts.push(`language.id IN ${values}`)
    parts.push(`captionLanguages IN ${values}`)
  }

  if (languageOneOf.includes('_unknown')) parts.push('language.id IS NULL')

  return parts.join(' OR ')
}

const CAPTION_LANGUAGES_MAX = 100
// BCP 47 like language codes (en, fr, zh-Hans, pt-BR...)
const CAPTION_LANGUAGE_REGEX = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{1,8}){0,2}$/

function sanitizeCaptionLanguages (captionLanguages: unknown): string[] | undefined {
  if (!Array.isArray(captionLanguages)) return undefined

  const result = new Set<string>()

  for (const l of captionLanguages) {
    if (result.size >= CAPTION_LANGUAGES_MAX) break
    if (typeof l === 'string' && CAPTION_LANGUAGE_REGEX.test(l)) result.add(l)
  }

  return [ ...result ]
}

function buildConstantLabel (value: { id: number } | undefined, labels: Record<number, string>, defaultId: number) {
  const id = typeof value?.id === 'number' && labels[value.id] !== undefined
    ? value.id
    : defaultId

  return { id, label: labels[id] }
}

function nsfwFlagsToArray (nsfwFlags: number | undefined): number[] {
  if (!nsfwFlags) return []

  const flags: number[] = []

  for (let i = 1; i <= 8; i *= 2) {
    if ((nsfwFlags & i) === i) flags.push(i)
  }

  return flags
}

function arrayToNSFWFlags (nsfwFlags: number[]): number {
  if (!nsfwFlags) return 0

  let flags = 0

  for (const flag of nsfwFlags) {
    flags |= flag
  }

  return flags
}

function buildNSFWOverride (video: IndexableVideo | IndexableVideoDetails): boolean {
  const overrideVideos = CONFIG.API.OVERRIDE_NSFW.VIDEO_UUIDS || []
  const overrideAccounts = CONFIG.API.OVERRIDE_NSFW.ACCOUNT_HANDLES || []

  if (overrideVideos.includes(video.uuid)) return true

  if (video.account) {
    const accountHandle = video.account.name + '@' + video.host
    if (overrideAccounts.includes(accountHandle)) return true
  }

  return video.nsfw
}
