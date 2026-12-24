import { aiIn } from '../builders/manifest.js'
import { EMBEDDING, LARGER } from '../model/app-models.js'

/**
 * WHETHER THERE IS A LARGER AI MODEL FOR AN APP, by its own manifest.yaml: a planner that had to guess it from
 * the plan's words promised one to an app that can have none. Told as a fact, in words the person may read:
 * never a level's name, nor a model's.
 */
export interface Larger {
  /** False where its data is the most private kind, and wherever we cannot tell. */
  largerModel: boolean
  /** The model that answers for it now; absent when we cannot tell. */
  ownModel?: 'none' | 'small' | 'larger'
}

/** `text`: the manifest.yaml, or null when it could not be read. */
export function largerIn(text: string | null): Larger {
  const { level, models } = text === null ? { level: null, models: null } : aiIn(text)
  if (models === null) return { largerModel: false }
  const chat = models.filter((name) => name !== EMBEDDING)
  return {
    largerModel: level != null && level !== 'very-high',
    ownModel: chat.length === 0 ? 'none' : chat.includes(LARGER) ? 'larger' : 'small',
  }
}

/** "Treated as": true too of an app whose data we cannot tell. */
export const PRIVATE =
  "This app's data is treated as the most private kind, so there is no larger AI model for it: never promise one, or another in place of the one it has, whatever they ask."
export const THERE = 'There is a larger AI model for this app, if they ask for one.'
export const HAS_IT =
  'This app has the larger AI model already, and there is none above it.'
export const NO_AI =
  'This app asks no AI model for answers, so there is nothing to make larger until it does. If what they ask for gives it something to do with AI, that is a change like any other.'

export function largerFact({ largerModel, ownModel }: Larger): string {
  if (ownModel === 'none') return largerModel ? NO_AI : `${NO_AI} ${PRIVATE}`
  if (!largerModel) return PRIVATE
  return ownModel === 'larger' ? HAS_IT : THERE
}
