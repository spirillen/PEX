import { doRequest, RequestResult } from '../../helpers/requests'
import { CONFIG, IMAGES_PROXY } from '../../initializers/constants'

export class RemoteImageError extends Error {
  // HTTP status the proxy answers with
  readonly status: number

  constructor (message: string, status: number) {
    super(message)
    this.status = status
  }
}

export interface RemoteImage {
  buffer: Buffer
  contentType: string
}

// Reject SVG that could run scripts
const IMAGE_TYPES: { contentType: string, matches: (b: Buffer) => boolean }[] = [
  {
    contentType: 'image/jpeg',
    matches: b => b.length >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF
  },
  {
    contentType: 'image/png',
    matches: b => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([ 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A ]))
  },
  {
    contentType: 'image/gif',
    matches: b => b.length >= 6 && [ 'GIF87a', 'GIF89a' ].includes(b.toString('latin1', 0, 6))
  },
  {
    contentType: 'image/webp',
    matches: b => b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'
  },
  {
    contentType: 'image/avif',
    matches: b => b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp' && [ 'avif', 'avis' ].includes(b.toString('latin1', 8, 12))
  }
]

// host is the indexed host the image belongs to: fetch slots are limited per indexed host and not per image host,
// so instances sharing the same object storage provider don't share their slots
export async function fetchRemoteImage (options: { url: string, host: string }): Promise<RemoteImage> {
  const { url, host } = options

  await acquireFetchSlot(host)

  try {
    const buffer = await downloadImage(url)

    const type = IMAGE_TYPES.find(t => t.matches(buffer))
    if (!type) throw new RemoteImageError(`${url} is not a supported image`, 502)

    return { buffer, contentType: type.contentType }
  } finally {
    releaseFetchSlot(host)
  }
}

// ---------------------------------------------------------------------------

async function downloadImage (url: string) {
  let res: RequestResult<Buffer>

  try {
    res = await doRequest({
      uri: url,
      // Only signed URLs are fetched: a redirect must not make the proxy fetch another host
      allowedRedirectHost: new URL(url).host,
      accept: IMAGE_TYPES.map(t => t.contentType).join(', '),
      responseType: 'buffer',
      timeout: IMAGES_PROXY.FETCH_TIMEOUT_MS,
      maxBodyBytes: CONFIG.IMAGES_PROXY.MAX_FILE_SIZE
    })
  } catch (err) {
    throw new RemoteImageError(`Cannot fetch ${url}: ${(err as Error).message}`, 502)
  }

  if (res.statusCode !== 200) {
    const status = res.statusCode === 404 || res.statusCode === 410 ? 404 : 502
    throw new RemoteImageError(`${url} answered with HTTP ${res.statusCode}`, status)
  }

  return res.body
}

// Limit concurrent remote fetches, globally and per host: a slow host must not hold all fetch slots
interface PendingFetch {
  host: string
  start: () => void
  timeout: NodeJS.Timeout
}

let runningFetches = 0
const runningFetchesByHost = new Map<string, number>()
const pendingFetches: PendingFetch[] = []

function acquireFetchSlot (host: string) {
  if (pendingFetches.length >= IMAGES_PROXY.MAX_PENDING_FETCHES) {
    return Promise.reject(new RemoteImageError('Too many pending image fetches', 503))
  }

  return new Promise<void>((res, rej) => {
    const pending: PendingFetch = {
      host,
      start: res,
      timeout: setTimeout(() => {
        const index = pendingFetches.indexOf(pending)
        if (index !== -1) pendingFetches.splice(index, 1)

        rej(new RemoteImageError(`Timeout while waiting for a fetch slot for ${host}`, 503))
      }, IMAGES_PROXY.MAX_FETCH_QUEUE_WAIT_MS)
    }

    pendingFetches.push(pending)
    startPendingFetches()
  })
}

function releaseFetchSlot (host: string) {
  runningFetches -= 1

  const hostFetches = (runningFetchesByHost.get(host) ?? 1) - 1
  if (hostFetches <= 0) runningFetchesByHost.delete(host)
  else runningFetchesByHost.set(host, hostFetches)

  startPendingFetches()
}

// Start pending fetches in order, skipping hosts that reached their limit
function startPendingFetches () {
  let i = 0

  while (i < pendingFetches.length && runningFetches < IMAGES_PROXY.MAX_CONCURRENT_FETCHES) {
    const pending = pendingFetches[i]
    const hostFetches = runningFetchesByHost.get(pending.host) ?? 0

    if (hostFetches >= IMAGES_PROXY.MAX_CONCURRENT_FETCHES_PER_HOST) {
      i += 1
      continue
    }

    pendingFetches.splice(i, 1)
    clearTimeout(pending.timeout)

    runningFetches += 1
    runningFetchesByHost.set(pending.host, hostFetches + 1)

    pending.start()
  }
}
