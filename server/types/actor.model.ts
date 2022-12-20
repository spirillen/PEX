import { ActorImage } from '@peertube/peertube-types'

export type AdditionalActorAttributes = {
  handle: string
  url: string

  avatar: ActorImageExtended
  avatars: ActorImageExtended[]
}

export type ActorImageExtended = ActorImage & { url: string }
