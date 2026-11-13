import { isArray } from './misc'
import validator from 'validator'

const MAX_FILTER_ARRAY_LENGTH = 100
const MAX_FILTER_STRING_LENGTH = 1000

function isNumberArray (value: any) {
  return isArray(value) && value.length <= MAX_FILTER_ARRAY_LENGTH && value.every(v => validator.isInt('' + v))
}

// Single argument so it can be passed directly to express-validator .custom() (that calls it with (value, meta))
function isStringArray (value: any) {
  return isStringArrayOfMax(MAX_FILTER_ARRAY_LENGTH)(value)
}

function isStringArrayOfMax (maxLength: number) {
  return (value: any) => {
    return isArray(value) && value.length <= maxLength && value.every(v => typeof v === 'string' && v.length <= MAX_FILTER_STRING_LENGTH)
  }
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
  isStringArrayOfMax,
  isString,
  isNSFWQueryValid
}
