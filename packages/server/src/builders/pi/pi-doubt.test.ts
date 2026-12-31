import { describe, expect, it, vi } from 'vitest'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { BASE, viewOf } from '../../build/testing/harness.js'
import { diesNow, goesOn, nothingNew, type Died } from './crash.testing.js'
import { DONE_WORDS, made, piRound } from './pi-round.testing.js'
import { roomRound } from './pretend-rooms.testing.js'

/** A SAVE IN DOUBT: what the place is told, so that the platform keeps the one copy of the work for longer. */

const OTHERS = 'dddd'.padEnd(40, '0')
const PAGE = '<h1>Weeks</h1>\n'
const away = () => new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
const savingOf = ({ h, id }: Pick<Awaited<ReturnType<typeof piRound>>, 'h' | 'id'>) =>
  JSON.parse(h.store.latestRun(id)!.place!).saving

describe('each save', () => {
  it('is said to be in doubt before it is sent, and no more once it has landed', async () => {
    const at: boolean[][] = []
    const round = await piRound([made()], {
      commit: () => void at.push([...round.its.doubts]),
    })
    await round.reaches('done')
    expect(at).toEqual([[true]])
    expect(round.its.doubts).toEqual([true, false])
  })

  it.each([
    ['that was refused', 'REQUEST_INVALID', 400],
    ['that somebody else’s came before', 'SOURCE_CONFLICT', 409],
  ])('%s is in doubt no more', async (_, code, status) => {
    const round = await piRound([made(), [{ say: DONE_WORDS }]], {
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal(code, status)
      },
    })
    await round.reaches('done')
    expect(round.its.doubts).toEqual([true, false, true, false])
  })

  it.each([
    ['a wait of ours', () => new ModelError('MODEL_UNREACHABLE'), 'model'],
    ['a Carry on', away, 'platform'],
  ])('waits when that cannot be said, and is not sent: %s', async (_, fault, what) => {
    let failing = true
    const round = await piRound(
      [made(), [{ say: DONE_WORDS }]],
      {},
      {
        onPlace: ({ place }) => {
          const { doubt } = place
          place.doubt = async (run, is) => {
            if (failing && is) throw fault()
            return doubt(run, is)
          }
        },
      },
    )
    await round.reaches('needs-you', 'unreachable')
    expect(viewOf(round.h, round.id)?.needs).toMatchObject({ what })
    expect(round.h.attempts).toEqual([])
    // Nothing was sent, so there is nothing that we do not know of.
    expect(savingOf(round)).toBeNull()
    failing = false
    round.carryOn()
    await round.reaches('done')
    expect(round.h.commits).toHaveLength(1)
  })

  it('that landed is done, though it cannot be said: only our log has that', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const round = await piRound(
      [made()],
      {},
      {
        onPlace: ({ place }) => {
          place.doubt = async (_run, is) => {
            if (!is) throw away()
          }
        },
      },
    )
    await round.reaches('done')
    expect(round.h.commits).toHaveLength(1)
    expect(warned.mock.calls.flat().join('\n')).toMatch(/in doubt/)
    warned.mockRestore()
  })
})

describe('a save whose answer was lost', () => {
  /** The first save lands, and nobody hears it. `then`: what the later ones meet. */
  async function lost(turns = 4, then: (n: number) => void = () => {}) {
    const files: Record<string, string> = {}
    const round = await piRound(
      [made(PAGE), ...Array.from({ length: turns }, () => [{ say: 'All was there.' }])],
      {
        files,
        commit: (n) => {
          if (n === 1) {
            files['public/weeks.html'] = PAGE
            throw away()
          }
          then(n)
          throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
        },
        tree: () => ({ commitSha: 'public/weeks.html' in files ? OTHERS : BASE }),
      },
    )
    await round.reaches('needs-you', 'unreachable')
    return round
  }

  it('leaves the mark; it goes when we learn that it had landed', async () => {
    const round = await lost(1)
    expect(round.its.doubts).toEqual([true])
    round.carryOn()
    await round.reaches('done')
    expect(round.its.doubts).toEqual([true, false])
  })

  it('and keeps it while nobody can say, though the platform is asked', async () => {
    const round = await lost(2, (n) => {
      if (n === 2) throw away()
    })
    round.carryOn()
    await round.reaches('needs-you', 'unreachable')
    expect(round.its.doubts).not.toContain(false)
    expect(savingOf(round)).not.toBeNull()
    round.carryOn()
    await round.reaches('done')
    expect(round.its.doubts.at(-1)).toBe(false)
  })

  it('a later one that is refused leaves the mark of the earlier', async () => {
    const round = await piRound(
      [
        made(PAGE),
        [{ write: 'a.js', text: 'export {}\n' }, { say: DONE_WORDS }],
        made('z'),
      ],
      {
        commit: (n) => {
          if (n === 1) throw away()
          if (n === 2) {
            expect(round.its.doubts).toEqual([true, true])
            throw new PlatformRefusal('REQUEST_INVALID', 400)
          }
          // Still marked, though that one was refused.
          expect(round.its.doubts).toEqual([true, true, true])
        },
      },
    )
    await round.reaches('needs-you', 'unreachable')
    round.carryOn()
    await round.reaches('done')
    expect(round.its.doubts).toEqual([true, true, true, false])
  })

  it('when it had not landed after all, the mark goes with the doubt', async () => {
    const round = await piRound(
      [made(), [{ remove: 'public/weeks.html' }, { say: 'x' }], made()],
      {
        commit: (n) => {
          if (n === 1) throw away()
          if (n === 2) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
        },
      },
    )
    await round.reaches('needs-you', 'unreachable')
    // Forgotten at a Stop, what pi said of it is asked for again: so pi may change it once more.
    round.stop()
    await round.reaches('stopped')
    round.carryOn()
    await round.reaches('done')
    expect(round.its.doubts).toEqual([true, false, true, false])
  })

  it('and our server dies: the room is still marked, and Carry on finds the work', async () => {
    const has: { died?: Died } = {}
    const round = await piRound([made(PAGE)], {
      commit: () => {
        expect(round.its.doubts).toEqual([true])
        has.died = diesNow(round.h, round.its, round.id, [[{ say: 'All was there.' }]])
      },
    })
    await round.reaches('done')
    const files = { 'public/weeks.html': PAGE }
    const after = goesOn(has.died!, {
      head: 'c1'.padEnd(40, '0'),
      files,
      commit: nothingNew(files),
    })
    await after.reaches('done')
    expect(after.h.commits).toEqual([])
    expect(has.died!.its.doubts).toEqual([false])
  })
})

describe('in a room', () => {
  it('the platform is told, around the commit; and a room in doubt is not taken away though the work is done', async () => {
    const seen: string[] = []
    let first = true
    const round = await roomRound([made(), [{ say: 'x' }]], {
      commit: () => {
        seen.push(...round.room.did.filter((one) => one.includes('inDoubt')), 'commit')
        if (!first) return
        first = false
        throw away()
      },
    })
    await round.reaches('needs-you', 'unreachable')
    expect(seen).toEqual(['set {"inDoubt":true}', 'commit'])
    round.stop()
    await round.reaches('stopped')
    round.h.rounds.setAside(round.conversation)
    expect(round.builder.places!.unsaved(round.h.store.latestRun(round.id)!.place!)).toBe(
      true,
    )
    expect(round.room.did).not.toContain('remove')
    expect(round.room.sets.filter((to) => to.inDoubt === false)).toEqual([])
  })

  it('that the platform has removed as the mark is asked for: we wait, and the work begins again', async () => {
    let removed = false
    const round = await roomRound(
      [made(), made()],
      { waits: { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, lineMs: 50 } },
      {
        over: (real) => ({
          async set(token, id, to) {
            if (to.inDoubt === true && !removed) {
              removed = true
              await round.room.goes()
            }
            return real.set(token, id, to)
          },
        }),
      },
    )
    await round.reaches('done')
    await round.forgotten()
    expect(round.h.commits).toHaveLength(1)
    expect(round.its.resumed()).toEqual([null, null])
  })
})
