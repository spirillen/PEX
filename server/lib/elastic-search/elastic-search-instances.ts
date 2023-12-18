import { AggregationsStringTermsAggregate } from '@elastic/elasticsearch/lib/api/types'
import { elasticSearch } from '../../helpers/elastic-search'
import { CONFIG } from '../../initializers/constants'
import { getMajorInstanceVersion, listIndexInstancesHost } from '../requests/instances-index'
import { extractBucketsFromAggregation } from './elastic-search-queries'
import { logger } from '../../helpers/logger'

async function buildInstanceHosts () {
  let indexHosts = await listIndexInstancesHost()

  if (CONFIG.INSTANCES_INDEX.WHITELIST.ENABLED) {
    const whitelistHosts = Array.isArray(CONFIG.INSTANCES_INDEX.WHITELIST.HOSTS)
      ? CONFIG.INSTANCES_INDEX.WHITELIST.HOSTS
      : []

    indexHosts = indexHosts.filter(h => whitelistHosts.includes(h))
  }

  for (const indexHost of indexHosts) {
    const instanceVersion = await getMajorInstanceVersion(indexHost)

    if (instanceVersion < 4) {
      logger.info(`Do not index ${indexHost} because the major version is too low (v${instanceVersion} < v4)`)

      indexHosts = indexHosts.filter(h => h !== indexHost)
    }
  }

  const dbHosts = await listDBInstances()
  const removedHosts = getRemovedHosts(dbHosts, indexHosts)

  return { indexHosts, removedHosts }
}

export {
  buildInstanceHosts
}

// ##################################################

async function listDBInstances () {
  const setResult = new Set<string>()
  const indexes = [
    CONFIG.ELASTIC_SEARCH.INDEXES.VIDEOS,
    CONFIG.ELASTIC_SEARCH.INDEXES.CHANNELS
  ]

  for (const index of indexes) {
    const res = await elasticSearch.search<unknown, Record<'hosts', AggregationsStringTermsAggregate>>({
      index,
      body: {
        size: 0,
        aggs: {
          hosts: {
            terms: {
              size: 5000,
              field: 'host'
            }
          }
        }
      }
    })

    for (const b of extractBucketsFromAggregation<string>(res.aggregations.hosts.buckets)) {
      setResult.add(b.key)
    }
  }

  return Array.from(setResult)
}

function getRemovedHosts (dbHosts: string[], indexHosts: string[]) {
  return dbHosts.filter(dbHost => indexHosts.includes(dbHost) === false)
}
