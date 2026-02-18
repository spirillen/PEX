import { exists } from '../../helpers/custom-validators/misc'
import { logger } from '../../helpers/logger'
import { client } from '../../helpers/meilisearch'
import { buildUrl } from '../../helpers/utils'
import { CONFIG } from '../../initializers/constants'
import { VideosSearchQuery } from '../../types/search-query/video-search.model'
import { DBVideo, DBVideoDetails, APIVideo, IndexableVideo, IndexableVideoDetails } from '../../types/video.model'
import { buildInQuery, buildInValuesArray, buildSort, extractSearchQueryResult } from './meilisearch-queries'
import { addUUIDFilters } from './shared'
import { formatActorForDB, formatActorSummaryForAPI } from './shared/meilisearch-actor'

export async function queryVideos (search: VideosSearchQuery) {
  const filter: string[] = []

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

  if (search.durationMin) filter.push(`duration >= ${search.durationMin}`)
  if (search.durationMax) filter.push(`duration <= ${search.durationMax}`)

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

  if (exists(search.isLive)) filter.push(`isLive = ${search.isLive}`)
  if (search.host) filter.push(`host = '${search.host}'`)
  if (search.uuids) addUUIDFilters(filter, search.uuids)

  if (search.tagsOneOf && search.tagsOneOf.length !== 0) {
    const tagsOneOf = search.tagsOneOf.map(t => t.toLowerCase())
    filter.push(`tags IN ${buildInValuesArray(tagsOneOf)}`)
  }

  if (search.tagsAllOf && search.tagsAllOf.length !== 0) {
    const tagsAllOf = search.tagsAllOf.map(t => t.toLowerCase())
    const clause = tagsAllOf.map(tag => `tags = '${tag}'`).join(' AND ')

    filter.push(clause)
  }

  if (search.hosts && search.hosts.length !== 0) {
    filter.push(`host IN ${buildInValuesArray(search.hosts)}`)
  }

  if (search.languageOneOf && search.languageOneOf.length !== 0) {
    filter.push(`language.id IN ${buildInValuesArray(search.languageOneOf)}`)
  } else if (search.boostLanguages && search.boostLanguages.length !== 0) {
    // No linguistic content
    filter.push(`language.id IN ${buildInValuesArray([ ...search.boostLanguages, 'zxx' ])} OR language.id IS NULL`)
  }

  logger.debug({ filter }, 'Will query Meilisearch for videos.')

  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).search(search.search, {
    offset: search.start,
    limit: search.count,
    sort: buildSort(search.sort),
    showRankingScore: true,
    filter
  })

  return extractSearchQueryResult(result)
}

export async function getVideosUpdatedAt (uuids: string[]): Promise<{ updatedAt: number, uuid: string }[]> {
  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).getDocuments({
    fields: [ 'updatedAt', 'uuid' ],
    filter: [ buildInQuery('uuid', uuids) ]
  })

  return result.results
}

export function formatVideoForDB (v: IndexableVideo | IndexableVideoDetails): DBVideo | DBVideoDetails {
  if (!v.category) return undefined
  if (!v.licence) return undefined
  if (!v.language) return undefined
  if (!v.privacy) return undefined

  const video = {
    id: v.id,
    uuid: v.uuid,
    shortUUID: v.shortUUID,

    indexedAt: new Date().getTime(),
    createdAt: new Date(v.createdAt).getTime(),
    updatedAt: new Date(v.updatedAt).getTime(),
    publishedAt: new Date(v.publishedAt).getTime(),
    originallyPublishedAt: new Date(v.originallyPublishedAt).getTime(),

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

    waitTranscoding: v.waitTranscoding,

    duration: v.duration,

    thumbnailPath: v.thumbnailPath,
    thumbnails: v.thumbnails,
    previewPath: v.previewPath,
    embedPath: v.embedPath,

    views: v.views,
    viewers: v.viewers,
    likes: v.likes,
    dislikes: v.dislikes,
    comments: v.comments,
    hot: buildHotScore(v),

    isLive: v.isLive || false,
    nsfw: v.nsfw,
    nsfwFlagsArray: nsfwFlagsToArray(v.nsfwFlags),
    nsfwSummary: v.nsfwSummary || null,

    host: v.host,
    url: v.url,

    files: v.files,
    streamingPlaylists: v.streamingPlaylists,

    tags: (v as IndexableVideoDetails).tags ? (v as IndexableVideoDetails).tags : undefined,

    account: formatActorForDB(v.account),
    channel: formatActorForDB(v.channel)
  }

  if (isVideoDetails(v)) {
    return {
      ...video,

      trackerUrls: v.trackerUrls,

      descriptionPath: v.descriptionPath,

      support: v.support,

      commentsEnabled: v.commentsEnabled,
      commentsPolicy: v.commentsPolicy
        ? { id: v.commentsPolicy.id, label: v.commentsPolicy.label }
        : undefined,

      downloadEnabled: v.downloadEnabled
    }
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
  return {
    id: v.id,
    uuid: v.uuid,
    shortUUID: v.shortUUID,

    score: v._rankingScore,

    createdAt: new Date(v.createdAt),
    updatedAt: new Date(v.updatedAt),
    publishedAt: new Date(v.publishedAt),
    originallyPublishedAt: new Date(v.originallyPublishedAt),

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

    thumbnailPath: v.thumbnailPath,
    thumbnailUrl: buildUrl(v.host, v.thumbnailPath),

    previewPath: v.previewPath,
    previewUrl: buildUrl(v.host, v.previewPath),

    thumbnails: v.thumbnails,

    embedPath: v.embedPath,
    embedUrl: buildUrl(v.host, v.embedPath),

    url: v.url,

    isLocal: fromHost && fromHost === v.host,

    views: v.views,
    viewers: v.viewers,
    likes: v.likes,
    dislikes: v.dislikes,
    comments: v.comments,

    isLive: v.isLive,
    nsfw: v.nsfw,
    nsfwFlags: arrayToNSFWFlags(v.nsfwFlagsArray),
    nsfwSummary: v.nsfwSummary,

    account: formatActorSummaryForAPI(v.account),
    channel: formatActorSummaryForAPI(v.channel)
  }
}

// ---------------------------------------------------------------------------

export function isVideoDetails (video: IndexableVideo | IndexableVideoDetails): video is IndexableVideoDetails {
  return (video as IndexableVideoDetails).support !== undefined
}

function nsfwFlagsToArray (nsfwFlags: number): number[] {
  if (!nsfwFlags) return []

  const flags = []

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
