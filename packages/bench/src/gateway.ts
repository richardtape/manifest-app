/**
 * The checker's and the persona's model, at UBC's gateway. A gateway that will not answer is
 * OURS to report, never the app's: every such end is `CheckerDown`, which voids the run.
 * No error made here holds the key, and none carries a cause.
 */
const URL_ = 'https://ai-gateway.apps.ltic.ubc.ca/v1/chat/completions'
const TIMEOUT_MS = 60_000
/** It thinks for a minute or more on a long prompt. */
const SLOW: Record<string, number> = { 'qwen3.8-27b': 240_000 }
/** Between one try and the next. A run made void is a whole app made again. */
const WAITS_MS = [2000, 8000, 20_000, 45_000]
const TRIES = WAITS_MS.length + 1
/** The longest a `Retry-After` is taken at its word. */
const LONGEST_WAIT_MS = 60_000

export class CheckerDown extends Error {}

export interface Gateway {
  chat(body: {
    messages: unknown[]
    tools?: unknown[]
    tool_choice?: 'required'
    response_format?: unknown
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }): Promise<{ message: any; usd: number }>
  spent(): number
  /** The distinct models that really answered. */
  answeredBy(): string[]
}

export function gateway(o: {
  model: string
  key: string
  timeoutMs?: number
  fetch?: typeof fetch
  wait?: (ms: number) => Promise<unknown>
}): Gateway {
  const key = o.key.trim()
  const send = o.fetch ?? fetch
  const wait = o.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  const timeoutMs = o.timeoutMs ?? SLOW[o.model] ?? TIMEOUT_MS
  let spent = 0
  const answered = new Set<string>()
  /** Text that is not ours, fit to be told: before it is cut, or a cut key would stay. */
  const safe = (text: string) =>
    (key ? text.replaceAll(key, '[key]') : text).replace(/Bearer\s+\S+/gi, 'Bearer [key]')
  const down = (why: string) => new CheckerDown(safe(`${o.model}: ${why}`))
  const thrown = (error: unknown) =>
    safe(error instanceof Error ? `${error.name}: ${error.message}` : String(error))

  /** One try: the answer, or why it is worth another, and how soon if it was said. */
  async function once(
    body: object,
  ): Promise<{ message: object; usd: number } | { again: string; after?: number }> {
    let response: Response | undefined
    let text: string
    let usd = 0
    try {
      response = await send(URL_, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ model: o.model, temperature: 0, ...body }),
        // The reading of the body too.
        signal: AbortSignal.timeout(timeoutMs),
      })
      // Paid for, whatever becomes of it.
      usd = Number(response.headers.get('x-litellm-response-cost')) || 0
      spent += usd
      text = await response.text()
    } catch (error) {
      // A refusal is a refusal, though its words did not arrive.
      if (response && refusal(response.status)) throw down(`HTTP ${response.status}`)
      return { again: thrown(error) }
    }
    const { status, headers } = response
    if (refusal(status))
      // What a refused key is answered with may quote a part of it.
      throw down(
        status === 401 || status === 403
          ? `HTTP ${status}`
          : `HTTP ${status}: ${safe(text).slice(0, 300)}`,
      )
    if (!response.ok) {
      const after = Number(headers.get('retry-after') ?? NaN)
      return {
        again: `HTTP ${status}: ${safe(text).slice(0, 200)}`,
        ...(after >= 0 ? { after: Math.min(after * 1000, LONGEST_WAIT_MS) } : {}),
      }
    }
    let json: {
      model?: unknown
      choices?: { message?: unknown; finish_reason?: unknown }[]
    } | null = null
    try {
      json = JSON.parse(text)
    } catch {
      // Told below.
    }
    const by = headers.get('x-litellm-model-name') ?? json?.model
    const message = json?.choices?.[0]?.message
    const fellBack = Number(headers.get('x-litellm-attempted-fallbacks')) > 0
    if (typeof by === 'string' && (message || fellBack)) answered.add(by)
    if (fellBack) throw down(`the gateway fell back to ${String(by ?? 'another model')}`)
    if (!json) return { again: 'the answer was not JSON' }
    if (!message || typeof message !== 'object')
      return { again: 'the answer had no message' }
    // Half an answer is none: a tool's arguments, or a JSON shape, cut in the middle.
    if (json.choices?.[0]?.finish_reason === 'length')
      return { again: 'the answer was cut off for its length' }
    return { message, usd }
  }

  return {
    async chat(body) {
      let why = ''
      let after: number | undefined
      for (let tries = 0; tries < TRIES; tries++) {
        if (tries) await wait(after ?? WAITS_MS[tries - 1]!)
        const result = await once(body)
        if ('message' in result) return result
        why = result.again
        after = result.after
      }
      throw down(`${why}, ${TRIES} times`)
    },
    spent: () => spent,
    answeredBy: () => [...answered],
  }
}

/** A 4xx that asking again cannot change. */
const refusal = (status: number) => status >= 300 && status < 500 && status !== 429
