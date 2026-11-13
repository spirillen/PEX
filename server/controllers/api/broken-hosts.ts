import express from 'express'
import { inspect } from 'util'
import { logger } from '../../helpers/logger'
import { handleBrokenHostReport } from '../../lib/broken-hosts/broken-hosts-reports'
import { brokenHostReportValidator } from '../../middlewares/validators/broken-hosts'

const brokenHostsRouter = express.Router()

brokenHostsRouter.post(
  '/broken-hosts/report',
  brokenHostReportValidator,
  reportBrokenHost
)

// ---------------------------------------------------------------------------

export { brokenHostsRouter }

// ---------------------------------------------------------------------------

function reportBrokenHost (req: express.Request, res: express.Response) {
  const { host, videoUUID } = req.body as { host: string, videoUUID?: string }

  // The health check can take a while: answer immediately, without telling the result
  handleBrokenHostReport({ host, videoUUID })
    .catch(err => logger.error({ err: inspect(err) }, 'Cannot handle broken host report of %s.', host))

  return res.status(204).end()
}
