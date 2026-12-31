import { describe, expect, it } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import { ALICE, TOKEN, until, untilStatus, viewOf } from '../testing/harness.js'
import {
  away,
  begun,
  down,
  NEVER,
  none,
  problems,
  QUICK,
  rowsOf,
  shown,
  waiting,
} from '../testing/room-waits.js'

/** The model session of a leg that waits for a room (room-wait.test.ts), or whose room is refused for it. */

describe('the session of a leg that waits', () => {
  it.each([
    ['in line', waiting],
    ['with none to be had', none()],
  ])(
    'near its end is renewed for what is left, and never else (%s)',
    async (_, answer) => {
      let at = Date.parse('2026-12-30T10:00:00.000Z')
      const { h, id, asked, opens } = await begun([answer], {
        waits: { ...QUICK, againMs: [5] },
        spent: [0],
        now: () => new Date(at),
      })
      await asked(4)
      expect(h.sessionStarts).toHaveLength(1)
      at += 226 * 60_000
      await until(
        () => h.sessionStarts.length === 2,
        () => h.did,
      )
      await asked(opens.length + 3)
      expect(h.sessionStarts.map((s) => s.options)).toEqual([
        { capUsd: 2, durationMinutes: 240 },
        { capUsd: 2, durationMinutes: 240 },
      ])
      expect(h.ended).toEqual(['session-1'])
      expect(opens.at(-1)).toMatchObject({ sessionId: 'session-2', key: 'sk-test-key-2' })
      // Kept, so that a restart can end it; and traced, though a try that waits is not.
      expect(h.store.latestRun(id)!.sessionIds).toEqual(['session-1', 'session-2'])
      const traced = rowsOf(h, id) as { operation?: string }[]
      expect(traced.filter((r) => r.operation === 'startAgentSession')).toHaveLength(2)
      expect(traced.filter((r) => r.operation === 'endAgentSession')).toHaveLength(1)
    },
  )

  it('ended, and its next not started since the platform is away: its end is traced, though the try waits on', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id, asked, opens } = await begun([none()], {
      waits: { ...QUICK, againMs: [5] },
      startFails: (n) => (n === 1 ? away() : undefined),
      now: () => new Date(at),
    })
    await asked(2)
    at += 226 * 60_000
    await until(
      () => h.sessionStarts.length === 2,
      () => h.did,
    )
    await asked(opens.length + 1)
    const traced = rowsOf(h, id) as { operation?: string }[]
    expect(traced.filter((r) => r.operation === 'endAgentSession')).toHaveLength(1)
    expect(shown(h)).toEqual(['working', 'rooms'])
  })

  it('in line, and its next cannot be started for the models: that is the models’ wait', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id, needs } = await begun([waiting], {
      waits: { ...QUICK, lineMs: 20, againMs: [NEVER] },
      startFails: (n) => (n === 0 ? undefined : down()),
      now: () => new Date(at),
    })
    await needs('line')
    at += 226 * 60_000
    await needs('unreachable')
    expect(viewOf(h, id)?.needs).toMatchObject({ what: 'model', resumes: true })
    expect(problems(h)).toHaveLength(1)
  })

  describe.each(['ROOM_SESSION_INVALID', 'ROOM_KEY_MISMATCH'])(
    'refused by %s',
    (code) => {
      const refused = () => new PlatformRefusal(code, 409)

      it('is ended, and another started for what is left of its cap', async () => {
        const { h, id, opens } = await begun([refused(), 'room'], { spent: [0.5] })
        await untilStatus(h, id, 'done')
        expect(h.sessionStarts.map((s) => s.options)).toEqual([
          { capUsd: 2, durationMinutes: 240 },
          { capUsd: 1.5, durationMinutes: 240 },
        ])
        expect(opens.map((o) => o.sessionId)).toEqual(['session-1', 'session-2'])
        expect(problems(h)).toEqual([])
        expect(shown(h)).toEqual(['working', 'done'])
      })

      it('twice: said as any refusal, and no third is started; Carry on may try once more', async () => {
        const { h, id, needs } = await begun([refused()])
        await needs('refused')
        expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code })
        expect(h.sessionStarts).toHaveLength(2)
        h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
        await until(
          () => h.sessionStarts.length === 3 && !h.hub.busy(id),
          () => h.did,
        )
        expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code })
      })

      it.each(['what it spent is not said', 'its sessions cannot be read'])(
        'and %s, once: the wait goes on, and the next try renews it',
        async (what) => {
          const spent: (number | null)[] = [null]
          const unread = what === 'its sessions cannot be read'
          const mended = async () => {
            spent[0] = 0.5
            throw refused()
          }
          const { h, id } = await begun([waiting, refused(), mended, 'room'], {
            spent,
            endReason: () => {
              if (unread && spent[0] === null) throw away()
              return null
            },
          })
          await untilStatus(h, id, 'done')
          expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
          expect(problems(h)).toEqual([])
          expect(h.sessionStarts.map((s) => s.options)).toEqual([
            { capUsd: 2, durationMinutes: 240 },
            { capUsd: 1.5, durationMinutes: 240 },
          ])
          expect(h.ended.slice(0, 1)).toEqual(['session-1'])
        },
      )

      it.each([
        ['is not said', { spent: [null] }],
        ['cannot be read', { listFails: away }],
      ])(
        'and what it spent %s: a press of Carry on ends it, and begins a whole cap',
        async (_, options) => {
          const { h, id, needs } = await begun([refused(), refused(), 'room'], options)
          await needs('unreachable')
          expect(h.sessionStarts).toHaveLength(1)
          h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
          await untilStatus(h, id, 'done')
          expect(h.sessionStarts.map((s) => s.options)).toEqual([
            { capUsd: 2, durationMinutes: 240 },
            { capUsd: 2, durationMinutes: 240 },
          ])
          expect(h.ended[0]).toBe('session-1')
        },
      )

      it('and what it spent is not said, at a try of ours after a press: it waits, and starts no other', async () => {
        const { h, id, needs, asked } = await begun(
          [new PlatformRefusal('SOMETHING_ELSE', 409), waiting, refused()],
          { spent: [null] },
        )
        await needs('refused')
        h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
        await asked(5)
        expect(viewOf(h, id)?.needs?.kind).toBe('line')
        expect(h.sessionStarts).toHaveLength(1)
      })

      it('after one that was only near its end: that was no renewal of this kind, so it has its one', async () => {
        let at = Date.parse('2026-12-30T10:00:00.000Z')
        const late = async () => {
          at += 226 * 60_000
          return waiting
        }
        const { h, id } = await begun([late, waiting, refused(), 'room'], {
          now: () => new Date(at),
        })
        await untilStatus(h, id, 'done')
        expect(h.sessionStarts).toHaveLength(3)
        expect(problems(h)).toEqual([])
      })

      it('once, then in line, then again: refused, for no session is started at every try', async () => {
        const { h, id, needs } = await begun([refused(), waiting, refused()])
        await needs('refused')
        expect(h.sessionStarts).toHaveLength(2)
        expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code })
      })
    },
  )

  it('refused because the platform withdrew our model: they are asked first, as ever', async () => {
    const { h, id, needs } = await begun(
      [new PlatformRefusal('ROOM_SESSION_INVALID', 409), 'room'],
      {
        endReason: () => 'models_withdrawn',
        modelsOf: (n) => (n === 0 ? ['default-chat-large'] : ['default-chat-onprem']),
      },
    )
    await needs('withdrawn')
    expect(h.commits).toEqual([])
    expect(viewOf(h, id)?.status).toBe('needs-you')
  })
})
