/**
 * WHAT PI SAYS TO AND ASKS OF THE INSTRUCTOR, AS IT CROSSES pi's RPC. This file is the one place that says
 * its shape: the two tools write it (../extensions/say.ts and ask.ts), and our server reads it
 * (builders/pi/rpc.ts). It imports nothing, so that both can load it.
 *
 * Each is one `extension_ui_request` with `method: "input"`, and pi waits for its
 * `extension_ui_response`. `title` says which it is. `placeholder` and `value` are JSON, as text:
 *
 *   {"type":"extension_ui_request","id":"…","method":"input",
 *    "title":"manifest:say","placeholder":"{\"line\":\"Writing the first page.\"}"}
 *   {"type":"extension_ui_response","id":"…","value":"{\"shown\":true}"}
 *   {"type":"extension_ui_response","id":"…","value":"{\"shown\":false,\"why\":\"…\"}"}
 *
 *   {"type":"extension_ui_request","id":"…","method":"input","title":"manifest:ask",
 *    "placeholder":"{\"question\":\"…\",\"default\":\"…\",\"secret\":null}"}
 *   {"type":"extension_ui_response","id":"…","value":"{\"goOnWith\":\"…\"}"}
 *   {"type":"extension_ui_response","id":"…","value":"{\"wait\":true}"}
 *   {"type":"extension_ui_response","id":"…","value":"{\"refused\":\"…\"}"}
 *
 * Of `default` and `secret`, exactly one is null. pi can write to its own output, so our server checks a
 * request again as it checks anything from pi. Answered `{"cancelled": true}`, or by anything else, the
 * line was not shown and the question not asked.
 */
export const SAY = 'manifest:say'
export const ASK = 'manifest:ask'

export interface SayRequest {
  line: string
}
export type SayAnswer = { shown: true } | { shown: false; why: string }

export interface AskRequest {
  question: string
  default: string | null
  secret: string | null
}
export type AskAnswer = { goOnWith: string } | { wait: true } | { refused: string }

/** The most of each, in characters: our server's own (`MOST`, build/checks/words.ts). */
export const MOST_LINE = 200
export const MOST_QUESTION = 300
const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,127}$/

/** What a tool tells pi. `stop`: pi's turn ends here. */
export interface Told {
  text: string
  stop: boolean
}
const going = (text: string): Told => ({ text, stop: false })

const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
function answered(value: string | undefined): Record<string, unknown> {
  try {
    const answer: unknown = JSON.parse(value ?? '')
    return typeof answer === 'object' && answer !== null
      ? (answer as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

/** Sends one request and gives its answer; undefined when it was cancelled. */
export type Send = (title: string, placeholder: string) => Promise<string | undefined>

export async function say(params: { line?: unknown }, send: Send): Promise<Told> {
  const unseen = (why: string) => going(`The instructor did not see that: ${why}.`)
  const line = trimmed(params.line)
  if (line === '') return unseen('it is empty')
  if (line.length > MOST_LINE)
    return unseen(`a line is at most ${MOST_LINE} characters, and this is ${line.length}`)
  const request: SayRequest = { line }
  const { shown, why } = answered(await send(SAY, JSON.stringify(request)))
  if (shown === true) return going('The instructor sees it.')
  return unseen(typeof why === 'string' ? why : 'nothing answered; go on with the work')
}

export async function ask(
  params: { question?: unknown; default?: unknown; secret?: unknown },
  send: Send,
): Promise<Told> {
  const unasked = (why: string) => going(`Not asked: ${why}.`)
  const question = trimmed(params.question)
  const fallback = trimmed(params.default) || null
  const secret = trimmed(params.secret) || null
  if (question === '') return unasked('there is no question')
  if (question.length > MOST_QUESTION || (fallback ?? '').length > MOST_QUESTION)
    return unasked(
      `a question, and its default, are each at most ${MOST_QUESTION} characters`,
    )
  if (secret === null && fallback === null)
    return unasked('give the default we will go on with while they decide')
  if (secret !== null && fallback !== null)
    return unasked('a secret has no default: only they have it')
  if (secret !== null && !SECRET_NAME.test(secret))
    return unasked(
      'secret is the name the app reads it by: capitals, digits and underscores, starting with a capital',
    )
  const request: AskRequest = { question, default: fallback, secret }
  const answer = answered(await send(ASK, JSON.stringify(request)))
  if (typeof answer['goOnWith'] === 'string')
    return going(
      `Asked. Go on with this: ${answer['goOnWith']}\nIf they answer otherwise, their words will come to us as a message.`,
    )
  if (answer['wait'] === true)
    return {
      text: `Asked. Stop here, and do nothing more: the work goes on when they have answered${secret === null ? '' : `, and ${secret} is set`}. We are never told its value.`,
      stop: true,
    }
  const { refused } = answer
  return unasked(
    typeof refused === 'string'
      ? refused
      : 'nothing answered; go on with what we can decide ourselves',
  )
}
