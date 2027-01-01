import type { Store } from '../store/db.js'
import type { Drawing, Wish } from '../store/drawings.js'
import { DESIGNS } from './ideas.js'

/** WHAT OF A DRAWING IS STILL TO COME, by its row and the mock-ups kept. */

/** The designs of the three that are neither drawn nor given up. */
export function leftOf(store: Pick<Store, 'mockups'>, drawing: Drawing): string[] {
  const drawn = store.mockups(drawing.conversationId).map(({ id }) => id)
  return DESIGNS.filter((id) => !drawn.includes(id) && !Object.hasOwn(drawing.lost, id))
}

/** All that will come, in order: what is left of the three, and then the redraws. */
export const comingOf = (store: Pick<Store, 'mockups'>, drawing: Drawing): string[] => [
  ...leftOf(store, drawing),
  ...drawing.wishes.map(({ id }) => id),
]

/** Why one is lost that they stopped, or chose before. */
export const STOPPED_BY_US = 'it was stopped'

/** What one `draw` is asked for: those of the three, or the next redraw. */
export interface Job {
  ids: string[]
  wish: Wish | null
}

export function nextJob(store: Pick<Store, 'mockups'>, drawing: Drawing): Job | null {
  const ids = leftOf(store, drawing)
  if (ids.length > 0) return { ids, wish: null }
  const [wish] = drawing.wishes
  return wish === undefined ? null : { ids: [wish.id], wish }
}

/** A redraw that will not come is given back to them: it was no fault of theirs. */
export function loseWish(drawing: Drawing, id: string, why: string) {
  if (!drawing.wishes.some((wish) => wish.id === id)) return
  drawing.wishes = drawing.wishes.filter((wish) => wish.id !== id)
  drawing.redraws -= 1
  drawing.lost[id] = why
}

/** One of the three, or a redraw, that will not come. */
export function loseOf(drawing: Drawing, id: string, why: string) {
  if (drawing.wishes.some((wish) => wish.id === id)) loseWish(drawing, id, why)
  else drawing.lost[id] = why
}
