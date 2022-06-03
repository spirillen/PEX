import { MappingProperty, PropertyName } from '@elastic/elasticsearch/lib/api/types'
import { AccountSummary, VideoChannelSummary } from '../../../../PeerTube/shared/models'
import { AdditionalActorAttributes } from '../../../types/actor.model'
import { formatActorImageForDB } from './'
import { buildActorImageMapping, formatActorImageForAPI, formatActorImagesForAPI, formatActorImagesForDB } from './elastic-search-avatar'

function buildChannelOrAccountSummaryMapping () {
  return {
    id: {
      type: 'long'
    },

    name: {
      type: 'text',
      fields: {
        raw: {
          type: 'keyword'
        }
      }
    },
    displayName: {
      type: 'text'
    },
    url: {
      type: 'keyword'
    },
    host: {
      type: 'keyword'
    },
    handle: {
      type: 'keyword'
    },

    avatar: {
      properties: buildActorImageMapping()
    },

    // Introduced in 4.2
    avatars: {
      properties: buildActorImageMapping()
    }
  } as Record<PropertyName, MappingProperty>
}

function buildChannelOrAccountCommonMapping () {
  return {
    ...buildChannelOrAccountSummaryMapping(),

    followingCount: {
      type: 'long'
    },
    followersCount: {
      type: 'long'
    },

    createdAt: {
      type: 'date',
      format: 'date_optional_time'
    },
    updatedAt: {
      type: 'date',
      format: 'date_optional_time'
    },

    description: {
      type: 'text'
    }
  } as Record<PropertyName, MappingProperty>
}

function formatActorSummaryForAPI (actor: (AccountSummary | VideoChannelSummary) & AdditionalActorAttributes) {
  return {
    id: actor.id,
    name: actor.name,
    displayName: actor.displayName,
    url: actor.url,
    host: actor.host,

    avatar: formatActorImageForAPI(actor.avatar),
    avatars: formatActorImagesForAPI(actor.avatars, actor.avatar)
  }
}

function formatActorForDB (actor: AccountSummary | VideoChannelSummary) {
  return {
    id: actor.id,
    name: actor.name,
    displayName: actor.displayName,
    url: actor.url,
    host: actor.host,

    handle: `${actor.name}@${actor.host}`,

    avatar: formatActorImageForDB(actor.avatar, actor.host),
    avatars: formatActorImagesForDB(actor.avatars, actor.host)
  }
}

export {
  buildChannelOrAccountCommonMapping,
  buildChannelOrAccountSummaryMapping,
  formatActorSummaryForAPI,
  formatActorForDB
}
