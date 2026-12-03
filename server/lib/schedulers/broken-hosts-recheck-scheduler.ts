import Bluebird from 'bluebird'
import { logger } from '../../helpers/logger'
import { BROKEN_HOSTS, SCHEDULER_INTERVALS_MS } from '../../initializers/constants'
import { BrokenHosts } from '../broken-hosts/broken-hosts'
import { checkHostHealth } from '../broken-hosts/host-health-check'
import { AbstractScheduler } from './abstract-scheduler'
import { IndexationScheduler } from './indexation-scheduler'

// Check broken hosts again, and include them back in search results when they work correctly
export class BrokenHostsRecheckScheduler extends AbstractScheduler {
  private static instance: BrokenHostsRecheckScheduler

  protected schedulerIntervalMs = SCHEDULER_INTERVALS_MS.brokenHostsRecheck

  private constructor () {
    super()
  }

  protected async internalExecute () {
    const indexedHosts = new Set(IndexationScheduler.Instance.getIndexedHosts())

    if (indexedHosts.size !== 0) {
      for (const host of BrokenHosts.Instance.getHosts()) {
        if (indexedHosts.has(host)) continue

        logger.info('Removing %s from broken hosts because it is not indexed anymore.', host)
        BrokenHosts.Instance.remove(host)
      }
    }

    const now = Date.now()
    const toCheck = BrokenHosts.Instance.list().filter(e => e.nextCheckAt <= now)

    await Bluebird.map(toCheck, async entry => {
      const result = await checkHostHealth(entry.host)
      const checkedAt = Date.now()

      if (result.healthy === true) {
        logger.info('Broken host %s works again, including it back in search results.', entry.host)
        BrokenHosts.Instance.remove(entry.host)
        return
      }

      // Hosts are saved with 1 failed check (followed by a quick first recheck), so the backoff starts at RECHECK_BASE_MS
      const failedChecks = entry.failedChecks + 1
      const delay = Math.min(BROKEN_HOSTS.RECHECK_BASE_MS * 2 ** (failedChecks - 2), BROKEN_HOSTS.RECHECK_MAX_MS)

      logger.info({ reason: result.reason }, 'Broken host %s still does not work (%d failed checks).', entry.host, failedChecks)

      BrokenHosts.Instance.save({
        ...entry,
        reason: result.reason,
        failedChecks,
        lastCheckedAt: checkedAt,
        nextCheckAt: checkedAt + delay
      })
    }, { concurrency: BROKEN_HOSTS.MAX_CONCURRENT_CHECKS })
  }

  static get Instance () {
    return this.instance || (this.instance = new this())
  }
}
