import validator from 'validator'
import { logger } from '../../helpers/logger'
import { client } from '../../helpers/meilisearch'
import { sanitizeHttpUrl } from '../../helpers/utils'
import { CONFIG, PAGINATION_COUNT, REMOTE_CONSTRAINTS } from '../../initializers/constants'
import { APIVideoChannel, DBChannel, IndexableChannel } from '../../types/channel.model'
import { ChannelsSearchQuery } from '../../types/search-query/channel-search.model'
import { addExcludedHostsFilter, buildEqualQuery, buildInValuesArray, buildSort, extractSearchQueryResult } from './meilisearch-queries'
import { buildDBPrimaryKey } from './shared/primary-key'
import { buildLocalActorIdentity } from './shared/meilisearch-actor'
import { formatActorImagesForAPI, formatActorImagesForDB } from './shared/meilisearch-avatar'

export async function queryChannels (search: ChannelsSearchQuery) {
  const filter: string[] = [ 'videosCount != 0' ]

  addExcludedHostsFilter(filter)

  if (search.host) filter.push(buildEqualQuery('host', search.host))

  if (search.blockedAccounts && search.blockedAccounts.length !== 0) {
    filter.push(`ownerAccount.handle NOT IN ${buildInValuesArray(search.blockedAccounts)}`)
  }

  if (search.handles && search.handles.length !== 0) {
    filter.push(`handle IN ${buildInValuesArray(search.handles)}`)
  }

  if (search.hosts && search.hosts.length !== 0) {
    filter.push(`host IN ${buildInValuesArray(search.hosts)}`)
  }

  if (search.blockedHosts && search.blockedHosts.length !== 0) {
    filter.push(`host NOT IN ${buildInValuesArray(search.blockedHosts)}`)
  }

  logger.debug({ filter, search }, 'Will query Meilisearch for channels.')

  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.CHANNELS).search(search.search, {
    offset: search.start || 0,
    limit: search.count || PAGINATION_COUNT.DEFAULT,
    sort: buildSort(search.sort || '-match'),
    showRankingScore: true,
    filter
  })

  return extractSearchQueryResult(result)
}

export function formatChannelForAPI (c: DBChannel, fromHost?: string): APIVideoChannel {
  return {
    id: c.id,

    score: c._rankingScore || 9,

    url: sanitizeHttpUrl(c.url),
    name: c.name,
    host: c.host,
    followingCount: c.followingCount,
    followersCount: c.followersCount,
    createdAt: new Date(c.createdAt),
    updatedAt: new Date(c.updatedAt),

    avatars: formatActorImagesForAPI(c.avatars, c.host),

    banners: formatActorImagesForAPI(c.banners, c.host),

    displayName: c.displayName,
    description: c.description,
    support: c.support,
    publicEmail: c.publicEmail || undefined,
    isLocal: fromHost === c.host,

    videosCount: c.videosCount || 0,

    ownerAccount: {
      id: c.ownerAccount.id,
      url: sanitizeHttpUrl(c.ownerAccount.url),

      displayName: c.ownerAccount.displayName,
      description: c.ownerAccount.description,
      name: c.ownerAccount.name,
      host: c.ownerAccount.host,
      followingCount: c.ownerAccount.followingCount,
      followersCount: c.ownerAccount.followersCount,
      createdAt: new Date(c.ownerAccount.createdAt),
      updatedAt: new Date(c.ownerAccount.updatedAt),

      avatars: formatActorImagesForAPI(c.ownerAccount.avatars, c.ownerAccount.host)
    }
  }
}

export function formatChannelForDB (c: IndexableChannel): DBChannel | undefined {
  if (!c.ownerAccount) return undefined

  // Channel owner is a local account of the indexed instance, never trust its host/URL
  const owner = buildLocalActorIdentity(c.ownerAccount, { host: c.host, type: 'account' })

  return {
    primaryKey: buildDBChannelPrimaryKey(c),

    id: c.id,

    name: c.name,
    host: c.host,
    url: c.url,

    avatars: formatActorImagesForDB(c.avatars, c.host),

    banners: formatActorImagesForDB(c.banners, c.host),

    displayName: c.displayName,

    indexedAt: new Date().getTime(),
    createdAt: new Date(c.createdAt).getTime(),
    updatedAt: new Date(c.updatedAt).getTime(),

    followingCount: c.followingCount,
    followersCount: c.followersCount,

    description: c.description,
    support: c.support,
    // Set to null to erase a previously indexed email the channel no longer exposes
    publicEmail: isPublicEmailValid(c.publicEmail) ? c.publicEmail : null,
    videosCount: c.videosCount,

    handle: `${c.name}@${c.host}`,

    ownerAccount: {
      id: c.ownerAccount.id,
      url: owner.url,

      displayName: c.ownerAccount.displayName,
      description: c.ownerAccount.description,
      name: c.ownerAccount.name,
      host: owner.host,
      followingCount: c.ownerAccount.followingCount,
      followersCount: c.ownerAccount.followersCount,
      createdAt: new Date(c.ownerAccount.createdAt).getTime(),
      updatedAt: new Date(c.ownerAccount.updatedAt).getTime(),

      handle: owner.handle,

      avatars: formatActorImagesForDB(c.ownerAccount.avatars, owner.host)
    }
  }
}

export function buildDBChannelPrimaryKey (c: { id: number, host: string }) {
  return buildDBPrimaryKey({ id: c.id, host: c.host })
}

function isPublicEmailValid (value: unknown): value is string {
  return typeof value === 'string' && value.length <= REMOTE_CONSTRAINTS.CHANNEL_PUBLIC_EMAIL_MAX_LENGTH && validator.isEmail(value)
}
