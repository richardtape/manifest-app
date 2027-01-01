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
 * WHAT A CHOICE LEAVES UNMADE: their words at the mock-ups, when it stops what was to come of them, the oldest first. Asked as
 * they choose, before anything is stopped, and kept with the choice: a build is told of that, and of nothing that came to
 * nothing before.
 * - **Each redraw still to come**, whatever they said since: what they said of looks. The rest of it is in the plan, or we
 *   said that we cannot do it.
 * - **Words that wait for our models** (`isWaiting`), their last: what they asked for, sorted, or all of it where nothing has
 *   read it.
 * - **The same of a choice before this one,** which was not saved: unless they have asked for something since, or been shown
 *   another mock-up, and so knew that there was none of it.
 */
export function unmadeOf(
  store: Pick<Store, 'listMessages' | 'mockups'>,
  { conversationId, wishes }: Pick<Drawing, 'conversationId' | 'wishes'>,
  isWaiting: boolean,
): Unmade[] {
  const isToCome = (redraw: string) => wishes.some(({ id }) => id === redraw)
  const unmade: Unmade[] = []
  let last: { from: string; words: string; sorted: Wish | null } | null = null
  let before: { at: string; unmade: Unmade[] } | null = null
  for (const { body, at } of store.listMessages(conversationId)) {
    const said = body as Said
    if (said.kind === 'wish') {
      last = { from: said.from, words: said.words, sorted: null }
      before = null
    } else if (said.kind === 'wish-sorted' && last !== null) last.sorted = said.sorted
    else if (said.kind === 'wish-done' && last !== null) {
      if (said.redraw != null && isToCome(said.redraw))
        unmade.push({ from: last.from, words: passages(last.sorted?.looks ?? null) })
      // Seen to: it waits for nothing.
      last = null
    } else if (said.kind === 'to-mockups')
      before = said.unmade === undefined ? null : { at, unmade: said.unmade }
  }
  if (isWaiting && last !== null) {
    const { from, words, sorted } = last
    unmade.push({
      from,
      words: sorted === null ? [words] : passages(sorted.looks, sorted.does),
    })
  }
  if (before !== null) {
    const { at, unmade: its } = before
    if (!store.mockups(conversationId).some((one) => one.at > at)) unmade.unshift(...its)
  }
  return unmade.filter(({ words }) => words.length > 0)
}
