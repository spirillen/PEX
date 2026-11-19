import { logger } from '../../helpers/logger'
import { CONFIG, SORTABLE_COLUMNS } from '../../initializers/constants'
import { DBVideo, IndexableVideo } from '../../types/video.model'
import { formatVideoForDB } from '../meilisearch/meilisearch-videos'
import { getVideo } from '../requests/peertube-instance'
import { AbstractIndexer } from './shared'

export class VideoIndexer extends AbstractIndexer<IndexableVideo, DBVideo> {
  protected readonly primaryKey = 'primaryKey'
  protected readonly hostIdentifierAttribute = 'uuid'
  protected readonly filterableAttributes = [
    'primaryKey',
    'uuid',
    'shortUUID',
    'host',
    'account.handle',
    'account.host',
    'publishedAt',
    'originallyPublishedAt',
    'nsfw',
    'nsfwFlagsArray',
    'category.id',
    'licence.id',
    'language.id',
    'captionLanguages',
    'aiUsage.id',
    'tags',
    'duration',
    'isLive'
  ]

  protected readonly sortableAttributes = SORTABLE_COLUMNS.VIDEOS_SEARCH

  // Keep the order, most important first
  protected readonly searchableAttributes = [
    'name',
    'tags',
    'account.displayName',
    'channel.displayName',
    'searchableDescription'
  ]

  protected readonly rankingRules = [
    'words',
    'typo',
    'proximity',
    'attribute',
    'sort',
    'exactness',
    'language:asc',
    'views:desc'
  ]

  constructor () {
    super(CONFIG.MEILISEARCH.INDEXES.VIDEOS, formatVideoForDB)
  }

  async indexSpecificElement (host: string, uuid: string) {
    const video = await getVideo(host, uuid)

    logger.info('Indexing specific video %s of %s.', uuid, host)

    this.addElementsToBulkIndex([ video ])
  }
}
