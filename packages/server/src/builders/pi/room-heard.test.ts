import { describe, expect, it } from 'vitest'
import { doorLine } from './pretend-room.testing.js'
import { heardAtDoor } from './room-heard.js'

const its = {
  model: 'default-chat-large',
  costUsd: 0.0125,
  fallback: false,
  firstWordMs: 900,
  longestQuietMs: 20,
  status: 200,
}
const quiet = { firstWordMs: null, longestQuietMs: null }

describe('a line of a room’s door, as an answer to pi', () => {
  it('has the numbers that our own proxy gives', () => {
    expect(heardAtDoor(doorLine())).toEqual(its)
  })

  it.each<[string, Record<string, unknown>, object]>([
    // The gateway says no cost of a streamed answer, which pi's all are.
    ['no cost', { cost: undefined }, { costUsd: null }],
    ['a cost that is no number', { cost: 'much' }, { costUsd: null }],
    ['an empty cost', { cost: '' }, { costUsd: null }],
    ['a cost below nothing', { cost: '-1' }, { costUsd: null }],
    ['a cost without end', { cost: '1e999' }, { costUsd: null }],
    ['a small cost', { cost: '1.2e-05' }, { costUsd: 0.000012 }],
    ['a fallback that answered', { fallbacks: '1' }, { fallback: true }],
    ['no word of fallbacks', { fallbacks: undefined }, { fallback: false }],
    [
      'the gateway’s refusal: by the status and the kind of what was heard',
      { status: 429, heard: { ...quiet, status: 429, refused: 'budget_exceeded' } },
      { ...quiet, status: 429, refused: 'budget_exceeded' },
    ],
    [
      'a refusal in words that are no kind',
      { heard: { ...quiet, status: 500, refused: 'some words of theirs' } },
      { ...quiet, status: 500 },
    ],
    [
      'an answer that began well and broke off',
      { status: 200, cut: true, heard: { ...quiet, status: 502 } },
      { ...quiet, status: 502 },
    ],
    [
      'pi went away before it was answered',
      { status: undefined, cut: true, heard: { ...quiet, status: 499 } },
      { ...quiet, status: 499 },
    ],
  ])('%s', (_what, line, heard) => {
    expect(heardAtDoor(doorLine(line))).toEqual({ ...its, ...heard })
  })

  it.each<[string, unknown]>([
    ['the app’s', doorLine({ port: 'app' })],
    ['npm’s', doorLine({ port: 'mirror' })],
    // The door asked nobody: pi has its status and words, and says them itself.
    [
      'a refusal of the door’s own',
      doorLine({ heard: undefined, status: 403, why: 'x' }),
    ],
    ['a question too large for it', { port: 'agent', status: 413, why: 'x' }],
    ['the door busy', { port: 'agent', status: 503, why: 'busy' }],
    ['the list of models', { port: 'agent', path: '/v1/models', status: 200 }],
    ['an event', { event: 'app models', appModels: [] }],
    ['no model', doorLine({ model: undefined })],
    ['numbers that are none', doorLine({ heard: { firstWordMs: 'x', status: 200 } })],
    ['nothing', null],
    ['a text', 'port'],
    ['a list', [doorLine()]],
  ])('is none: %s', (_what, line) => {
    expect(heardAtDoor(line)).toBeNull()
  })
})
