import { Client } from '@elastic/elasticsearch'
import { CONFIG } from '../initializers/constants'

const elasticSearch = new Client({ node: 'http://' + CONFIG.ELASTIC_SEARCH.HOSTNAME + ':' + CONFIG.ELASTIC_SEARCH.PORT })

export {
  elasticSearch
}
