import { SORTABLE_COLUMNS } from '../../initializers/constants'
import { checkSort, createSortableColumns } from './utils'

export const videosSearchSortValidator = checkSort(createSortableColumns(SORTABLE_COLUMNS.VIDEOS_SEARCH))
export const channelsSearchSortValidator = checkSort(createSortableColumns(SORTABLE_COLUMNS.CHANNELS_SEARCH))
export const playlistsSearchSortValidator = checkSort(createSortableColumns(SORTABLE_COLUMNS.PLAYLISTS_SEARCH))
