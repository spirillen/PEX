import Pino from 'pino'
import { CONFIG } from '../initializers/constants'

const pino = Pino({
  level: CONFIG.LOG.LEVEL,
  timestamp: Pino.stdTimeFunctions.isoTime
})

// ---------------------------------------------------------------------------

export {
  pino as logger
}
