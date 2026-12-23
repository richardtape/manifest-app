import { expect, vi } from 'vitest'
import { linesOf, talk, type Pipe, type PiEvents } from './rpc.js'

export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
/** For what another process does, however busy the machine is. */
export const until = (so: () => boolean) =>
  vi.waitFor(() => expect(so()).toBe(true), { timeout: 4_000, interval: 5 })
export const settled = { ended: 'settled', error: null }

/** What our server answers, unless a test says otherwise. */
export const events = ({ say, ask, busy }: Partial<PiEvents> = {}) => ({
  say: vi.fn<PiEvents['say']>(say ?? (() => null)),
  ask: vi.fn<PiEvents['ask']>(
    ask ??
      (async (_question, fallback) =>
        fallback === null ? 'wait' : { goOnWith: fallback }),
  ),
  busy: vi.fn<PiEvents['busy']>(busy ?? (() => undefined)),
})

/**
 * Our side, and the test itself at the other end: every byte by hand, cut into lines as pi's are.
 * `most`: the longest line, in bytes.
 */
export function byHand(over: Partial<PiEvents> = {}, options = {}, most?: number) {
  const sent: Record<string, unknown>[] = []
  const waiting: Buffer[] = []
  let wake = () => {}
  let gone = false
  let close: (code: number | null) => void = () => undefined
  const end = vi.fn()
  const pipe: Pipe = {
    write: (line) => void sent.push(JSON.parse(line) as Record<string, unknown>),
    lines: linesOf(
      (async function* () {
        for (;;) {
          while (waiting.length > 0) yield waiting.shift()!
          if (gone) return
          await new Promise<void>((go) => (wake = go))
        }
      })(),
      most,
    ),
    closed: new Promise((done) => (close = done)),
    end,
  }
  const on = events(over)
  /** Text as it is: with no line feed, it stands in front of whatever comes next. */
  const raw = async (text: string) => {
    waiting.push(Buffer.from(text))
    wake()
    await wait(5)
  }
  const line = (...records: (object | string)[]) =>
    raw(
      records
        .map((one) => `${typeof one === 'string' ? one : JSON.stringify(one)}\n`)
        .join(''),
    )
  const last = (type: string) => sent.filter((record) => record['type'] === type).at(-1)
  return {
    ...talk(pipe, on, options),
    on,
    sent,
    raw,
    line,
    end,
    /** How many times pi was sent this command. */
    times: (type: string) => sent.filter((record) => record['type'] === type).length,
    /** Answers our latest command of this kind. */
    ok: (type: string, data: object = {}) =>
      line({
        id: last(type)?.['id'],
        type: 'response',
        command: type,
        success: true,
        data,
      }),
    async finish() {
      gone = true
      wake()
      close(0)
      await wait(5)
    },
  }
}
export const SETTLED = { type: 'agent_settled', aborted: false }
export const assistant = (text: string, stopReason = 'stop', more = {}) => ({
  type: 'message_end',
  message: {
    role: 'assistant',
    content: [{ type: 'text', text }],
    stopReason,
    ...more,
  },
})
export const theirs = (text: string) => ({
  type: 'message_start',
  message: { role: 'user', content: [{ type: 'text', text }] },
})
export const request = (
  id: unknown,
  title: string,
  asked: unknown,
  method = 'input',
) => ({
  type: 'extension_ui_request',
  id,
  method,
  title,
  placeholder: typeof asked === 'string' ? asked : JSON.stringify(asked),
})
export const LINE = { line: 'Writing the page of the week.' }
export const QUESTION = {
  question: 'Which day does a week begin?',
  default: 'Monday',
  secret: null,
}
export const SECRET = {
  question: 'We need the key of the library.',
  default: null,
  secret: 'LIBRARY_KEY',
}
/** The answers pi was given to its dialogs, as its tools read them. */
export const answers = (records: Record<string, unknown>[]) =>
  records
    .filter(({ type }) => type === 'extension_ui_response')
    .map(({ value, cancelled }) =>
      cancelled === true ? 'cancelled' : (JSON.parse(value as string) as unknown),
    )
