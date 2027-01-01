import type { Wish } from '../agents/wish.js'
import type { Store } from '../store/db.js'
import type { Drawing } from '../store/drawings.js'
import type { Said, Unmade } from './intake-state.js'

/** Each passage once: what belongs in both parts of a sorting is in both. */
const once = (words: string[]) =>
  words.filter(
    (one, n) =>
      !words.some(
        (other, m) => m !== n && other.includes(one) && (other !== one || m < n),
      ),
  )
const passages = (...all: (string | null)[]) => once(all.filter((one) => one !== null))

/**
 * WHAT A CHOICE LEAVES UNMADE: their last words at the mock-ups, when it stops what was to come of them. Asked as they choose,
 * before anything is stopped, and kept with the choice: a build is told of that, and of nothing that came to nothing before.
 * - **A redraw still to come**: what they said of looks. The rest of it is in the plan, or we said that we cannot do it.
 * - **Words that wait for our models** (`isWaiting`): what they asked for, sorted, or all of it where nothing has read it.
 * - **The same of a choice before this one,** which was not saved: unless they have asked for something since, or been shown
 *   another mock-up, and so knew that there was none of it.
 */
export function unmadeOf(
  store: Pick<Store, 'listMessages' | 'mockups'>,
  { conversationId, wishes }: Pick<Drawing, 'conversationId' | 'wishes'>,
  isWaiting: boolean,
): Unmade | null {
  let last: {
    from: string
    words: string
    sorted: Wish | null
    redraw: string | null
  } | null = null
  let before: { at: string; unmade: Unmade } | null = null
  for (const { body, at } of store.listMessages(conversationId)) {
    const said = body as Said
    if (said.kind === 'wish') {
      last = { from: said.from, words: said.words, sorted: null, redraw: null }
      before = null
    } else if (said.kind === 'wish-sorted' && last !== null) last.sorted = said.sorted
    else if (said.kind === 'wish-done' && last !== null) last.redraw = said.redraw ?? null
    else if (said.kind === 'to-mockups')
      before = said.unmade ? { at, unmade: said.unmade } : null
  }
  if (last === null) return null
  const { from, words, sorted, redraw } = last
  const its = isWaiting
    ? sorted === null
      ? [words]
      : passages(sorted.looks, sorted.does)
    : wishes.some(({ id }) => id === redraw)
      ? passages(sorted?.looks ?? null)
      : null
  if (its !== null) return its.length === 0 ? null : { from, words: its }
  if (before === null) return null
  const { at, unmade } = before
  return store.mockups(conversationId).some((one) => one.at > at) ? null : unmade
}
