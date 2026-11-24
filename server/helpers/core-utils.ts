export function isDevInstance () {
  return process.env.NODE_ENV === 'dev'
}

export function waitMs (ms: number) {
  return new Promise<void>(res => {
    setTimeout(() => res(), ms)
  })
}

const BYTE_UNITS: Record<string, number> = {
  B: 1,
  KB: 1024,
  MB: 1024 ** 2,
  GB: 1024 ** 3,
  TB: 1024 ** 4
}

export function parseBytes (value: string | number) {
  if (typeof value === 'number') return value

  const matches = /^\s*(\d+(?:\.\d+)?)\s*([KMGT]?B)?\s*$/i.exec(value)
  if (!matches) throw new Error(`Invalid size: ${value}`)

  return Math.round(parseFloat(matches[1]) * BYTE_UNITS[(matches[2] || 'B').toUpperCase()])
}
