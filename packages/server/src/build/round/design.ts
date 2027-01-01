import type { Said } from '../../api/intake-state.js'
import type { Design } from '../../builders/job.js'
import type { Store } from '../../store/db.js'

/**
 * Each redraw that they asked for, by its id: from which one, and what they said of looks. The rest of what they said is in
 * the plan, or we cannot do it.
 */
function redrawsOf(all: Said[]) {
  const redraws = new Map<string, { from: string; looks: string | null }>()
  let asked: { from: string; looks: string | null } | null = null
  for (const said of all) {
    if (said.kind === 'wish') asked = { from: said.from, looks: null }
    else if (said.kind === 'wish-sorted' && asked !== null)
      asked.looks = said.sorted.looks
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
  const said = store.listMessages(conversationId).map(({ body }) => body as Said)
  const redraws = redrawsOf(said)
  const asked: string[] = []
  // From one to the one it was drawn from, each older than the last.
  for (let at = redraws.get(chosen); at !== undefined; at = redraws.get(at.from))
    if (at.looks !== null) asked.unshift(at.looks)
  // Of the last choice, which is the one that was saved (`api/unmade.ts`).
  const choice = said.filter((one) => one.kind === 'to-mockups').at(-1)
  const undrawn = (choice?.unmade ?? [])
    .filter(({ from }) => from === chosen)
    .flatMap(({ words }) => words)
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
