import { randomUUID } from 'node:crypto'
import { dialogs } from './dialogs.js'
import { inTime } from './in-time.js'
import {
  asWords,
  idIn,
  isFields,
  recordIn,
  short,
  textOf,
  type Fields,
} from './records.js'
import { isAsking, LOST, recovery } from './recovery.js'
import { steering } from './steering.js'

export { DROPPED, linesOf } from './lines.js'
export { LOST } from './recovery.js'

/**
 * HOW WE TALK TO pi, over its RPC mode (`pi --mode rpc`, 1.10.0): JSON, a line each, both ways. pi's own
 * rpc.md, rpc-commands.md and json.md say what each line is.
 *
 * EVERY LINE FROM pi IS A STRANGER'S. The app pi builds runs as the same user, and can write into pi's
 * output, before pi's own words on a line of pi's too. So a line that is not what we expect is dropped: it
 * throws nothing, and ends and holds up nothing; and when pi's own may be lost with it, pi is asked how it
 * is (recovery.ts). A forged line in the right shape cannot be told from a real one, `agent_settled` least of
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
   * ends; every 30 seconds while one runs, since a long `npm install` may print nothing; and when pi begins
   * and ends to shorten its conversation. Not called while pi waits for a first word, or to try again; nor
   * every 30 seconds while it waits for our answer to a line or a question.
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
  /**
   * With `error`: why, in pi's words, at most 300 characters, or one of `LOST`, which is ours. For telling
   * which: never a log or a page.
   */
  error: string | null
}

/** Past so many tools at once, more are a stranger's. */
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
  /** Why, when it was not for the caller: then the prompt is an error. */
  stuck: string | null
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
    const failed = prompt.stuck ?? (prompt.stopping ? null : error)
    prompt.outcome = {
      ended: failed === null ? 'settled' : 'error',
      last: prompt.last,
      error: failed,
    }
    tools.clear()
    lost.asked()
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
    // It has stopped, and only gives back what was left in its queue; or there was nothing to stop, and a
    // prompt has begun since, which nobody told to stop.
    if (current !== prompt || (prompt !== null && prompt.outcome !== null)) return
    // Still at work, and nobody listens to it any more: closing its input is what is left to us.
    try {
      pipe.end()
    } catch {
      // It had gone.
    }
    gone()
  }

  /** pi has the prompt: it said so, or what it does says so. */
  function took(prompt: Prompt) {
    if (prompt.taken) return
    prompt.taken = true
    // It was told to stop before it had begun, when there was nothing to stop.
    if (prompt.stopping) void halt()
  }
  const underWay = () => (current === null || current.outcome !== null ? null : current)
  /** pi's own account of how it is; null when none came in time. */
  async function state(): Promise<Fields | null> {
    let said: Fields | null = null
    await inTime(
      answerTo('get_state').then((answer) => (said = answer?.data ?? null)),
      patience,
    )
    return said
  }
  const lost = recovery(patience, {
    prompt: underWay,
    state,
    took: () => current !== null && took(current),
    settled: (why) => current !== null && void settle(current, why ?? current.failed),
    stuck() {
      if (current === null || current.stopping) return
      current.stuck = LOST.dialog
      void stop()
    },
  })

  /** The prompt pi is at, and was not told to stop: only then does what it does count. */
  const working = () => {
    const prompt = underWay()
    return prompt?.taken && !prompt.stopping ? prompt : null
  }
  const requested = dialogs(events, {
    send,
    working,
    read: () => lost.asked(),
    waits: (prompt) => void (current === prompt && stop()),
  })

  function busy() {
    if (working() === null) return
    try {
      events.busy()
    } catch {
      // A sign, and no more: never the end of a prompt.
    }
  }

  function receive(line: string) {
    if (over) return
    const { record, lost: unread } = recordIn(line)
    if (record !== null) act(record)
    if (unread) void lost.look()
  }
  function act(record: Fields) {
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
          return took(prompt)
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
        // One that asks us is no work of pi's: it waits for our answer.
        if (isAsking(record['toolName'])) lost.asks()
        else if (tool !== null && tools.size < MANY_TOOLS) tools.add(tool)
        return busy()
      case 'tool_execution_update':
      case 'compaction_start':
      case 'compaction_end':
        return busy()
      case 'tool_execution_end':
        if (isAsking(record['toolName'])) lost.asked()
        if (tool !== null) tools.delete(tool)
        return busy()
      // No tool runs over either: one whose end we never read (too long a line) is over too.
      case 'turn_start':
      case 'agent_end':
        lost.asked()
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
        stuck: null,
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
          took(prompt)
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

    /** Whether pi does nothing now, by its own word; null when it gave none, as when it has gone. */
    async idle(): Promise<boolean | null> {
      const { isStreaming, isCompacting } = (await state()) ?? {}
      return typeof isStreaming === 'boolean'
        ? !isStreaming && isCompacting !== true
        : null
    },

    /** The file pi keeps this conversation in, for its `--session`. */
    async session(): Promise<string> {
      let said: Fields | null = null
      // It is asked as pi starts, which may be slow; and an answer may be lost.
      for (let n = 0; n < 10 && said === null && !over; n += 1) said = await state()
      const file = said?.['sessionFile']
      if (typeof file === 'string' && /^\/.{1,1000}\.jsonl$/.test(file)) return file
      throw new Error('pi did not say where it keeps this conversation')
    },
  }
}
