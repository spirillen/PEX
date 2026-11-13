import { waitMs } from '../../helpers/core-utils'
import { logger } from '../../helpers/logger'
import { client } from '../../helpers/meilisearch'
import { BROKEN_HOSTS, CONFIG } from '../../initializers/constants'
import { buildEqualQuery } from '../meilisearch/meilisearch-queries'
import { buildDBVideoPrimaryKey } from '../meilisearch/meilisearch-videos'
import { BrokenHosts } from './broken-hosts'
import { checkHostHealth, checkVideoHealth, VideoCheckResult } from './host-health-check'

const lastCheckedAt = new Map<string, number>()
const runningChecks = new Set<string>()

// Someone reported that a host doesn't work correctly:
//  * If the instance API fails twice, the host is excluded from search results until it works again
//  * Otherwise, if the reported video is indexed and fails twice, only this video is removed from the index
export async function handleBrokenHostReport (options: { host: string, videoUUID?: string }) {
  const { host, videoUUID } = options

  if (BrokenHosts.Instance.has(host)) return
  if (runningChecks.has(host)) return

  if (runningChecks.size >= BROKEN_HOSTS.MAX_CONCURRENT_CHECKS) {
    logger.debug('Ignoring report of %s: too many health checks are running.', host)
    return
  }

  const now = Date.now()
  if (now - (lastCheckedAt.get(host) || 0) < BROKEN_HOSTS.CHECK_COOLDOWN_MS) {
    logger.debug('Ignoring report of %s: the host was checked recently.', host)
    return
  }

  cleanupLastCheckedAt(now)

  lastCheckedAt.set(host, now)
  runningChecks.add(host)

  try {
    logger.info('Checking %s after a broken host report (video %s).', host, videoUUID)

    const hostIsBroken = await checkReportedHost(host)
    if (hostIsBroken) return

    if (videoUUID) await checkReportedVideo(host, videoUUID)
  } finally {
    runningChecks.delete(host)
  }
}

// ---------------------------------------------------------------------------

async function checkReportedHost (host: string) {
  let result = await checkHostHealth(host)
  if (result.healthy === true) {
    logger.info('Reported host %s is healthy.', host)
    return false
  }

  logger.info({ reason: result.reason }, 'Health check of reported host %s failed, checking it again later.', host)

  await waitMs(BROKEN_HOSTS.CONFIRMATION_DELAY_MS)

  result = await checkHostHealth(host)
  if (result.healthy === true) {
    logger.info('Reported host %s is healthy on second check.', host)
    return false
  }

  const checkedAt = Date.now()

  BrokenHosts.Instance.save({
    host,
    reason: result.reason,
    brokenSince: checkedAt,
    lastCheckedAt: checkedAt,
    nextCheckAt: checkedAt + BROKEN_HOSTS.RECHECK_BASE_MS,
    failedChecks: 1
  })

  logger.warn({ reason: result.reason }, 'Reported host %s is broken, excluding it from search results until it works again.', host)

  return true
}

async function checkReportedVideo (host: string, videoUUID: string) {
  // The reporter chooses the video: only check videos we index for this host (local and public when indexed)
  if (!await isVideoIndexed(host, videoUUID)) {
    logger.debug('Ignoring reported video %s of %s: it is not indexed.', videoUUID, host)
    return
  }

  let result = await checkVideoHealth(host, videoUUID)

  if (result.status === 'broken') {
    logger.info({ reason: result.reason }, 'Reported video %s of %s is broken, checking it again later.', videoUUID, host)

    await waitMs(BROKEN_HOSTS.CONFIRMATION_DELAY_MS)

    result = await checkVideoHealth(host, videoUUID)
  }

  await handleVideoCheckResult(host, videoUUID, result)
}

async function handleVideoCheckResult (host: string, videoUUID: string, result: VideoCheckResult) {
  switch (result.status) {
    case 'playable':
      logger.info('Reported video %s of %s is playable.', videoUUID, host)
      return

    case 'not-local':
      logger.info('Reported video %s of %s is not a local video, ignoring it.', videoUUID, host)
      return

    case 'not-found':
    case 'not-public':
      logger.info('Reported video %s of %s is not available anymore (%s), removing it from the index.', videoUUID, host, result.status)
      return removeVideoFromIndex(host, videoUUID)

    case 'broken':
      // The next indexation of the host adds the video back to the index, and someone can report it again if it's still broken
      logger.warn({ reason: result.reason }, 'Reported video %s of %s is broken, removing it from the index.', videoUUID, host)
      return removeVideoFromIndex(host, videoUUID)
  }
}

async function isVideoIndexed (host: string, videoUUID: string) {
  const result = await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).getDocuments({
    fields: [ 'primaryKey' ],
    filter: [ buildEqualQuery('uuid', videoUUID), buildEqualQuery('host', host) ],
    limit: 1
  })

  return result.results.length !== 0
}

async function removeVideoFromIndex (host: string, videoUUID: string) {
  await client.index(CONFIG.MEILISEARCH.INDEXES.VIDEOS).deleteDocument(buildDBVideoPrimaryKey({ uuid: videoUUID, host }))
}

function cleanupLastCheckedAt (now: number) {
  for (const [ host, checkedAt ] of lastCheckedAt) {
    if (now - checkedAt >= BROKEN_HOSTS.CHECK_COOLDOWN_MS) lastCheckedAt.delete(host)
  }
}
