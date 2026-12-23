import {
  ASK,
  MOST_LINE,
  MOST_QUESTION,
  SAY,
  type AskRequest,
  type SayRequest,
} from './kit/agent/lib/asks.js'

/**
 * ONE RECORD OF pi's, READ AS A STRANGER'S (see rpc.ts): each of these answers null, or plain words, for
 * whatever is not what it should be, and none throws.
 */
export type Fields = Record<string, unknown>
export const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export function fieldsIn(text: unknown): Fields | null {
  if (typeof text !== 'string') return null
  try {
    const value: unknown = JSON.parse(text)
    return isFields(value) ? value : null
  } catch {
    return null
  }
}
/** An id of pi's, which is kept: so never a long one. */
export const idIn = (value: unknown) =>
  typeof value === 'string' && value !== '' && value.length <= 200 ? value : null

/** The text of a message, or null when it is not a message of this role. */
export function textOf(message: unknown, role: 'user' | 'assistant'): string | null {
  if (!isFields(message) || message['role'] !== role) return null
  const { content } = message
  if (role === 'user' && typeof content === 'string') return content
  if (!Array.isArray(content)) return null
  return content
    .map((part: unknown) =>
      isFields(part) && part['type'] === 'text' && typeof part['text'] === 'string'
        ? part['text']
        : '',
    )
    .join('')
}
export const short = (words: unknown) =>
  (typeof words === 'string' ? words : '')
    .slice(0, 2_000)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300) || 'pi gave no reason'

/** pi takes words that begin with `/` for a command or a template of its own. A space keeps them words. */
export const asWords = (text: string) => (text.startsWith('/') ? ` ${text}` : text)

/** What the tools of ours send (kit/agent/lib/asks.ts), checked again; null for anything else. */
export function requestIn(record: Fields): SayRequest | AskRequest | null {
  const asked = record['method'] === 'input' ? fieldsIn(record['placeholder']) : null
  if (asked === null) return null
  const words = (name: string, most: number) => {
    const said = asked[name]
    if (typeof said !== 'string') return null
    const text = said.trim()
    return text !== '' && text.length <= most ? text : null
  }
  if (record['title'] === SAY) {
    const line = words('line', MOST_LINE)
    return line === null ? null : { line }
  }
  if (record['title'] !== ASK) return null
  const question = words('question', MOST_QUESTION)
  const fallback = words('default', MOST_QUESTION)
  const secret = words('secret', MOST_QUESTION)
  // Exactly one of the two, and the other is said to be null, not merely unreadable.
  const one =
    (fallback !== null && asked['secret'] === null) ||
    (secret !== null && asked['default'] === null)
  return question !== null && one ? { question, default: fallback, secret } : null
}
