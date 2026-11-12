import { CONFIG } from '../../initializers/constants'
import { doRequest } from '../../helpers/requests'
import memoizee from 'memoizee'
import { logger } from '../../helpers/logger'

export async function listIndexInstancesHost (): Promise<string[]> {
  const uri = CONFIG.INSTANCES_INDEX.URL

  const qs = {
    healthy: true,
    count: 5000
  }

  const { body } = await doRequest<any>({ uri, qs, allowPrivateNetwork: true })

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

export const listFilteredInstanceHostsMemoized = memoizee(async (filterTag: string) => {
  const uri = CONFIG.INSTANCES_INDEX.URL

  const qs = {
    healthy: true,
    count: 5000,
    filterTag
  }

  const { body } = await doRequest<any>({ uri, qs, allowPrivateNetwork: true })

  const hosts = body.data.map(o => o.host as string)

  logger.info({ hosts }, 'Getting filtered instance hosts for tag ' + filterTag)

  return hosts
}, { maxAge: 60000, max: 100, promise: true }) // 1 minute, bounded so arbitrary filter tags cannot exhaust memory
