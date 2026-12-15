import { QueueObject, queue } from 'async'
import { createHash } from 'crypto'
import { EnqueuedTask } from 'meilisearch'
import { inspect } from 'util'
import { logger } from '../../../helpers/logger'
import { client } from '../../../helpers/meilisearch'
import {
  CONFIG,
  INDEXER_HOST_DOCUMENTS_PAGE_SIZE,
  INDEXER_QUEUE_CONCURRENCY,
  INDEXER_UPDATE_DOCUMENTS_CHUNK_SIZE,
  INDEXER_WAIT_TASK_TIMEOUT_MS
} from '../../../initializers/constants'
import { IndexableDoc } from '../../../types/indexable-doc.model'
import { buildEqualQuery, buildInValuesArray } from '../../meilisearch/meilisearch-queries'
import { buildNumberSynonyms } from '../../meilisearch/number-synonyms'

// Content hashes of documents already indexed, by primary key
export type ContentHashes = Map<string, string | undefined>

export type BulkIndexOptions = {
  // Compute a content hash of the documents and skip those that did not change since their last indexation
  previousContentHashes?: ContentHashes
}

// identifier could be an uuid, an handle or a url for example
export type QueueParam<O extends BulkIndexOptions = BulkIndexOptions> = { host: string, identifier: string, options?: O }

export abstract class AbstractIndexer<
  T extends IndexableDoc,
  DB extends { primaryKey: string, contentHash?: string },
  O extends BulkIndexOptions = BulkIndexOptions
> {
  protected readonly indexQueue: QueueObject<QueueParam<O>>

  protected readonly primaryKey = 'primaryKey'
  // Attribute identifying a document within its host, used to remove documents that no longer exist on a host
  protected abstract readonly hostIdentifierAttribute: keyof DB & string
  protected abstract readonly filterableAttributes: string[]
  protected abstract readonly sortableAttributes: string[]
  protected abstract readonly searchableAttributes: string[]

  protected readonly rankingRules: string[] = []

  private documentsToBulkIndex: DB[] = []
  private bulkIndexationTimer: ReturnType<typeof setTimeout> | undefined
  private bulkIndexationSending: Promise<void> = Promise.resolve()
  // Write tasks enqueued in Meilisearch that have not been awaited yet
  private readonly pendingTaskUids = new Set<number>()

  abstract indexSpecificElement (host: string, identifier: string, options?: O): Promise<void>

  constructor (
    protected readonly indexName: string,
    protected readonly formatterFn: (o: T) => DB | undefined
  ) {
    // oxlint-disable-next-line typescript/strict-void-return
    this.indexQueue = queue<QueueParam<O>>(async (task, cb) => {
      try {
        await this.indexSpecificElement(task.host, task.identifier, task.options)

        return cb()
      } catch (err) {
        logger.error(
          { err },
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
        `Primary key of "${this.indexName}" index is "${existingIndex.primaryKey}" instead of "${this.primaryKey}". ` +
          'Deleting the index so it can be recreated and reindexed.'
      )

      await this.waitForEnqueuedTask(client.deleteIndex(this.indexName))
      existingIndex = undefined
    }

    if (!existingIndex) {
      await this.waitForEnqueuedTask(client.createIndex(this.indexName, { primaryKey: this.primaryKey }))
    } else if (!CONFIG.MEILISEARCH.FORCE_SETTINGS_UPDATE_AT_STARTUP) {
      logger.info(this.indexName + ' already exists, skipping configuration')
      return
    }

    logger.info(`Creating/updating "${this.indexName}" index settings`)

    await client.index(this.indexName).updateSearchableAttributes(this.searchableAttributes)
    await client.index(this.indexName).updateFilterableAttributes(this.filterableAttributes)
    await client.index(this.indexName).updateSortableAttributes(this.sortableAttributes)
    await client.index(this.indexName).updateSynonyms(buildNumberSynonyms())
    await client.index(this.indexName).updateFaceting({ maxValuesPerFacet: 10_000 })
    await client.index(this.indexName).updatePagination({ maxTotalHits: 10_000 })

    if (this.rankingRules) {
      await client.index(this.indexName).updateRankingRules(this.rankingRules)
    }
  }

  // ---------------------------------------------------------------------------

  // Documents of a host currently in the index, limited to the requested fields
  // A nested field ("channel.id") only returns this nested attribute of the object, the other ones are undefined
  async listDocumentsOfHost<K extends keyof DB & string> (host: string, fields: (K | `${K}.${string}`)[]) {
    const documents: Pick<DB, K>[] = []
    let offset = 0

    while (true) {
      const { results } = await client.index(this.indexName).getDocuments<Pick<DB, K>>({
        filter: buildEqualQuery('host', host),
        fields: fields as Extract<K, string>[],
        offset,
        limit: INDEXER_HOST_DOCUMENTS_PAGE_SIZE
      })

      for (const document of results) {
        documents.push(document)
      }

      if (results.length < INDEXER_HOST_DOCUMENTS_PAGE_SIZE) break

      offset += results.length
    }

    return documents
  }

  // Remove documents of a host that no longer exist on this host
  async removeNotExisting (documentsOfHost: (Pick<DB, 'primaryKey'> & Partial<DB>)[], existingIdentifiers: Set<string>) {
    const primaryKeys = documentsOfHost
      .filter(d => !existingIdentifiers.has(d[this.hostIdentifierAttribute] as string))
      .map(d => d.primaryKey)

    if (primaryKeys.length === 0) return

    logger.info('Removing %d non-existing documents from %s.', primaryKeys.length, this.indexName)

    this.trackTask(await client.index(this.indexName).deleteDocuments(primaryKeys))
  }

  removeFromHosts (existingHosts: string[]) {
    return client.index(this.indexName).deleteDocuments({
      filter: 'host NOT IN ' + buildInValuesArray(Array.from(existingHosts))
    })
  }

  // ---------------------------------------------------------------------------

  scheduleParallelIndexation (host: string, identifier: string, options?: O) {
    this.indexQueue.push({ identifier, host, options })
      .catch(err => logger.error({ err }, 'Cannot schedule indexation of %s for %s', identifier, host))
  }

  // Send pending documents, then wait until Meilisearch has processed every write task enqueued so far
  // Throw if one of these tasks failed
  async waitForPendingTasks () {
    await this.sendBulkIndexation()

    const taskUids = Array.from(this.pendingTaskUids).sort((a, b) => a - b)
    if (taskUids.length === 0) return

    const failedTasks: string[] = []

    const iterator = client.tasks.waitForTasksIter(taskUids, { timeout: INDEXER_WAIT_TASK_TIMEOUT_MS, interval: 1000 })

    for await (const task of iterator) {
      // Keep tasks we could not wait for (timeout): the next call will wait for them
      this.pendingTaskUids.delete(task.uid)

      if (task.status !== 'succeeded') {
        failedTasks.push(`${task.uid} (${task.type}, ${task.status}): ${task.error?.message}`)
      }
    }

    if (failedTasks.length !== 0) {
      throw new Error(`Meilisearch tasks on index ${this.indexName} did not succeed: ${failedTasks.join(', ')}`)
    }
  }

  // Format elements and add them to the bulk indexation
  // Unchanged documents are skipped when previousContentHashes is provided
  addElementsToBulkIndex (elements: T[], options: BulkIndexOptions = {}) {
    const { previousContentHashes } = options

    const toIndex: DB[] = []

    for (const element of elements) {
      const document = this.formatterFn(element)
      if (!document) continue

      if (!previousContentHashes) {
        toIndex.push(document)
        continue
      }

      const contentHash = buildContentHash(document)
      if (previousContentHashes.get(document.primaryKey) === contentHash) continue

      toIndex.push({ ...document, contentHash })
    }

    this.addDocumentsToBulkIndex(toIndex)
  }

  private addDocumentsToBulkIndex (documents: DB[]) {
    if (documents.length === 0) return

    for (const document of documents) {
      this.documentsToBulkIndex.push(document)
    }

    this.scheduleBulkIndexationProcess()
  }

  // Documents are merged with the existing ones
  // Only send partial documents for documents that exist in the index, otherwise Meilisearch creates incomplete documents
  // Sent in chunks, one after the other so Meilisearch processes them in order
  // A failing chunk doesn't prevent sending the next ones, but the function throws at the end
  async updateDocuments (documents: Partial<DB>[]) {
    const errors: string[] = []

    for (let i = 0; i < documents.length; i += INDEXER_UPDATE_DOCUMENTS_CHUNK_SIZE) {
      const chunk = documents.slice(i, i + INDEXER_UPDATE_DOCUMENTS_CHUNK_SIZE)

      try {
        const task = await client.index(this.indexName).updateDocuments(chunk, { primaryKey: this.primaryKey })
        this.trackTask(task)

        logger.debug(task, `Enqueued update of ${chunk.length} documents in ${this.indexName}`)
      } catch (err) {
        errors.push(err instanceof Error ? err.message : inspect(err))
      }
    }

    if (errors.length !== 0) {
      throw new Error(`Cannot enqueue ${errors.length} chunks of document updates in ${this.indexName}: ${errors.join(', ')}`)
    }
  }

  private scheduleBulkIndexationProcess () {
    if (this.bulkIndexationTimer) return

    this.bulkIndexationTimer = setTimeout(() => {
      void this.sendBulkIndexation()
    }, CONFIG.INDEXER.BULK_INDEXATION_INTERVAL_MS)
  }

  // Never rejects
  private sendBulkIndexation () {
    clearTimeout(this.bulkIndexationTimer)
    this.bulkIndexationTimer = undefined

    const documents = this.documentsToBulkIndex
    this.documentsToBulkIndex = []

    if (documents.length === 0) return this.bulkIndexationSending

    // Send bulk indexations one after the other, so Meilisearch indexes documents in the order they were added
    this.bulkIndexationSending = this.bulkIndexationSending.then(async () => {
      try {
        logger.info(`Bulk indexing ${documents.length} documents in ${this.indexName}`)

        await this.updateDocuments(documents)
      } catch (err) {
        // Don't log documents: there can be hundreds of thousands of them
        logger.error({ err }, 'Cannot schedule bulk indexation of %d documents in %s', documents.length, this.indexName)
      }
    })

    return this.bulkIndexationSending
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

  private trackTask (task: EnqueuedTask) {
    this.pendingTaskUids.add(task.taskUid)
  }
}

// ---------------------------------------------------------------------------

export function buildContentHashes (documents: { primaryKey: string, contentHash?: string }[]): ContentHashes {
  return new Map(documents.map(d => [ d.primaryKey, d.contentHash ]))
}

// Hash of the formatted document, so we don't send documents that did not change to Meilisearch
// It also changes when the formatting code changes, so documents are reindexed when needed
function buildContentHash (document: object) {
  return createHash('md5').update(JSON.stringify(document)).digest('hex')
}
