import express from 'express'
import { IMAGES_PROXY } from '../initializers/constants'
import { asyncMiddleware } from '../middlewares/async'
import { getRemoteImage } from '../lib/images-proxy/images-cache'
import { decodeProxiedImageUrl } from '../lib/images-proxy/images-proxy-url'
import { isExcludedHost } from '../lib/excluded-hosts'
import { RemoteImageError } from '../lib/images-proxy/remote-image-fetcher'

const imagesProxyRouter = express.Router()

imagesProxyRouter.get(
  '/:signature/:encodedHost/:encodedUrl',
  asyncMiddleware(getProxiedImage)
)

// ---------------------------------------------------------------------------

export { imagesProxyRouter }

// ---------------------------------------------------------------------------

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/

async function getProxiedImage (req: express.Request, res: express.Response) {
  const { signature, encodedHost, encodedUrl } = req.params as { signature: string, encodedHost: string, encodedUrl: string }

  if (
    !BASE64URL_REGEX.test(signature) ||
    !BASE64URL_REGEX.test(encodedHost) || encodedHost.length > 512 ||
    !BASE64URL_REGEX.test(encodedUrl) || encodedUrl.length > 4096
  ) {
    return res.sendStatus(400)
  }

  const decoded = decodeProxiedImageUrl({ signature, encodedUrl, encodedHost })
  if (!decoded) return res.sendStatus(403)

  const { url, host } = decoded

  // Signed URLs never expire: check the indexed host (and the image host) are still allowed
  // Not cached, so the host is served again as soon as it is allowed
  const imageHost = URL.parse(url)?.host
  if (!imageHost || isExcludedHost(host) || isExcludedHost(imageHost)) {
    res.set('Cache-Control', 'no-store')
    return res.sendStatus(403)
  }

  try {
    const image = await getRemoteImage({ url, host })

    res.set({
      'Content-Type': image.contentType,
      'Content-Length': image.buffer.length.toString(),
      'Cache-Control': `public, max-age=${IMAGES_PROXY.HTTP_CACHE_MAX_AGE_S}, immutable`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'`,
      'Cross-Origin-Resource-Policy': 'cross-origin'
    })

    // Not res.send(): it would hash the whole image to compute an ETag, useless for immutable responses
    return res.end(image.buffer)
  } catch (err) {
    // Unexpected and overload (503) errors are transient: they must not be cached by nginx or browsers
    if (!(err instanceof RemoteImageError)) {
      res.set('Cache-Control', 'no-store')
      throw err
    }

    res.set(
      'Cache-Control',
      err.status === 503
        ? 'no-store'
        : `public, max-age=${Math.floor(IMAGES_PROXY.FAILURE_CACHE_MS / 1000)}`
    )

    return res.sendStatus(err.status)
  }
}
