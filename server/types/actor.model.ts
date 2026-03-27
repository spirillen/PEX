import { ActorImage } from '@peertube/peertube-types'

export type DBActorImage = Omit<ActorImage, 'createdAt' | 'updatedAt'> & {
  url: string

  createdAt: number
  updatedAt: number
}
