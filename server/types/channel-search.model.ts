import {
  VideoChannelsSearchQuery as PeerTubeChannelsSearchQuery
} from '../../PeerTube/shared/models/search/video-channels-search-query.model'

export type ChannelsSearchQuery = PeerTubeChannelsSearchQuery & { fromHost?: string }
