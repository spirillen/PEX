import { ActorImage } from '@peertube/peertube-types'
import { buildUrl, isHttpUrlOfHost, sanitizeHttpUrl, sanitizePath } from '../../../helpers/utils'
import { DBActorImage } from '../../../types/actor.model'
import { buildProxiedImageUrl } from '../../images-proxy/images-proxy-url'

// We only index local content of an instance, so its images must be served by this instance
// It prevents a remote instance from making search clients load third party URLs (tracking, impersonation...)

export function formatActorImageForAPI (image: DBActorImage, host: string) {
  const url = sanitizeHttpUrl(image.url)

  // Also checked at indexation, but keep it for documents indexed before
  const fileUrl = isHttpUrlOfHost(image.fileUrl, host)
    ? image.fileUrl
    : url

  return {
    url: buildProxiedImageUrl(url, host),
    path: sanitizePath(image.path),
    fileUrl: buildProxiedImageUrl(fileUrl, host),
    width: image.width,
    height: image.height,
    createdAt: new Date(image.createdAt),
    updatedAt: new Date(image.updatedAt)
  }
}

export function proxyFileUrls<T extends { fileUrl?: string }> (images: T[], host: string) {
  return images.map(i => ({ ...i, fileUrl: buildProxiedImageUrl(i.fileUrl, host) }))
}

// Remove images whose file URL is not an http(s) URL of the indexed host
export function filterSafeFileUrls<T extends { fileUrl?: string }> (images: T[] | undefined, host: string) {
  return (images || []).filter(i => isHttpUrlOfHost(i.fileUrl, host))
}

export function formatActorImagesForAPI (images: DBActorImage[] | undefined, host: string) {
  return (images || []).map(a => formatActorImageForAPI(a, host))
}

// ---------------------------------------------------------------------------

export function formatActorImageForDB (image: ActorImage & { fileUrl?: string }, host: string) {
  const url = buildUrl(host, image.path)

  return {
    url,
    path: image.path,
    fileUrl: isHttpUrlOfHost(image.fileUrl, host)
      ? image.fileUrl
      : url,
    width: image.width,
    height: image.height,
    createdAt: new Date(image.createdAt).getTime(),
    updatedAt: new Date(image.updatedAt).getTime()
  }
}

export function formatActorImagesForDB (images: (ActorImage & { fileUrl?: string })[] | undefined, host: string) {
  return (images || []).map(image => formatActorImageForDB(image, host))
}
