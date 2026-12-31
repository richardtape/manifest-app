import { z } from 'zod/v4'
import { chunksOf } from './stream.js'

/**
 * THE MODEL, ASKED ONLY FOR STRUCTURED OUTPUT (F2 Decision 5). One zod schema is both the
 * request (`z.toJSONSchema`, sent as it is, `$schema` kept: F2 M3, and the platform's own
 * measurement in `releases/summary.ts`) and the check (`safeParse`). An answer that fails
 * either is asked for once more, told why (`answered`), then refused. No code anywhere reads intent
 * out of the model's free text (`agents.md` rule 3).
 */
export type Message = { role: 'system' | 'user' | 'assistant'; content: string }

export type ModelCode =
  | 'MODEL_ANSWER_INVALID'
  | 'MODEL_NOT_AVAILABLE'
  | 'MODEL_BUDGET_EXHAUSTED'
  | 'MODEL_UNREACHABLE'
  /** No first word by its deadline, or quiet too long mid-answer (F5 Decision 14). */
  | 'MODEL_STALLED'
  /** Words still arriving at the ceiling, or cut at `maxTokens`: longer than any answer should be (F5 Decision 14). */
  | 'MODEL_TOO_LONG'
  | 'MODEL_KEY_REFUSED'
  /** No intake key handed over, or one lost to a restart (F2 Task 6). */
  | 'INTAKE_KEY_MISSING'
  /** An intake key past its `expiresAt`: dropped (F2 Task 6). */
  | 'INTAKE_KEY_EXPIRED'

/**
 * HOW MUCH OF AN ANSWER CAME, COUNTED AND NEVER KEPT (F5 Decision 14): its length (UTF-16 code
 * units), when its first word came (null: none did), and how long it took, each from the request.
 */
export type Received = {
  /** Its length as JavaScript counts a string: UTF-16 code units, not characters (m39). */
  chars: number
  firstWordMs: number | null
  ms: number
  /**
   * W8: the longest it was quiet once its words or reasoning began, as the quiet deadline measures
   * it (the silence it was cut for included); null when none began. Sol's pause (6AC4-EEB5) could
   * not be read from a first word and a whole: now every call's is.
   */
  longestQuietMs: number | null
}

/**
 * THE PLATFORM'S OWN FACTS ON A SPENT MONTH (FE-29, contract 1.6.0; m126): a start refused
 * `AGENT_BUDGET_EXHAUSTED` states `error.limit`, read fresh where `getAgentBudget` may be cached.
 * The month's amount (`null` when not stated) and when it lifts (`null` when the gateway does not
 * report a reset: never a guess).
 */
export type Limit = { amountUsd: number | null; resetsAt: string | null }

/**
 * A code and the gateway's status: never the key, the gateway's words, or the answer. A stall
 * carries what was received, so the trace says how much came and why it ended.
 */
export class ModelError extends Error {
  constructor(
    readonly code: ModelCode,
    readonly status: number | null = null,
    readonly received: Received | null = null,
    /**
     * FE-30: the platform's id for the request, when the platform refused it (an agent session's
     * start, worded as the model's: `platform/agent-sessions.ts`). The gateway's own have none.
     */
    readonly requestId: string | null = null,
    /** m126: a start the platform refused for the month, with the limit it stated. */
    readonly limit: Limit | null = null,
    /**
     * WHY BOTH ANSWERS WERE REFUSED (6836-BFB8), kept with the problem it becomes: a `Check`'s
     * sentence, or a field's path and zod's code. OUR words, never the model's or the person's.
     */
    readonly reason: string | null = null,
    /**
     * WHETHER THE FALLBACK WAS ANSWERING (the slower model): from the headers of the attempt that
     * ended here. Null when none came, or nothing answered: never guessed. So it also tells the two
     * unreachables apart: null, nobody answered, and we may wait; else an answer began and broke off,
     * and is paid for, so it is never asked again by us.
     */
    readonly fallback: boolean | null = null,
  ) {
    super(status === null ? code : `${code} (${status})`)
    this.name = 'ModelError'
  }
}

/**
 * A rule the schema cannot state, run after parsing: a reason to refuse, or null. The reason is
 * told to the model and KEPT (the problem's row, its line, the trace), so it is a sentence of
 * ours: never a word of the answer's, or of what the person wrote.
 */
export type Check<T> = (value: T) => string | null

export interface Model {
  complete<T>(
    agent: string,
    schema: z.ZodType<T>,
    messages: Message[],
    check?: Check<T>,
  ): Promise<T>
}

function read<T>(
  raw: unknown,
  schema: z.ZodType<T>,
  check?: Check<T>,
): { value: T } | { refused: string } {
  let json = raw
  if (typeof raw === 'string') {
    try {
      json = JSON.parse(raw)
    } catch {
      return { refused: 'it was not JSON' }
    }
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) return { refused: misfit(schema, parsed.error.issues) }
  const reason = check?.(parsed.data) ?? null
  return reason === null ? { value: parsed.data } : { refused: reason }
}

/** The first few: a whole answer of the wrong shape has as many as it has fields. */
const MOST_ISSUES = 5

/**
 * WHERE AN ANSWER BROKE ITS SCHEMA: each field's path and zod's code, never zod's message, which
 * can quote the answer. A step of a path is the schema's own field name or a place in a list; any
 * other (a record's key) is the model's own text, and is said as `*`.
 */
function misfit(schema: z.ZodType, issues: z.core.$ZodIssue[]): string {
  const known = JSON.stringify(z.toJSONSchema(schema))
  const step = (at: PropertyKey) =>
    typeof at === 'number' || known.includes(`${JSON.stringify(String(at))}:`)
      ? String(at)
      : '*'
  const parts = issues
    .slice(0, MOST_ISSUES)
    .map(
      ({ path, code }) => `${path.map(step).join('.') || 'the whole answer'} (${code})`,
    )
  return `these parts do not fit the form: ${parts.join(', ')}`
}

/**
 * What the second attempt says after the same request. It never quotes the first answer: a lead's
 * can hold whole files, and our sentence says what was wrong without it.
 */
const again = (refused: string): Message => ({
  role: 'user',
  content: `You have answered this once already, and we could not use that answer: ${refused}. Answer again, whole and in the same form, with that put right.`,
})

/**
 * TWO ATTEMPTS AT A STRUCTURED ANSWER, and no more (Review Focus 2). `ask` is given what to say
 * after the request (nothing, then why the first answer was refused), and answers the model's
 * raw text (or, scripted, a value); a refusal it throws is never retried.
 */
export async function answered<T>(
  ask: (told: Message[]) => Promise<unknown>,
  schema: z.ZodType<T>,
  check?: Check<T>,
): Promise<T> {
  const first = read(await ask([]), schema, check)
  if ('value' in first) return first.value
  const second = read(await ask([again(first.refused)]), schema, check)
  if ('value' in second) return second.value
  const reason =
    first.refused === second.refused
      ? first.refused
      : `${first.refused}; then: ${second.refused}`
  throw new ModelError('MODEL_ANSWER_INVALID', null, null, null, null, reason)
}

/**
 * LITELLM'S OWN REFUSALS OF OUR KEY, by `type` (manifest's `ai/errors.ts`, its S3; `auth_error` is its
 * admin API's). **Any other type is a provider's failure passed on**: when the capable model and its
 * fallback both fail, LiteLLM answers the first provider's own (manifest's `manifest_guard.py`), whatever
 * its status: a 401 for the provider's expired credential, never ours. By the type, never the message.
 */
const OURS = new Set([
  'expired_key',
  'token_not_found_in_db',
  'auth_error',
  'key_model_access_denied',
  'team_model_access_denied',
  'user_model_access_denied',
])

/**
 * LITELLM 1.98.0'S REFUSALS, as the platform measured them (manifest's `ai/errors.ts`):
 * `429 budget_exceeded` for a session's cap or a spent month alike (the caller asks
 * `getAgentBudget` which); `401 expired_key` or `token_not_found_in_db` for a key that has
 * ended; `403 key_model_access_denied` or `400` for a model this key cannot use.
 * For pi's too, which asks without our client (builders/pi/heard.ts).
 */
export function refusal(status: number, body: unknown): ModelError {
  const type = (body as { error?: { type?: unknown } } | undefined)?.error?.type
  /** A route denial, or a body we cannot read, names no type: taken as our key's, as it was. */
  const providers = typeof type === 'string' && !OURS.has(type)
  if (status === 429)
    return new ModelError(
      type === 'budget_exceeded' ? 'MODEL_BUDGET_EXHAUSTED' : 'MODEL_UNREACHABLE',
      status,
    )
  // A provider's credential, permission or model name failing, or its time out: nobody answered.
  if (
    status === 408 ||
    ((status === 401 || status === 403 || status === 404) && providers)
  )
    return new ModelError('MODEL_UNREACHABLE', status)
  if (status === 401) return new ModelError('MODEL_KEY_REFUSED', status)
  // FE-34: the provider refused the request itself; it answered, and nobody is waited on.
  if (status === 422) return new ModelError('MODEL_ANSWER_INVALID', status)
  if (status >= 500) return new ModelError('MODEL_UNREACHABLE', status)
  return new ModelError('MODEL_NOT_AVAILABLE', status)
}

/**
 * WHICH MODEL ANSWERED (F3 Decision 4), for the trace and the round's one line. Never shown.
 * S1's M2 measured LiteLLM 1.98.0 streaming: each chunk's `model` is only the alias asked for, so
 * the header `x-litellm-attempted-fallbacks` (above 0 when the fallback answered) is the only
 * word on a fallback; `usage` is in the last chunk. `received` is how much came, never what.
 */
export interface Answered {
  model: string | null
  fallback: boolean
  usage: { in: number; out: number } | null
  received: Received
}

/**
 * WHAT A CALL IS HEARD TO DO (the slower model). `onHeaders` is told once an attempt, when the
 * gateway answers and before the first word, so a person hears of a fallback at once: twice for
 * one answer when the first was refused. A refusal tells neither, but `onUnanswered`, when nobody
 * could be reached to answer: the usual model and its fallback both failed, or the gateway is down.
 */
export interface Hearing {
  onHeaders?: (heard: { fallback: boolean }) => void
  /** Each whole answer's model, whether a fallback answered, its usage and how much came: every answer paid for. */
  onAnswer?: (answered: Answered) => void
  onUnanswered?: () => void
}

/**
 * THE SLOWER MODEL: told of each attempt our server makes, by the model it asked for: whether the
 * fallback answered it, or null when nobody did.
 */
export type OnModel = (asked: string, fallback: boolean | null) => void

/** Our usual model, by the platform's name for it. */
export const CAPABLE_MODEL = 'default-chat-large'

/**
 * THE MODELS THAT KEEP EVERYTHING AT UBC, the best first: Qwen 27B as UBC hosts it, and then the platform's own, thinking
 * and not. An app of any level may use them.
 */
export const AT_UBC: readonly string[] = [
  'ubc-qwen-27b',
  'default-chat-onprem-reasoning',
  'default-chat-onprem',
]
export const isOnCampus = (model: string) => AT_UBC.includes(model)

/** Decision 4: the most capable model a session lists, or none. */
export function modelFor(listed: string[]): string | undefined {
  return [CAPABLE_MODEL, 'default-chat', 'default-chat-onprem'].find((name) =>
    listed.includes(name),
  )
}

/**
 * THREE DEADLINES, ONE SET PER USE (F5 Decision 14), in place of one total: a long answer whose
 * words keep coming is never cut, and a dead one is known in seconds. From the request to the
 * first word; between words once they come; and a ceiling on the whole.
 */
export interface Deadlines {
  firstWordMs: number
  quietMs: number
  ceilingMs: number
}

/**
 * A ROUND'S (S1: M2, on the gateway): the on-campus lead's first word came at 56.8 s on a 4.3k-token
 * prompt, and the capable model reasons for 13.6 s before a commit; the longest gap between words
 * anywhere was 667 ms. Nobody waits on the page for a round, and a call that answers is paid for.
 * W8: QUIET BETWEEN WORDS AS LONG AS THE WAIT FOR THE FIRST. `gpt-6.1-sol` thinks unseen (its
 * reasoning is never streamed: no reasoning chunk, no comment), 1.9–20 s before its first word, and
 * once went quiet past 30 s after its first words (6AC4-EEB5); seven measured calls (sol's and luna's,
 * W8's task) never paused past 333 ms, so its pause has no measured length: a model that may think
 * unseen before its first word is given as long when it thinks unseen mid-answer. What it costs: a
 * stream that dies silently mid-answer is said 90 s later, in a round nobody waits on the page for.
 */
export const ROUND_DEADLINES: Deadlines = {
  firstWordMs: 120_000,
  quietMs: 120_000,
  ceilingMs: 15 * 60_000,
}

/**
 * THE MOST A ROUND'S ANSWER MAY RUN TO, its reasoning included (Rich, 2026-12-22). The ceiling alone
 * let one answer of `gpt-6.2-sol`'s run for 9 minutes: 51,107 tokens, 0.54 USD. The largest commit
 * seen was 8,618, so this leaves room for nearly three of them, and stops near 0.25 USD.
 */
export const ROUND_MAX_TOKENS = 24_000

/**
 * A PLAN'S, OR A CHANGE'S, WHICH IS A PLAN WRITTEN WHOLE AGAIN (Rich, 2026-12-22: no working limit on
 * one). Reasoned, not measured: the longest plan we keep is about 32,000 tokens, and the capable
 * model wrote 51,107 in 9 minutes, so it needs about 6, and its thinking more; three cut it off. A
 * first word may wait as long as a round's, for a brief as long. A short plan ends as soon as it did.
 */
export const PLAN_DEADLINES: Deadlines = {
  firstWordMs: 120_000,
  quietMs: 120_000,
  ceilingMs: 10 * 60_000,
}
/** The longest plan and its list, and half as much again to think: about 0.50 USD. Past it, refused. */
export const PLAN_MAX_TOKENS = 48_000

/**
 * THE INTAKE'S AND PRIVACY ANSWERS' (S1: M2): `default-chat`'s first word came at 3.5 s cold, 0.14 s warm.
 * W8: the plan is written on the capable model now, which may pause as a round's does: quiet as long
 * as the wait for the first word, so a silent death mid-answer is said 30 s later, while they wait.
 */
export const ASKING_DEADLINES: Deadlines = {
  firstWordMs: 60_000,
  quietMs: 60_000,
  ceilingMs: 3 * 60_000,
}

/** An answer with no body: a stream already ended (m32). Each call makes its own. */
const ended = () =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close()
    },
  })

/**
 * AN OPENAI-COMPATIBLE GATEWAY: the platform's LiteLLM, with an intake or agent session's
 * key. It sends no reasoning setting of its own: the gateway's `think: false` on
 * `default-chat` is load-bearing, and only a request's own `think: true` beats it (F2 M3).
 * **Every call streams** (F5 Decision 14, Rich: *"Stream every call"*): the answer's words are
 * gathered for the call alone and parsed whole; a stall aborts the request, which the gateway
 * bills for what it streamed (S1: M2), and is never asked again here: that is the person's
 * Carry on, since a retry re-asks and re-pays.
 */
export function openAiCompatible(
  options: {
    baseUrl: string
    key: string
    model: string
    fetch?: typeof fetch
    /** The intake's and the plan's, unless a round's are given. */
    deadlines?: Deadlines
    /** The most tokens one answer may take. One cut there is `MODEL_TOO_LONG`, and never asked again. */
    maxTokens?: number
    /**
     * Minors m60: aborted (a round's Stop ends its session), a request still streaming is cut, billed
     * for what streamed, as a stall is; one not yet sent is never sent.
     */
    signal?: AbortSignal
  } & Hearing,
): Model {
  const {
    baseUrl,
    key,
    model,
    // m37: the global at the moment it asks, never the one when the model was made.
    fetch: send = (input, init) => globalThis.fetch(input, init),
    deadlines = ASKING_DEADLINES,
    maxTokens,
    onHeaders,
    onAnswer,
    onUnanswered,
    signal: outside,
  } = options
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
  return {
    complete(agent, schema, messages, check) {
      const bodyOf = (told: Message[]) =>
        JSON.stringify({
          model,
          messages: [...messages, ...told],
          response_format: {
            type: 'json_schema',
            json_schema: { name: agent, strict: true, schema: z.toJSONSchema(schema) },
          },
          stream: true,
          stream_options: { include_usage: true },
          ...(maxTokens === undefined ? {} : { max_completion_tokens: maxTokens }),
        })
      return answered(
        async (told) => {
          const body = bodyOf(told)
          const started = Date.now()
          if (outside?.aborted === true) throw new ModelError('MODEL_UNREACHABLE')
          const cut = new AbortController()
          let why: 'quiet' | 'ceiling' | null = null
          const stop = (reason: 'quiet' | 'ceiling') => {
            why ??= reason
            cut.abort()
          }
          // m60: Stop cuts it as our own deadlines do; a broken answer says how much came.
          const stopped = () => cut.abort()
          const pressed = () => outside?.aborted === true
          outside?.addEventListener('abort', stopped, { once: true })
          let chars = 0
          /** Null until this attempt's headers come. */
          let fallback: boolean | null = null
          let firstWordMs: number | null = null
          // W8: when the last chunk came once words or reasoning began, and the longest quiet since.
          let lastAt: number | null = null
          let longestQuietMs: number | null = null
          const received = (): Received => ({
            chars,
            firstWordMs,
            ms: Date.now() - started,
            longestQuietMs:
              why === 'quiet' && lastAt !== null
                ? Math.max(longestQuietMs ?? 0, Date.now() - lastAt)
                : longestQuietMs,
          })
          // To the first word from the request; then between words; and the whole.
          let quiet = setTimeout(() => stop('quiet'), deadlines.firstWordMs)
          const ceiling = setTimeout(() => stop('ceiling'), deadlines.ceilingMs)
          const cutShort = (code: ModelCode) =>
            new ModelError(code, null, received(), null, null, null, fallback)
          // Refused or cut: never the error itself, whose cause could carry the request, and
          // the request carries the key.
          const failed = (error: unknown, streaming = false): ModelError =>
            why === 'quiet'
              ? cutShort('MODEL_STALLED')
              : why === 'ceiling'
                ? cutShort('MODEL_TOO_LONG')
                : // Broken mid-answer: billed for what streamed, so say how much came (m35).
                  streaming &&
                    (!(error instanceof ModelError) || error.code === 'MODEL_UNREACHABLE')
                  ? cutShort('MODEL_UNREACHABLE')
                  : error instanceof ModelError
                    ? error
                    : new ModelError('MODEL_UNREACHABLE')
          try {
            let response: Response
            try {
              response = await send(url, {
                method: 'POST',
                headers: {
                  authorization: `Bearer ${key}`,
                  'content-type': 'application/json',
                },
                body,
                signal: cut.signal,
              })
            } catch (error) {
              throw failed(error)
            }
            if (response.status < 200 || response.status >= 300) {
              let payload: unknown
              try {
                payload = JSON.parse(await response.text())
              } catch {
                // A body that stalls, breaks or is not JSON: the status has said it (m31).
                payload = undefined
              }
              throw refusal(response.status, payload)
            }
            const fellBack =
              Number(response.headers.get('x-litellm-attempted-fallbacks') ?? 0) > 0
            fallback = fellBack
            onHeaders?.({ fallback: fellBack })
            let content = ''
            let named: string | null = null
            let usage: Answered['usage'] = null
            let atLimit = false
            try {
              // No body at all is a body that ended before its end, at once (m32): never a
              // stream that waits out the first-word deadline.
              const words = (response.body ?? ended()).pipeThrough(
                new TransformStream<Uint8Array, Uint8Array>(),
                {
                  signal: cut.signal,
                },
              )
              let arriving = false
              for await (const chunk of chunksOf(words)) {
                if (chunk.content !== '') {
                  firstWordMs ??= Date.now() - started
                  content += chunk.content
                  chars += chunk.content.length
                }
                // Its answer's words, or its reasoning before them: either way it is working, and
                // from then on the quiet deadline runs between chunks. Only the answer is counted.
                arriving ||= chunk.content !== '' || chunk.thinking
                if (arriving) {
                  clearTimeout(quiet)
                  quiet = setTimeout(() => stop('quiet'), deadlines.quietMs)
                  const now = Date.now()
                  if (lastAt !== null)
                    longestQuietMs = Math.max(longestQuietMs ?? 0, now - lastAt)
                  else longestQuietMs = 0
                  lastAt = now
                }
                named ??= chunk.model
                if (chunk.usage !== null) usage = chunk.usage
                if (chunk.cut === true) atLimit = true
              }
            } catch (error) {
              throw failed(error, true)
            }
            // Half an answer: asked again, it would run as long and be paid for twice.
            if (atLimit && maxTokens !== undefined) throw cutShort('MODEL_TOO_LONG')
            onAnswer?.({
              model: named,
              fallback: fellBack,
              usage,
              received: received(),
            })
            return content
          } catch (error) {
            if (
              error instanceof ModelError &&
              error.code === 'MODEL_UNREACHABLE' &&
              fallback === null &&
              !pressed()
            )
              onUnanswered?.()
            throw error
          } finally {
            clearTimeout(quiet)
            clearTimeout(ceiling)
            outside?.removeEventListener('abort', stopped)
          }
        },
        schema,
        check,
      )
    },
  }
}

/** No model for this: the platform gives none (F2 Decision 6). */
export const notAvailable: Model = {
  complete: () => Promise.reject(new ModelError('MODEL_NOT_AVAILABLE')),
}
