import express from 'express'
import { ResultList } from '@peertube/peertube-types'

function badRequest (req: express.Request, res: express.Response) {
  return res.type('json').status(400).end()
}

interface FormattableToJSON<T> {
  toFormattedJSON: () => T
}

function getFormattedObjects<U, T extends FormattableToJSON<U>> (objects: T[], objectsTotal: number) {
  const formattedObjects: U[] = []

  objects.forEach(object => {
    formattedObjects.push(object.toFormattedJSON())
  })

  return {
    total: objectsTotal,
    data: formattedObjects
  } as ResultList<U>
}

// Ensure a remote path cannot change the authority of a URL built from it:
// "@evil.example/image.png" or "//evil.example/image.png" become "/@evil.example/image.png" and "/evil.example/image.png"
function sanitizePath<T> (path: T): T {
  if (typeof path !== 'string') return path

  return '/' + path.replace(/^[/\\]+/, '') as T
}

// Returns undefined if there is no path: PeerTube >= 9 doesn't provide paths of files stored in object storage
function buildUrl (host: string, path: string | null | undefined) {
  if (typeof path !== 'string' || !path) return undefined

  return 'https://' + host + sanitizePath(path)
}

// ---------------------------------------------------------------------------

function parseHttpUrl (url: unknown) {
  if (typeof url !== 'string') return undefined

  const parsed = URL.parse(url)
  if (!parsed) return undefined
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined

  return parsed
}

function sanitizeHttpUrl (url: unknown): string {
  return parseHttpUrl(url)
    ? url as string
    : ''
}

function isHttpUrl (url: unknown): url is string {
  return !!parseHttpUrl(url)
}

function isHttpsUrl (url: unknown): url is string {
  return parseHttpUrl(url)?.protocol === 'https:'
}

function isHttpUrlOfHost (url: unknown, host: string): url is string {
  const parsed = parseHttpUrl(url)
  if (!parsed) return false

  return parsed.host === host
}

// ---------------------------------------------------------------------------

export {
  badRequest,
  getFormattedObjects,
  buildUrl,
  sanitizePath,
  sanitizeHttpUrl,
  isHttpUrl,
  isHttpsUrl,
  isHttpUrlOfHost
}
