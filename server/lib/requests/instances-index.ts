import { CONFIG } from '../../initializers/constants'
import { doRequest } from '../../helpers/requests'
import memoizee from 'memoizee'
import { logger } from '../../helpers/logger'

// The instances index is set by the admin and can return thousands of full instance objects
const INSTANCES_INDEX_MAX_BODY_BYTES = 100 * 1024 * 1024

export async function listIndexInstancesHost (): Promise<string[]> {
  const uri = CONFIG.INSTANCES_INDEX.URL

  const qs = {
    healthy: true,
    count: 5000
  }

  const { body } = await doRequest<any>({ uri, qs, allowPrivateNetwork: true, maxBodyBytes: INSTANCES_INDEX_MAX_BODY_BYTES })

  return body.data.map(o => o.host as string)
}

export async function getMajorInstanceVersion (host: string): Promise<number> {
  try {
    const { body } = await doRequest<any>({ uri: `https://${host}/api/v1/config` })

    const version = body.serverVersion

    const majorVersion = parseInt(version.split('.')[0])

    return isNaN(majorVersion)
      ? 0
      : majorVersion
  } catch (err) {
    logger.debug({ err }, 'Error fetching instance version for host ' + host)

    return 0
  }
}

// Last successful result per filter tag, used as a fallback when the instances index fails to answer
const FILTERED_INSTANCE_HOSTS_MAX_FALLBACKS = 100
const lastFilteredInstanceHosts = new Map<string, string[]>()

export const listFilteredInstanceHostsMemoized = memoizee(async (filterTag: string) => {
  const uri = CONFIG.INSTANCES_INDEX.URL

  const qs = {
    healthy: true,
    count: 5000,
    filterTag
  }

  try {
    const { body } = await doRequest<any>({ uri, qs, allowPrivateNetwork: true, maxBodyBytes: INSTANCES_INDEX_MAX_BODY_BYTES })

    const hosts = body.data.map(o => o.host as string)

    logger.info({ hosts }, 'Getting filtered instance hosts for tag ' + filterTag)

    // Delete first so the entry moves to the end of the insertion order (most recently updated)
    lastFilteredInstanceHosts.delete(filterTag)
    lastFilteredInstanceHosts.set(filterTag, hosts)

    if (lastFilteredInstanceHosts.size > FILTERED_INSTANCE_HOSTS_MAX_FALLBACKS) {
      const oldestTag = lastFilteredInstanceHosts.keys().next().value!
      lastFilteredInstanceHosts.delete(oldestTag)
    }

    return hosts
  } catch (err) {
    const lastHosts = lastFilteredInstanceHosts.get(filterTag)
    if (!lastHosts) throw err

    logger.warn({ err }, 'Cannot get filtered instance hosts for tag ' + filterTag + ', using last known result')

    return lastHosts
  }
}, { maxAge: 60000, max: 100, promise: true }) // 1 minute, bounded so arbitrary filter tags cannot exhaust memory
