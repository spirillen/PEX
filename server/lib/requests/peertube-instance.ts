import { ResultList, Video, VideoChannel, VideoDetails, VideoPlaylist, VideosCommonQuery } from '@peertube/peertube-types'
import { doRequestWithRetries } from '../../helpers/requests'
import { INDEXER_COUNT, REQUESTS } from '../../initializers/constants'
import { IndexableChannel } from '../../types/channel.model'
import { IndexableDoc } from '../../types/indexable-doc.model'
import { IndexablePlaylist } from '../../types/playlist.model'
import { IndexableVideo } from '../../types/video.model'

async function getVideo (host: string, uuid: string): Promise<IndexableVideo> {
  const url = 'https://' + host + '/api/v1/videos/' + encodePathSegment(uuid)

  const res = await doRequestWithRetries<VideoDetails>(
    {
      uri: url
    },
    REQUESTS.MAX_RETRIES,
    REQUESTS.WAIT
  )

  return prepareVideoForDB(res.body, host) as IndexableVideo
}

async function getChannel (host: string, name: string): Promise<IndexableChannel> {
  const url = 'https://' + host + '/api/v1/video-channels/' + encodePathSegment(name)

  const res = await doRequestWithRetries<VideoChannel>(
    {
      uri: url
    },
    REQUESTS.MAX_RETRIES,
    REQUESTS.WAIT
  )

  const videosCount = await getChannelVideosCount(host, name)

  return prepareChannelForDB(res.body, host, videosCount)
}

async function getChannelVideosCount (host: string, name: string): Promise<number> {
  const url = 'https://' + host + '/api/v1/video-channels/' + encodePathSegment(name) + '/videos'

  const res = await doRequestWithRetries<ResultList<Video>>(
    {
      uri: url,
      qs: {
        start: 0,
        count: 0
      }
    },
    REQUESTS.MAX_RETRIES,
    REQUESTS.WAIT
  )

  const total = res.body?.total
  if (!total || typeof total !== 'number') return 0

  return total
}

async function getVideos (host: string, start: number): Promise<IndexableVideo[]> {
  const url = 'https://' + host + '/api/v1/videos'

  const res = await doRequestWithRetries<ResultList<Video>>(
    {
      uri: url,
      qs: {
        start,
        isLocal: true,
        nsfw: 'both',
        skipCount: true,
        count: INDEXER_COUNT
      } satisfies VideosCommonQuery
    },
    REQUESTS.MAX_RETRIES,
    REQUESTS.WAIT
  )

  if (!res.body || !Array.isArray(res.body.data)) {
    throw new Error('Invalid video data from ' + url)
  }

  return res.body.data.map(v => prepareVideoForDB(v, host) as IndexableVideo)
}

async function getPlaylistsOf (host: string, handle: string, start: number): Promise<IndexablePlaylist[]> {
  const url = 'https://' + host + '/api/v1/video-channels/' + encodePathSegment(handle) + '/video-playlists'

  const res = await doRequestWithRetries<ResultList<VideoPlaylist>>(
    {
      uri: url,
      qs: {
        start,
        count: INDEXER_COUNT
      }
    },
    REQUESTS.MAX_RETRIES,
    REQUESTS.WAIT
  )

  if (!res.body || !Array.isArray(res.body.data)) {
    throw new Error('Invalid playlist data from ' + url)
  }

  return res.body.data.map(v => preparePlaylistForDB(v, host))
}

// Identifiers come from the remote instance: they must not alter the path or the query of the requested URL
function encodePathSegment (value: string) {
  if (typeof value !== 'string' || value === '' || value === '.' || value === '..') {
    throw new Error(`Invalid identifier ${value} to build a request URL`)
  }

  return encodeURIComponent(value)
}

// Never trust the URL sent by the remote instance: build it from the indexed host
// Identifiers are encoded so they cannot alter the URL structure

function prepareVideoForDB (video: any, host: string): IndexableDoc {
  return Object.assign(video, {
    host,
    url: 'https://' + host + '/videos/watch/' + encodeURIComponent(video.uuid)
  })
}

function prepareChannelForDB (channel: any, host: string, videosCount: number): IndexableChannel {
  return Object.assign(channel, {
    host,
    videosCount,
    url: 'https://' + host + '/video-channels/' + encodeURIComponent(channel.name)
  })
}

function preparePlaylistForDB (playlist: any, host: string): IndexablePlaylist {
  return Object.assign(playlist, {
    host,
    url: 'https://' + host + '/videos/watch/playlist/' + encodeURIComponent(playlist.uuid)
  })
}

export {
  getChannel,
  getPlaylistsOf,
  getVideo,
  getVideos,
  prepareChannelForDB,
  preparePlaylistForDB,
  prepareVideoForDB
}
