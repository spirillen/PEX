import { Account, AccountSummary, VideoChannel, VideoChannelSummary } from '@peertube/peertube-types'
import { DBAccountSummary } from '../../../types/account.model'
import { DBChannelSummary } from '../../../types/channel.model'
import { formatActorImagesForAPI, formatActorImagesForDB } from './meilisearch-avatar'

export function formatActorSummaryForAPI (actor: DBAccountSummary | DBChannelSummary) {
  return {
    id: actor.id,
    name: actor.name,
    displayName: actor.displayName,
    url: actor.url,
    host: actor.host,

    avatars: formatActorImagesForAPI(actor.avatars)
  }
}

export function formatActorForDB (actor: Account | VideoChannel | AccountSummary | VideoChannelSummary) {
  return {
    id: actor.id,
    name: actor.name,
    displayName: actor.displayName,
    url: actor.url,
    host: actor.host,

    handle: `${actor.name}@${actor.host}`,

    avatars: formatActorImagesForDB(actor.avatars, actor.host),

    description: (actor as Account).description,

    followingCount: (actor as Account).followingCount,
    followersCount: (actor as Account).followersCount,

    createdAt: (actor as Account).createdAt
      ? new Date((actor as Account).createdAt).getTime()
      : Date.now(),

    updatedAt: (actor as Account).updatedAt
      ? new Date((actor as Account).updatedAt).getTime()
      : Date.now()
  }
}
