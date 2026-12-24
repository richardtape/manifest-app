import { describe, expect, it } from 'vitest'
import { BASE, until, viewOf } from '../../build/testing/harness.js'
import { diesNow, goesOn, type Died } from './crash.testing.js'
import { DONE_WORDS, LINE, made, piRound, say, works } from './pi-round.testing.js'
import type { Pretended, Step } from './pretend-place.testing.js'

const OTHERS = 'dddd'.padEnd(40, '0')
const PAGE = '<h1>Weeks</h1>\n'
const FINISHES: Step[][] = [[{ say: 'All was there already.' }]]
/** What the person reads of the pages: the one that changed, and in whose words. */
const told = (h: Parameters<typeof viewOf>[0], id: string) =>
  viewOf(h, id)!.steps[0]!.exact

describe('our server dies', () => {
  it('while pi writes: pi goes on in its conversation, and the page is saved whole', async () => {
    const round = await piRound([
      [
        { say: 'Beginning.' },
        { write: 'public/weeks.html', text: 'half' },
        say(LINE),
        works,
      ],
    ])
    await until(
      () => viewOf(round.h, round.id)?.line === LINE,
      () => round.its.did,
      30_000,
    )
    const died = diesNow(round.h, round.its, round.id, [made('half and the rest\n')])
    const after = goesOn(died)
    await after.reaches('done')
    expect(died.its.prompts()).toEqual([expect.stringMatching(/^The work had stopped/)])
    expect(after.h.commits.map(({ changes }) => changes)).toEqual([
      [{ op: 'write', path: 'public/weeks.html', content: 'half and the rest\n' }],
    ])
    round.stop()
    await round.reaches('stopped')
  })

  it.each(['before', 'after'])(
    'just %s the workspace says that their commit is merged: pi is told what overlaps, and no mark is saved',
    async (when) => {
      const files: Record<string, string> = {}
      let head = BASE
      const at: { died?: Died; its?: Pretended } = {}
      const round = await piRound(
        [
          [
            { say: 'x' },
            { write: 'public/weeks.html', text: 'ours\n' },
            say(LINE),
            works,
          ],
          [works],
        ],
        { files, tree: () => ({ commitSha: head }) },
        {
          onPlace: (its) => {
            const { put } = its.place
            its.place.put = async (run, list) => {
              const now = () => {
                if (
                  head === OTHERS &&
                  !at.died &&
                  list.some((f) => f.path === '/job/app')
                )
                  at.died = diesNow(round.h, its, round.id, [
                    [{ write: 'public/weeks.html', text: 'both\n' }, { say: DONE_WORDS }],
                  ])
              }
              if (when === 'before') now()
              await put(run, list)
              now()
            }
          },
        },
      )
      await until(
        () => viewOf(round.h, round.id)?.line === LINE,
        () => round.its.did,
        30_000,
      )
      round.stop()
      await round.reaches('stopped')
      files['public/weeks.html'] = 'theirs\n'
      head = OTHERS
      round.carryOn()
      await until(
        () => at.died !== undefined,
        () => round.its.did,
        30_000,
      )
      const after = goesOn(at.died!, { head, files })
      await after.reaches('done')
      expect(at.died!.its.prompts()[0]).toMatch(
        /Somebody else changed the app[^]*"public\/weeks\.html"/,
      )
      expect(after.h.commits.flatMap(({ changes }) => changes)).toEqual([
        { op: 'write', path: 'public/weeks.html', content: 'both\n' },
      ])
      await round.told(2)
      round.stop()
      await round.reaches('stopped')
    },
  )

  /** A round whose page lands, and a server that dies at a moment of it. */
  async function landing(at: 'as it lands' | 'answered' | 'kept' | 'taken') {
    const has: { died?: Died } = {}
    const dies = () => {
      has.died ??= diesNow(round.h, round.its, round.id, FINISHES)
    }
    const round = await piRound(
      [made(PAGE)],
      {
        ...(at === 'as it lands' ? { commit: dies } : {}),
        ...(at === 'answered' ? { sensitive: () => (dies(), []) } : {}),
      },
      {
        onPlace: ({ place }) => {
          const { put } = place
          place.put = async (run, list) => {
            const ours = list.some(({ bytes }) => bytes.toString().startsWith('c1000'))
            // `keep` has been, and the workspace has not taken the commit.
            if (at === 'kept' && list.some(({ path }) => path.startsWith('/job/apps/c1')))
              dies()
            await put(run, list)
            if (at === 'taken' && ours) dies()
          }
        },
      },
    )
    await round.reaches('done')
    return has.died!
  }

  it.each(['as it lands', 'answered', 'kept', 'taken'] as const)(
    'when a commit is %s: it is made once, and what the person reads of it is true',
    async (at) => {
      const died = await landing(at)
      const after = goesOn(died, {
        head: 'c1'.padEnd(40, '0'),
        files: { 'public/weeks.html': PAGE },
      })
      await after.reaches('done')
      expect(after.h.commits).toEqual([])
      expect(told(after.h, died.id)).toEqual([DONE_WORDS, 'public/weeks.html'])
      expect(viewOf(after.h, died.id)!.steps[0]!.changed).toBe(
        at === 'as it lands' || at === 'answered' ? DONE_WORDS : 'All was there already.',
      )
      expect(died.its.prompts()).toHaveLength(1)
      const [row] = after.h.store.runsWithPlace()
      expect(row === undefined ? null : JSON.parse(row.place).saving).toBeNull()
    },
  )
})
