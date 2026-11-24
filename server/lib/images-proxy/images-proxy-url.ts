import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { ensureDirSync, pathExistsSync, readFileSync, writeFileSync } from 'fs-extra'
import { isHttpUrlOfHost } from '../../helpers/utils'
import { CONFIG, getWebserverUrl } from '../../initializers/constants'

// Proxied image URLs are signed, so the proxy only fetches URLs built by the search index and cannot be used as an open proxy:
// <webserver url>/images-proxy/<signature>/<base64url encoded remote URL>

export const IMAGES_PROXY_ROUTE = '/images-proxy'

const SECRET_FILENAME = 'images-proxy-secret'
const SIGNATURE_BYTES = 16
const MIN_SECRET_LENGTH = 32

let secret: Buffer
let proxyBaseUrl: string

export function initImagesProxyUrls () {
  if (!CONFIG.IMAGES_PROXY.ENABLED) return

  const configSecret = CONFIG.IMAGES_PROXY.SECRET
  if (configSecret && configSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(`images_proxy.secret must be at least ${MIN_SECRET_LENGTH} characters long`)
  }

  secret = Buffer.from(configSecret || loadOrGenerateSecret())
  proxyBaseUrl = getWebserverUrl() + IMAGES_PROXY_ROUTE
}

// Returns the URL unchanged if the proxy is disabled or if it is not an http(s) URL of the indexed host
// Only images of indexed hosts are signed: otherwise an indexed instance could make the proxy fetch any third party URL
export function buildProxiedImageUrl<T extends string | undefined> (url: T, host: string): T {
  if (!CONFIG.IMAGES_PROXY.ENABLED) return url
  if (!url || !isHttpUrlOfHost(url, host)) return url

  if (!secret) throw new Error('Images proxy URLs are not initialized')

  return `${proxyBaseUrl}/${sign(url)}/${Buffer.from(url).toString('base64url')}` as T
}

// Returns the remote URL if the signature is valid
export function decodeProxiedImageUrl (signature: string, encodedUrl: string) {
  const url = Buffer.from(encodedUrl, 'base64url').toString('utf8')

  const expected = Buffer.from(sign(url), 'base64url')
  const actual = Buffer.from(signature, 'base64url')

  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return undefined

  return url
}

// ---------------------------------------------------------------------------

function sign (url: string) {
  return createHmac('sha256', secret)
    .update(url)
    .digest()
    .subarray(0, SIGNATURE_BYTES)
    .toString('base64url')
}

// The secret must survive restarts: otherwise image URLs cached by browsers and API consumers would break
function loadOrGenerateSecret () {
  const path = join(CONFIG.STORAGE.DATA_DIR, SECRET_FILENAME)

  if (pathExistsSync(path)) return readFileSync(path, 'utf8').trim()

  ensureDirSync(CONFIG.STORAGE.DATA_DIR)

  const generated = randomBytes(32).toString('hex')
  writeFileSync(path, generated, { mode: 0o600 })

  return generated
}
