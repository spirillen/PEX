import Bluebird from 'bluebird'
import { logger } from '../../helpers/logger'
import { CONFIG, INDEXER_COUNT, INDEXER_LIMIT, SCHEDULER_INTERVALS_MS } from '../../initializers/constants'
import { IndexablePlaylist } from '../../types/playlist.model'
import { DBVideo, IndexableVideo } from '../../types/video.model'
import { ChannelIndexer } from '../indexers/channel-indexer'
import { PlaylistIndexer } from '../indexers/playlist-indexer'
import { buildContentHashes } from '../indexers/shared'
import { VideoIndexer } from '../indexers/video-indexer'
import { buildDBChannelPrimaryKey } from '../meilisearch/meilisearch-channels'
import { buildInstanceHosts } from '../meilisearch/meilisearch-instances'
import { batchUpdateNSFW, buildNSFWOverride } from '../meilisearch/meilisearch-videos'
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
        logger.warn({ err }, 'Cannot index videos from %s.', host)
      }
    }, { concurrency: CONFIG.INDEXER.HOST_CONCURRENCY })

    logger.info('Indexer ended.')
  }

  private async indexHost (host: string) {
    // NSFW information of the videos of each channel to sync, by channel name
    const channelsToSync = new Map<string, { nonNSFWVideosCount: number, nsfwVideosFlags: number }>()
    const existingChannelsId = new Set<string>()
    const existingVideosUUID = new Set<string>()

    // Videos of the host already indexed, to only send to Meilisearch videos that changed
    const indexedVideos = await this.videoIndexer.listDocumentsOfHost(host, [ 'primaryKey', 'uuid', 'updatedAt', 'contentHash' ])
    const indexedVideosByUUID = new Map(indexedVideos.map(v => [ v.uuid, v ]))
    const videosContentHashes = buildContentHashes(indexedVideos)

    let videos: IndexableVideo[] = []
    let start = 0

    logger.info('Adding video data from %s (%d videos already indexed).', host, indexedVideos.length)

    do {
      logger.debug('Getting video results from %s (from = %d).', host, start)

      videos = await getVideos(host, start)
      logger.debug('Got %d video results from %s (from = %d).', videos.length, host, start)

      start += videos.length

      this.videoIndexer.addElementsToBulkIndex(videos, { previousContentHashes: videosContentHashes })

      for (const video of videos) {
        // Fetch complete video foreach created video (to get tags) if needed
        const videoDB = indexedVideosByUUID.get(video.uuid)

        if (!videoDB || videoDB.updatedAt !== new Date(video.updatedAt).getTime()) {
          this.videoIndexer.scheduleParallelIndexation(host, video.uuid)
        }

        let channelToSync = channelsToSync.get(video.channel.name)
        if (!channelToSync) {
          channelToSync = { nonNSFWVideosCount: 0, nsfwVideosFlags: 0 }
          channelsToSync.set(video.channel.name, channelToSync)
        }

        if (buildNSFWOverride(video)) channelToSync.nsfwVideosFlags |= video.nsfwFlags || 0
        else channelToSync.nonNSFWVideosCount += 1

        // Local channel of the indexed host: don't trust the host sent by the remote instance
        existingChannelsId.add(buildDBChannelPrimaryKey({ id: video.channel.id, host }))
        existingVideosUUID.add(video.uuid)
      }
    } while (videos.length === INDEXER_COUNT && start < INDEXER_LIMIT)

    logger.info('Added video data from %s.', host)

    const indexedChannels = await this.channelIndexer.listDocumentsOfHost(host, [ 'primaryKey', 'contentHash' ])
    const channelsContentHashes = buildContentHashes(indexedChannels)

    for (const [ c, { nonNSFWVideosCount, nsfwVideosFlags } ] of channelsToSync) {
      this.channelIndexer.scheduleParallelIndexation(host, c, {
        previousContentHashes: channelsContentHashes,
        nonNSFWVideosCount,
        nsfwVideosFlags
      })
    }

    logger.info('Removing non-existing channels and videos from ' + host)
    await this.channelIndexer.removeNotExisting(indexedChannels, existingChannelsId)
    await this.videoIndexer.removeNotExisting(indexedVideos, existingVideosUUID)

    await this.indexPlaylists(host, Array.from(channelsToSync.keys()))

    await this.updateVideosHotScore(host, existingVideosUUID)
  }

  private async indexPlaylists (host: string, channelHandles: string[]) {
    const existingPlaylistsUUID = new Set<string>()

    const indexedPlaylists = await this.playlistIndexer.listDocumentsOfHost(host, [ 'primaryKey', 'uuid', 'contentHash' ])
    const playlistsContentHashes = buildContentHashes(indexedPlaylists)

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
          this.playlistIndexer.addElementsToBulkIndex(playlists, { previousContentHashes: playlistsContentHashes })

          logger.debug('Indexed %d playlists from %s.', playlists.length, host)
        }

        for (const playlist of playlists) {
          existingPlaylistsUUID.add(playlist.uuid)
        }
      } while (playlists.length === INDEXER_COUNT && start < INDEXER_LIMIT)
    }

    logger.info('Added playlist data from %s.', host)

    await this.playlistIndexer.removeNotExisting(indexedPlaylists, existingPlaylistsUUID)
  }

  // Penalize videos of the same channel/account so a few channels don't monopolize trending videos
  // Errors are logged but not thrown: the host videos have already been indexed
  private async updateVideosHotScore (host: string, existingVideosUUID: Set<string>) {
    try {
      await this.doUpdateVideosHotScore(host, existingVideosUUID)
    } catch (err) {
      logger.error({ err }, 'Cannot update hot score of videos of %s', host)
    }
  }

  private async doUpdateVideosHotScore (host: string, existingVideosUUID: Set<string>) {
    // Wait for the video documents of this indexation, so we compute hot scores from up to date raw scores
    // Also wait for the removal of non-existing videos, so documents are not removed while we list them
    await this.videoIndexer.waitForPendingTasks()

    // Only update documents that are in the index: a partial document would create an incomplete document
    const videos = await this.videoIndexer.listDocumentsOfHost(host, [ 'primaryKey', 'uuid', 'rawHot', 'hot', 'channel.id', 'account.id' ])

    const channelCount = new Map<number, number>()
    const accountCount = new Map<number, number>()

    const updatedVideos: Pick<DBVideo, 'primaryKey' | 'hot'>[] = []

    for (const video of videos.sort((a, b) => b.rawHot - a.rawHot)) {
      // Removal of non-existing videos may not have been processed yet
      if (!existingVideosUUID.has(video.uuid)) continue

      const channelRank = channelCount.get(video.channel.id) || 0
      const accountRank = accountCount.get(video.account.id) || 0

      const decay = 0.5 ** channelRank * 0.8 ** accountRank

      channelCount.set(video.channel.id, channelRank + 1)
      accountCount.set(video.account.id, accountRank + 1)

      const hot = video.rawHot * decay
      if (video.hot === hot) continue

      updatedVideos.push({ primaryKey: video.primaryKey, hot })
    }

    if (updatedVideos.length !== 0) {
      await this.videoIndexer.updateDocuments(updatedVideos)
    }

    logger.info('Enqueued hot score update of %d videos of %s.', updatedVideos.length, host)
  }

  static get Instance () {
    return this.instance || (this.instance = new this())
  }
}
