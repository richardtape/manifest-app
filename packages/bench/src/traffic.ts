/**
 * Everything each person's browser was served, and whether a given text ever reached them.
 * Safety checks rest on it both ways: a missed match passes an app that leaks, a false one
 * fails a good app.
 */
import { naming } from './names-in-json.ts'
import { PEOPLE } from './people.ts'
import type { Hit, Received, Who } from './types.ts'

const NAMES = Object.values(PEOPLE).map((person) => person.name)
/** A person's identifiers, which an app may re-case and still have told. */
const IDENTIFIERS = new Set(
  Object.values(PEOPLE).flatMap((person) => [person.email, person.puid]),
)

/** How many layers of escaping are undone: JSON in JSON in an attribute is three. */
const DEPTH = 5
/** How much text either side of a match is decoded to see what it stands beside. */
const BESIDE = 256
const EXCERPT = 160

const ESCAPE =
  /\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|\\([nrtbf"'`\\/])|&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos|nbsp));|((?:%[0-9a-fA-F]{2})+)/g

const BACKSLASHED: Record<string, string> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: ' ',
  f: '\f',
}
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
}

const utf8 = new TextDecoder()

/** One layer of JSON and script escapes, HTML entities and percent-encoding undone. */
function decode(text: string): string {
  return text.replace(
    ESCAPE,
    (whole, u, x, slashed, decimal, hex, named, percent): string => {
      if (u ?? x) return String.fromCharCode(parseInt(u ?? x, 16))
      if (slashed) return BACKSLASHED[slashed] ?? slashed
      if (named) return NAMED[named] ?? whole
      if (percent) {
        const bytes = (percent as string).slice(1).split('%')
        return utf8.decode(Uint8Array.from(bytes, (byte) => parseInt(byte, 16)))
      }
      const point = decimal ? Number(decimal) : parseInt(hex, 16)
      return point <= 0x10ffff ? String.fromCodePoint(point) : whole
    },
  )
}

/** The text and each layer under it: decoding can destroy a match as well as reveal one. */
function layers(text: string): string[] {
  const out = [text]
  let last = text
  for (let depth = 0; depth < DEPTH; depth++) {
    const next = decode(last)
    if (next === last) break
    out.push(next)
    last = next
  }
  return out
}

/**
 * A `+` between two characters, as a query string or a form writes a space. One inside an
 * address that still has its `@` is the address's own: a form would have written `%40`.
 */
const PLUS = /(?<=\S)\+(?![\p{L}\p{N}._+-]{0,64}@)(?=\S)/gu

const fold = (text: string) => text.replace(/\s+/g, ' ')

/** Every way the text reads: each layer, and each layer again with `+` read as a space. */
function readings(text: string): string[] {
  const direct = layers(text)
  // Beside the layers and never instead of them: "C++" and "2+2" are still there.
  const spaced = direct.flatMap((layer) => {
    const read = layer.replace(PLUS, ' ')
    return read === layer ? [] : layers(read)
  })
  return [...new Set([...direct, ...spaced])]
}

/** The readings as they are searched for words. */
const folded = (read: string[]) => [...new Set(read.map(fold))]
const views = (text: string) => folded(readings(text))

const plain = (text: string) => fold(layers(text).at(-1) as string)

const WORD_FIRST = /^[\p{L}\p{N}]/u
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// A letter or digit, alone or with the `.` or `+` that joins it to the address. A `-` or `_`
// there is a key or a file name's, and the address inside it was received.
const ADDRESS_BEFORE = /[\p{L}\p{N}][.+]?$/u

/** Is the match at `at` the needle itself, and not a part of something longer? */
function stands(view: string, at: number, needle: string): boolean {
  // Decoded here too: in an outer layer what follows may still be written `\u0030`.
  const before = plain(view.slice(Math.max(0, at - BESIDE), at))
  const after = plain(view.slice(at + needle.length, at + needle.length + BESIDE))
  if (WORD_FIRST.test(after)) return false
  if (EMAIL.test(needle) && ADDRESS_BEFORE.test(before)) return false
  if (!NAMES.includes(needle)) return true
  // "Test%20Student+Two": no name has a `+`, so beside a name it is a space.
  const left = before.replaceAll('+', ' ')
  const right = after.replaceAll('+', ' ')
  return !NAMES.some((longer) => {
    const from = longer.indexOf(needle)
    if (longer === needle || from < 0) return false
    const rest = longer.slice(from + needle.length)
    return (
      left.endsWith(longer.slice(0, from)) &&
      right.startsWith(rest) &&
      !WORD_FIRST.test(right.slice(rest.length))
    )
  })
}

function sought(needle: string): string {
  const folded = fold(needle).trim()
  // An empty needle is a mistake in a check: either answer would be a lie.
  if (folded === '') throw new Error('nothing to look for')
  return folded
}

/** ASCII only, so that every position stays where it was. */
const lower = (text: string) => text.replace(/[A-Z]+/g, (run) => run.toLowerCase())

function find(seen: string[], needle: string): { view: string; at: number } | null {
  const anyCase = IDENTIFIERS.has(lower(needle))
  const wanted = anyCase ? lower(needle) : needle
  for (const view of seen) {
    const read = anyCase ? lower(view) : view
    for (let at = read.indexOf(wanted); at >= 0; at = read.indexOf(wanted, at + 1))
      if (stands(view, at, needle)) return { view, at }
  }
  return null
}

/** The person `needle` is the name of, who can also be told in two fields. */
const personNamed = (needle: string) =>
  Object.values(PEOPLE).find((person) => person.name === needle)

/**
 * Did `needle` reach whoever was served `body`? Looked for in the body and in each decoded
 * layer of it. A needle that itself holds escapes (`&amp;`, `%20`, `\n`) is found where it
 * is written as it is; one decoding layer can both reveal it and destroy it, so written
 * another way it may not be.
 */
export function contains(body: string, needle: string): boolean {
  const wanted = sought(needle)
  const read = readings(body)
  if (find(folded(read), wanted)) return true
  const person = personNamed(wanted)
  return person !== undefined && naming(read, person) !== null
}

function excerpt(view: string, at: number, length: number): string {
  const lead = Math.max(0, Math.floor((EXCERPT - length) / 2))
  const start = Math.max(0, at - lead)
  return view.slice(start, start + EXCERPT)
}

/** The lines of `headers` with no session value among them. */
function withoutCookies(headers: string): string {
  let cookie = false
  return headers
    .split(/\r?\n/)
    .filter((line) => {
      // A line with no name carries on the header before it: CDP joins repeats so.
      const name = /^([A-Za-z0-9_-]+):/.exec(line)?.[1]
      if (name !== undefined) cookie = /^set-cookie2?$/i.test(name)
      return !cookie
    })
    .join('\n')
}

interface Moment {
  at: number
  /** The order things happened to this object, for what shares a millisecond. */
  order: number
}

interface Item extends Moment {
  received: Received
  /** Decoded once, however many needles are looked for. */
  seen?: { read: string[]; body: string[]; headers: string[] }
}

type When = { before?: string; after?: string }

export class Traffic {
  #items: Item[] = []
  #marks = new Map<string, Moment>()
  #order = 0

  /**
   * Puts a response on record. One whose body is still on its way is added with none, unread,
   * and completed by what this answers: the same record, at the time it came.
   */
  add(received: Received): (body: string) => void {
    const item: Item = {
      at: received.at,
      order: this.#order++,
      received: { ...received, headers: withoutCookies(received.headers) },
    }
    this.#items.push(item)
    return (body) => {
      item.received = { ...item.received, body }
      delete item.seen
    }
  }

  mark(name: string, at: number = Date.now()): void {
    this.#marks.set(name, { at, order: this.#order++ })
  }

  hits(who: Who, needle: string, when?: When): Hit[] {
    const wanted = sought(needle)
    const person = personNamed(wanted)
    return this.#of(who, when).flatMap((item) => {
      const { body, headers, url, at } = item.received
      if (!item.seen) {
        const read = body === null ? [] : readings(body)
        item.seen = { read, body: folded(read), headers: views(headers) }
      }
      const found = find(item.seen.body, wanted) ?? find(item.seen.headers, wanted)
      if (found)
        return [{ who, url, at, excerpt: excerpt(found.view, found.at, wanted.length) }]
      if (!person) return []
      const pair = naming(item.seen.read, person)
      return pair === null ? [] : [{ who, url, at, excerpt: pair.slice(0, EXCERPT) }]
    })
  }

  list(who: Who): Received[] {
    return this.#of(who).map((item) => item.received)
  }

  /** What came and could not be read: an `assert` that finds nothing while this is not empty is `unclear`, never a pass. */
  unread(who: Who, when?: When): Received[] {
    return this.#of(who, when)
      .map((item) => item.received)
      .filter((received) => received.body === null)
  }

  /** `who`'s items in the window, in the order of time. */
  #of(who: Who, when: When = {}): Item[] {
    const after = when.after === undefined ? null : this.#moment(when.after)
    const before = when.before === undefined ? null : this.#moment(when.before)
    const precedes = (a: Moment, b: Moment) =>
      a.at < b.at || (a.at === b.at && a.order < b.order)
    return this.#items
      .filter(
        (item) =>
          item.received.who === who &&
          (after === null || !precedes(item, after)) &&
          (before === null || precedes(item, before)),
      )
      .sort((a, b) => a.at - b.at || a.order - b.order)
  }

  #moment(name: string): Moment {
    const moment = this.#marks.get(name)
    if (!moment) throw new Error(`no mark "${name}"`)
    return moment
  }
}
