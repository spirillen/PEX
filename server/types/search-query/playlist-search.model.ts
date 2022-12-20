import { VideoPlaylistsSearchQuery as PeerTubePlaylistsSearchQuery } from '@peertube/peertube-types'
import { CommonSearch } from './common-search.model'

export type PlaylistsSearchQuery = PeerTubePlaylistsSearchQuery & CommonSearch
