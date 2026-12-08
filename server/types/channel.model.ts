import { VideoChannel, VideoChannelSummary } from '@peertube/peertube-types'
import { DBAccount } from './account.model'
import { DBActorImage } from './actor.model'
import { IndexableDoc } from './indexable-doc.model'

export interface IndexableChannel extends VideoChannel, IndexableDoc {
  // Computed by the indexer from the indexed videos of the channel
  nonNSFWVideosCount?: number
  // Bitwise OR of the NSFW flags of the NSFW videos of the channel
  nsfwVideosFlags?: number
}

interface DBChannelShared {
  handle: string

  avatars: DBActorImage[]
}

type IgnoredChannelFields =
  | 'ownerAccount'
  | 'isLocal'
  | 'createdAt'
  | 'updatedAt'
  | 'avatar'
  | 'avatars'
  | 'banner'
  | 'banners'
  | 'publicEmail'

export interface DBChannel extends DBChannelShared, Omit<VideoChannel, IgnoredChannelFields> {
  contentHash?: string

  // Undefined for documents indexed before this field was added
  publicEmail?: string | null

  // Undefined for documents indexed before these fields were added
  nonNSFWVideosCount?: number
  // NSFW flags of at least one NSFW video of the channel
  nsfwVideosFlagsArray?: number[]

  primaryKey: string

  ownerAccount: DBAccount

  banners: DBActorImage[]

  createdAt: number
  updatedAt: number

  _rankingScore?: number
}

export interface DBChannelSummary extends DBChannelShared, Omit<VideoChannelSummary, 'avatar' | 'avatars'> {
}

// Results from the search API
export interface APIVideoChannel extends VideoChannel {
  videosCount: number

  score: number
}
