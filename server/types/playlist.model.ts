import { VideoChannelSummary, VideoPlaylist } from '@peertube/peertube-types'
import { DBAccountSummary } from './account.model'
import { DBChannelSummary } from './channel.model'
import { IndexableDoc } from './indexable-doc.model'

export interface IndexablePlaylist extends Omit<VideoPlaylist, 'videoChannel'>, IndexableDoc {
  videoChannel: VideoChannelSummary
}

export interface DBPlaylist extends Omit<VideoPlaylist, 'isLocal' | 'createdAt' | 'updatedAt' | 'ownerAccount' | 'videoChannel'> {
  primaryKey: string

  contentHash?: string
  createdAt: number
  updatedAt: number

  host: string

  // Added by the query
  _rankingScore?: number

  ownerAccount: DBAccountSummary
  videoChannel: DBChannelSummary
}

// Results from the search API
export interface APIPlaylist extends VideoPlaylist {
  score: number
}
