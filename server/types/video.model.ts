import { Video, VideoDetails } from '@peertube/peertube-types'
import { DBAccountSummary } from './account.model'
import { DBChannelSummary } from './channel.model'
import { IndexableDoc } from './indexable-doc.model'

export interface IndexableVideo extends Video, IndexableDoc {
}

export interface IndexableVideoDetails extends VideoDetails, IndexableDoc {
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

  indexedAt: number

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

  originallyPublishedAt: string | Date | null

  score: number

  hotScore?: number
  rawHotScore?: number
}
