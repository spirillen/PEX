import { VideoChannel, VideoChannelSummary } from '@shared/models/videos/channel/video-channel.model'
import { Account, AccountSummary } from '@shared/models/actors/account.model'
import { Video, VideoDetails } from '@shared/models/videos/video.model'
import { IndexableDoc } from './elastic-search.model'
import { Avatar } from '@shared/models'

type ActorExtended = {
  handle: string
  avatar: Avatar & { url: string }
}

export interface IndexableVideo extends Video, IndexableDoc {
}

export interface IndexableVideoDetails extends VideoDetails, IndexableDoc {
}

export interface DBVideoDetails extends Omit<VideoDetails, 'isLocal'> {
  indexedAt: Date
  host: string

  account: Account & ActorExtended
  channel: VideoChannel & ActorExtended
}

export interface DBVideo extends Omit<Video, 'isLocal'> {
  indexedAt: Date
  host: string
  url: string

  account: AccountSummary & ActorExtended
  channel: VideoChannelSummary & ActorExtended
}
