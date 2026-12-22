import { describe, expect, it } from 'vitest'
import { createLastHeard } from './last-heard.js'

/** THE SLOWER MODEL: whether the last answer of the capable model's was the fallback's, just now. */
const CAPABLE = 'default-chat-large'
const MINUTE = 60_000

function setUp() {
  let at = Date.parse('2026-12-21T22:49:00.000Z')
  return { last: createLastHeard(() => at), pass: (ms: number) => void (at += ms) }
}

describe('the last answer our server heard', () => {
  it('nothing heard (a restart): nothing known', () => {
    expect(setUp().last.fellBack(CAPABLE)).toBe(false)
  })

  it('a fallback is known at once, and one usual answer clears it', () => {
    const { last } = setUp()
    last.heard(CAPABLE, true)
    expect(last.fellBack(CAPABLE)).toBe(true)
    last.heard(CAPABLE, false)
    expect(last.fellBack(CAPABLE)).toBe(false)
  })

  it('nobody answering is no smaller model at work: it clears it too', () => {
    const { last } = setUp()
    last.heard(CAPABLE, true)
    last.heard(CAPABLE, null)
    expect(last.fellBack(CAPABLE)).toBe(false)
  })

  it('less than ten minutes old, counted from the latest fallback; eleven minutes clears it', () => {
    const { last, pass } = setUp()
    last.heard(CAPABLE, true)
    pass(9 * MINUTE)
    expect(last.fellBack(CAPABLE)).toBe(true)
    last.heard(CAPABLE, true)
    pass(10 * MINUTE - 1)
    expect(last.fellBack(CAPABLE)).toBe(true)
    pass(1)
    expect(last.fellBack(CAPABLE)).toBe(false)
    last.heard(CAPABLE, true)
    pass(11 * MINUTE)
    expect(last.fellBack(CAPABLE)).toBe(false)
  })

  it('an app on another model by choice neither reads it, nor sets it, nor clears it', () => {
    const { last } = setUp()
    last.heard('default-chat-onprem', true)
    expect(last.fellBack(CAPABLE)).toBe(false)
    last.heard(CAPABLE, true)
    last.heard('default-chat-onprem', false)
    expect(last.fellBack(CAPABLE)).toBe(true)
    expect(last.fellBack('default-chat-onprem')).toBe(false)
  })
})
