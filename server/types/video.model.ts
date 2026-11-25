import { Video, VideoDetails } from '@peertube/peertube-types'
import { DBAccountSummary } from './account.model'
import { DBChannelSummary } from './channel.model'
import { IndexableDoc } from './indexable-doc.model'

interface IndexableVideoFields {
  // TODO: Remove on peertube types upgrade to v9
  captionLanguages?: string[]
  aiUsage?: { id: number, label: string }
  commercialContent?: { id: number, label: string }
  recommendationScope?: { id: number, label: string }
}

export interface IndexableVideo extends Video, IndexableDoc, IndexableVideoFields {
}

export interface IndexableVideoDetails extends VideoDetails, IndexableDoc, IndexableVideoFields {
}

type IgnoredVideoFields =
  | 'isLocal'
  | 'createdAt'
  | 'updatedAt'
  | 'publishedAt'
  | 'originallyPublishedAt'
  | 'channel'
  | 'account'
  | 'inputFileUpdatedAt'
  | 'nsfwFlags'
  | 'commentsPolicy'

interface DBVideoShared {
  primaryKey: string

  contentHash?: string

  createdAt: number
  updatedAt: number
  publishedAt: number
  originallyPublishedAt: number | null

  host: string
  url: string

  searchableDescription: string

  // hot calculation before the decay is applied, used for sorting
  rawHot: number
  hot?: number

  nsfwFlagsArray: number[]
  nsfwSummary: string

  aiUsage: { id: number, label: string }
  commercialContent: { id: number, label: string }
  recommendationScope: { id: number, label: string }

  // Undefined if the video has only been indexed from its details endpoint, or if the instance does not provide it
  captionLanguages?: string[]
}

export interface DBVideo extends Omit<Video, IgnoredVideoFields>, DBVideoShared {
  account: DBAccountSummary
  channel: DBChannelSummary
}

export interface DBVideoDetails extends Omit<VideoDetails, IgnoredVideoFields>, DBVideoShared {
  account: DBAccountSummary
  channel: DBChannelSummary

  inputFileUpdatedAt: number | null

  commentsPolicy: VideoDetails['commentsPolicy'] | null

  _rankingScore?: number
}

// Results from the search API
export interface APIVideo extends Omit<Video, 'originallyPublishedAt'> {
  tags: VideoDetails['tags']

  // TODO: remove on PeerTube types upgrade to v9
  captionLanguages: string[]
  aiUsage: { id: number, label: string }
  commercialContent: { id: number, label: string }
  recommendationScope: { id: number, label: string }

  originallyPublishedAt: string | Date | null

  score: number

  hotScore?: number
  rawHotScore?: number
}
