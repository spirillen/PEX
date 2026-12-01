import { logger } from '../../helpers/logger'
import { client } from '../../helpers/meilisearch'
import { buildUrl, sanitizeHttpUrl, sanitizePath } from '../../helpers/utils'
import { CONFIG, PAGINATION_COUNT } from '../../initializers/constants'
import { APIPlaylist, DBPlaylist, IndexablePlaylist } from '../../types/playlist.model'
import { PlaylistsSearchQuery } from '../../types/search-query/playlist-search.model'
import { addExcludedHostsFilter, buildEqualQuery, buildInValuesArray, buildSort, extractSearchQueryResult } from './meilisearch-queries'
import { buildImageUrlForAPI } from '../images-proxy/images-proxy-url'
import { addUUIDFilters, buildDBPrimaryKey, filterHttpFileUrls, findThumbnailFileUrl, formatFileUrlsForAPI } from './shared'
import { formatActorForDB, formatActorSummaryForAPI } from './shared/meilisearch-actor'

export async function queryPlaylists (search: PlaylistsSearchQuery) {
  const filter: string[] = [
    'videosLength != 0'
  ]

  addExcludedHostsFilter(filter)

  if (search.host) filter.push(buildEqualQuery('host', search.host))

  if (search.blockedAccounts && search.blockedAccounts.length !== 0) {
    filter.push(`ownerAccount.handle NOT IN ${buildInValuesArray(search.blockedAccounts)}`)
  }

  if (search.blockedHosts && search.blockedHosts.length !== 0) {
    filter.push(`host NOT IN ${buildInValuesArray(search.blockedHosts)}`)
  }

  if (search.hosts && search.hosts.length !== 0) {
    filter.push(`host IN ${buildInValuesArray(search.hosts)}`)
  }

  if (search.uuids) addUUIDFilters(filter, search.uuids)

  logger.debug({ filter }, 'Will query Meilisearch for playlists.')

  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.PLAYLISTS).search(search.search, {
    offset: search.start || 0,
    limit: search.count || PAGINATION_COUNT.DEFAULT,
    sort: buildSort(search.sort || '-match'),
    showRankingScore: true,
    filter
  })

  return extractSearchQueryResult(result)
}

export function formatPlaylistForAPI (p: DBPlaylist, fromHost?: string): APIPlaylist | undefined {
  if (!p.ownerAccount) return undefined
  if (!p.videoChannel) return undefined
  if (!p.privacy) return undefined
  if (!p.type) return undefined

  const thumbnails = formatFileUrlsForAPI(p.thumbnails, p.host)

  return {
    id: p.id,
    uuid: p.uuid,
    shortUUID: p.shortUUID,

    score: p._rankingScore || 0,

    isLocal: fromHost === p.host,

    url: sanitizeHttpUrl(p.url),

    displayName: p.displayName,
    description: p.description,

    privacy: {
      id: p.privacy.id,
      label: p.privacy.label
    },

    videosLength: p.videosLength,

    videoChannelPosition: p.videoChannelPosition,

    type: {
      id: p.type.id,
      label: p.type.label
    },

    thumbnailPath: sanitizePath(p.thumbnailPath),
    thumbnailUrl: findThumbnailFileUrl(thumbnails, 'smallest') ?? buildImageUrlForAPI(buildUrl(p.host, p.thumbnailPath), p.host),

    thumbnails,

    embedPath: sanitizePath(p.embedPath),
    embedUrl: buildUrl(p.host, p.embedPath),

    createdAt: new Date(p.createdAt),
    updatedAt: new Date(p.updatedAt),

    ownerAccount: formatActorSummaryForAPI(p.ownerAccount),
    videoChannel: formatActorSummaryForAPI(p.videoChannel)
  }
}

export function formatPlaylistForDB (p: IndexablePlaylist): DBPlaylist {
  return {
    primaryKey: buildDBPlaylistPrimaryKey(p),

    id: p.id,
    uuid: p.uuid,
    shortUUID: p.shortUUID,

    createdAt: new Date(p.createdAt).getTime(),
    updatedAt: new Date(p.updatedAt).getTime(),

    host: p.host,
    url: p.url,

    displayName: p.displayName,
    description: p.description,

    videoChannelPosition: p.videoChannelPosition,

    thumbnailPath: p.thumbnailPath,
    thumbnails: filterHttpFileUrls(p.thumbnails),

    embedPath: p.embedPath,

    type: {
      id: p.type.id,
      label: p.type.label
    },
    privacy: {
      id: p.privacy.id,
      label: p.privacy.label
    },

    videosLength: p.videosLength,

    ownerAccount: formatActorForDB(p.ownerAccount, { host: p.host, type: 'account' }),
    videoChannel: formatActorForDB(p.videoChannel, { host: p.host, type: 'channel' })
  }
}

export function buildDBPlaylistPrimaryKey (p: { uuid: string, host: string }) {
  return buildDBPrimaryKey({ id: p.uuid, host: p.host })
}
