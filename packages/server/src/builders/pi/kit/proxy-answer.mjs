/** Whether a streamed piece has something in it: the first often only says who speaks. */
function isWord({ choices }) {
  const delta = choices?.[0]?.delta
  return (
    typeof delta === 'object' &&
    delta !== null &&
    ['content', 'reasoning_content', 'reasoning', 'tool_calls'].some(
      (name) => (delta[name]?.length ?? 0) > 0,
    )
  )
}

/**
 * LISTENS TO ONE ANSWER, AND KEEPS NOTHING OF IT: when its first word came, and the longest quiet after.
 * A word is of the answer, of its reasoning, or of a tool call. An answer that is not streamed comes
 * whole, so its first line is its first word.
 */
export function listening(model, headers, now = () => performance.now()) {
  const streamed = String(headers['content-type'] ?? '').includes('event-stream')
  const began = { at: null, last: null }
  let longest = 0
  /** A stream says that it is at its end; one that only stops was cut off. */
  let ended = !streamed
  let failed = false
  const heardAgain = () => {
    const at = now()
    if (began.last !== null) longest = Math.max(longest, at - began.last)
    began.at ??= at
    began.last = at
  }
  return {
    line(text) {
      if (!streamed) return heardAgain()
      if (!text.startsWith('data:')) return
      const data = text.slice(5).trim()
      if (data === '[DONE]') ended = true
      let piece = null
      try {
        piece = JSON.parse(data)
      } catch {
        // `[DONE]`, or something that is no piece: it is passed on, and tells us nothing.
      }
      if (typeof piece !== 'object' || piece === null) return
      if (piece.error !== undefined && piece.error !== null) failed = true
      if (began.at !== null || isWord(piece)) heardAgain()
    },
    ended: () => ended,
    whole: () => ended && !failed,
    /**
     * The answer's one line: `ModelHeard` (builders/builder.ts), which says what each part means.
     * `refused`: the kind of a refusal (`kindOf`).
     */
    heard(status, asked, refused = null) {
      if (began.last !== null) longest = Math.max(longest, now() - began.last)
      const cost = Number.parseFloat(headers['x-litellm-response-cost'])
      return {
        model,
        costUsd: Number.isFinite(cost) ? cost : null,
        fallback: Number(headers['x-litellm-attempted-fallbacks'] ?? 0) > 0,
        firstWordMs: began.at === null ? null : Math.round(began.at - asked),
        longestQuietMs: began.at === null ? null : Math.round(longest),
        status,
        ...(refused === null ? {} : { refused }),
      }
    },
  }
}

/** Anything shaped like a key, or like the hash the gateway calls one by. */
const KEYS = /\bsk-[\w.-]+|\b[0-9a-f]{64}\b/g
const MOST_SAID = 2_000

export const problem = (message, type = 'refused_here') =>
  JSON.stringify({ error: { message, type } })

function errorIn(text) {
  try {
    return JSON.parse(text)?.error ?? {}
  } catch {
    // Not JSON: a page of some proxy's. The status says enough.
    return {}
  }
}

/** What kind of refusal it is, in the gateway's one word for it; null when it gives none, or the key is in it. */
export function kindOf(text, key) {
  const { type } = errorIn(text)
  return typeof type === 'string' && /^[a-z_]{1,64}$/i.test(type) && !type.includes(key)
    ? type
    : null
}

/**
 * A refusal of the gateway's, in its own words, because pi acts on them: it makes its conversation
 * shorter when told that it is too long. Not for a refused key, whose words are about the key. A spent
 * budget is said in words pi takes as final: it would otherwise ask again, three times.
 */
export function refusalOf(status, text, key) {
  const error = errorIn(text)
  const type = kindOf(text, key) ?? 'refused'
  if (type === 'budget_exceeded') return problem(`${type}: out of budget`, type)
  if (status === 401 || status === 403)
    return problem(`${type}: the gateway refused us`, type)
  const said = typeof error.message === 'string' ? error.message : 'no reason given'
  return problem(
    `${type}: ${said.replaceAll(key, '…').replace(KEYS, '…').slice(0, MOST_SAID)}`,
    type,
  )
}
