import {
  brokeOff,
  isFailed,
  JOB,
  refusedBy,
  SESSIONS,
  stalled,
  type Place,
} from '../builders/index.js'
import type { ModelHeard } from '../builders/builder.js'
import { isOnCampus, type ModelError } from '../model/client.js'
import type { Programs } from './programs.js'

/**
 * pi, ASKED ONCE: `pi -p --mode json` (1.10.0; its own json.md and cli.md), which answers one prompt in one conversation,
 * tools and all, and ends. Each line of it is a stranger's: one that is not what we expect is dropped.
 */

/**
 * By a program of ours (kit/pi.mjs), which closes its input, or it waits for ever, and sends on only what is read here.
 * Never with `pi` first: a room then ends every other pi that runs in it (builders/pi/room-program.ts), and here three
 * draw at once. Of pi's extensions it has one, ours: its `bash`, which ends a command that is stuck (kit/moves.mjs).
 */
const PI = [
  ...['pi', '-p', '--mode', 'json', '--no-approve', '-nc', '-ns', '-ne'],
  ...['-e', `${JOB}/bash.mjs`],
]
/** What pi then ends with, when command after command was stuck (kit/bash.mjs). */
export const STUCK = 75
/** A conversation's id, as pi makes one. It is given to a command. */
const SESSION = /^[0-9a-z](?:[0-9a-z._-]{0,98}[0-9a-z])?$/i
export const isSession = (id: unknown): id is string =>
  typeof id === 'string' && SESSION.test(id)

/** An answer as long as a model may give is some 200,000 characters. Longer lines have pictures in them. */
const LINE_MOST = 4 * 1024 * 1024
/** Most of what pi prints: a piece of an answer as it comes. Each is a sign of it, and is not read. */
const PIECE = '{"type":"message_update"'
/** The door's line of an answer comes by another way than pi's own words, and may be a moment later. */
const LOOKS_FOR_A_LINE = 4
const SAID_MOST = 2000

/** More commands than one pi can have had ended in there, at some minutes each, are a stranger's. */
const MANY_STUCK = 1000
/** Past so many tools at once, more are a stranger's. */
const MANY_TOOLS = 100
/** An id of pi's, which is kept: so never a long one. */
const isId = (id: unknown): id is string =>
  typeof id === 'string' && id !== '' && id.length <= 200
/** With a command under way pi says something at each look at it: so many looks without one, and nobody looks. */
const UNLOOKED = 3

/**
 * `lookMs`: between two looks. `quietMs`: how long pi may give no sign, while it waits for its model or for a tool that is
 * no command. `stuckMs`: between two looks at whether a command of pi's moves its design on: there is no limit on how
 * long one that does may take.
 */
export interface AskTiming {
  lookMs: number
  quietMs: number
  stuckMs: number
}

/**
 * How it ended. Whether its work is there is for whoever asked to see, whatever this says: pi may end in order with
 * nothing made, and what a failed answer cut short may be whole.
 */
export interface Ended {
  /** Its model refused, was away or broke off: for the round's own ways of waiting, as a builder throws it. */
  error: ModelError | null
  /** pi's own, unless we ended it. */
  code: number
  /** Whether the conversation has its prompt in it. */
  hasBegun: boolean
  /** `stuck`: it ran one command after another that changed nothing. `hung`: we ended it, for a tool of its never came back. */
  end: 'stuck' | 'hung' | null
}

/** pi's last answer. `since`: how many had failed before it was asked for. */
interface End {
  reason: unknown
  said: string
  since: number
}
type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null
function eventIn(line: string): Fields | null {
  if (line.length > LINE_MOST || line.startsWith(PIECE)) return null
  try {
    const event: unknown = JSON.parse(line)
    return isFields(event) ? event : null
  } catch {
    return null
  }
}

/**
 * `heard`: each answer of the model's, in any of the conversations, as the door says it. The door does not say whose it
 * was: so one that failed is matched with the conversation whose pi says that it met it.
 */
export function asking({
  place,
  work,
  model,
  system,
  programs,
  during,
  heard,
  stuck,
  timing: { lookMs, quietMs, stuckMs },
}: {
  place: Place
  work: string
  model: string
  system: string
  programs: Programs
  during<T>(what: Promise<T>): Promise<T>
  heard(answer: ModelHeard): void
  /** So many more commands were stuck, by pi.mjs's own line of it. */
  stuck(many: number): void
  timing: AskTiming
}) {
  /** Null once a conversation has taken it for its own. */
  const failed: (ModelHeard | null)[] = []
  let last: ModelHeard | null = null
  const unheard = place.heard(work, (answer) => {
    last = answer
    if (isFailed(answer)) failed.push(answer)
    heard(answer)
  })

  /** What a prompt that ended in an error means. */
  async function meaning({ said, since }: End): Promise<ModelError> {
    const status = /^\D{0,20}([45]\d\d)\b/.exec(said)?.[1]
    const its = (answer: ModelHeard | null, n: number) =>
      n >= since &&
      answer !== null &&
      (status === undefined || String(answer.status) === status)
    for (let n = 0; n < LOOKS_FOR_A_LINE && !failed.some(its); n += 1)
      await during(new Promise((done) => setTimeout(done, lookMs)))
    const at = failed.findLastIndex(its)
    const line = at === -1 ? null : failed[at]!
    if (line !== null) failed[at] = null
    return refusedBy(line, said) ?? brokeOff()
  }

  return {
    unheard,

    /**
     * One prompt, to its end: when this answers, that pi has gone, with all that it started. So two are never at work in
     * one conversation. `into`: pi's own arguments for which that is. `began`: the conversation has this prompt in it,
     * and can be gone on with by that id. `design`: whose folder its commands are to change; or `ideas`.
     */
    async ask(
      design: string,
      prompt: string,
      into: string[],
      began: (session: string) => void,
    ): Promise<Ended> {
      let since = failed.length
      let header: string | null = null
      let end: End | null = null
      let sign = false
      let hasBegun = false
      let stuckBefore = 0
      /** Those under way, and whether each is a command. */
      const tools = new Map<string, boolean>()
      const pipe = programs.start([
        ...['node', `${JOB}/pi.mjs`, design, String(stuckMs)],
        ...PI,
        ...['--model', `manifest/${model}`],
        // Ours at UBC spent a whole answer on its thinking.
        ...(isOnCampus(model) ? ['--thinking', 'low'] : []),
        ...['--session-dir', SESSIONS, '--system-prompt', system],
        // Or pi adds what the image has for a build: how an app is made, and when it is done.
        ...['--append-system-prompt', ''],
        ...[...into, '--', prompt],
      ])

      function read(event: Fields) {
        const { type, message, toolCallId: id, toolName } = event
        if (type === 'session' && header === null && isSession(event['id']))
          header = event['id']
        if (type === 'tool_execution_start' && isId(id) && tools.size < MANY_TOOLS)
          tools.set(id, toolName === 'bash')
        if (type === 'tool_execution_end' && isId(id)) tools.delete(id)
        // None runs over that: the line of its end was lost.
        if (type === 'turn_start') tools.clear()
        if (type === 'stuck') ended(event['many'])
        if (type !== 'message_end' || !isFields(message)) return
        if (message['role'] === 'user' && header !== null) {
          hasBegun = true
          began(header)
        }
        if (message['role'] === 'assistant') {
          const said = message['errorMessage']
          end = {
            reason: message['stopReason'],
            said: typeof said === 'string' ? said.slice(0, SAID_MOST) : '',
            since,
          }
        }
        since = failed.length
      }
      /** All of this pi's until now. */
      function ended(many: unknown) {
        if (typeof many !== 'number' || !Number.isInteger(many)) return
        if (many <= stuckBefore || many > MANY_STUCK) return
        stuck(many - stuckBefore)
        stuckBefore = many
      }
      async function lines() {
        for await (const line of pipe.lines) {
          sign = true
          const event = eventIn(line)
          if (event !== null) read(event)
        }
      }

      // Counted in looks, not between two times on a clock: a laptop that slept looks once.
      let quiet = 0
      let hung: 'model' | 'tool' | null = null
      const looks = setInterval(() => {
        quiet = sign ? 0 : quiet + 1
        sign = false
        const isCommand = [...tools.values()].includes(true)
        const most = isCommand ? Math.max(quietMs, UNLOOKED * stuckMs) : quietMs
        if (hung !== null || quiet * lookMs < most) return
        hung = tools.size > 0 ? 'tool' : 'model'
        pipe.end('calmly')
      }, lookMs)
      try {
        await during(lines())
      } finally {
        clearInterval(looks)
      }
      const code = await programs.gone(pipe)
      // Said again, for what a closure sets is not seen here.
      const how = hung as 'model' | 'tool' | null
      const its = end as End | null
      const all = { code, hasBegun, end: null }
      if (how === 'model') return { ...all, error: stalled(last) }
      // No fault of the model's: it goes on without that.
      if (how === 'tool') return { ...all, error: null, end: 'hung' }
      if (code === STUCK) return { ...all, error: null, end: 'stuck' }
      return { ...all, error: its?.reason === 'error' ? await meaning(its) : null }
    },
  }
}
