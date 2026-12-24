import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  answers,
  assistant,
  byHand,
  events,
  LINE,
  QUESTION,
  request,
  SECRET,
  settled,
  SETTLED,
  theirs,
  until,
  wait,
} from './by-hand.testing.js'
import { ASK, SAY } from './kit/agent/lib/asks.js'
import { pretendPi, type PretendPi } from './pretend-pi.testing.js'
import { DROPPED, linesOf, talk, type PiEvents } from './rpc.js'

const started: PretendPi[] = []
/** Our side, and a pretend pi in a process of its own at the other end. */
function withPi(
  runs: object[][],
  over: Partial<PiEvents> = {},
  options = { patience: 20_000 },
) {
  const pi = pretendPi(runs)
  started.push(pi)
  const on = events(over)
  return { pi, on, ...talk(pi.pipe, on, options) }
}
afterEach(async () => {
  await Promise.all(started.splice(0).map((pi) => pi.kill()))
})

const ui = (title: string, asked: object) => ({
  ask: { title, placeholder: JSON.stringify(asked) },
})
describe('the lines from pi', () => {
  const read = async (chunks: (Buffer | string)[], most?: number) => {
    const lines: string[] = []
    const from = (async function* () {
      for (const chunk of chunks) yield Buffer.from(chunk as string)
    })()
    for await (const line of linesOf(from, most)) lines.push(line)
    return lines
  }

  it('are cut at a line feed alone, wherever the pieces of the stream end', async () => {
    expect(await read(['{"a":1}\n{"b"', ':2}\r\n\n{"c":3}\n'])).toEqual([
      '{"a":1}',
      '{"b":2}',
      '',
      '{"c":3}',
    ])
  })
  it('are not cut at U+2028, U+2029 or U+0085', async () => {
    const line = JSON.stringify({ text: 'one\u2028two\u2029three\u0085four' })
    expect(await read([`${line}\n`])).toEqual([line])
  })
  it('keep a character whose bytes came in two pieces', async () => {
    const bytes = Buffer.from('"é 漢 🌲"\n')
    const each = [...bytes].map((byte) => Buffer.from([byte]))
    expect(await read(each)).toEqual(['"é 漢 🌲"'])
  })
  it('longer than the most are dropped, which is said in their place, and the next one is read', async () => {
    expect(await read(['12345\n', '1234', '56\n', '123456', '789', '\nok\n'], 5)).toEqual(
      ['12345', DROPPED, DROPPED, 'ok'],
    )
  })
  it('never ended are not lines', async () => {
    expect(await read(['whole\n', 'half'])).toEqual(['whole'])
  })
})

describe('a prompt', () => {
  it('ends when pi has settled, with the last thing it said', async () => {
    const { prompt, pi } = withPi([[{ say: 'First.' }, { say: 'The page is there.' }]])
    expect(await prompt('Read the brief.')).toEqual({
      ...settled,
      last: 'The page is there.',
    })
    expect(pi.heard).toMatchObject([{ type: 'prompt', message: 'Read the brief.' }])
  })
  it('carries a line of 1 MB each way, whole', async () => {
    const long = 'é'.repeat(500_000)
    const { prompt, pi } = withPi([[{ say: 'Read.' }], [{ say: 'Again.' }]])
    expect((await prompt(long)).last).toBe('Read.')
    expect(pi.heard[0]!['message']).toBe(long)
    const { pipe, kill } = pretendPi()
    try {
      pipe.write(JSON.stringify({ type: 'prompt', message: long }))
      for await (const line of pipe.lines)
        if (line.includes('"message_end"')) {
          expect(line).toContain(long)
          break
        }
    } finally {
      await kill()
    }
  })
  it('is not cut at U+2028 inside what pi says', async () => {
    const { prompt } = withPi([[{ say: 'One.\u2028Two.' }]])
    expect((await prompt('Go.')).last).toBe('One.\u2028Two.')
  })
  it('does not end at agent_end alone', async () => {
    const { prompt, line, ok } = byHand()
    let done = false
    const ended = prompt('Go.').finally(() => (done = true))
    await ok('prompt', { disposition: 'started' })
    await line(assistant('Not yet.'), {
      type: 'agent_end',
      messages: [],
      willRetry: false,
    })
    await wait(30)
    expect(done).toBe(false)
    await line(assistant('Now.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Now.' })
  })
  it('whose last message ended in an error is an error, and says why in few words', async () => {
    const { prompt } = withPi([
      [
        { say: 'Halfway.' },
        { fail: `budget_exceeded:\n out of budget ${'x'.repeat(900)}` },
      ],
    ])
    const { ended, error } = await prompt('Go.')
    expect(ended).toBe('error')
    expect(error).toMatch(/^budget_exceeded: out of budget x+$/)
    expect(error!.length).toBeLessThanOrEqual(300)
  })
  it('is no error when pi tried again by itself and was answered', async () => {
    const { prompt } = withPi([
      [
        { fail: '529 overloaded' },
        { emit: { type: 'agent_end', messages: [], willRetry: true } },
        { emit: { type: 'auto_retry_start', attempt: 1, maxAttempts: 3, delayMs: 1 } },
        { emit: { type: 'agent_start' } },
        { say: 'The page is there.' },
        { emit: { type: 'auto_retry_end', success: true, attempt: 1 } },
      ],
    ])
    expect(await prompt('Go.')).toEqual({ ...settled, last: 'The page is there.' })
  })
  it('goes on through pi shortening its own conversation', async () => {
    const { prompt } = withPi([
      [
        { fail: 'too long' },
        { emit: { type: 'agent_end', messages: [], willRetry: false } },
        { emit: { type: 'compaction_start', reason: 'overflow' } },
        { emit: { type: 'compaction_end', reason: 'overflow', willRetry: true } },
        { say: 'Done after all.' },
      ],
    ])
    expect(await prompt('Go.')).toEqual({ ...settled, last: 'Done after all.' })
  })
  it('ends as closed when the process goes, and so does every one after it', async () => {
    const { prompt, steer, abort, session } = withPi([[{ say: 'Half.' }, { exit: 3 }]])
    expect(await prompt('Go.')).toEqual({ ended: 'closed', last: 'Half.', error: null })
    expect(await prompt('Go on.')).toEqual({ ended: 'closed', last: null, error: null })
    expect(await steer('And bold.')).toBe(false)
    await abort()
    await expect(session()).rejects.toThrow('pi did not say where it keeps')
  })
  it('that had settled is settled, though the process went at once', async () => {
    const { prompt, line, ok, finish } = byHand()
    const ended = prompt('Go.')
    await ok('prompt')
    void line(assistant('Done.'), SETTLED)
    await finish()
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('pi did not take is an error', async () => {
    const { prompt, line, sent } = byHand()
    const ended = prompt('Go.')
    const id = sent[0]!['id']
    await line({
      id,
      type: 'response',
      command: 'prompt',
      success: false,
      error: 'No key.',
    })
    expect(await ended).toEqual({ ended: 'error', last: null, error: 'No key.' })
  })
  it('ends as closed though something pi left running holds its output open', async () => {
    const closed = Promise.resolve(1)
    const lines = {
      [Symbol.asyncIterator]: () => ({ next: () => new Promise<never>(() => {}) }),
    }
    const pipe = { write: () => {}, lines, closed, end: () => {} }
    const ended = await talk(pipe, events(), { patience: 20 }).prompt('Go.')
    expect(ended).toEqual({ ended: 'closed', last: null, error: null })
  })
  it('ends as closed when nothing can be written to pi any more', async () => {
    const write = () => {
      throw new Error('EPIPE')
    }
    const lines = {
      [Symbol.asyncIterator]: () => ({ next: () => new Promise<never>(() => {}) }),
    }
    const pipe = { write, lines, closed: new Promise<null>(() => {}), end: () => {} }
    expect((await talk(pipe, events()).prompt('Go.')).ended).toBe('closed')
  })
  it('is one at a time', async () => {
    const { prompt } = byHand()
    void prompt('Go.')
    await expect(prompt('And go.')).rejects.toThrow('one prompt at a time')
  })
  it('is words, never a command of pi’s, though it begins as one', async () => {
    const { prompt, pi } = withPi([])
    await prompt('/new page, please')
    expect(pi.heard[0]!['message']).toBe(' /new page, please')
  })
})

describe('a message while pi works', () => {
  it('is given once pi has read it into the conversation', async () => {
    const { prompt, steer, pi } = withPi([
      [{ until: 'steer' }, { pause: 30 }, { deliver: true }, { say: 'In bold now.' }],
    ])
    const ended = prompt('Go.')
    expect(await steer('Also in bold.')).toBe(true)
    expect((await ended).last).toBe('In bold now.')
    expect(pi.heard.map(({ type }) => type)).toEqual(['prompt', 'steer'])
  })
  it('sent as pi finishes answers false, and is taken back, so pi never has it twice', async () => {
    const { prompt, steer, pi } = withPi([
      [{ say: 'Done.' }, { gap: true }],
      [{ deliver: true }, { say: 'Bold.' }],
    ])
    const ended = prompt('Go.')
    // pi says the message is queued, and settles without having read it.
    expect(await steer('Also in bold.')).toBe(false)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
    const again = prompt('Also in bold.')
    expect(pi.heard.map(({ type }) => type)).toEqual(['prompt', 'steer', 'clear_queue'])
    expect((await again).last).toBe('Bold.')
  })
  it('is taken back only once pi has answered it, though pi settled first', async () => {
    const { prompt, steer, ok, line, sent } = byHand()
    let done = false
    const ended = prompt('Go.').finally(() => (done = true))
    await ok('prompt')
    const given = steer('Also in bold.')
    await line(assistant('Done.'), SETTLED)
    expect(sent.map(({ type }) => type)).toEqual(['prompt', 'steer'])
    await ok('steer', { disposition: 'queued' })
    expect(sent.at(-1)!['type']).toBe('clear_queue')
    // The prompt waits too: the next one would bring the message with it.
    expect(done).toBe(false)
    await ok('clear_queue', { steering: ['Also in bold.'], followUp: [] })
    expect(await given).toBe(false)
    expect((await ended).ended).toBe('settled')
  })
  it('before a prompt, or after it, answers false and sends nothing', async () => {
    const { prompt, steer, pi } = withPi([])
    expect(await steer('Too soon.')).toBe(false)
    await prompt('Go.')
    expect(await steer('Too late.')).toBe(false)
    expect(pi.heard.map(({ type }) => type)).toEqual(['prompt'])
  })
  it('that pi refused, or died with, answers false', async () => {
    const { prompt, steer, line, ok, sent, finish } = byHand()
    void prompt('Go.')
    await ok('prompt')
    const refused = steer('One.')
    const { id } = sent.at(-1)!
    await line({ id, type: 'response', command: 'steer', success: false, error: 'No.' })
    expect(await refused).toBe(false)
    const lost = steer('Two.')
    await ok('steer', { disposition: 'queued' })
    await finish()
    expect(await lost).toBe(false)
  })
  it('with the prompt’s own words is not taken for the prompt', async () => {
    const { prompt, steer, line, ok } = byHand()
    void prompt('Go on.')
    let given: boolean | null = null
    void steer('Go on.').then((so) => (given = so))
    await ok('prompt')
    await line(theirs('Go on.'))
    expect(given).toBe(null)
    await line(theirs('Go on.'))
    expect(given).toBe(true)
  })
})

describe('what pi says to and asks of the instructor', () => {
  it('a line is shown, or pi is told why it was not', async () => {
    const say = vi.fn((line: string) =>
      line.includes('npm') ? 'say what they see' : null,
    )
    const { prompt, pi } = withPi([[ui(SAY, LINE), ui(SAY, { line: 'Running npm.' })]], {
      say,
    })
    await prompt('Go.')
    expect(say.mock.calls).toEqual([[LINE.line], ['Running npm.']])
    expect(answers(pi.heard)).toEqual([
      { shown: true },
      { shown: false, why: 'say what they see' },
    ])
  })
  it('a question is answered with what we go on with, or why it was not asked', async () => {
    const ask = vi
      .fn<PiEvents['ask']>()
      .mockResolvedValueOnce({ goOnWith: 'Monday' })
      .mockResolvedValueOnce({ refused: 'we know that' })
    const { prompt, pi } = withPi(
      [[ui(ASK, QUESTION), ui(ASK, QUESTION), { say: 'Done.' }]],
      {
        ask,
      },
    )
    expect((await prompt('Go.')).last).toBe('Done.')
    expect(ask).toHaveBeenCalledWith(QUESTION.question, 'Monday', null)
    expect(answers(pi.heard)).toEqual([
      { goOnWith: 'Monday' },
      { refused: 'we know that' },
    ])
  })
  it('a secret ends the turn, though pi would go on: a line beside it, and all after, are not shown', async () => {
    const { prompt, pi, on } = withPi([
      [
        ui(SAY, LINE),
        ui(ASK, SECRET),
        ui(SAY, { line: 'Going on without it.' }),
        ui(ASK, QUESTION),
        { say: 'I went on.' },
        { until: 'steer' },
      ],
    ])
    expect((await prompt('Go.')).ended).toBe('settled')
    expect(on.ask.mock.calls).toEqual([[SECRET.question, null, 'LIBRARY_KEY']])
    expect(on.say.mock.calls).toEqual([[LINE.line]])
    const heard = pi.heard
    expect(answers(heard).slice(0, 2)).toEqual([{ shown: true }, { wait: true }])
    // pi had its answer first, so its conversation says why it stopped.
    const types = heard.map(({ type, value }) => value ?? type)
    expect(types.indexOf('abort')).toBeGreaterThan(types.indexOf('{"wait":true}'))
  })
  it('after a secret, pi’s next prompt is an ordinary one', async () => {
    const { prompt } = withPi([
      [ui(ASK, SECRET), { until: 'steer' }],
      [{ say: 'It is set.' }],
    ])
    await prompt('Go.')
    expect(await prompt('LIBRARY_KEY is set.')).toEqual({
      ...settled,
      last: 'It is set.',
    })
  })
  it('what our own side throws is answered as not shown and not asked', async () => {
    const { prompt, pi } = withPi([[ui(SAY, LINE), ui(ASK, QUESTION)]], {
      say: () => {
        throw new Error('ours')
      },
      ask: () => Promise.reject(new Error('ours')),
    })
    expect((await prompt('Go.')).ended).toBe('settled')
    expect(answers(pi.heard)).toEqual(['cancelled', 'cancelled'])
  })
  it('any other dialog is called off, so that pi never waits for one', async () => {
    const { prompt, line, ok, sent } = byHand()
    void prompt('Go.')
    await ok('prompt')
    await line(
      request('a', 'Allow it?', '', 'confirm'),
      request('b', 'Which?', '', 'select'),
      request('c', 'Edit', '', 'editor'),
      request('d', 'Name?', ''),
      request('e', '', '', 'notify'),
    )
    expect(sent.slice(1)).toEqual(
      ['a', 'b', 'c', 'd'].map((id) => ({
        type: 'extension_ui_response',
        id,
        cancelled: true,
      })),
    )
  })
})

describe('what a stranger could write into pi’s output', () => {
  const long = 'x'.repeat(400)
  const lines: [string, object | string][] = [
    ['not JSON', '{"type":"agent_set'],
    ['nothing', ''],
    ['no object', '[1]'],
    ['null', 'null'],
    ['an unknown type', { type: 'agent_done' }],
    ['no type', { id: 'x' }],
    ['an answer to nothing we asked', { id: 'x', type: 'response', success: false }],
    ['an answer with no id', { type: 'response', command: 'parse', success: false }],
    ['a message that is none', { type: 'message_end', message: 'x' }],
    [
      'an answer of the model’s with no content',
      { type: 'message_end', message: { role: 'assistant', stopReason: 'error' } },
    ],
    [
      'content that is none',
      { type: 'message_start', message: { role: 'user', content: [null, 3] } },
    ],
    ['a request with no id', request(undefined, SAY, LINE)],
    ['a request whose id is an object', request({}, SAY, LINE)],
    ['a line that is no JSON', request('r', SAY, 'plain words')],
    ['a line that is a number', request('r', SAY, { line: 3 })],
    ['a line too long for the tool', request('r', SAY, { line: long })],
    ['an empty line', request('r', SAY, { line: '  ' })],
    ['a question with no question', request('r', ASK, { default: 'x', secret: null })],
    ['a question too long', request('r', ASK, { ...QUESTION, question: long })],
    ['a default too long', request('r', ASK, { ...QUESTION, default: long })],
    [
      'a question with a default and a secret',
      request('r', ASK, { ...QUESTION, secret: 'A' }),
    ],
    ['a question with neither', request('r', ASK, { ...QUESTION, default: null })],
    [
      'a question whose default is a list',
      request('r', ASK, { ...QUESTION, default: [] }),
    ],
  ]
  it.each(lines)(
    '%s: nothing is shown or asked, and the prompt goes on',
    async (_what, one) => {
      const { prompt, line, ok, on, sent } = byHand()
      const ended = prompt('Go.')
      await line(one)
      await ok('prompt')
      await line(one)
      if (typeof one === 'object' && 'method' in one && one['id' as never] === 'r')
        expect(sent.at(-1)).toMatchObject({ id: 'r', cancelled: true })
      await line(assistant('Done.'), SETTLED)
      expect(await ended).toEqual({ ...settled, last: 'Done.' })
      expect(on.say).not.toHaveBeenCalled()
      expect(on.ask).not.toHaveBeenCalled()
    },
  )

  it('an answer with no yes or no in it is not one, and the real one still counts', async () => {
    const { prompt, line, ok, sent } = byHand()
    const ended = prompt('Go.')
    await line({ id: sent[0]!['id'], type: 'response', success: 'no' })
    await ok('prompt')
    await line(SETTLED)
    expect((await ended).ended).toBe('settled')
  })
  it('a second answer to the same command changes nothing', async () => {
    const { prompt, line, ok, sent } = byHand()
    const ended = prompt('Go.')
    await ok('prompt')
    await line({ id: sent[0]!['id'], type: 'response', success: false, error: 'No.' })
    await line(assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('a request whose id was used is not shown again, nor answered', async () => {
    const { prompt, line, ok, on, sent } = byHand()
    void prompt('Go.')
    await ok('prompt')
    await line(request('a', SAY, LINE), request('a', SAY, { line: 'Another.' }))
    await line(request('a', ASK, QUESTION))
    expect(on.say.mock.calls).toEqual([[LINE.line]])
    expect(on.ask).not.toHaveBeenCalled()
    expect(answers(sent)).toEqual([{ shown: true }])
  })
  it('a request while pi has nothing to do is called off', async () => {
    const { line, on, sent } = byHand()
    await line(request('a', SAY, LINE), request('b', ASK, QUESTION))
    expect(answers(sent)).toEqual(['cancelled', 'cancelled'])
    expect(on.say).not.toHaveBeenCalled()
  })
  it('a settling before pi took the prompt is not this prompt’s', async () => {
    const { prompt, line, ok } = byHand()
    await line(SETTLED)
    const ended = prompt('Go.')
    await line(SETTLED)
    await ok('prompt')
    await line(assistant('Done.'), SETTLED)
    expect((await ended).last).toBe('Done.')
  })
})

describe('the signs that pi is at work', () => {
  const start = {
    type: 'tool_execution_start',
    toolCallId: 't',
    toolName: 'bash',
    args: {},
  }

  it('are words, thinking, a tool and a conversation made shorter; not an answer to us, nor pi trying again', async () => {
    const { prompt, line, ok, on } = byHand()
    void prompt('Go.')
    await ok('prompt')
    await line({ type: 'auto_retry_start' }, { type: 'turn_start' }, { type: 'x' }, '[1]')
    expect(on.busy).not.toHaveBeenCalled()
    for (const type of ['text_delta', 'thinking_delta', 'toolcall_delta'])
      await line({ type: 'message_update', assistantMessageEvent: { type } })
    expect(on.busy).toHaveBeenCalledTimes(3)
    await line(start, { ...start, type: 'tool_execution_update' })
    await line({ ...start, type: 'tool_execution_end' })
    expect(on.busy).toHaveBeenCalledTimes(6)
    await line({ type: 'compaction_start' }, { type: 'compaction_end' })
    expect(on.busy).toHaveBeenCalledTimes(8)
  })
  it('end for a command that never returns, though it goes on printing; and another one is a sign of its own', async () => {
    const { prompt, line, ok, on } = byHand({}, { pulse: 10, longest: 60 })
    void prompt('Go.')
    await ok('prompt')
    await line(start)
    await until(() => on.busy.mock.calls.length > 3)
    await wait(120)
    const after = on.busy.mock.calls.length
    await line({ ...start, type: 'tool_execution_update' })
    await wait(40)
    expect(on.busy).toHaveBeenCalledTimes(after)
    await line({ ...start, toolCallId: 'another' })
    await until(() => on.busy.mock.calls.length > after + 2)
  })
  it('come again and again while a command runs and says nothing, and stop with it', async () => {
    const { prompt, line, ok, on } = byHand({}, { pulse: 10 })
    const ended = prompt('Go.')
    await ok('prompt')
    await line(start)
    await until(() => on.busy.mock.calls.length > 2)
    await line({ ...start, type: 'tool_execution_end' })
    const after = on.busy.mock.calls.length
    await wait(40)
    expect(on.busy).toHaveBeenCalledTimes(after)
    // A line or a question of ours is no command: pi waits for us, and that is not work.
    await line({ ...start, toolName: 'say' })
    const asking = on.busy.mock.calls.length
    await wait(40)
    expect(on.busy).toHaveBeenCalledTimes(asking)
    // One whose end never came is over when pi's next turn begins, or the prompt ends.
    await line(start, { type: 'turn_start' })
    const lost = on.busy.mock.calls.length
    await wait(40)
    expect(on.busy).toHaveBeenCalledTimes(lost)
    await line(start, SETTLED)
    await ended
    const over = on.busy.mock.calls.length
    await wait(40)
    expect(on.busy).toHaveBeenCalledTimes(over)
  })
})

describe('telling pi to stop', () => {
  it('ends the prompt as settled, with no error, though the last answer had failed', async () => {
    const { prompt, abort, pi, on } = withPi([
      [{ say: 'Half.' }, { fail: '529' }, { until: 'steer' }],
      [{ say: 'On again.' }],
    ])
    const ended = prompt('Go.')
    await until(() => on.busy.mock.calls.length > 0)
    await abort()
    expect(await ended).toEqual({ ...settled, last: null })
    expect(pi.heard.map(({ type }) => type)).toEqual(['prompt', 'clear_queue', 'abort'])
    expect((await prompt('Go on.')).last).toBe('On again.')
  })
  it('a message still in the queue answers false', async () => {
    const { prompt, steer, abort, pi } = withPi([[{ pause: 200 }, { say: 'Never.' }]])
    void prompt('Go.')
    const given = steer('Also in bold.')
    await until(() => pi.heard.some(({ type }) => type === 'steer'))
    await abort()
    expect(await given).toBe(false)
  })
  it('is said again when pi took the prompt only after it', async () => {
    const { prompt, abort, ok, line, sent } = byHand()
    const ended = prompt('Go.')
    const stopped = abort()
    // pi had nothing to stop yet, and then began.
    await ok('abort')
    await ok('prompt')
    expect(sent.filter(({ type }) => type === 'abort')).toHaveLength(2)
    await line(SETTLED)
    await stopped
    expect((await ended).ended).toBe('settled')
  })
  it('one that does not stop has its pipe closed, and nothing hangs', async () => {
    const { prompt, abort, pi, on } = withPi(
      [[{ deaf: true }, { say: 'Half.' }, { pause: 60_000 }]],
      {},
      { patience: 100 },
    )
    const ended = prompt('Go.')
    await until(() => on.busy.mock.calls.length > 0)
    await abort()
    expect(await ended).toEqual({ ended: 'closed', last: 'Half.', error: null })
    expect(await pi.pipe.closed).toBe(0)
  })
  it('with nothing to stop ends at pi’s own answer', async () => {
    const { abort, pi } = withPi([])
    await abort()
    expect(pi.heard.map(({ type }) => type)).toEqual(['clear_queue', 'abort'])
  })
  it('with nothing to stop, and unanswered, never closes the pipe under a prompt begun since', async () => {
    const { prompt, abort, ok, line, end } = byHand({}, { patience: 50 })
    const stopped = abort()
    const ended = prompt('Go.')
    await ok('prompt')
    await stopped
    expect(end).not.toHaveBeenCalled()
    await line(assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
  })
  it('nor under pi when one both began and ended since', async () => {
    const { prompt, abort, ok, line, end } = byHand({}, { patience: 50 })
    const stopped = abort()
    const ended = prompt('Go.')
    await ok('prompt')
    await line(assistant('Done.'), SETTLED)
    expect(await ended).toEqual({ ...settled, last: 'Done.' })
    await stopped
    expect(end).not.toHaveBeenCalled()
  })
  it('ends when the process goes', async () => {
    const { prompt, abort, ok, finish, end } = byHand()
    void prompt('Go.')
    await ok('prompt')
    const stopped = abort()
    await finish()
    await stopped
    expect(end).not.toHaveBeenCalled()
  })
})

describe('where pi keeps the conversation', () => {
  it('is the file it says', async () => {
    const { session } = withPi([])
    expect(await session()).toBe('/home/agent/sessions/pretend.jsonl')
  })
  it.each([[{}], [{ sessionFile: 3 }], [{ sessionFile: '--help' }]])(
    'said as %j is refused, and what was said is not repeated',
    async (data) => {
      const { session, ok } = byHand()
      const asked = session()
      void ok('get_state', data)
      await expect(asked).rejects.toThrow(
        /^pi did not say where it keeps this conversation$/,
      )
    },
  )
})
