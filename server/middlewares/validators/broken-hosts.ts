import express from 'express'
import { body } from 'express-validator'
import { isUUIDValid } from '../../helpers/custom-validators/misc'
import { isString } from '../../helpers/custom-validators/search-videos'
import { logger } from '../../helpers/logger'
import { CONFIG } from '../../initializers/constants'
import { IndexationScheduler } from '../../lib/schedulers/indexation-scheduler'
import { areValidationErrors } from './utils'

const brokenHostReportValidator = [
  (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (CONFIG.API.BROKEN_HOSTS.ENABLED !== true) return res.status(404).end()

    return next()
  },

  // Only accept indexed hosts, so reports cannot make us request arbitrary hosts
  body('host')
    .custom(v => isString(v, 255) && IndexationScheduler.Instance.getIndexedHosts().includes(v))
    .withMessage('Should have a valid indexed host'),

  body('videoUUID')
    .optional()
    .custom(isUUIDValid).withMessage('Should have a valid videoUUID'),

  (req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.debug({ body: req.body }, 'Checking broken host report')

    if (areValidationErrors(req, res)) return

    return next()
  }
]

// ---------------------------------------------------------------------------

export {
  brokenHostReportValidator
}
