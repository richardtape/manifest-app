import { describe, expect, it, vi } from 'vitest'
import {
  answers,
  assistant,
  byHand,
  LINE,
  QUESTION,
  request,
  settled,
  SETTLED,
  theirs,
  until,
  wait,
} from './by-hand.testing.js'
import { ASK, SAY } from './kit/agent/lib/asks.js'
import { LOST } from './recovery.js'
import type { PiEvents } from './rpc.js'

const command = {
  type: 'tool_execution_start',
  toolCallId: 't',
  toolName: 'bash',
  args: {},
}
const saying = { ...command, toolCallId: 's', toolName: 'say' }
const working = { isStreaming: true, isCompacting: false }
const idle = { isStreaming: false, isCompacting: false }

describe('a stray word with no line feed, in front of a record of pi’s', () => {
  it('before `agent_settled`: the prompt ends', async () => {
    const { prompt, ok, line, raw } = byHand()
    const ended = prompt('Go.')
    await ok('prompt')
    await line(assistant('Done.'))
    await raw('x')
    await line(SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('before the answer to the prompt: it was taken, and ends when pi settles', async () => {
    const { prompt, ok, line, raw } = byHand()
    const ended = prompt('Go.')
    await raw('listening on {"type":')
    await ok('prompt')
    await line(assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('before a dialog: it is answered', async () => {
    const { prompt, ok, line, raw, sent, on } = byHand()
    void prompt('Go.')
    await ok('prompt')
    await raw('x')
    await line(request('a', SAY, LINE))
    expect(on.say).toHaveBeenCalledWith(LINE.line)
    expect(answers(sent)).toEqual([{ shown: true }])
  })
  it('a line of a million beginnings costs no more than a few tries', async () => {
    const { prompt, ok, raw, times } = byHand()
    void prompt('Go.')
    await ok('prompt')
    const parse = vi.spyOn(JSON, 'parse')
    try {
      await raw(`${'{"type":'.repeat(1_000_000)}\n`)
      await until(() => times('get_state') > 0)
      expect(parse.mock.calls.length).toBeLessThan(30)
    } finally {
      parse.mockRestore()
    }
  })
})

describe('a record of pi’s that is lost whole', () => {
  /** Over the most a line may be here: nothing of it is kept, nor of what follows on its line. */
  const flood = 'x'.repeat(1_500)
  const lossy = (over: Partial<PiEvents> = {}, patience = 200) =>
    byHand(over, { patience }, 1_000)

  it('`agent_settled`: pi is asked, and says it has nothing to do', async () => {
    const { prompt, ok, line, raw, times } = lossy()
    const ended = prompt('Go.')
    await ok('prompt')
    await line(assistant('Done.'))
    await raw(flood)
    await line(SETTLED)
    expect(times('get_state')).toBe(1)
    await ok('get_state', idle)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('`agent_settled` after a failed answer: still an error', async () => {
    const { prompt, ok, line, raw } = lossy()
    const ended = prompt('Go.')
    await ok('prompt')
    await line(assistant('', 'error', { errorMessage: 'no more' }))
    await raw(flood)
    await line(SETTLED)
    await ok('get_state', idle)
    expect(await ended).toMatchObject({ ended: 'error', error: 'no more' })
  })
  it('the answer to the prompt: pi at work stands in for it', async () => {
    const { prompt, ok, line, raw } = lossy()
    const ended = prompt('Go.')
    await raw(flood)
    await ok('prompt')
    await ok('get_state', working)
    await line(assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('the answer to the prompt: its own words coming back stand in for it', async () => {
    const { prompt, ok, line, raw } = lossy()
    const ended = prompt('Go.')
    await raw(flood)
    await ok('prompt')
    await line(theirs('Go.'), assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('the answer to a prompt pi refused: idle twice, a while apart, is an error', async () => {
    const { prompt, ok, raw, times } = lossy()
    let done = false
    const ended = prompt('Go.').finally(() => (done = true))
    await raw(flood)
    await ok('prompt')
    await ok('get_state', idle)
    expect(done).toBe(false)
    await until(() => times('get_state') === 2)
    await ok('get_state', idle)
    expect(await ended).toEqual({ ended: 'error', last: null, error: LOST.prompt })
  })
  it('the answer to a prompt pi was only about to begin: it goes on', async () => {
    const { prompt, ok, line, raw, times } = lossy()
    const ended = prompt('Go.')
    await raw(flood)
    await ok('prompt')
    await ok('get_state', idle)
    await until(() => times('get_state') === 2)
    await ok('get_state', working)
    await line(assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('the answer to our own question, or one that says nothing: it is asked again', async () => {
    const { prompt, ok, line, raw, times } = lossy()
    const ended = prompt('Go.')
    await ok('prompt')
    await raw(flood)
    await line(SETTLED)
    await raw(flood)
    await ok('get_state', idle)
    await until(() => times('get_state') === 2)
    await ok('get_state', { isStreaming: 'no' })
    await until(() => times('get_state') === 3)
    await ok('get_state', idle)
    expect((await ended).ended).toBe('settled')
  })
  it('a dialog: pi would wait for ever, so it is stopped, and that is an error', async () => {
    const { prompt, ok, line, raw, times, on } = lossy()
    const ended = prompt('Go.')
    await ok('prompt')
    await line(saying)
    await raw(flood)
    await line(request('a', SAY, LINE))
    await ok('get_state', working)
    expect(times('abort')).toBe(0)
    await until(() => times('get_state') === 2)
    await ok('get_state', working)
    expect(times('abort')).toBe(1)
    await line({ ...SETTLED, aborted: true })
    expect(await ended).toEqual({ ended: 'error', last: null, error: LOST.dialog })
    expect(on.say).not.toHaveBeenCalled()
  })
  it('a dialog that was read is not taken for lost, however long we take to answer', async () => {
    let answer: (said: { goOnWith: string }) => void = () => undefined
    const { prompt, ok, line, times } = lossy({
      ask: () => new Promise((done) => (answer = done)),
    })
    void prompt('Go.')
    await ok('prompt')
    await line({ ...saying, toolName: 'ask_instructor' })
    await line(request('a', ASK, QUESTION), 'x')
    await ok('get_state', working)
    await wait(500)
    expect(times('get_state')).toBe(1)
    expect(times('abort')).toBe(0)
    answer({ goOnWith: 'Monday' })
  })
  it('the answer to a message: it is still taken back before the prompt ends', async () => {
    const { prompt, steer, ok, line, raw, times } = lossy()
    const ended = prompt('Go.')
    await ok('prompt')
    const given = steer('In bold.')
    await raw(flood)
    await ok('steer')
    await ok('get_state', working)
    await line(SETTLED)
    await until(() => times('clear_queue') === 1)
    await ok('clear_queue')
    expect(await given).toBe(false)
    expect((await ended).ended).toBe('settled')
  })
  it('`agent_settled` after we told pi to stop: its pipe stays open', async () => {
    const { prompt, abort, ok, line, raw, end } = lossy({}, 2_000)
    const ended = prompt('Go.')
    await ok('prompt')
    const stopped = abort()
    await raw(flood)
    await line(SETTLED)
    await ok('get_state', idle)
    await stopped
    expect((await ended).ended).toBe('settled')
    expect(end).not.toHaveBeenCalled()
  })
})

describe('bad lines while pi is at work', () => {
  it('end nothing while a long command runs, and pi is asked one thing at a time', async () => {
    const { prompt, ok, line, times } = byHand({}, { patience: 200 })
    let done = false
    const ended = prompt('Go.').finally(() => (done = true))
    await ok('prompt')
    await line(command)
    for (let n = 0; n < 20; n += 1) await line('GET / 200', '{"type":', 'x')
    expect(times('get_state')).toBeLessThanOrEqual(3)
    for (let n = 0; n < 4; n += 1) {
      const asked = times('get_state')
      await ok('get_state', working)
      await line('GET / 200')
      await until(() => times('get_state') > asked)
    }
    expect(done).toBe(false)
    expect(times('abort')).toBe(0)
    await line(assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it.each([
    ['at work, as it also says between two tries and after `agent_end`', working],
    ['shortening its conversation', { isStreaming: false, isCompacting: true }],
  ])('pi says it is %s: it has not settled', async (_what, state) => {
    const { prompt, ok, line } = byHand({}, { patience: 50 })
    let done = false
    void prompt('Go.').finally(() => (done = true))
    await ok('prompt')
    await line(assistant('', 'error'), { type: 'agent_end', messages: [] }, 'x')
    await ok('get_state', state)
    await wait(120)
    expect(done).toBe(false)
  })
  it('with no prompt under way ask nothing', async () => {
    const { line, sent } = byHand()
    await line('x', 'y')
    expect(sent).toEqual([])
  })
})

describe('where pi keeps the conversation, when its answer is lost', () => {
  it('is asked again', async () => {
    const { session, ok, raw, times } = byHand({}, { patience: 50 }, 1_000)
    const asked = session()
    await raw('x'.repeat(1_500))
    await ok('get_state')
    await until(() => times('get_state') === 2)
    await ok('get_state', { sessionFile: '/home/agent/sessions/one.jsonl' })
    expect(await asked).toBe('/home/agent/sessions/one.jsonl')
  })
})

describe('an answer of pi’s about how it was, read when something else is true', () => {
  /** An answer to the last command of this kind, for a chunk of several lines. */
  const answerOf = (
    sent: Record<string, unknown>[],
    type: string,
    data: object = {},
  ) => ({
    id: sent.filter((record) => record['type'] === type).at(-1)?.['id'],
    type: 'response',
    command: type,
    success: true,
    data,
  })
  const started = { disposition: 'started' }

  it('idle, and then `started` in the same chunk: the prompt has only begun', async () => {
    const { prompt, line, ok, sent, times } = byHand({}, { patience: 50 })
    let done = false
    const ended = prompt('Go.').finally(() => (done = true))
    await line('x')
    await line(answerOf(sent, 'get_state', idle), answerOf(sent, 'prompt', started))
    expect(done).toBe(false)
    // It is asked again, and what it says of the prompt it now has does count.
    await until(() => times('get_state') === 2)
    expect(done).toBe(false)
    await ok('get_state', idle)
    expect(await ended).toEqual({ ...settled, last: null })
  })
  it('idle, left over from the prompt before, does not end the next one', async () => {
    const { prompt, line, ok, sent } = byHand({}, { patience: 50 })
    const first = prompt('One.')
    await ok('prompt')
    await line('x')
    const old = answerOf(sent, 'get_state', idle)
    await line(SETTLED)
    await first
    let done = false
    const second = prompt('Two.').finally(() => (done = true))
    await line(old, answerOf(sent, 'prompt', started))
    expect(done).toBe(false)
    await line(assistant('Done.'), SETTLED)
    expect(await second).toEqual({ ...settled, last: 'Done.' })
  })
  it('at work, left over from the prompt before, does not say that the next one was taken', async () => {
    const { prompt, line, ok, sent } = byHand({}, { patience: 50 })
    const first = prompt('One.')
    await ok('prompt')
    await line('x')
    const old = answerOf(sent, 'get_state', working)
    await line(SETTLED)
    await first
    let done = false
    const second = prompt('Two.').finally(() => (done = true))
    await line(old)
    await line(SETTLED)
    expect(done).toBe(false)
    await ok('prompt', started)
    await line(assistant('Done.'), SETTLED)
    expect(await second).toEqual({ ...settled, last: 'Done.' })
  })
  it('idle, of a prompt that was taken before we asked, settles it at once', async () => {
    const { prompt, line, ok, sent, times } = byHand({}, { patience: 2_000 })
    const ended = prompt('Go.')
    await ok('prompt', started)
    await line('x')
    await line(assistant('Done.'), answerOf(sent, 'get_state', idle))
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
    expect(times('get_state')).toBe(1)
  })
  it('two that make us stop pi are a whole wait apart, however late the first one came', async () => {
    const patience = 200
    const { prompt, line, ok, times } = byHand({}, { patience })
    void prompt('Go.')
    await ok('prompt')
    await line(saying, 'x')
    await wait(150)
    await ok('get_state', working)
    const first = performance.now()
    await until(() => times('get_state') === 2)
    expect(performance.now() - first).toBeGreaterThan(patience * 0.8)
    await ok('get_state', working)
    expect(times('abort')).toBe(1)
  })
})
