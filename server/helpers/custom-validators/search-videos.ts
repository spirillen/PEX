import { isArray } from './misc'
import validator from 'validator'

const MAX_FILTER_ARRAY_LENGTH = 100
const MAX_FILTER_STRING_LENGTH = 1000

function isNumberArray (value: any) {
  return isArray(value) && value.length <= MAX_FILTER_ARRAY_LENGTH && value.every(v => validator.isInt('' + v))
}

function isStringArray (value: any, maxLength = MAX_FILTER_ARRAY_LENGTH) {
  return isArray(value) && value.length <= maxLength && value.every(v => typeof v === 'string' && v.length <= MAX_FILTER_STRING_LENGTH)
}

function isString (value: any, maxLength = MAX_FILTER_STRING_LENGTH) {
  return typeof value === 'string' && value.length <= maxLength
}

function isNSFWQueryValid (value: any) {
  return value === 'true' || value === 'false' || value === 'both'
}

// ---------------------------------------------------------------------------

export {
  isNumberArray,
  isStringArray,
  isString,
  isNSFWQueryValid
}
