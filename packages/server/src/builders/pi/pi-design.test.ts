import { describe, expect, it } from 'vitest'
import { withMockups } from '../../build/testing/chosen.js'
import { EXPLAINED, until, viewOf, type Options } from '../../build/testing/harness.js'
import { LINE, made, piRound, restarted, say, works } from './pi-round.testing.js'
import { roomRound } from './pretend-rooms.testing.js'

/** THE DESIGN THEY CHOSE, IN THE PLACE WHERE pi BUILDS: there at every `up`, whatever became of the one before. */
const HTML = '<h1>The week</h1>'
const files = [
  { path: 'front.html', base64: Buffer.from(HTML).toString('base64') },
  { path: 'front.laptop.png', base64: 'aaaa' },
]
const before: Options['before'] = (store, id) =>
  withMockups(store, id, { drawn: { files } })
const DESIGN = [
  '/job/design/README.md',
  '/job/design/front.html',
  '/job/design/front.laptop.png',
]
/** What was put there by our server, by its path. */
const given = (all: string[], path: string) => all.filter((one) => one === path).length

describe('the design they chose', () => {
  it('is beside the brief at a first `up`, and at the one after a report: in the repairs too', async () => {
    const { h, id, its, run, reaches } = await piRound([made(), made('<h1>Two</h1>\n')], {
      before,
      autoBuild: false,
      script: { explaining: [EXPLAINED] },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
      30_000,
    )
    expect(its.read(run(), '/job/design/front.html')).toBe(HTML)
    expect(its.read(run(), '/job/brief.md')).toContain('## The design they chose')
    h.buildStatus.set('build-1', 'failed')
    h.emit('build.failed', { buildId: 'build-1', reason: 'npm ci failed' })
    await until(
      () => h.started.length === 2,
      () => its.did,
      30_000,
    )
    for (const path of DESIGN) expect(given(its.given, path)).toBe(2)
    h.emit('build.succeeded', { buildId: 'build-2' })
    await reaches('done')
    expect(viewOf(h, id)?.status).toBe('done')
  })

  it('is in the new room after the one of before was lost, with all that was in it', async () => {
    const round = await roomRound([[say(LINE), works], made()], {
      before,
      waits: {
        ...{ pollMs: 60_000, buildMs: 60_000, draftMs: 60_000 },
        againMs: [50],
        lineMs: 50,
      },
    })
    await until(
      () => viewOf(round.h, round.id)?.line === LINE,
      () => round.room.did,
      30_000,
    )
    const first = round.its.given.length
    await round.room.goes()
    await round.reaches('done')
    const again = round.its.given.slice(first)
    for (const path of DESIGN) expect(given(again, path)).toBeGreaterThan(0)
  })

  it('is there after a restart of our server, and Carry on', async () => {
    const round = await piRound([[say(LINE), works], made()], { before })
    await until(
      () => viewOf(round.h, round.id)?.line === LINE,
      () => round.its.did,
      30_000,
    )
    round.stop()
    await round.reaches('stopped')
    const first = round.its.given.length
    const after = restarted(round)
    await after.reaches('done')
    for (const path of DESIGN) expect(given(round.its.given.slice(first), path)).toBe(1)
  })

  it('without one, what is put beside the work is what it was', async () => {
    const { its, reaches } = await piRound([[{ say: 'x' }]])
    await reaches('needs-you')
    // What one `put` gives: each path, and then its bytes.
    const from = its.given.indexOf('/job/brief.md')
    expect([its.given[from], its.given[from + 2]]).toEqual([
      '/job/brief.md',
      '/home/agent/.pi/agent/skills/blueprint/SKILL.md',
    ])
    expect(its.given.filter((one) => one.startsWith('/job/design'))).toEqual([])
    expect(its.given[its.given.indexOf('/job/brief.md') + 1]).not.toContain('design')
  })
})
