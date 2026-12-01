import { LRUCache } from 'lru-cache'
import { logger } from '../../helpers/logger'
import { CONFIG, IMAGES_PROXY } from '../../initializers/constants'
import { fetchRemoteImage, RemoteImage, RemoteImageError } from './remote-image-fetcher'

type CacheValue = { image: RemoteImage } | { error: RemoteImageError }

// Approximate memory used by a cached failure
const FAILURE_ENTRY_SIZE = 1024

// In memory LRU cache of remote images and fetch failures
// Concurrent requests of the same URL share the same fetch
// The fetch context is the indexed host the image belongs to
const cache = new LRUCache<string, CacheValue, string>({
  maxSize: CONFIG.IMAGES_PROXY.CACHE.MAX_SIZE,
  sizeCalculation: v => 'image' in v ? v.image.buffer.length : FAILURE_ENTRY_SIZE,

  fetchMethod: async (url, _staleValue, { options, context }) => {
    try {
      return { image: await fetchRemoteImage({ url, host: context }) }
    } catch (err) {
      const error = err instanceof RemoteImageError
        ? err
        : new RemoteImageError(err instanceof Error ? err.message : String(err), 502)

      logger.debug({ err: error.message }, 'Cannot proxy remote image %s.', url)

      // Not the remote image fault: don't cache the failure
      if (error.status === 503) throw error

      options.ttl = IMAGES_PROXY.FAILURE_CACHE_MS
      return { error }
    }
  }
})

// Throws a RemoteImageError if the image cannot be fetched
// host is the indexed host the image belongs to, that may differ from the image URL host (object storage, CDN...)
export async function getRemoteImage (options: { url: string, host: string }) {
  const { url, host } = options

  const value = await cache.fetch(url, { context: host })
  if (!value) throw new RemoteImageError(`Cannot fetch ${url}`, 502)

  if ('error' in value) throw value.error

  return value.image
}
