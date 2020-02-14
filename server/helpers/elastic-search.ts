import { Client } from '@elastic/elasticsearch'
import { CONFIG } from '../initializers/constants'

const elasticSearch = new Client({ node: 'http://' + CONFIG.ELASTIC_SEARCH.HOSTNAME + ':' + CONFIG.ELASTIC_SEARCH.PORT })

function buildSort (value: string) {
  let field: string
  let direction: 'asc' | 'desc'

  if (value.substring(0, 1) === '-') {
    direction = 'desc'
    field = value.substring(1)
  } else {
    direction = 'asc'
    field = value
  }

  return { direction, field }
}

export {
  elasticSearch,
  buildSort
}
