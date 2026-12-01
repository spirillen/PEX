import { ActorImage } from '@peertube/peertube-types'
import { buildUrl, isHttpUrl, sanitizePath } from '../../../helpers/utils'
import { DBActorImage } from '../../../types/actor.model'
import { buildImageUrlForAPI } from '../../images-proxy/images-proxy-url'

export function formatActorImageForAPI (image: DBActorImage, host: string) {
  // Documents indexed before may have their URL (and file URL fallback) built from a null path
  const brokenUrl = image.path
    ? undefined
    : image.url

  // File URL is not provided by old PeerTube instances: fallback to the URL built from the path
  const fileUrl = buildImageUrlForAPI(image.fileUrl !== brokenUrl ? image.fileUrl : undefined, host) ??
    buildImageUrlForAPI(image.path ? image.url : undefined, host)

  if (!fileUrl) return undefined

  return {
    url: fileUrl,
    path: sanitizePath(image.path),
    fileUrl,
    width: image.width,
    height: image.height,
    createdAt: new Date(image.createdAt),
    updatedAt: new Date(image.updatedAt)
  }
}

export function formatActorImagesForAPI (images: DBActorImage[] | undefined, host: string) {
  return (images || [])
    .map(a => formatActorImageForAPI(a, host))
    .filter(a => a !== undefined)
}

// Remove images whose file URL cannot be exposed to search clients, and proxy the others
export function formatFileUrlsForAPI<T extends { fileUrl?: string }> (images: T[] | undefined, host: string) {
  return (images || [])
    .map(i => ({ ...i, fileUrl: buildImageUrlForAPI(i.fileUrl, host) }))
    .filter((i): i is T & { fileUrl: string } => i.fileUrl !== undefined)
}

// Returns the file URL of the smallest or biggest 16:9 thumbnail (or of any aspect ratio if there is no 16:9 thumbnail)
export function findThumbnailFileUrl (
  thumbnails: { fileUrl?: string, width?: number, aspectRatio?: string }[],
  target: 'smallest' | 'biggest'
) {
  const candidates = thumbnails.filter(t => t.aspectRatio === '16:9' && t.fileUrl)
  const pool = candidates.length !== 0
    ? candidates
    : thumbnails.filter(t => t.fileUrl)

  if (pool.length === 0) return undefined

  const sorted = [ ...pool ].sort((a, b) => (a.width ?? 0) - (b.width ?? 0))

  return target === 'smallest'
    ? sorted[0].fileUrl
    : sorted[sorted.length - 1].fileUrl
}

// ---------------------------------------------------------------------------

// Remove images whose file URL is not an http(s) URL
export function filterHttpFileUrls<T extends { fileUrl?: string }> (images: T[] | undefined) {
  return (images || []).filter(i => isHttpUrl(i.fileUrl))
}

export function formatActorImageForDB (image: ActorImage & { fileUrl?: string }, host: string): DBActorImage | undefined {
  const url = buildUrl(host, image.path)
  const fileUrl = isHttpUrl(image.fileUrl)
    ? image.fileUrl
    : url

  if (!fileUrl) return undefined

  return {
    url: url ?? fileUrl,
    path: image.path,
    fileUrl,
    width: image.width,
    height: image.height,
    createdAt: new Date(image.createdAt).getTime(),
    updatedAt: new Date(image.updatedAt).getTime()
  }
}

export function formatActorImagesForDB (images: (ActorImage & { fileUrl?: string })[] | undefined, host: string) {
  return (images || [])
    .map(image => formatActorImageForDB(image, host))
    .filter(image => image !== undefined)
}
