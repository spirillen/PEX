import qs from 'qs'
import { getWebserverUrl } from '../initializers/constants'
import { waitMs } from './core-utils'

const DEFAULT_TIMEOUT_MS = 10000

export interface RequestOptions {
  uri: string

  // Query string parameters, serialized with qs (same format as the former `request` library)
  qs?: object

  timeout?: number
}

export interface RequestResult <T> {
  statusCode: number

  // Parsed JSON body, or the raw text if the response is not valid JSON
  body: T
}

// Like the former `request` library, HTTP error status codes do not reject: callers check the body/status themselves
async function doRequest <T> (options: RequestOptions): Promise<RequestResult<T>> {
  const query = options.qs
    ? qs.stringify(options.qs)
    : ''

  const url = query
    ? options.uri + (options.uri.includes('?') ? '&' : '?') + query
    : options.uri

  const response = await fetch(url, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': `PeerTube search index (+${getWebserverUrl()})`
    },
    signal: AbortSignal.timeout(options.timeout ?? DEFAULT_TIMEOUT_MS)
  })

  return { statusCode: response.status, body: parseBody<T>(await response.text()) }
}

function parseBody <T> (text: string): T {
  try {
    return JSON.parse(text)
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err

    return text as T
  }
}

async function doRequestWithRetries <T> (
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
