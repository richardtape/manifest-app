import { designOf, IDEAS } from '../../draw/drawings.testing.js'
import type { Drawn } from '../../draw/drawer.js'
import type { Store } from '../../store/db.js'
import { packed, type Drawing, type Mockup } from '../../store/drawings.js'

/** FOR TESTS ONLY: a conversation with its mock-ups drawn and kept, and one of them chosen. */
export async function withMockups(
  store: Store,
  id: string,
  {
    chosen = 'one',
    drawn = {},
    of = {},
    row = {},
  }: {
    chosen?: string | null
    /** Of the one that is kept. */
    drawn?: Partial<Drawn>
    of?: Partial<Pick<Mockup, 'from' | 'words' | 'planVersion'>>
    row?: Partial<Drawing>
  } = {},
) {
  store.keepDrawing({
    ...{ conversationId: id, work: `drawing-${id}`, status: 'done', ideas: IDEAS },
    ...{ sessions: {}, agentSessions: {}, caps: {}, redraws: 0, begunAgain: false },
    ...{ planVersion: 1, chosen, planChanged: false, wishes: [], goes: {}, lost: {} },
    times: { asked: '2026-12-31T20:00:00.000Z', first: null, last: null },
    ...{ stuck: 0, failure: null, hasRoom: false, readyMade: false, ...row },
  })
  const design = { ...designOf(chosen ?? 'one'), ...drawn }
  store.keepMockup(id, await packed(design), {
    ...{ from: null, words: null, planVersion: 1, ...of },
  })
}
