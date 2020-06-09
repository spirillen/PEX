import { IndexableDoc } from './elastic-search.model'
import { VideoChannel, VideoChannelSummary, Avatar } from '@shared/models'
import { Account } from '@shared/models/actors/account.model'

export interface IndexableChannelSummary extends VideoChannelSummary, IndexableDoc {
}

export interface IndexableChannel extends VideoChannel, IndexableDoc {
}

export interface DBChannel extends Omit<VideoChannel, 'isLocal'> {
  indexedAt: Date
  handle: string
  url: string

  ownerAccount?: Account & { handle: string, avatar: Avatar & { url: string } }

  avatar?: Avatar & { url: string }
}

export interface DBChannelSummary extends VideoChannelSummary {
  indexedAt: Date
}
