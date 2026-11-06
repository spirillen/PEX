import { Meilisearch } from 'meilisearch'
import { CONFIG } from '../initializers/constants'

const client = new Meilisearch({
  host: CONFIG.MEILISEARCH.HOST,
  apiKey: CONFIG.MEILISEARCH.API_KEY
})

export { client }
