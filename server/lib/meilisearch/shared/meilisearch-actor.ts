import { Account, AccountSummary, VideoChannel, VideoChannelSummary } from '@peertube/peertube-types'
import { isHttpUrlOfHost, sanitizeHttpUrl } from '../../../helpers/utils'
import { DBAccountSummary } from '../../../types/account.model'
import { DBChannelSummary } from '../../../types/channel.model'
import { formatActorImagesForAPI, formatActorImagesForDB } from './meilisearch-avatar'

export function formatActorSummaryForAPI (actor: DBAccountSummary | DBChannelSummary) {
  return {
    id: actor.id,
    name: actor.name,
    displayName: actor.displayName,
    url: sanitizeHttpUrl(actor.url),
    host: actor.host,

    avatars: formatActorImagesForAPI(actor.avatars, actor.host)
  }
}

export type ActorType = 'account' | 'channel'

/**
 * We only index local content of an instance, so its actors must belong to this instance.
 * Never trust the host/URL sent by the remote instance: it could impersonate actors of another instance.
 */
export function buildLocalActorIdentity (actor: { name: string, url?: string }, options: { host: string, type: ActorType }) {
  const { host, type } = options

  const url = isHttpUrlOfHost(actor.url, host)
    ? actor.url
    : `https://${host}/${type === 'account' ? 'accounts' : 'video-channels'}/${encodeURIComponent(actor.name)}`

  return {
    host,
    url,
    handle: `${actor.name}@${host}`
  }
}

export function formatActorForDB (
  actor: Account | VideoChannel | AccountSummary | VideoChannelSummary,
  options: { host: string, type: ActorType }
) {
  const { host, url, handle } = buildLocalActorIdentity(actor, options)

  return {
    id: actor.id,
    name: actor.name,
    displayName: actor.displayName,
    url,
    host,

    handle,

    avatars: formatActorImagesForDB(actor.avatars, host),

    description: (actor as Account).description,

    followingCount: (actor as Account).followingCount,
    followersCount: (actor as Account).followersCount,

    // Not provided by actor summaries. Don't use a fallback date: the document must not change between indexations (content hash)
    createdAt: (actor as Account).createdAt
      ? new Date((actor as Account).createdAt).getTime()
      : undefined,

    updatedAt: (actor as Account).updatedAt
      ? new Date((actor as Account).updatedAt).getTime()
      : undefined
  }
}
