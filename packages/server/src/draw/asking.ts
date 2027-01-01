import {
  brokeOff,
  isFailed,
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
 * Its input is closed, or it waits for ever. Never with `pi` first: a room then ends every other pi that runs in it
 * (builders/pi/room-program.ts), and here three draw at once.
 */
const PI = [
  ...['sh', '-c', 'exec "$@" </dev/null', 'pi'],
  ...['pi', '-p', '--mode', 'json', '--no-approve', '-nc', '-ns', '-ne'],
]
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

/** `lookMs`: between two looks. `quietMs`: how long pi may give no sign. */
export interface AskTiming {
  lookMs: number
  quietMs: number
}

/**
 * How it ended. Whether its work is there is for whoever asked to see, whatever this says: pi may end in order with
 * nothing made, and what a failed answer cut short may be whole.
 */
export interface Ended {
  /** Its model refused, was away or broke off: for the round's own ways of waiting, as a builder throws it. */
  error: ModelError | null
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
  timing: { lookMs, quietMs },
}: {
  place: Place
  work: string
  model: string
  system: string
  programs: Programs
  during<T>(what: Promise<T>): Promise<T>
  heard(answer: ModelHeard): void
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
     * and can be gone on with by that id.
     */
    async ask(
      prompt: string,
      into: string[],
      began: (session: string) => void,
    ): Promise<Ended> {
      let since = failed.length
      let header: string | null = null
      let end: End | null = null
      let sign = false
      const tools = new Set<unknown>()
      const pipe = programs.start([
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
        const { type, message, toolCallId } = event
        if (type === 'session' && header === null && isSession(event['id']))
          header = event['id']
        if (type === 'tool_execution_start') tools.add(toolCallId)
        if (type === 'tool_execution_end') tools.delete(toolCallId)
        if (type !== 'message_end' || !isFields(message)) return
        if (message['role'] === 'user' && header !== null) began(header)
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
        if (hung !== null || quiet * lookMs < quietMs) return
        hung = tools.size > 0 ? 'tool' : 'model'
        pipe.end()
      }, lookMs)
      try {
        await during(lines())
      } finally {
        clearInterval(looks)
      }
      await programs.gone(pipe)
      // A program of its own that never ended is no fault of the model's: it goes on without it.
      if (hung === 'model') return { error: stalled(last) }
      // Said again, for what a closure sets is not seen here.
      const its = end as End | null
      return { error: its?.reason === 'error' ? await meaning(its) : null }
    },
  }
}
