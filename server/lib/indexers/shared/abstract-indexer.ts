import { QueueObject, queue } from 'async'
import { EnqueuedTask } from 'meilisearch'
import { inspect } from 'util'
import { logger } from '../../../helpers/logger'
import { client } from '../../../helpers/meilisearch'
import { CONFIG, INDEXER_QUEUE_CONCURRENCY } from '../../../initializers/constants'
import { IndexableDoc } from '../../../types/indexable-doc.model'
import { buildEqualQuery, buildInValuesArray } from '../../meilisearch/meilisearch-queries'

// identifier could be an uuid, an handle or a url for example
export type QueueParam = { host: string, identifier: string }

export abstract class AbstractIndexer<T extends IndexableDoc, DB extends Record<string, any>> {
  protected readonly indexQueue: QueueObject<QueueParam>

  protected abstract readonly primaryKey: keyof DB
  // Filterable attribute identifying a document within its host, used to remove documents that no longer exist on a host
  // Prefer it to the primary key (that includes a host hash) to keep removal filters small
  protected abstract readonly hostIdentifierAttribute: keyof DB & string
  protected abstract readonly filterableAttributes: string[]
  protected abstract readonly sortableAttributes: string[]
  protected abstract readonly searchableAttributes: string[]

  protected readonly rankingRules: string[] = []

  private elementsToBulkIndex: T[] = []
  private bulkIndexationTimer: any
  private bulkProcessEnqueuedTask: EnqueuedTask | undefined

  abstract indexSpecificElement (host: string, uuid: string): Promise<void>

  constructor (
    protected readonly indexName: string,
    protected readonly formatterFn: (o: T) => DB | undefined
  ) {
    // oxlint-disable-next-line typescript/strict-void-return
    this.indexQueue = queue<QueueParam>(async (task, cb) => {
      try {
        await this.indexSpecificElement(task.host, task.identifier)

        return cb()
      } catch (err) {
        logger.error(
          { err: inspect(err) },
          'Error in index specific element %s of %s in index %s.',
          task.identifier,
          task.host,
          this.indexName
        )
        cb()
      }
    }, INDEXER_QUEUE_CONCURRENCY)
  }

  async initIndex () {
    const { results } = await client.getIndexes({ limit: 1000 })
    let existingIndex = results.find(r => r.uid === this.indexName)

    // The primary key of an existing index cannot be changed: recreate the index, it will be filled by the next indexation
    if (existingIndex?.primaryKey && existingIndex.primaryKey !== this.primaryKey) {
      logger.warn(
        `Primary key of "${this.indexName}" index is "${existingIndex.primaryKey}" instead of "${this.primaryKey.toString()}". ` +
          'Deleting the index so it can be recreated and reindexed.'
      )

      await this.waitForEnqueuedTask(client.deleteIndex(this.indexName))
      existingIndex = undefined
    }

    if (!existingIndex) {
      await this.waitForEnqueuedTask(client.createIndex(this.indexName, { primaryKey: this.primaryKey.toString() }))
    } else if (!CONFIG.MEILISEARCH.FORCE_SETTINGS_UPDATE_AT_STARTUP) {
      logger.info(this.indexName + ' already exists, skipping configuration')
      return
    }

    logger.info(`Creating/updating "${this.indexName}" index settings`)

    await client.index(this.indexName).updateSearchableAttributes(this.searchableAttributes)
    await client.index(this.indexName).updateFilterableAttributes(this.filterableAttributes)
    await client.index(this.indexName).updateSortableAttributes(this.sortableAttributes)
    await client.index(this.indexName).updateFaceting({ maxValuesPerFacet: 10_000 })
    await client.index(this.indexName).updatePagination({ maxTotalHits: 10_000 })

    if (this.rankingRules) {
      await client.index(this.indexName).updateRankingRules(this.rankingRules)
    }
  }

  // ---------------------------------------------------------------------------

  removeNotExisting (host: string, existingIdentifiers: Set<string>) {
    return client.index(this.indexName).deleteDocuments({
      filter: `${this.hostIdentifierAttribute} NOT IN ${buildInValuesArray(Array.from(existingIdentifiers))} AND ${
        buildEqualQuery('host', host)
      }`
    })
  }

  removeFromHosts (existingHosts: string[]) {
    return client.index(this.indexName).deleteDocuments({
      filter: 'host NOT IN ' + buildInValuesArray(Array.from(existingHosts))
    })
  }

  // ---------------------------------------------------------------------------

  scheduleParallelIndexation (host: string, identifier: string) {
    this.indexQueue.push({ identifier, host })
      .catch(err => logger.error({ err: inspect(err) }, 'Cannot schedule indexation of %s for %s', identifier, host))
  }

  async waitForBulkIndexation () {
    if (!this.bulkProcessEnqueuedTask) return

    await this.waitForTask(this.bulkProcessEnqueuedTask.taskUid, 1000)

    this.bulkProcessEnqueuedTask = undefined
  }

  addElementsToBulkIndex (elements: T[]) {
    this.elementsToBulkIndex = this.elementsToBulkIndex.concat(elements)

    this.scheduleBulkIndexationProcess()
  }

  updateDocuments (documents: Partial<DB>[]) {
    return client.index(this.indexName).updateDocuments(documents, { primaryKey: this.primaryKey.toString() })
  }

  private scheduleBulkIndexationProcess () {
    if (this.bulkIndexationTimer) return

    // oxlint-disable-next-line typescript/strict-void-return
    this.bulkIndexationTimer = setTimeout(async () => {
      const elements = this.elementsToBulkIndex
      this.elementsToBulkIndex = []

      try {
        logger.info(`Bulk indexing ${elements.length} elements in ${this.indexName}`)

        this.bulkProcessEnqueuedTask = await this.indexElements(elements)
      } catch (err) {
        logger.error({ err, elements }, 'Cannot schedule bulk indexation')
      } finally {
        this.bulkIndexationTimer = undefined
      }
    }, CONFIG.INDEXER.BULK_INDEXATION_INTERVAL_MS)
  }

  private async indexElements (elements: T[]) {
    const documents = elements.map(e => this.formatterFn(e))
      .filter(e => !!e)

    const result = await this.updateDocuments(documents)
    logger.debug(result, `Indexed ${documents.length} documents in ${this.indexName}`)

    return result
  }

  // ---------------------------------------------------------------------------

  private async waitForEnqueuedTask (enqueued: ReturnType<typeof client.deleteIndex>) {
    const task = await enqueued.waitTask({ timeout: 1000 * 60 * 5 })

    if (task.status !== 'succeeded') {
      throw new Error(
        `Meilisearch task ${task.uid} (${task.type}) on index ${this.indexName} ended with status ${task.status}: ${task.error?.message}`
      )
    }
  }

  private waitForTask (taskId: number, interval?: number) {
    return client.index(this.indexName).tasks.waitForTask(taskId, { timeout: 1000 * 60 * 5, interval })
  }
}
