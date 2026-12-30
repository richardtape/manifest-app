import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import {
  ALICE,
  NEW_TOKEN,
  startedRound,
  TOKEN,
  until,
  untilStatus,
  viewOf,
  type H,
} from '../testing/harness.js'
import { pretend } from '../testing/pretend.js'
import { away, begun, problems, QUICK, shown, waiting } from '../testing/room-waits.js'

/** A conversation's token that may open no room, or that is another than the one its session was started with. */

const forbidden = () => new PlatformRefusal('FORBIDDEN', 403, 'req-1')
const FULL = { capUsd: 2, durationMinutes: 240 }
const optionsOf = (h: H) => h.sessionStarts.map(({ options }) => options)
/** What the person's page does: a token handed over, and Carry on. */
function handedOver(h: H, id: string, token = NEW_TOKEN) {
  h.tokens.put(id, token)
  h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, token)
}

describe('a token that may open no room', () => {
  it('is dropped, and with another the work is done: no problem, and nothing said of it', async () => {
    const { h, id, opens, needs } = await begun([forbidden(), 'room'])
    await needs('token')
    expect(h.tokens.get(id)).toBeUndefined()
    expect(viewOf(h, id)).toMatchObject({ needs: { kind: 'token' }, reference: null })
    handedOver(h, id)
    await untilStatus(h, id, 'done')
    expect(opens.map(({ token }) => token)).toEqual([TOKEN, NEW_TOKEN])
    expect(shown(h)).toEqual(['working', 'token', 'working', 'done'])
    expect(problems(h)).toEqual([])
  })

  it('found in the middle of a wait: the same, and then they are in line again', async () => {
    const { h, id, needs } = await begun([waiting, forbidden(), waiting, 'room'])
    await needs('token')
    expect(h.tokens.get(id)).toBeUndefined()
    handedOver(h, id)
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual([
      'working',
      'line',
      'token',
      'working',
      'line',
      'working',
      'done',
    ])
    expect(problems(h)).toEqual([])
  })

  it('and the one handed over since may not either: refused, and no third is asked for', async () => {
    const { h, id, opens, needs } = await begun([forbidden()])
    await needs('token')
    handedOver(h, id)
    await needs('refused')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'FORBIDDEN' })
    expect(viewOf(h, id)?.reference).not.toBeNull()
    expect(problems(h)).toMatchObject([
      { code: 'FORBIDDEN', platform_request_id: 'req-1' },
    ])
    // Kept: so the page's Carry on finds one, and mints none.
    expect(h.tokens.get(id)).toBe(NEW_TOKEN)
    handedOver(h, id)
    await until(
      () => opens.length === 3 && !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'FORBIDDEN' })
    expect(h.tokens.get(id)).toBe(NEW_TOKEN)
  })

  it('nor after a Stop, which forgets the round', async () => {
    const { h, id, conversation, needs } = await begun([forbidden()])
    await needs('token')
    handedOver(h, id)
    await needs('refused')
    h.rounds.stop(conversation)
    handedOver(h, id)
    await needs('refused')
    expect(h.tokens.get(id)).toBe(NEW_TOKEN)
  })

  it('but once there was a room, a later refusal has its one new token again', async () => {
    const { h, id, needs } = await begun([forbidden(), 'room', forbidden(), 'room'], {
      work: [new PlatformRefusal('SOMETHING_ELSE', 409)],
    })
    await needs('token')
    handedOver(h, id)
    await needs('refused')
    handedOver(h, id)
    await needs('token')
    handedOver(h, id, TOKEN)
    await untilStatus(h, id, 'done')
  })

  it('any other call that is forbidden says nothing of the token', async () => {
    const { h, id, needs } = await begun(['room'], { work: [forbidden()] })
    await needs('refused')
    expect(h.tokens.get(id)).toBe(TOKEN)
  })
})

describe('another token at Carry on, for a builder that works in a room', () => {
  it('its session is ended by the token that started it, and the next has what is left of its cap', async () => {
    const ends: string[][] = []
    const { h, id, opens, needs } = await begun([forbidden(), 'room'], {
      spent: [0.5],
      ending: (token, session) => void ends.push([token, session]),
    })
    await needs('token')
    handedOver(h, id)
    await untilStatus(h, id, 'done')
    expect(ends).toEqual([
      [TOKEN, 'session-1'],
      [NEW_TOKEN, 'session-2'],
    ])
    expect(h.sessionStarts).toEqual([
      { token: TOKEN, options: FULL },
      { token: NEW_TOKEN, options: { ...FULL, capUsd: 1.5 } },
    ])
    expect(opens.at(-1)).toMatchObject({ token: NEW_TOKEN, sessionId: 'session-2' })
  })

  it.each([
    ['fails', () => Promise.reject(away())],
    ['is never answered', () => new Promise<void>(() => undefined)],
  ])('that its end %s holds nothing up', async (_, first) => {
    const { h, id, needs } = await begun([forbidden(), 'room'], {
      ending: (_token, session) => (session === 'session-1' ? first() : undefined),
    })
    await needs('token')
    handedOver(h, id)
    await untilStatus(h, id, 'done')
  })

  it.each([
    ['is not said', () => null],
    [
      'cannot be read',
      () => {
        throw away()
      },
    ],
  ])(
    'what it spent %s: the next has a whole cap, and nobody is asked',
    async (_, said) => {
      const { h, id, needs } = await begun([forbidden(), 'room'], {
        spent: [null],
        endReason: said,
      })
      await needs('token')
      handedOver(h, id)
      await untilStatus(h, id, 'done')
      expect(optionsOf(h)).toEqual([FULL, FULL])
      expect(shown(h)).toEqual(['working', 'token', 'working', 'done'])
    },
  )

  it('all of it is spent: they are asked, as ever, and what they say brings a whole one', async () => {
    const { h, id, needs } = await begun([forbidden(), 'room'], { spent: [2] })
    await needs('token')
    handedOver(h, id)
    await needs('checkpoint')
    expect(h.sessionStarts).toHaveLength(1)
    handedOver(h, id)
    await untilStatus(h, id, 'done')
    expect(optionsOf(h)).toEqual([FULL, FULL])
  })

  it('after a checkpoint: a whole cap, and the spent session is ended by its own token', async () => {
    const ends: string[][] = []
    const { h, id, needs } = await begun(['room'], {
      work: [new ModelError('MODEL_BUDGET_EXHAUSTED', 429)],
      spent: [2],
      ending: (token, session) => void ends.push([token, session]),
    })
    await needs('checkpoint')
    handedOver(h, id)
    await untilStatus(h, id, 'done')
    expect(ends[0]).toEqual([TOKEN, 'session-1'])
    expect(optionsOf(h)).toEqual([FULL, FULL])
  })

  it('the same token: the same session goes on', async () => {
    const { h, id, needs } = await begun(['room'], {
      work: [new PlatformRefusal('SOMETHING_ELSE', 409)],
    })
    await needs('refused')
    handedOver(h, id, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.sessionStarts).toHaveLength(1)
  })
})

it('a builder that works in no room keeps its session, whatever the token', async () => {
  const { builder } = pretend(async () => ({ kind: 'limit', reason: null }))
  const { h, id } = await startedRound({ script: {}, builder, waits: QUICK })
  await untilStatus(h, id, 'needs-you')
  handedOver(h, id)
  await until(
    () => h.trees() === 2 && !h.hub.busy(id),
    () => h.did,
  )
  expect(h.sessionStarts).toHaveLength(1)
  expect(h.ended).toEqual([])
})
