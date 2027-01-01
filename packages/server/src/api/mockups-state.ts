import type { Drawings } from '../draw/drawings.js'
import { comingOf } from '../draw/left.js'
import { redrawsLeft } from '../draw/money.js'
import type { Conversation, Store } from '../store/db.js'
import type { MockupPage, MockupsView } from './mockups-view.js'

const pageOf = ({ key, title, who }: MockupPage): MockupPage => ({ key, title, who })

/**
 * A CONVERSATION'S MOCK-UPS, as the page is sent them; null for one that has none. Only what is named here goes out: a
 * drawing's row also has what it cost, what was lost, and where it is made.
 */
export function mockupsOf(
  store: Pick<Store, 'drawing' | 'mockups' | 'latestPlan'>,
  drawings: Pick<Drawings, 'draws' | 'howFar'>,
  conversation: Conversation,
): MockupsView | null {
  const { id } = conversation
  const drawing = store.drawing(id)
  if (drawing === undefined || !drawings.draws(conversation)) return null
  const latest = store.latestPlan(id)?.version ?? 1
  const designs = store
    .mockups(id)
    .map(({ id, name, say, pages, from, words, planVersion, at }) => ({
      ...{ id, name, say, pages: pages.map(pageOf), from, words, planVersion, at },
      // Drawn from the list, before there was a plan: then it is of the first.
      old: (planVersion ?? 1) < latest,
    }))
  const coming = comingOf(store, drawing)
  const pick = drawing.ideas?.pick ?? null
  const isThere = (which: string) =>
    coming.includes(which) || designs.some((one) => one.id === which)
  const { failure } = drawing
  return {
    status: drawing.status,
    pages: (drawing.ideas?.pages ?? []).map(pageOf),
    designs,
    expected: designs.length + coming.length,
    coming,
    drawing: drawings.howFar(id),
    redrawsLeft: redrawsLeft(drawing),
    pick: pick !== null && isThere(pick.id) ? { id: pick.id, why: pick.why } : null,
    failure:
      failure === null
        ? null
        : { reference: failure.reference, allowance: failure.allowance },
  }
}
