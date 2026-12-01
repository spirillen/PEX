import Pino from 'pino'
import { CONFIG } from '../initializers/constants'

const pino = Pino({
  level: CONFIG.LOG.LEVEL,
  timestamp: Pino.stdTimeFunctions.isoTime,
  formatters: {
    level: label => {
      return {
        level: label
      }
    }
  }
})

// ---------------------------------------------------------------------------

export {
  pino as logger
}
