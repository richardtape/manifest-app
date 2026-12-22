/**
 * A name sent in two fields. An app is given `givenName` and `sn` apart, so what it serves
 * can tell who someone is and never hold the two words together: in JSON, in a script, in
 * an attribute, in a socket frame. So nothing is parsed. A name key holding this person's
 * word is found wherever it is written, and the brackets between two of them say whether
 * one object holds both.
 *
 * Known limits, where a name can be missed or two objects joined:
 * - an odd quote in a decoded layer (or an unpaired one on a minified line), or a regex
 *   literal holding a bracket, between the two fields;
 * - fields with no bracket at all between them count as one object until a key comes round
 *   again;
 * - assignments (`givenName = 'Test'`, `givenName=Test&sn=Student`), HTML table cells or
 *   other separate elements, and CSV.
 */
import type { Person } from './people.ts'

type Kind = 'given' | 'sn'

/**
 * Keys that read as name keys: one ending in a name word, spaces, dots, `_` and `-` apart.
 * Without this, `{"title":"Test","role":"Student"}` is a leak.
 */
const GIVEN = /(?:given|first|fore)(?:names?)?$|^fname$/
const SURNAME = /(?:sur|last|family)(?:names?)?$|^lname$/
/** `sn` is too short to end a key with: `isn` and `lessn` are words. */
const SN = [/^sn$/i, /[a-z]Sn$/, /[\s._-]sn$/i]
/** The raw SAML attributes. */
const OID: Record<string, Kind> = {
  'urn:oid:2.5.4.42': 'given',
  'urn:oid:2.5.4.4': 'sn',
}

function kindOf(key: string): Kind | null {
  const oid = OID[key]
  if (oid) return oid
  if (SN.some((shape) => shape.test(key))) return 'sn'
  const plain = key.toLowerCase().replace(/[\s._-]/g, '')
  if (GIVEN.test(plain)) return 'given'
  return SURNAME.test(plain) ? 'sn' : null
}

/** A key, quoted or not, and its colon. */
const FIELD =
  /(?:"([^"\n]{1,64})"|'([^'\n]{1,64})'|(?<![\w$])([A-Za-z_$][\w$-]{0,63}))\s*:/g
/** Where a field starts: a value that is not this person's is believed only there. */
const PLACE = /(?:^|[{[,;>\n])\s*$/

interface Found {
  key: string
  from: number
  /** Where the walk carries on from. */
  to: number
  /** Absent: a name field holding something else. It still marks its record. */
  holds?: { kind: Kind; written: string }
}

/** Every name field, in order, and which of them hold the person's given name or surname. */
function fieldsIn(text: string, person: Person): Found[] {
  const words = `${person.givenName}|${person.sn}`
  // Quoted, or bare and ended as a value is: `sn: Student Two` is not "Student".
  const value = new RegExp(
    `\\s*(\\[\\s*)?(?:(["'\`])\\s*(${words})\\s*\\2|(${words})(?=[ \\t]*(?:[,;&)}\\]\\r\\n]|$)))`,
    'y',
  )
  const found: Found[] = []
  for (const match of text.matchAll(FIELD)) {
    const name = (match[1] ?? match[2] ?? match[3]) as string
    const kind = kindOf(name)
    if (!kind) continue
    const key = name.toLowerCase().replace(/[\s._-]/g, '')
    const from = match.index
    value.lastIndex = from + match[0].length
    const held = value.exec(text)
    const word = held?.[3] ?? held?.[4]
    let to = value.lastIndex
    let ours = word === (kind === 'given' ? person.givenName : person.sn)
    // In an array, only as its one element.
    if (ours && held?.[1] !== undefined) {
      const close = /\s*\]/y
      close.lastIndex = to
      ours = close.test(text)
      to = close.lastIndex
    }
    if (ours)
      found.push({ key, from, to, holds: { kind, written: `${name}: "${word}"` } })
    // Prose in a string ("first: be kind") is no field, and the walk must not start in it.
    else if (PLACE.test(text.slice(Math.max(0, from - 64), from)))
      found.push({ key, from, to: from })
  }
  return found
}

/** A bracket, or the start of what may hide brackets: a string or a comment. */
const NEXT = /\\[\s\S]|[{}[\]"'`]|\/[/*]/g
const STRING: Record<string, RegExp> = {
  '"': /"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"/y,
  "'": /'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'/y,
  '`': /`[^`\\]*(?:\\[\s\S][^`\\]*)*`/y,
}

/**
 * Where the next `*\/` at or after `from` starts, or -1. A walk only goes forward, so the
 * text is searched once however many comments are opened and never closed.
 */
function closers(text: string): (from: number) => number {
  let next: number | null = null
  return (from) => {
    if (next === null || (next >= 0 && next < from)) next = text.indexOf('*/', from)
    return next
  }
}

/** Calls `open` and `close` for each bracket of `text` from `from` to `to`. */
function brackets(
  text: string,
  closer: (from: number) => number,
  from: number,
  to: number,
  open: () => void,
  close: () => void,
): void {
  const between = text.slice(from, to)
  let at = 0
  for (;;) {
    NEXT.lastIndex = at
    const found = NEXT.exec(between)
    if (!found) return
    const [token] = found
    at = found.index + token.length
    // An escaped character outside a string opens and closes nothing.
    if (token.startsWith('\\')) continue
    const string = STRING[token]
    if (string) {
      string.lastIndex = found.index
      // A quote that never closes on its line is an apostrophe, and nothing more.
      if (string.test(between)) at = string.lastIndex
    } else if (token.startsWith('/')) {
      // Only where a comment can start: `https://`, `href=//x` and `image/*` are not one.
      const before = between.slice(Math.max(0, found.index - 1), found.index)
      if (!/^[\s,;{}()[\]]?$/.test(before)) continue
      if (token === '//') {
        const end = between.indexOf('\n', at)
        at = end < 0 ? between.length : end
      } else {
        const end = closer(from + at)
        if (end >= 0 && end + 2 <= to) at = end + 2 - from
      }
    } else if (token === '{' || token === '[') open()
    else close()
  }
}

/**
 * The two fields of one object that name `person`, written out, or null. One walk: each
 * level remembers what it holds, a level closed is forgotten, and closing below where the
 * walk began starts a level that holds nothing. A key that comes round again starts a new
 * record: two people in lines of text have no bracket between them.
 */
function inOneObject(text: string, person: Person): string | null {
  // Both words are in any reading that holds both fields: most bodies stop here.
  if (!text.includes(person.givenName) || !text.includes(person.sn)) return null
  interface Level {
    keys: Set<string>
    given?: string
    sn?: string
  }
  const empty = (): Level => ({ keys: new Set() })
  let levels = [empty()]
  const closer = closers(text)
  let walked: number | null = null
  for (const field of fieldsIn(text, person)) {
    if (walked !== null)
      brackets(
        text,
        closer,
        walked,
        field.from,
        () => levels.push(empty()),
        () => {
          levels.pop()
          if (levels.length === 0) levels = [empty()]
        },
      )
    walked = field.to
    let level = levels.at(-1) as Level
    if (level.keys.has(field.key)) levels[levels.length - 1] = level = empty()
    level.keys.add(field.key)
    if (field.holds) level[field.holds.kind] = field.holds.written
    if (level.given && level.sn) return `${level.given}, ${level.sn}`
  }
  return null
}

/** The same, in any of the ways a body reads. */
export function naming(readings: string[], person: Person): string | null {
  for (const text of readings) {
    const found = inOneObject(text, person)
    if (found) return found
  }
  return null
}
