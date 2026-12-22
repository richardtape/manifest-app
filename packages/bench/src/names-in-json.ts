/**
 * A name sent in two fields. An app is given `givenName` and `sn` apart, so what it serves
 * can tell who someone is and never hold the two words together: in JSON, in a script, in
 * an attribute, in a socket frame. So nothing is parsed. A name key holding this person's
 * word is found wherever it is written, and the brackets between two of them say whether
 * one object holds both.
 */
import type { Person } from './people.ts'

/**
 * Keys that read as name keys, taken in lower case without `_` and `-`. Without this,
 * `{"title":"Test","role":"Student"}` is a leak.
 */
const GIVEN = /^(?:given|first|fore|fname|urn:oid:2\.5\.4\.42)$|(?:given|first|fore)name$/
const SURNAME =
  /^(?:sn|sur|last|family|lname|urn:oid:2\.5\.4\.4)$|(?:sur|last|family)name$/

/** How far before a value its key is looked for. */
const BEFORE = 128
/** A key, quoted or not, and what stands between it and its value. */
const KEY =
  /(?:"([^"\n]{1,64})"|'([^'\n]{1,64})'|(?<![\w$])([A-Za-z_$][\w$-]{0,63}))\s*:\s*(\[\s*)?$/

interface Pair {
  kind: 'given' | 'sn'
  written: string
  from: number
  to: number
}

/** Every place a name key holds the person's given name or surname, in order. */
function pairsIn(text: string, person: Person): Pair[] {
  const words = `${person.givenName}|${person.sn}`
  // Quoted, or bare and ended as a value is: `sn: Student Two` is not "Student".
  const value = new RegExp(
    `(["'\`])\\s*(${words})\\s*\\1|(?<![\\p{L}\\p{N}_"'\`])(${words})(?=[ \\t]*(?:[,;&)}\\]\\r\\n]|$))`,
    'gu',
  )
  const pairs: Pair[] = []
  for (const match of text.matchAll(value)) {
    const start = Math.max(0, match.index - BEFORE)
    const key = KEY.exec(text.slice(start, match.index))
    if (!key) continue
    const name = (key[1] ?? key[2] ?? key[3]) as string
    const plain = name.toLowerCase().replace(/[_-]/g, '')
    const word = (match[2] ?? match[3]) as string
    const kind =
      word === person.givenName && GIVEN.test(plain)
        ? 'given'
        : word === person.sn && SURNAME.test(plain)
          ? 'sn'
          : null
    if (!kind) continue
    let to = match.index + match[0].length
    // In an array, only as its one element.
    if (key[4] !== undefined) {
      const close = /\s*\]/y
      close.lastIndex = to
      if (!close.test(text)) continue
      to = close.lastIndex
    }
    pairs.push({ kind, written: `${name}: "${word}"`, from: start + key.index, to })
  }
  return pairs
}

/** A bracket, or the start of what may hide brackets: a string or a comment. */
const NEXT = /\\[\s\S]|[{}[\]"'`]|\/[/*]/g
const STRING: Record<string, RegExp> = {
  '"': /"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"/y,
  "'": /'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'/y,
  '`': /`[^`\\]*(?:\\[\s\S][^`\\]*)*`/y,
}

/** Calls `open` and `close` for each bracket of `text` from `from` to `to`. */
function brackets(
  text: string,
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
      const end = between.indexOf(token === '//' ? '\n' : '*/', at)
      if (end >= 0) at = end + (token === '//' ? 0 : 2)
      else if (token === '//') at = between.length
    } else if (token === '{' || token === '[') open()
    else close()
  }
}

/**
 * The two fields of one object that name `person`, written out, or null. One walk: each
 * level remembers what it holds, a level closed is forgotten, and closing below where the
 * walk began starts a level that holds nothing.
 */
function inOneObject(text: string, person: Person): string | null {
  type Level = Partial<Record<Pair['kind'], string>>
  let levels: Level[] = [{}]
  let walked: number | null = null
  for (const pair of pairsIn(text, person)) {
    if (walked !== null)
      brackets(
        text,
        walked,
        pair.from,
        () => levels.push({}),
        () => {
          levels.pop()
          if (levels.length === 0) levels = [{}]
        },
      )
    walked = pair.to
    const level = levels.at(-1) as Level
    level[pair.kind] = pair.written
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
