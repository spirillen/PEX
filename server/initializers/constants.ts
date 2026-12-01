import config from 'config'
import { isDevInstance, parseBytes } from '../helpers/core-utils'

const API_VERSION = 'v1'

const CONFIG = {
  LISTEN: {
    PORT: config.get<number>('listen.port')
  },
  WEBSERVER: {
    SCHEME: config.get<boolean>('webserver.https') === true ? 'https' : 'http',
    HOSTNAME: config.get<string>('webserver.hostname'),
    PORT: config.get<number>('webserver.port')
  },
  TRUST_PROXY: config.get<string[]>('trust_proxy'),
  MEILISEARCH: {
    HOST: config.get<string>('meilisearch.host'),
    API_KEY: config.get<string>('meilisearch.api_key'),
    INDEXES: {
      VIDEOS: config.get<string>('meilisearch.indexes.videos'),
      CHANNELS: config.get<string>('meilisearch.indexes.channels'),
      PLAYLISTS: config.get<string>('meilisearch.indexes.playlists')
    },
    FORCE_SETTINGS_UPDATE_AT_STARTUP: config.get<boolean>('meilisearch.force_settings_update_at_startup')
  },
  LOG: {
    LEVEL: config.get<string>('log.level')
  },
  STORAGE: {
    DATA_DIR: config.get<string>('storage.data')
  },
  IMAGES_PROXY: {
    ENABLED: config.get<boolean>('images_proxy.enabled'),
    SECRET: config.get<string>('images_proxy.secret'),
    MAX_FILE_SIZE: parseBytes(config.get<string | number>('images_proxy.max_file_size')),
    CACHE: {
      MAX_SIZE: parseBytes(config.get<string | number>('images_proxy.cache.max_size'))
    }
  },
  SEARCH_INSTANCE: {
    NAME: config.get<string>('search-instance.name'),
    NAME_IMAGE: config.get<string>('search-instance.name_image'),
    SEARCH_IMAGE: config.get<string>('search-instance.search_image'),
    DESCRIPTION: config.get<string>('search-instance.description'),
    LEGAL_NOTICES_URL: config.get<string>('search-instance.legal_notices_url'),
    THEME: config.get<string>('search-instance.theme')
  },
  INSTANCES_INDEX: {
    URL: config.get<string>('instances-index.url'),
    PUBLIC_URL: config.get<string>('instances-index.public_url'),
    WHITELIST: {
      ENABLED: config.get<boolean>('instances-index.whitelist.enabled'),
      HOSTS: config.get<string[]>('instances-index.whitelist.hosts')
    }
  },
  API: {
    BLACKLIST: {
      ENABLED: config.get<boolean>('api.blacklist.enabled'),
      HOSTS: config.get<string[]>('api.blacklist.hosts')
    },
    BROKEN_HOSTS: {
      ENABLED: config.get<boolean>('api.broken_hosts.enabled')
    },
    OVERRIDE_NSFW: {
      VIDEO_UUIDS: config.get<string[]>('api.override_nsfw.video_uuids'),
      ACCOUNT_HANDLES: config.get<string[]>('api.override_nsfw.account_handles')
    },
    BOOST_LANGUAGES: {
      MATCHING_WEIGHT: config.get<number>('api.boost_languages.matching_weight'),
      NEUTRAL_WEIGHT: config.get<number>('api.boost_languages.neutral_weight')
    }
  },
  INDEXER: {
    HOST_CONCURRENCY: config.get<number>('indexer.host_concurrency'),
    BULK_INDEXATION_INTERVAL_MS: config.get<number>('indexer.bulk_indexation_interval_ms'),
    VIDEOS: {
      MAX_DESCRIPTION_CHARACTERS: config.get<number>('indexer.videos.max_description_characters')
    }
  }
}

const SORTABLE_COLUMNS = {
  VIDEOS_SEARCH: [
    '_rankingScore',
    'match',
    'name',
    'duration',
    'createdAt',
    'publishedAt',
    'originallyPublishedAt',
    'views',
    'likes',
    'comments',
    'hot',
    'rawHot',
    'trending'
  ],
  CHANNELS_SEARCH: [ '_rankingScore', 'match', 'displayName', 'createdAt' ],
  PLAYLISTS_SEARCH: [ '_rankingScore', 'match', 'displayName', 'createdAt' ]
}

// TODO: use @peertube/peertube-types constants when PeerTube 9.0 types are published
const VIDEO_AI_USAGES: Record<number, string> = {
  1: 'Not specified',
  2: 'No AI-generated content',
  3: 'Contains AI-generated content',
  4: 'AI-generated'
}
const VIDEO_AI_USAGE_DEFAULT = 1

const VIDEO_COMMERCIAL_CONTENTS: Record<number, string> = {
  1: 'None',
  2: 'Promotional content',
  3: 'Paid partnership'
}
const VIDEO_COMMERCIAL_CONTENT_DEFAULT = 1

const VIDEO_RECOMMENDATION_SCOPES: Record<number, string> = {
  1: 'All videos',
  2: 'Videos of the same platform',
  3: 'Videos of the same account',
  4: 'Videos of the same channel'
}
const VIDEO_RECOMMENDATION_SCOPE_DEFAULT = 1

const REMOTE_CONSTRAINTS = {
  CHANNEL_PUBLIC_EMAIL_MAX_LENGTH: 400
}

const PAGINATION_START = {
  MAX: 9000
}

const PAGINATION_COUNT = {
  DEFAULT: 20,
  MAX: 500
}

const SCHEDULER_INTERVALS_MS = {
  indexation: 60000 * 60 * 24, // 24 hours
  brokenHostsRecheck: 60000 * 5 // 5 minutes
}

const BROKEN_HOSTS = {
  // Timeout of each HTTP request made by the health check
  CHECK_TIMEOUT_MS: 15000,
  // Minimum delay between two report-triggered health checks of the same host
  CHECK_COOLDOWN_MS: 60000 * 10, // 10 minutes
  // A failed health check is run again after this delay before marking the host as broken
  CONFIRMATION_DELAY_MS: 60000, // 1 minute
  MAX_CONCURRENT_CHECKS: 5,
  // Re-check delay of a broken host, doubled after each failed check up to RECHECK_MAX_MS
  RECHECK_BASE_MS: 60000 * 30, // 30 minutes
  RECHECK_MAX_MS: 60000 * 60 * 24 // 24 hours
}

const IMAGES_PROXY = {
  FETCH_TIMEOUT_MS: 15000,
  MAX_CONCURRENT_FETCHES: 20,
  MAX_CONCURRENT_FETCHES_PER_HOST: 4,
  // Above these limits, the proxy answers 503
  MAX_PENDING_FETCHES: 500,
  MAX_FETCH_QUEUE_WAIT_MS: 10000,
  // How long a failed fetch is remembered
  FAILURE_CACHE_MS: 60000 * 5, // 5 minutes
  // Remote image file names change when the image changes, so a proxied URL always serves the same image
  HTTP_CACHE_MAX_AGE_S: 60 * 60 * 24 * 365 // 1 year
}

const INDEXER_COUNT = 20
const INDEXER_LIMIT = 500000

const INDEXER_QUEUE_CONCURRENCY = 3

// Meilisearch skips the offset on each page: big pages are much faster to list all documents of a big host
const INDEXER_HOST_DOCUMENTS_PAGE_SIZE = 10_000

// Max documents sent to Meilisearch per request, to stay below its payload size limit (100MB by default)
const INDEXER_UPDATE_DOCUMENTS_CHUNK_SIZE = 10_000

// Max time to wait for a Meilisearch write task. The task queue can be long (first indexation, many hosts indexed in parallel)
const INDEXER_WAIT_TASK_TIMEOUT_MS = 1000 * 60 * 30

const REQUESTS = {
  MAX_RETRIES: 10,
  WAIT: 10000 // 10 seconds
}

function getWebserverUrl () {
  if (CONFIG.WEBSERVER.PORT === 80 || CONFIG.WEBSERVER.PORT === 443) {
    return CONFIG.WEBSERVER.SCHEME + '://' + CONFIG.WEBSERVER.HOSTNAME
  }

  return CONFIG.WEBSERVER.SCHEME + '://' + CONFIG.WEBSERVER.HOSTNAME + ':' + CONFIG.WEBSERVER.PORT
}

if (isDevInstance()) {
  SCHEDULER_INTERVALS_MS.indexation = 1000 * 60 * 5 // 5 minutes
  SCHEDULER_INTERVALS_MS.brokenHostsRecheck = 1000 * 60 // 1 minute

  BROKEN_HOSTS.CHECK_COOLDOWN_MS = 1000 * 30 // 30 seconds
  BROKEN_HOSTS.CONFIRMATION_DELAY_MS = 1000 * 5 // 5 seconds
  BROKEN_HOSTS.RECHECK_BASE_MS = 1000 * 60 // 1 minute
}

export {
  getWebserverUrl,
  CONFIG,
  API_VERSION,
  PAGINATION_COUNT,
  PAGINATION_START,
  SORTABLE_COLUMNS,
  VIDEO_AI_USAGES,
  VIDEO_AI_USAGE_DEFAULT,
  VIDEO_COMMERCIAL_CONTENTS,
  VIDEO_COMMERCIAL_CONTENT_DEFAULT,
  VIDEO_RECOMMENDATION_SCOPES,
  VIDEO_RECOMMENDATION_SCOPE_DEFAULT,
  REMOTE_CONSTRAINTS,
  INDEXER_QUEUE_CONCURRENCY,
  INDEXER_HOST_DOCUMENTS_PAGE_SIZE,
  INDEXER_UPDATE_DOCUMENTS_CHUNK_SIZE,
  INDEXER_WAIT_TASK_TIMEOUT_MS,
  SCHEDULER_INTERVALS_MS,
  BROKEN_HOSTS,
  IMAGES_PROXY,
  INDEXER_COUNT,
  INDEXER_LIMIT,
  REQUESTS
}
