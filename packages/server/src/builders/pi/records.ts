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
/** How pi begins a record: an event, or the answer to a command. */
const BEGINNING = /\{"(?:type|id)":/g
/** Tries at one line, and the characters they may read: a stranger can write a million beginnings. */
const MOST_TRIES = 16
const MOST_READ = 64 * 1024 * 1024
/**
 * The record in one line of pi's output. What the app wrote with no line feed stands in front of pi's next
 * record, on its line: so a line that does not read is tried again from each beginning in it. That gives a
 * stranger nothing new, who can write whole lines as well. `lost`: something was in it that did not read,
 * a record of pi's perhaps, though another did.
 */
export function recordIn(line: string): { record: Fields | null; lost: boolean } {
  const read = (from: number): { value: unknown } | null => {
    try {
      return { value: JSON.parse(line.slice(from)) as unknown }
    } catch {
      return null
    }
  }
  if (line.trim() === '') return { record: null, lost: false }
  const whole = read(0)
  if (whole !== null)
    return { record: isFields(whole.value) ? whole.value : null, lost: false }
  let tries = 0
  let characters = 0
  for (const { index } of line.matchAll(BEGINNING)) {
    characters += line.length - index
    if (++tries > MOST_TRIES || characters > MOST_READ) break
    const found = read(index)
    if (found !== null && isFields(found.value))
      return { record: found.value, lost: true }
  }
  return { record: null, lost: true }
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
