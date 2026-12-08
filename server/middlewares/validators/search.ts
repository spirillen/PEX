import express from 'express'
import { check } from 'express-validator'
import { isDateValid, toArray, toIntArray, toIntOrNull } from '../../helpers/custom-validators/misc'
import {
  isAIUsageArrayValid,
  isNSFWQueryValid,
  isNumberArray,
  isString,
  isStringArray,
  isStringArrayOfMax
} from '../../helpers/custom-validators/search-videos'
import { PAGINATION_COUNT } from '../../initializers/constants'
import { logger } from '../../helpers/logger'
import { areValidationErrors } from './utils'

const isIdentifierArray = isStringArrayOfMax(PAGINATION_COUNT.MAX)
// Each boosted language is repeated in the filters of the multiple boosted search queries
const isBoostLanguagesArray = isStringArrayOfMax(20)

const commonFiltersValidators = [
  check('search')
    .optional()
    .custom(v => isString(v) && v.length !== 0).withMessage('Should have a valid search'),

  check('host')
    .optional()
    .custom(v => isString(v, 255) && v.length !== 0).withMessage('Should have a valid host'),

  check('fromHost')
    .optional()
    .custom(v => isString(v, 255)).withMessage('Should have a valid fromHost'),

  check('hosts')
    .optional()
    .customSanitizer(toArray)
    .custom(isStringArray).withMessage('Should have a valid hosts array'),

  check('blockedAccounts')
    .optional()
    .customSanitizer(toArray)
    .custom(isStringArray).withMessage('Should have a valid blockedAccounts array'),

  check('blockedHosts')
    .optional()
    .customSanitizer(toArray)
    .custom(isStringArray).withMessage('Should have a valid hosts array'),

  check('filterTag')
    .optional()
    .custom(v => isString(v, 100)).withMessage('Should have a valid filterTag'),

  check('filterTagAdditionalHosts')
    .optional()
    .customSanitizer(toArray)
    .custom(isStringArray).withMessage('Should have a valid filterTagAdditionalHosts array'),

  (req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.debug({ query: req.query, body: req.body }, 'Checking commons filters query')

    if (areValidationErrors(req, res)) return

    return next()
  }
]

const commonVideosFiltersValidator = [
  check('categoryOneOf')
    .optional()
    .customSanitizer(toArray)
    .custom(isNumberArray).withMessage('Should have a valid one of category array'),
  check('licenceOneOf')
    .optional()
    .customSanitizer(toArray)
    .custom(isNumberArray).withMessage('Should have a valid one of licence array'),
  check('languageOneOf')
    .optional()
    .customSanitizer(toArray)
    .custom(isStringArray).withMessage('Should have a valid one of language array'),
  check('aiUsageOneOf')
    .optional()
    .customSanitizer(toIntArray)
    .custom(isAIUsageArrayValid).withMessage('Should have a valid one of AI usage array'),
  check('tagsOneOf')
    .optional()
    .customSanitizer(toArray)
    .custom(isStringArray).withMessage('Should have a valid one of tags array'),
  check('tagsAllOf')
    .optional()
    .customSanitizer(toArray)
    .custom(isStringArray).withMessage('Should have a valid all of tags array'),
  check('nsfw')
    .optional()
    .custom(isNSFWQueryValid).withMessage('Should have a valid NSFW attribute'),
  check('isLive')
    .optional()
    .toBoolean(),
  check('nsfwFlagsIncluded')
    .optional()
    .customSanitizer(toIntOrNull),
  check('nsfwFlagsExcluded')
    .optional()
    .customSanitizer(toIntOrNull),

  (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (areValidationErrors(req, res)) return

    return next()
  }
]

const videosSearchValidator = [
  check('startDate').optional().custom(isDateValid).withMessage('Should have a valid start date'),
  check('endDate').optional().custom(isDateValid).withMessage('Should have a valid end date'),

  check('originallyPublishedStartDate').optional().custom(isDateValid).withMessage('Should have a valid published start date'),
  check('originallyPublishedEndDate').optional().custom(isDateValid).withMessage('Should have a valid published end date'),

  check('durationMin').optional().isInt().withMessage('Should have a valid min duration'),
  check('durationMax').optional().isInt().withMessage('Should have a valid max duration'),

  check('boostLanguages')
    .optional()
    .customSanitizer(toArray)
    .custom(isBoostLanguagesArray).withMessage('Should have a valid boostLanguages array (max 20 languages)'),

  check('uuids')
    .optional()
    .customSanitizer(toArray)
    .custom(isIdentifierArray).withMessage('Should have a valid uuids array'),

  (req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.debug({ query: req.query, body: req.body }, 'Checking videos search query')

    if (areValidationErrors(req, res)) return

    return next()
  }
]

const videoChannelsSearchValidator = [
  check('handles')
    .optional()
    .customSanitizer(toArray)
    .custom(isIdentifierArray).withMessage('Should have a valid handles array'),

  check('nsfw')
    .optional()
    .custom(isNSFWQueryValid).withMessage('Should have a valid NSFW attribute'),
  check('nsfwFlagsIncluded')
    .optional()
    .customSanitizer(toIntOrNull),

  (req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.debug({ query: req.query, body: req.body }, 'Checking video channels search query')

    if (areValidationErrors(req, res)) return

    return next()
  }
]

const videoPlaylistsSearchValidator = [
  check('uuids')
    .optional()
    .customSanitizer(toArray)
    .custom(isIdentifierArray).withMessage('Should have a valid uuids array'),

  (req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.debug({ query: req.query, body: req.body }, 'Checking video playlists search query')

    if (areValidationErrors(req, res)) return

    return next()
  }
]

// ---------------------------------------------------------------------------

export {
  commonFiltersValidators,
  commonVideosFiltersValidator,
  videoChannelsSearchValidator,
  videoPlaylistsSearchValidator,
  videosSearchValidator
}
