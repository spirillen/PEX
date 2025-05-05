import { VideosSearchQuery as PeerTubeVideosSearchQuery } from '@peertube/peertube-types'
import { CommonSearch } from './common-search.model'

export type VideosSearchQuery =
  & Omit<PeerTubeVideosSearchQuery, 'skipCount' | 'filter'>
  & CommonSearch
  & {
    boostLanguages: string[]

    // TODO: remove when upgrading types to v7.2
    nsfwFlagsIncluded?: number
    nsfwFlagsExcluded?: number
  }
