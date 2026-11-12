import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import qs from 'qs'
import { getWebserverUrl } from '../initializers/constants'
import { waitMs } from './core-utils'

const DEFAULT_TIMEOUT_MS = 10000
const MAX_REDIRECTS = 5
const MAX_BODY_BYTES = 10 * 1024 * 1024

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
    [ '::', 128 ],
    [ '::1', 128 ],
    [ '64:ff9b::', 96 ], // NAT64, could reach private IPv4 addresses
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

  timeout?: number

  // Only for URLs set by the admin: requests to remote instances must not reach the internal network
  allowPrivateNetwork?: boolean
}

export interface RequestResult<T> {
  statusCode: number

  // Parsed JSON body, or the raw text if the response is not valid JSON
  body: T
}

// Like the former `request` library, HTTP error status codes do not reject: callers check the body/status themselves
async function doRequest<T> (options: RequestOptions): Promise<RequestResult<T>> {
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
        'Accept': 'application/json',
        'User-Agent': `PeerTube search index (+${getWebserverUrl()})`
      },
      redirect: 'manual',
      signal
    })

    const location = response.headers.get('location')
    if (response.status < 300 || response.status >= 400 || !location) {
      return { statusCode: response.status, body: parseBody<T>(await readBody(response, url)) }
    }

    await response.body?.cancel()

    if (redirects >= MAX_REDIRECTS) throw new Error(`Too many redirects for ${options.uri}`)

    const nextUrl = new URL(location, url)

    if (nextUrl.protocol !== 'https:') {
      throw new Error(`Refusing to follow non HTTPS redirect from ${url} to ${nextUrl.href}`)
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

async function readBody (response: Response, url: string) {
  if (!response.body) return ''

  const reader = response.body.getReader()
  const decoder = new TextDecoder()

  let size = 0
  let text = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      throw new Error(`Response body of ${url} exceeds ${MAX_BODY_BYTES} bytes`)
    }

    text += decoder.decode(value, { stream: true })
  }

  return text + decoder.decode()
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
  options: RequestOptions,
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
