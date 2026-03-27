import { ActorImage } from '@peertube/peertube-types'
import { buildUrl } from '../../../helpers/utils'
import { DBActorImage } from '../../../types/actor.model'

export function formatActorImageForAPI (image: DBActorImage) {
  return {
    url: image.url,
    path: image.path,
    fileUrl: image.fileUrl,
    width: image.width,
    height: image.height,
    createdAt: new Date(image.createdAt),
    updatedAt: new Date(image.updatedAt)
  }
}

export function formatActorImagesForAPI (images?: DBActorImage[]) {
  return (images || []).map(a => formatActorImageForAPI(a))
}

// ---------------------------------------------------------------------------

export function formatActorImageForDB (image: ActorImage & { fileUrl?: string }, host: string) {
  return {
    url: buildUrl(host, image.path),
    path: image.path,
    fileUrl: image.fileUrl,
    width: image.width,
    height: image.height,
    createdAt: new Date(image.createdAt).getTime(),
    updatedAt: new Date(image.updatedAt).getTime()
  }
}

export function formatActorImagesForDB (images: (ActorImage & { fileUrl?: string })[] | undefined, host: string) {
  return (images || []).map(image => formatActorImageForDB(image, host))
}
