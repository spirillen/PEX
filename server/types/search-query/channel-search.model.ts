import { VideoChannelsSearchQuery as PeerTubeChannelsSearchQuery, VideosCommonQuery } from '@peertube/peertube-types'
import { CommonSearch } from './common-search.model'

export type ChannelsSearchQuery = PeerTubeChannelsSearchQuery & CommonSearch & Pick<VideosCommonQuery, 'nsfw' | 'nsfwFlagsIncluded'>
