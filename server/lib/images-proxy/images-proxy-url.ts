import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { ensureDirSync, pathExistsSync, readFileSync, writeFileSync } from 'fs-extra'
import { isHttpUrl } from '../../helpers/utils'
import { CONFIG, getWebserverUrl } from '../../initializers/constants'

// Proxied image URLs are signed, so the proxy only fetches URLs built by the search index and cannot be used as an open proxy:
// <webserver url>/images-proxy/<signature>/<base64url encoded indexed host>/<base64url encoded remote URL>

export const IMAGES_PROXY_ROUTE = '/images-proxy'

const SECRET_FILENAME = 'images-proxy-secret'
const SIGNATURE_BYTES = 16
const MIN_SECRET_LENGTH = 32

let secret: Buffer
let proxyBaseUrl: string

export function initImagesProxyUrls () {
  const configSecret = CONFIG.IMAGES_PROXY.SECRET
  if (configSecret && configSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(`images_proxy.secret must be at least ${MIN_SECRET_LENGTH} characters long`)
  }

  secret = Buffer.from(configSecret || loadOrGenerateSecret())
  proxyBaseUrl = getWebserverUrl() + IMAGES_PROXY_ROUTE
}

// Returns the proxied image URL to expose to search clients, or undefined if it is not an http(s) URL
export function buildImageUrlForAPI (url: string | null | undefined, host: string): string | undefined {
  if (!isHttpUrl(url)) return undefined

  if (!secret) throw new Error('Images proxy URLs are not initialized')

  return `${proxyBaseUrl}/${sign(host, url)}/${encode(host)}/${encode(url)}`
}

// Returns the remote URL and the indexed host it belongs to if the signature is valid
export function decodeProxiedImageUrl (options: {
  signature: string
  encodedHost: string
  encodedUrl: string
}): { url: string, host: string } | undefined {
  const host = decode(options.encodedHost)
  const url = decode(options.encodedUrl)

  const expected = Buffer.from(sign(host, url), 'base64url')
  const actual = Buffer.from(options.signature, 'base64url')

  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return undefined

  return { url, host }
}

// ---------------------------------------------------------------------------

// JSON encoded so a host/URL pair cannot be confused with another one
function sign (host: string, url: string) {
  return createHmac('sha256', secret)
    .update(JSON.stringify([ host, url ]))
    .digest()
    .subarray(0, SIGNATURE_BYTES)
    .toString('base64url')
}

function encode (value: string) {
  return Buffer.from(value).toString('base64url')
}

function decode (value: string) {
  return Buffer.from(value, 'base64url').toString('utf8')
}

// The secret must survive restarts
function loadOrGenerateSecret () {
  const path = join(CONFIG.STORAGE.DATA_DIR, SECRET_FILENAME)

  if (pathExistsSync(path)) return readFileSync(path, 'utf8').trim()

  ensureDirSync(CONFIG.STORAGE.DATA_DIR)

  const generated = randomBytes(32).toString('hex')
  writeFileSync(path, generated, { mode: 0o600 })

  return generated
}
