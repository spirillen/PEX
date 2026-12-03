import { VideoDetails } from '@peertube/peertube-types'
import { inspect } from 'util'
import { isUUIDValid } from '../../helpers/custom-validators/misc'
import { doRequest } from '../../helpers/requests'
import { isHttpsUrl } from '../../helpers/utils'
import { BROKEN_HOSTS } from '../../initializers/constants'

export type HealthCheckResult = { healthy: true } | { healthy: false, reason: string }

export type VideoCheckResult =
  | { status: 'playable' }
  // The video doesn't exist anymore
  | { status: 'not-found' }
  // The video is not public anymore (private, internal, password protected...)
  | { status: 'not-public' }
  // Not a video of the instance: we don't index it, so it can't tell anything about the instance
  | { status: 'not-local' }
  | { status: 'broken', reason: string }

export async function checkHostHealth (host: string): Promise<HealthCheckResult> {
  const base = 'https://' + host

  try {
    const [ config, videos ] = await Promise.all([
      request<{ serverVersion?: unknown }>(base + '/api/v1/config'),
      request<{ data?: unknown }>(base + '/api/v1/videos', { start: 0, count: 1 })
    ])

    if (config.statusCode !== 200 || typeof config.body?.serverVersion !== 'string') {
      return unhealthy(`/api/v1/config answered with status ${config.statusCode}`)
    }

    if (videos.statusCode !== 200 || !Array.isArray(videos.body?.data)) {
      return unhealthy(`/api/v1/videos answered with status ${videos.statusCode}`)
    }

    return { healthy: true }
  } catch (err) {
    return unhealthy(errorToReason(err))
  }
}

export async function checkVideoHealth (host: string, videoUUID: string): Promise<VideoCheckResult> {
  if (!isUUIDValid(videoUUID)) throw new Error(`Invalid video UUID ${videoUUID}`)

  try {
    const video = await request<VideoDetails>('https://' + host + '/api/v1/videos/' + videoUUID)

    if (video.statusCode === 404) return { status: 'not-found' }
    if (video.statusCode === 401 || video.statusCode === 403) return { status: 'not-public' }

    if (video.statusCode !== 200 || typeof video.body !== 'object' || !video.body) {
      return broken(`/api/v1/videos/${videoUUID} answered with status ${video.statusCode}`)
    }

    if (video.body.isLocal !== true) return { status: 'not-local' }

    // Lives may not be streaming right now
    if (video.body.isLive) return { status: 'playable' }

    const hls = video.body.streamingPlaylists?.[0]
    if (isHttpsUrl(hls?.playlistUrl)) {
      const playlist = await request<string>(hls.playlistUrl)

      if (playlist.statusCode !== 200 || typeof playlist.body !== 'string' || !playlist.body.startsWith('#EXTM3U')) {
        return broken(`HLS playlist of video ${videoUUID} answered with status ${playlist.statusCode}`)
      }
    }

    const videoFiles = [
      { label: 'HLS video file', fileUrl: hls?.files?.[0]?.fileUrl },
      { label: 'Web video file', fileUrl: video.body.files?.[0]?.fileUrl }
    ]

    for (const { label, fileUrl } of videoFiles) {
      if (!isHttpsUrl(fileUrl)) continue

      const file = await doRequest({ uri: fileUrl, method: 'HEAD', timeout: BROKEN_HOSTS.CHECK_TIMEOUT_MS })

      if (file.statusCode !== 200 && file.statusCode !== 206) {
        return broken(`${label} of video ${videoUUID} answered with status ${file.statusCode}`)
      }
    }

    return { status: 'playable' }
  } catch (err) {
    return broken(errorToReason(err))
  }
}

// ---------------------------------------------------------------------------

function request<T> (uri: string, qs?: object) {
  return doRequest<T>({ uri, qs, timeout: BROKEN_HOSTS.CHECK_TIMEOUT_MS })
}

function unhealthy (reason: string): HealthCheckResult {
  return { healthy: false, reason }
}

function broken (reason: string): VideoCheckResult {
  return { status: 'broken', reason }
}

function errorToReason (err: unknown) {
  return err instanceof Error ? err.message : inspect(err)
}
