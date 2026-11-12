import Pino from 'pino'
import { CONFIG } from '../initializers/constants'

const pino = Pino({
  transport: {
    target: 'pino-pretty',
    options: {
      singleLine: true
    }
  },
  level: CONFIG.LOG.LEVEL
})

// ---------------------------------------------------------------------------

export {
  pino as logger
}
