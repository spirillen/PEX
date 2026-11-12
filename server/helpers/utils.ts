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

function buildUrl (host: string, path: string) {
  // Ensure a remote path cannot change the authority of the URL (for example "@evil.example/image.png")
  const safePath = typeof path === 'string' && !path.startsWith('/')
    ? '/' + path
    : path

  return 'https://' + host + safePath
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
  sanitizeHttpUrl,
  isHttpUrlOfHost
}
