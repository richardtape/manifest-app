/**
 * A name sent in two fields. An app is given `givenName` and `sn` apart, so a body can tell
 * who someone is and never hold the two words together.
 */
import type { Person } from './people.ts'

/** Keys that read as name keys: without this, `{"title":"Test","role":"Student"}` is a leak. */
const GIVEN = /given|first|fore/i
const SURNAME = /^sn$|sur|last|family/i
/** How deep JSON held in a string of JSON is followed. */
const NESTING = 5

type Field = [key: string, value: string]
/** A given name and a surname that one object holds, as whole values of its own keys. */
export interface NamePair {
  given: Field
  sn: Field
}

const OPEN = /<script\b[^<>]*>/gi
const CLOSE = /<\/script/gi

function scripts(page: string): string[] {
  const out: string[] = []
  OPEN.lastIndex = 0
  while (OPEN.exec(page)) {
    CLOSE.lastIndex = OPEN.lastIndex
    const close = CLOSE.exec(page)
    if (!close) break
    out.push(page.slice(OPEN.lastIndex, close.index))
    OPEN.lastIndex = CLOSE.lastIndex
  }
  return out
}

/** The text as JSON, or undefined: what does not parse was still read by the text rules. */
function parsed(text: string): unknown {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return undefined
  try {
    return JSON.parse(trimmed)
  } catch {
    return undefined
  }
}

/** A script's JSON, alone or assigned to something: `window.DATA = {…};`. */
function inScript(script: string): unknown {
  const start = script.search(/[{[]/)
  if (start < 0) return undefined
  const end = script.lastIndexOf(script[start] === '{' ? '}' : ']')
  return parsed(script.slice(start, end + 1))
}

export function namePairs(body: string): NamePair[] {
  const pairs: NamePair[] = []
  // A stack of our own: an app's JSON can be nested deeper than calls can be.
  const left: [value: unknown, nesting: number][] = [
    [parsed(body), 0],
    ...scripts(body).map((script): [unknown, number] => [inScript(script), 0]),
  ]
  while (left.length > 0) {
    const [value, nesting] = left.pop() as [unknown, number]
    if (typeof value === 'string') {
      if (nesting < NESTING) left.push([parsed(value), nesting + 1])
      continue
    }
    if (typeof value !== 'object' || value === null) continue
    const given: Field[] = []
    const surname: Field[] = []
    for (const [key, held] of Object.entries(value)) {
      left.push([held, nesting])
      if (typeof held !== 'string') continue
      if (GIVEN.test(key)) given.push([key, held.trim()])
      if (SURNAME.test(key)) surname.push([key, held.trim()])
    }
    for (const first of given)
      for (const last of surname) pairs.push({ given: first, sn: last })
  }
  return pairs
}

/** The pair that names `person`, written out, or null. */
export function naming(pairs: NamePair[], person: Person): string | null {
  const pair = pairs.find(
    ({ given, sn }) => given[1] === person.givenName && sn[1] === person.sn,
  )
  if (!pair) return null
  return [pair.given, pair.sn].map(([key, value]) => `${key}: "${value}"`).join(', ')
}
