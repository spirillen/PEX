import * as express from 'express'
import { paginationValidator } from '../../middlewares/validators/pagination'
import { setDefaultPagination } from '../../middlewares/pagination'
import { asyncMiddleware } from '../../middlewares/async'
import { channelsSearchSortValidator } from '../../middlewares/validators/sort'
import { videoChannelsSearchValidator } from '../../middlewares/validators/search'
import { setDefaultSearchSort } from '../../middlewares/sort'
import { formatChannelForAPI, queryChannels } from '../../lib/elastic-search-channels'

const searchChannelsRouter = express.Router()

searchChannelsRouter.get('/search/video-channels',
  paginationValidator,
  setDefaultPagination,
  channelsSearchSortValidator,
  setDefaultSearchSort,
  videoChannelsSearchValidator,
  asyncMiddleware(searchChannels)
)

// ---------------------------------------------------------------------------

export { searchChannelsRouter }

// ---------------------------------------------------------------------------

async function searchChannels (req: express.Request, res: express.Response) {
  const resultList = await queryChannels(req.query)

  return res.json({
    total: resultList.total,
    data: resultList.data.map(v => formatChannelForAPI(v, req.query.fromHost))
  })
}
