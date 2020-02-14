import { SORTABLE_COLUMNS } from '../../initializers/constants'
import { checkSort, createSortableColumns } from './utils'

const SORTABLE_VIDEOS_SEARCH_COLUMNS = createSortableColumns(SORTABLE_COLUMNS.VIDEOS_SEARCH)

const videosSearchSortValidator = checkSort(SORTABLE_VIDEOS_SEARCH_COLUMNS)

// ---------------------------------------------------------------------------

export {
  videosSearchSortValidator
}
