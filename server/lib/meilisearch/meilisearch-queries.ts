import { SearchResponse } from 'meilisearch'
import { CONFIG } from '../../initializers/constants'

export function extractSearchQueryResult (result: SearchResponse<any, any>) {
  return {
    total: result.estimatedTotalHits || 0,
    data: result.hits
  }
}

export function buildSort (valueArg: string) {
  let value = valueArg
  if (value === '-trending') value = '-hot'
  else if (value === 'trending') value = 'hot'

  if (value === '-match') return [ '_rankingScore:desc' ]
  if (value === 'match') return [ '_rankingScore:asc' ]

  if (value.startsWith('-')) {
    return [ `${value.substring(1)}:desc`, '_rankingScore:desc' ]
  }

  return [ `${value}:asc`, '_rankingScore:desc' ]
}

// ---------------------------------------------------------------------------

/**
 * Quote a value so it can be safely embedded in a Meilisearch filter expression.
 * Meilisearch only unescapes \' so other backslashes are kept as is, unless they could escape a quote:
 *
 *   it's      =>  'it\'s'
 *   a\b       =>  'a\b'
 *   a\        =>  'a\\'          (can't be represented: safe but won't match)
 *   x\' OR 1  =>  'x\\\' OR 1'   (can't be represented: safe but won't match)
 */
export function quoteFilterValue (value: string | number | boolean) {
  const escaped = `${value}`.replace(/(\\*)('|$)/g, (_match, backslashes: string, quote: string) => {
    const safeBackslashes = backslashes.length % 2 === 0
      ? backslashes
      : backslashes + '\\'

    return safeBackslashes + (quote ? `\\'` : '')
  })

  return `'${escaped}'`
}

export function buildEqualQuery (term: string, value: string | number | boolean) {
  return `${term} = ${quoteFilterValue(value)}`
}

export function buildInQuery (term: string, values: (string | number)[]) {
  return `${term} IN ${buildInValuesArray(values)}`
}

export function buildInValuesArray (values: (string | number)[]) {
  return '[' + values.map(v => quoteFilterValue(v)).join(',') + ']'
}

export function addConfigBlacklistFilter (filter: string[]) {
  if (!CONFIG.API.BLACKLIST.ENABLED) return
  if (!Array.isArray(CONFIG.API.BLACKLIST.HOSTS) || CONFIG.API.BLACKLIST.HOSTS.length === 0) return

  filter.push(`host NOT IN ${buildInValuesArray(CONFIG.API.BLACKLIST.HOSTS)}`)
}
