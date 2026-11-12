import { createHash } from 'crypto'

// Scope them by host to prevent an instance from overwriting documents of another instance
export function buildDBPrimaryKey (options: { id: string | number, host: string }) {
  return `${options.id}_${md5(options.host)}`
}

// Collisions are fine, we just want to generate a primary key in an efficient way
function md5 (value: string) {
  return createHash('md5').update(value).digest('hex')
}
