import { describe, expect, it } from 'vitest'
import type { Pipe, Place } from '../builders/index.js'
import { asking, isSession } from './asking.js'
import type { Programs } from './programs.js'

/** A CONVERSATION'S ID IS A STRANGER'S, and goes into a command (`--session <id>`) and into our store. */
const OPTION = '--append-system-prompt'
const LONG = 'a'.repeat(5_000)

describe('a conversation’s id', () => {
  it('as pi makes one, and as we name one, is one', () => {
    for (const id of ['019b6f0e-7b1e-7c52-9d3e-0a4b5c6d7e8f', 'ideas', 'a'.repeat(100)])
      expect(isSession(id), id).toBe(true)
  })

  it.each([
    ['one that a command would take for an option', OPTION],
    ['one of 5,000 letters', LONG],
    ['one letter too many', 'a'.repeat(101)],
    ['a short option', '-p'],
    ['none', ''],
    ['two lines', 'a\nb'],
    ['one with a blank', 'a b'],
    ['a path', '../a'],
    ['no text', 7],
  ])('%s is none', (_, id) => expect(isSession(id)).toBe(false))

  it.each([
    ['its own', 'its-own', ['its-own']],
    ['an option', OPTION, []],
    ['5,000 letters', LONG, []],
  ])('pi says %s as it begins: what we are told of it', async (_, id, told) => {
    const say = (event: object) => JSON.stringify(event)
    const pipe = {
      lines: (async function* () {
        yield say({ type: 'session', id })
        yield say({ type: 'message_end', message: { role: 'user', content: [] } })
      })(),
    } as unknown as Pipe
    const pi = asking({
      ...{ work: 'w', model: 'm', system: '', during: (what) => what },
      place: { heard: () => () => undefined } as unknown as Place,
      programs: { start: () => pipe, gone: async () => 0 } as unknown as Programs,
      ...{ heard: () => undefined, stuck: () => undefined },
      timing: { lookMs: 1_000, quietMs: 60_000, stuckMs: 60_000 },
    })
    const began: string[] = []
    const ended = await pi.ask('one', 'Draw.', [], (session) => void began.push(session))
    expect(began).toEqual(told)
    expect(ended.hasBegun).toBe(told.length > 0)
  })
})
