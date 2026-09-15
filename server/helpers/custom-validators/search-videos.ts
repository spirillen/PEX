import { isArray } from './misc'
import validator from 'validator'

const MAX_FILTER_ARRAY_LENGTH = 100

function isNumberArray (value: any) {
  return isArray(value) && value.length <= MAX_FILTER_ARRAY_LENGTH && value.every(v => validator.isInt('' + v))
}

function isStringArray (value: any) {
  return isArray(value) && value.length <= MAX_FILTER_ARRAY_LENGTH && value.every(v => typeof v === 'string')
}

function isNSFWQueryValid (value: any) {
  return value === 'true' || value === 'false' || value === 'both'
}

// ---------------------------------------------------------------------------

export {
  isNumberArray,
  isStringArray,
  isNSFWQueryValid
}
