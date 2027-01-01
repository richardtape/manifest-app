import { describe, expect, it, vi } from 'vitest'
import type { ConversationState } from '../store/db.js'
import { all, drawingSetUp, TOKEN, type Options } from './drawings.testing.js'

/** WHAT THE MOCK-UPS CAME TO, in our records: one row an app, once it is over. */
type S = ReturnType<typeof drawingSetUp>
const rows = ({ store, id }: S) =>
  store
    .listTrace(id)
    .map(({ entry }) => entry as { kind: string })
    .filter(({ kind }) => kind === 'mockups')

/** As api/plan.ts leaves it, once the plan is saved. */
function agrees(s: S, chosen: string | null, state: ConversationState = 'agreed') {
  s.store.keepDrawing({ ...s.row(), chosen })
  s.store.addMessage(s.id, 'person', { kind: 'agreed', version: 1, answers: {} })
  s.store.setState(s.id, state)
  s.drawings.record(s.id)
}
/** Each asking of the time is a second later. */
function clock() {
  let at = Date.parse('2027-01-01T10:00:00Z')
  return () => new Date((at += 1_000))
}
const drawnAll = async (options: Options = {}) => {
  const s = drawingSetUp({ costs: [2.3, 1.1], ...options })
  s.start()
  await s.over()
  return s
}

describe('what the mock-ups came to', () => {
  it('one row once they have chosen, in numbers and words of ours alone; and none before', async () => {
    const s = await drawnAll({
      now: clock(),
      script(here) {
        here.on.stuck(2)
        all(here)
      },
    })
    const { asked, first, last } = s.row().times
    s.drawings.redraw(s.conversation(), TOKEN, { from: 'one', words: 'much bigger' })
    await vi.waitFor(() => expect(s.starts).toHaveLength(2))
    await s.over()
    s.store.keepDrawing({ ...s.row(), planChanged: true })
    s.store.setState(s.id, 'choosing')
    s.drawings.record(s.id)
    expect(rows(s)).toEqual([])
    agrees(s, 'two')
    const since = (at: string | null) => Date.parse(at!) - Date.parse(asked)
    expect(since(first)).toBeGreaterThan(0)
    expect(since(last)).toBeGreaterThan(since(first))
    expect(rows(s)).toEqual([
      {
        ...{ kind: 'mockups', firstMs: since(first), lastMs: since(last) },
        ...{ costUsd: 3.4, chose: 'two', redraws: 1, planChanged: true, stuck: 4 },
      },
    ])
  })

  it.each([
    ['one drawn again', 'redraw-1', 'redraw'],
    ['built without them', null, 'none'],
  ])('%s', async (_what, chosen, chose) => {
    const s = await drawnAll()
    agrees(s, chosen)
    expect(rows(s)).toMatchObject([{ chose, redraws: 0, planChanged: false, stuck: 0 }])
  })

  it('none came: no time, and that is no nought', async () => {
    const s = await drawnAll({
      costs: [0.4],
      script(here) {
        here.pays()
        for (const id of ['one', 'two', 'three']) here.on.lost(id, 'broken')
      },
    })
    agrees(s, null)
    expect(rows(s)).toMatchObject([{ firstMs: null, lastMs: null, costUsd: 0.4 }])
  })

  it('once only: asked again, and after a restart', async () => {
    const s = await drawnAll()
    agrees(s, 'one')
    s.drawings.record(s.id)
    s.store.setState(s.id, 'built')
    s.drawings.record(s.id)
    const after = drawingSetUp({ file: s.file })
    after.drawings.interruptedOnBoot()
    expect(rows(after)).toHaveLength(1)
  })

  it('our server was cut off before it was written: it is, as the next one begins', async () => {
    const s = await drawnAll()
    s.store.keepDrawing({ ...s.row(), chosen: 'three' })
    s.store.addMessage(s.id, 'person', { kind: 'agreed', version: 1, answers: {} })
    s.store.setState(s.id, 'building')
    const after = drawingSetUp({ file: s.file })
    after.drawings.interruptedOnBoot()
    expect(rows(after)).toMatchObject([{ chose: 'three', costUsd: 2.3 }])
  })

  it('chosen as it draws: written once what that session spent has been read, and not before', async () => {
    const s = drawingSetUp({
      costs: [1.5],
      async script(here) {
        here.pays()
        here.draws('one')
        return here.stopped()
      },
    })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    void s.drawings.stop(s.conversation())
    agrees(s, 'one')
    expect(rows(s)).toEqual([])
    await vi.waitFor(() =>
      expect(rows(s)).toMatchObject([{ chose: 'one', costUsd: 1.5 }]),
    )
  })

  it('what a session spent was never said: the cost is not known, and that is no nought', async () => {
    const s = drawingSetUp({
      costs: [2.3],
      script(here) {
        here.pays()
        here.draws()
        s.platformSessions.isAway = true
      },
    })
    s.start()
    await s.until('done')
    void s.drawings.stop(s.conversation())
    agrees(s, 'one')
    await vi.waitFor(() => expect(rows(s)).toMatchObject([{ costUsd: null }]))
  })

  it('set aside before they chose: nobody chose, which is not to build without them', async () => {
    const s = await drawnAll()
    s.store.setState(s.id, 'set-aside')
    s.drawings.record(s.id)
    expect(rows(s)).toMatchObject([{ chose: null, costUsd: 2.3 }])
  })

  it('its app deleted: it is forgotten with the rest of it', async () => {
    const s = await drawnAll()
    agrees(s, 'one')
    s.store.forgetApp(s.conversation().projectId!)
    s.drawings.record(s.id)
    expect(s.store.listTrace(s.id)).toEqual([])
  })

  it('none for mock mode’s own pages, nor for an app without mock-ups', async () => {
    const mock = await drawnAll({ readyMade: true })
    agrees(mock, 'one')
    const without = drawingSetUp({ mayDraw: false })
    without.start()
    without.store.setState(without.id, 'agreed')
    without.drawings.record(without.id)
    for (const s of [mock, without]) {
      s.drawings.interruptedOnBoot()
      expect(rows(s)).toEqual([])
    }
  })

  it('what cannot be written stops nobody, and is said in our log', async () => {
    const s = await drawnAll()
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    s.deps.store.recordTrace = () => {
      throw new Error('the disk is full')
    }
    agrees(s, 'one')
    expect(said).toHaveBeenCalledOnce()
    said.mockRestore()
  })
})
