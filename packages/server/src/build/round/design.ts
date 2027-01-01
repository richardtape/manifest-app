import type { Said } from '../../api/intake-state.js'
import type { Design } from '../../builders/job.js'
import { STOPPED_BY_US } from '../../draw/left.js'
import type { Store } from '../../store/db.js'

/** Each redraw that they asked for, by its id: from which one, and in which words. */
function redrawsOf(store: Store, conversationId: string) {
  const redraws = new Map<string, { from: string; words: string }>()
  let asked: { from: string; words: string } | null = null
  for (const { body } of store.listMessages(conversationId)) {
    const said = body as Said
    if (said.kind === 'wish') asked = { from: said.from, words: said.words }
    else if (said.kind === 'wish-done' && said.redraw != null && asked !== null)
      redraws.set(said.redraw, asked)
  }
  return redraws
}

/**
 * THE MOCK-UP THEY CHOSE, as the build is given it: from our store, at each leg of the first build. Null when they chose
 * none; and for one of mock mode's own, which was made from no files.
 */
export function designFor(store: Store, conversationId: string): Design | null {
  const drawing = store.drawing(conversationId)
  const chosen = drawing?.chosen ?? null
  if (drawing === undefined || chosen === null || drawing.readyMade) return null
  const its = store.mockupIs(conversationId, chosen)
  if (its === undefined) return null
  const redraws = redrawsOf(store, conversationId)
  const asked: string[] = []
  // From one to the one it was drawn from, each older than the last.
  for (let at = redraws.get(chosen); at !== undefined; at = redraws.get(at.from))
    asked.unshift(at.words)
  const undrawn = [...redraws]
    .filter(([id, { from }]) => from === chosen && drawing.lost[id] === STOPPED_BY_US)
    .map(([, { words }]) => words)
  let files: Design['files'] | null = null
  const { name, organised, look } = its.design
  return {
    ...{ name, organised, look, pages: its.is, asked, undrawn },
    // Drawn from the list, before there was a plan: then it is of the first.
    isOld: (its.planVersion ?? 1) < (store.latestPlan(conversationId)?.version ?? 1),
    // Up to 8 MiB to unpack, and a round in line for a room opens a leg every few seconds: read once they are wanted.
    get files() {
      return (files ??= store.mockupFiles(conversationId, chosen))
    },
  }
}
