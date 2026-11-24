import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import qs from 'qs'
import { getWebserverUrl } from '../initializers/constants'
import { waitMs } from './core-utils'

const DEFAULT_TIMEOUT_MS = 10000
const MAX_REDIRECTS = 5
const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024

// Non public addresses (loopback, private, link-local, CGNAT, multicast, reserved...)
// IPv4 rules also match IPv4-mapped IPv6 addresses (::ffff:127.0.0.1)
const NON_PUBLIC_ADDRESSES = new BlockList()
for (
  const [ network, prefix ] of [
    [ '0.0.0.0', 8 ],
    [ '10.0.0.0', 8 ],
    [ '100.64.0.0', 10 ],
    [ '127.0.0.0', 8 ],
    [ '169.254.0.0', 16 ],
    [ '172.16.0.0', 12 ],
    [ '192.0.0.0', 24 ],
    [ '192.168.0.0', 16 ],
    [ '198.18.0.0', 15 ],
    [ '224.0.0.0', 4 ],
    [ '240.0.0.0', 4 ]
  ] as const
) {
  NON_PUBLIC_ADDRESSES.addSubnet(network, prefix, 'ipv4')
}
for (
  const [ network, prefix ] of [
    [ '::', 96 ], // Unspecified, loopback and deprecated IPv4-compatible addresses
    [ '64:ff9b::', 96 ], // NAT64, could reach private IPv4 addresses
    [ '64:ff9b:1::', 48 ], // Local-use NAT64
    [ '2002::', 16 ], // 6to4, could reach private IPv4 addresses
    [ 'fc00::', 7 ],
    [ 'fe80::', 10 ],
    [ 'ff00::', 8 ]
  ] as const
) {
  NON_PUBLIC_ADDRESSES.addSubnet(network, prefix, 'ipv6')
}

export interface RequestOptions {
  uri: string

  // Query string parameters, serialized with qs (same format as the former `request` library)
  qs?: object

  // Defaults to GET. The response body of HEAD requests is not read
  method?: 'GET' | 'HEAD'

  timeout?: number

  // Defaults to DEFAULT_MAX_BODY_BYTES
  maxBodyBytes?: number

  // Only for URLs set by the admin: requests to remote instances must not reach the internal network
  allowPrivateNetwork?: boolean

  // Defaults to 'json'
  responseType?: 'json' | 'buffer'

  // Defaults to application/json
  accept?: string

  // If set, redirects to another host are refused
  allowedRedirectHost?: string
}

type JsonRequestOptions = RequestOptions & { responseType?: 'json' }
type BufferRequestOptions = RequestOptions & { responseType: 'buffer' }

export interface RequestResult<T> {
  statusCode: number

  // Parsed JSON body, or the raw text if the response is not valid JSON
  // A Buffer if responseType is 'buffer'
  body: T
}

// Like the former `request` library, HTTP error status codes do not reject: callers check the body/status themselves
function doRequest (options: BufferRequestOptions): Promise<RequestResult<Buffer>>
function doRequest<T> (options: JsonRequestOptions): Promise<RequestResult<T>>
async function doRequest<T> (options: RequestOptions): Promise<RequestResult<T | Buffer>> {
  const query = options.qs
    ? qs.stringify(options.qs)
    : ''

  let url = query
    ? options.uri + (options.uri.includes('?') ? '&' : '?') + query
    : options.uri

  // Shared by all redirects and the body read: the timeout is a deadline for the whole request
  const signal = AbortSignal.timeout(options.timeout ?? DEFAULT_TIMEOUT_MS)

  for (let redirects = 0;; redirects += 1) {
    if (options.allowPrivateNetwork !== true) await assertPublicUrl(url)

    const response = await fetch(url, {
      headers: {
        'Accept': options.accept ?? 'application/json',
        'User-Agent': `PeerTube search index (+${getWebserverUrl()})`
      },
      method: options.method ?? 'GET',
      redirect: 'manual',
      signal
    })

    const location = response.headers.get('location')
    if (response.status < 300 || response.status >= 400 || !location) {
      if (options.method === 'HEAD') {
        await response.body?.cancel()
        return { statusCode: response.status, body: undefined as T }
      }

      const buffer = await readBody(response, url, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES)
      const body = options.responseType === 'buffer'
        ? buffer
        : parseBody<T>(buffer.toString('utf8'))

      return { statusCode: response.status, body }
    }

    await response.body?.cancel()

    if (redirects >= MAX_REDIRECTS) throw new Error(`Too many redirects for ${options.uri}`)

    const nextUrl = new URL(location, url)

    // URLs set by the admin may use HTTP (internal services), but remote instances must not downgrade to HTTP
    const allowedProtocols = options.allowPrivateNetwork === true
      ? [ 'https:', 'http:' ]
      : [ 'https:' ]

    if (!allowedProtocols.includes(nextUrl.protocol)) {
      throw new Error(`Refusing to follow ${nextUrl.protocol} redirect from ${url} to ${nextUrl.href}`)
    }

    if (options.allowedRedirectHost && nextUrl.host !== options.allowedRedirectHost) {
      throw new Error(`Refusing to follow cross host redirect from ${url} to ${nextUrl.href}`)
    }

    url = nextUrl.href
  }
}

async function assertPublicUrl (url: string) {
  const hostname = new URL(url).hostname.replace(/^\[(.*)\]$/, '$1')

  const addresses = isIP(hostname)
    ? [ { address: hostname, family: isIP(hostname) } ]
    : await lookup(hostname, { all: true })

  for (const { address, family } of addresses) {
    if (NON_PUBLIC_ADDRESSES.check(address, family === 6 ? 'ipv6' : 'ipv4')) {
      throw new Error(`Refusing to request ${url}: ${hostname} resolves to non public address ${address}`)
    }
  }
}

async function readBody (response: Response, url: string, maxBodyBytes: number) {
  if (!response.body) return Buffer.alloc(0)

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    size += value.byteLength
    if (size > maxBodyBytes) {
      await reader.cancel()
      throw new Error(`Response body of ${url} exceeds ${maxBodyBytes} bytes`)
    }

    chunks.push(value)
  }

  return Buffer.concat(chunks)
}

function parseBody<T> (text: string): T {
  try {
    return JSON.parse(text)
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err

    return text as T
  }
}

async function doRequestWithRetries<T> (
  options: JsonRequestOptions,
  maxRetries: number,
  msToWait: number,
  currentRetry = 0
): Promise<RequestResult<T>> {
  const res = await doRequest<T>(options)

  if (res.statusCode === 429) {
    if (currentRetry < maxRetries) {
      await waitMs(msToWait)
      return doRequestWithRetries(options, maxRetries, msToWait, currentRetry + 1)
    }

    throw new Error('Exceeded max retries for request ' + options.uri)
  }

  return res
}

export {
  doRequest,
  doRequestWithRetries
}
