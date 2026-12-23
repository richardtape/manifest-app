import { randomUUID } from 'node:crypto'
import type { AskAnswer, SayAnswer } from './kit/agent/lib/asks.js'
import { inTime } from './in-time.js'
import {
  asWords,
  fieldsIn,
  idIn,
  isFields,
  requestIn,
  short,
  textOf,
  type Fields,
} from './records.js'
import { steering } from './steering.js'

export { linesOf } from './lines.js'

/**
 * HOW WE TALK TO pi, over its RPC mode (`pi --mode rpc`, 1.10.0): JSON, a line each, both ways. pi's own
 * rpc.md, rpc-commands.md and json.md say what each line is.
 *
 * EVERY LINE FROM pi IS A STRANGER'S. The app pi builds runs as the same user, and can write into pi's
 * output. So a line that is not what we expect is dropped: it throws nothing, and ends and holds up
 * nothing. A forged line in the right shape cannot be told from a real one, `agent_settled` least of
 * all, and does what a real one does and no more: it ends the prompt we wait for, and what pi wrote is
 * then checked by the desk as ever.
 *
 * NOTHING pi OR THE PERSON SAID IS EVER IN AN ERROR WE THROW, and nothing here writes a log.
 */

/** The two ends of a running pi, as whoever started it hands them over (Task 5). */
export interface Pipe {
  /** One record, without its line feed: the pipe adds it. */
  write(line: string): void
  /** pi's standard output, cut by `linesOf`. Read once. It ends when that output does. */
  lines: AsyncIterable<string>
  /** Its exit code when it has gone, null when there is none. Never rejects. */
  closed: Promise<number | null>
  /** Closes its standard input, at which pi shuts down in order. What does not go is the maker's to kill. */
  end(): void
}

/** What pi may do to our side as it works. Nothing here is called but while a prompt runs. */
export interface PiEvents {
  /** pi's line for the person, trimmed. Null, or why it was not shown: pi is told either. */
  say(line: string): string | null
  /**
   * pi's question for the person, answered as `Desk.ask` answers. After `wait` the turn is over: pi is
   * told so, and then told to stop. What this or `say` throws is no error here: pi is told that nothing
   * was shown or asked, so keep it yourself if the round must know.
   */
  ask(
    question: string,
    fallback: string | null,
    secret: string | null,
  ): Promise<{ goOnWith: string } | 'wait' | { refused: string }>
  /**
   * A sign that pi itself is at work, for whoever counts how long it has been quiet. Called at each
   * piece of its text, thinking or tool call that arrives; when a tool of its starts, says something and
   * ends; and every 30 seconds while one runs, since a long `npm install` may print nothing. Not called
   * while pi waits for a first word, waits to try again, or shortens its conversation.
   */
  busy(): void
}

export interface Ended {
  /**
   * `settled`: pi will do nothing more by itself. So it is too when it was stopped, by `abort` or after
   * a `wait`: the caller knows, for it called the one or answered the other, and a failure then is ours.
   * `error`: its last answer ended in an error its own tries did not mend, or it refused the prompt.
   * `closed`: its process has gone, or did not stop when told to and has had its pipe closed.
   */
  ended: 'settled' | 'error' | 'closed'
  /** The words of its last message; null when it had none, as one that only used a tool. */
  last: string | null
  /** With `error`: why, in pi's words, at most 300 characters. For telling which: never a log or a page. */
  error: string | null
}

/** pi waits for an answer to these, for ever; to its other requests it wants none. */
const DIALOGS = ['select', 'confirm', 'input', 'editor']
/** Past so many requests, or tools at once, more are a stranger's: not remembered, and called off. */
const MANY_REQUESTS = 10_000
const MANY_TOOLS = 100

interface Answer {
  success: boolean
  data: Fields
  error: unknown
}
interface Prompt {
  words: string
  /** pi has taken it: only now can `agent_settled` be about it. */
  taken: boolean
  /** Its own words have come back, as pi's conversation begins: the next like them are a message's. */
  begun: boolean
  /** We told pi to stop. */
  stopping: boolean
  last: string | null
  failed: string | null
  /** How it ended, once pi has settled; its promise waits until no message is left in pi's queue. */
  outcome: Ended | null
  ended: Promise<Ended>
  end(ended: Ended): void
}

/** `patience`: how long pi has to stop, or to give a message back. `pulse`: between two `busy` calls. */
export function talk(
  pipe: Pipe,
  events: PiEvents,
  { patience = 3_000, pulse = 30_000 }: { patience?: number; pulse?: number } = {},
) {
  let over = false
  let current: Prompt | null = null
  const commands = new Map<string, (answer: Answer | null) => void>()
  const requests = new Set<string>()
  const tools = new Set<string>()

  function send(record: object) {
    if (over) return
    try {
      pipe.write(JSON.stringify(record))
    } catch {
      gone()
    }
  }
  /** `on` hears the answer in the same step as it is read, before the next line is; null: never. */
  function command(type: string, on: (answer: Answer | null) => void, more: object = {}) {
    if (over) return on(null)
    // Not to be guessed: a stranger cannot answer in pi's place before pi does.
    const id = randomUUID()
    commands.set(id, on)
    send({ id, type, ...more })
  }
  const answerTo = (type: string) =>
    new Promise<Answer | null>((done) => command(type, done))
  const messages = steering(
    (type, more) =>
      new Promise((done) =>
        command(type, (answer) => done(answer?.success === true), more),
      ),
  )

  function gone() {
    if (over) return
    over = true
    tools.clear()
    for (const on of [...commands.values()]) on(null)
    commands.clear()
    messages.lost()
    if (current !== null)
      finish(
        current,
        current.outcome ?? { ended: 'closed', last: current.last, error: null },
      )
  }
  function finish(prompt: Prompt, ended: Ended) {
    if (current === prompt) current = null
    prompt.end(ended)
  }

  async function settle(prompt: Prompt, error: string | null) {
    if (prompt.outcome !== null) return
    const failed = prompt.stopping ? null : error
    prompt.outcome = {
      ended: failed === null ? 'settled' : 'error',
      last: prompt.last,
      error: failed,
    }
    tools.clear()
    if (messages.waiting()) await messages.takeBack(patience)
    finish(prompt, prompt.outcome)
  }
  /** pi's documentation: `clear_queue` before `abort`, or it may go on with what is in the queue. */
  function halt(): Promise<unknown> {
    void answerTo('clear_queue')
    return answerTo('abort')
  }
  /** Ends when pi has settled, or its pipe has closed: by us, when it takes longer than it may. */
  async function stop(): Promise<void> {
    if (over) return
    const prompt = current
    if (prompt !== null) prompt.stopping = true
    tools.clear()
    const stopped = halt()
    if ((await inTime(prompt?.ended ?? stopped, patience)) || over) return
    // Still at work, and nobody listens to it any more: closing its input is what is left to us.
    try {
      pipe.end()
    } catch {
      // It had gone.
    }
    gone()
  }

  function busy() {
    if (
      current === null ||
      !current.taken ||
      current.stopping ||
      current.outcome !== null
    )
      return
    try {
      events.busy()
    } catch {
      // A sign, and no more: never the end of a prompt.
    }
  }

  /** pi asks something of us. Each id once; a dialog is always answered, or pi would wait for ever. */
  async function requested(record: Fields) {
    const id = idIn(record['id'])
    if (id === null || requests.has(id) || !DIALOGS.includes(record['method'] as string))
      return
    const answer = (value: SayAnswer | AskAnswer | null) =>
      send({
        type: 'extension_ui_response',
        id,
        ...(value === null ? { cancelled: true } : { value: JSON.stringify(value) }),
      })
    const many = requests.size >= MANY_REQUESTS
    if (!many) requests.add(id)
    const request = requestIn(record)
    const prompt = current
    // After a stop pi may go on for a moment: nothing it says then is shown, and nothing asked.
    const working =
      prompt !== null && prompt.taken && !prompt.stopping && prompt.outcome === null
    if (many || request === null || !working) return answer(null)
    try {
      if ('line' in request) {
        const why = events.say(request.line)
        return answer(why === null ? { shown: true } : { shown: false, why })
      }
      const { question, default: fallback, secret } = request
      const answered = await events.ask(question, fallback, secret)
      if (answered !== 'wait') return answer(answered)
    } catch {
      return answer(null)
    }
    answer({ wait: true })
    // pi stops by itself only when every tool of the same message says so: `say` beside it does not.
    if (current === prompt) await stop()
  }

  function receive(line: string) {
    const record = over ? null : fieldsIn(line)
    if (record === null) return
    const prompt = current
    const tool = idIn(record['toolCallId'])
    switch (record['type']) {
      case 'response': {
        const id = idIn(record['id'])
        const on = id === null ? undefined : commands.get(id)
        const { success, data, error } = record
        if (id === null || on === undefined || typeof success !== 'boolean') return
        commands.delete(id)
        return on({ success, data: isFields(data) ? data : {}, error })
      }
      case 'extension_ui_request':
        return void requested(record)
      case 'message_start': {
        const words = textOf(record['message'], 'user')
        if (words === null) return
        if (prompt !== null && !prompt.begun && words === prompt.words) {
          prompt.begun = true
          return
        }
        return void messages.read(words)
      }
      case 'message_end': {
        const { message } = record
        const words = textOf(message, 'assistant')
        if (prompt === null || words === null || !isFields(message)) return
        prompt.last = words.trim() || null
        // pi may mend it by itself, and then another message follows: only the last one counts.
        prompt.failed =
          message['stopReason'] === 'error' ? short(message['errorMessage']) : null
        return
      }
      case 'message_update':
        return busy()
      case 'tool_execution_start':
        if (tool !== null && tools.size < MANY_TOOLS) tools.add(tool)
        return busy()
      case 'tool_execution_update':
        return busy()
      case 'tool_execution_end':
        if (tool !== null) tools.delete(tool)
        return busy()
      // No tool runs over either: one whose end we never read (too long a line) is over too.
      case 'turn_start':
      case 'agent_end':
        return tools.clear()
      // THE END, and never `agent_end`: after that pi may try again, shorten its conversation, or go
      // on with a message. It says it took a prompt before it does anything with it.
      case 'agent_settled':
        if (prompt?.taken) void settle(prompt, prompt.failed)
    }
  }

  const read = (async () => {
    for await (const line of pipe.lines) receive(line)
  })()
  read.then(gone, gone)
  // Its last lines may come after its end, but what it left running can hold its output open for ever.
  pipe.closed.then(() => inTime(read, patience)).then(gone, gone)

  return {
    /** One at a time, and it says how it ended. The next may follow at once. */
    async prompt(text: string): Promise<Ended> {
      if (over) return { ended: 'closed', last: null, error: null }
      if (current !== null) throw new Error('pi takes one prompt at a time')
      let end: Prompt['end'] = () => undefined
      const ended = new Promise<Ended>((done) => (end = done))
      const prompt: Prompt = {
        words: asWords(text),
        taken: false,
        begun: false,
        stopping: false,
        last: null,
        failed: null,
        outcome: null,
        ended,
        end,
      }
      current = prompt
      const pulsing = setInterval(() => {
        if (tools.size > 0) busy()
      }, pulse)
      command(
        'prompt',
        (answer) => {
          if (answer === null) return
          // `handled`: pi took it for something else, and will never settle.
          if (!answer.success || answer.data['disposition'] === 'handled')
            return void settle(prompt, short(answer.error))
          prompt.taken = true
          // It was told to stop before it had begun, when there was nothing to stop.
          if (prompt.stopping) void halt()
        },
        { message: prompt.words },
      )
      try {
        return await ended
      } finally {
        clearInterval(pulsing)
      }
    },

    /**
     * A message while pi works. True once pi has read it, which may be minutes, for it finishes the
     * tools it runs first: so do not wait for it before doing anything else. False: pi does not have it,
     * and the caller still does; that is known before the prompt ends. Only when pi does not give it
     * back in time may it have both, so a message may come twice, and is never lost.
     */
    async steer(text: string): Promise<boolean> {
      if (current === null || current.stopping || current.outcome !== null) return false
      return messages.send(asWords(text))
    },

    /** Tells pi to stop. It ends when pi has settled or its pipe has closed, after `patience` at most. */
    abort: stop,

    /** The file pi keeps this conversation in, for its `--session`. */
    async session(): Promise<string> {
      let file: unknown
      // It is asked as pi starts, which may be slow.
      await inTime(
        answerTo('get_state').then((answer) => (file = answer?.data['sessionFile'])),
        patience * 10,
      )
      if (typeof file === 'string' && /^\/.{1,1000}\.jsonl$/.test(file)) return file
      throw new Error('pi did not say where it keeps this conversation')
    },
  }
}
