import Bluebird from 'bluebird'
import { inspect } from 'util'
import { logger } from '../../helpers/logger'
import { CONFIG, INDEXER_COUNT, INDEXER_LIMIT, SCHEDULER_INTERVALS_MS } from '../../initializers/constants'
import { IndexablePlaylist } from '../../types/playlist.model'
import { DBVideo, IndexableVideo } from '../../types/video.model'
import { ChannelIndexer } from '../indexers/channel-indexer'
import { PlaylistIndexer } from '../indexers/playlist-indexer'
import { VideoIndexer } from '../indexers/video-indexer'
import { buildDBChannelPrimaryKey } from '../meilisearch/meilisearch-channels'
import { buildInstanceHosts } from '../meilisearch/meilisearch-instances'
import { buildDBPlaylistPrimaryKey } from '../meilisearch/meilisearch-playlists'
import { batchUpdateNSFW, buildDBVideoPrimaryKey, getVideosUpdatedAt, listVideosOfHost } from '../meilisearch/meilisearch-videos'
import { getPlaylistsOf, getVideos } from '../requests/peertube-instance'
import { AbstractScheduler } from './abstract-scheduler'

export class IndexationScheduler extends AbstractScheduler {
  private static instance: IndexationScheduler

  protected schedulerIntervalMs = SCHEDULER_INTERVALS_MS.indexation

  private indexedHosts: string[] = []

  private readonly channelIndexer: ChannelIndexer
  private readonly videoIndexer: VideoIndexer
  private readonly playlistIndexer: PlaylistIndexer

  private readonly indexers: [ChannelIndexer, VideoIndexer, PlaylistIndexer]

  private constructor () {
    super()

    this.channelIndexer = new ChannelIndexer()
    this.videoIndexer = new VideoIndexer()
    this.playlistIndexer = new PlaylistIndexer()

    this.indexers = [
      this.channelIndexer,
      this.videoIndexer,
      this.playlistIndexer
    ]
  }

  async initIndexes () {
    await Promise.all(this.indexers.map(i => i.initIndex()))

    await batchUpdateNSFW()
  }

  getIndexedHosts () {
    return this.indexedHosts
  }

  protected async internalExecute () {
    return this.runIndexer()
  }

  private async runIndexer () {
    logger.info('Running indexer.')

    this.indexedHosts = await buildInstanceHosts()

    logger.info({ indexHosts: this.indexedHosts }, `Will index ${this.indexedHosts.length} hosts and remove non existing hosts`)

    for (const o of this.indexers) {
      await o.removeFromHosts(this.indexedHosts)
    }

    await Bluebird.map(this.indexedHosts, async host => {
      try {
        await this.indexHost(host)
      } catch (err) {
        logger.warn({ err: inspect(err) }, 'Cannot index videos from %s.', host)
      }
    }, { concurrency: CONFIG.INDEXER.HOST_CONCURRENCY })

    logger.info('Indexer ended.')
  }

  private async indexHost (host: string) {
    const channelsToSync = new Set<string>()
    const existingChannelsId = new Set<string>()
    const existingVideosId = new Set<string>()

    let videos: IndexableVideo[] = []
    let start = 0

    logger.info('Adding video data from %s.', host)

    do {
      logger.debug('Getting video results from %s (from = %d).', host, start)

      videos = await getVideos(host, start)
      logger.debug('Got %d video results from %s (from = %d).', videos.length, host, start)

      start += videos.length

      if (videos.length !== 0) {
        const videosFromDB = await getVideosUpdatedAt(host, videos.map(v => v.uuid))

        logger.debug('Indexing %d videos from %s.', videos.length, host)
        this.videoIndexer.addElementsToBulkIndex(videos)

        // Fetch complete video foreach created video (to get tags) if needed
        for (const video of videos) {
          const videoDB = videosFromDB.find(v => v.uuid === video.uuid)

          if (!videoDB || videoDB.updatedAt !== new Date(video.updatedAt).getTime()) {
            this.videoIndexer.scheduleParallelIndexation(host, video.uuid)
          }
        }
      }

      for (const video of videos) {
        channelsToSync.add(video.channel.name)

        // Local channel of the indexed host: don't trust the host sent by the remote instance
        existingChannelsId.add(buildDBChannelPrimaryKey({ id: video.channel.id, host }))
        existingVideosId.add(buildDBVideoPrimaryKey(video))
      }
    } while (videos.length === INDEXER_COUNT && start < INDEXER_LIMIT)

    logger.info('Added video data from %s.', host)

    for (const c of channelsToSync) {
      this.channelIndexer.scheduleParallelIndexation(host, c)
    }

    logger.info('Removing non-existing channels and videos from ' + host)
    await this.channelIndexer.removeNotExisting(host, existingChannelsId)
    await this.videoIndexer.removeNotExisting(host, existingVideosId)

    await this.indexPlaylists(host, Array.from(channelsToSync))

    await this.rebuildVideosHostScore(host)
  }

  private async indexPlaylists (host: string, channelHandles: string[]) {
    const existingPlaylistsId = new Set<string>()

    logger.info('Adding playlist data from %s.', host)

    for (const channelHandle of channelHandles) {
      let playlists: IndexablePlaylist[] = []
      let start = 0

      do {
        logger.debug('Getting playlist results from %s (from = %d, channelHandle = %s).', host, start, channelHandle)

        playlists = await getPlaylistsOf(host, channelHandle, start)
        logger.debug('Got %d playlist results from %s (from = %d, channelHandle = %s).', playlists.length, host, start, channelHandle)

        start += playlists.length

        if (playlists.length !== 0) {
          this.playlistIndexer.addElementsToBulkIndex(playlists)

          logger.debug('Indexed %d playlists from %s.', playlists.length, host)
        }

        for (const playlist of playlists) {
          existingPlaylistsId.add(buildDBPlaylistPrimaryKey(playlist))
        }
      } while (playlists.length === INDEXER_COUNT && start < INDEXER_LIMIT)
    }

    logger.info('Added playlist data from %s.', host)

    await this.playlistIndexer.removeNotExisting(host, existingPlaylistsId)
  }

  private async rebuildVideosHostScore (host: string) {
    let results: DBVideo[] = []
    let start = 0

    const channelCount: Record<string, number> = {}
    const accountCount: Record<string, number> = {}

    do {
      results = await listVideosOfHost({ start, limit: 50, host, sort: '-rawHot' })

      const updatedVideos: (Partial<DBVideo> & Pick<DBVideo, 'primaryKey'>)[] = []

      for (const video of results) {
        const channelRank = channelCount[video.channel.id] || 0
        const accountRank = accountCount[video.account.id] || 0

        const decay = 0.5 ** channelRank * 0.8 ** accountRank

        channelCount[video.channel.id] = channelRank + 1
        accountCount[video.account.id] = accountRank + 1

        updatedVideos.push({ primaryKey: video.primaryKey, hot: video.rawHot * decay })
      }

      await this.videoIndexer.updateDocuments(updatedVideos)

      start += results.length
    } while (results.length !== 0)

    logger.info('Rebuilt videos hot score for %s.', host)
  }

  static get Instance () {
    return this.instance || (this.instance = new this())
  }
}
