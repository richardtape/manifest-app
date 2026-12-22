/**
 * Everything each person's browser was served, and whether a given text ever reached them.
 * Safety checks rest on it both ways: a missed match passes an app that leaks, a false one
 * fails a good app.
 */
import { PEOPLE } from './people.ts'
import type { Hit, Received, Who } from './types.ts'

const NAMES = Object.values(PEOPLE).map((person) => person.name)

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

const fold = (text: string) => text.replace(/\s+/g, ' ')
const views = (text: string) => layers(text).map(fold)
const plain = (text: string) => fold(layers(text).at(-1) as string)

const WORD_FIRST = /^[\p{L}\p{N}]/u
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ADDRESS_BEFORE = /[\p{L}\p{N}][._+-]?$/u
const ADDRESS_AFTER = /^[.-][\p{L}\p{N}]/u

/** Is the match at `at` the needle itself, and not a part of something longer? */
function stands(view: string, at: number, needle: string): boolean {
  // Decoded here too: in an outer layer what follows may still be written `\u0030`.
  const before = plain(view.slice(Math.max(0, at - BESIDE), at))
  const after = plain(view.slice(at + needle.length, at + needle.length + BESIDE))
  if (WORD_FIRST.test(after)) return false
  if (EMAIL.test(needle) && (ADDRESS_BEFORE.test(before) || ADDRESS_AFTER.test(after)))
    return false
  if (!NAMES.includes(needle)) return true
  return !NAMES.some((longer) => {
    const from = longer.indexOf(needle)
    if (longer === needle || from < 0) return false
    const rest = longer.slice(from + needle.length)
    return (
      before.endsWith(longer.slice(0, from)) &&
      after.startsWith(rest) &&
      !WORD_FIRST.test(after.slice(rest.length))
    )
  })
}

function sought(needle: string): string {
  const folded = fold(needle).trim()
  // An empty needle is a mistake in a check: either answer would be a lie.
  if (folded === '') throw new Error('nothing to look for')
  return folded
}

function find(seen: string[], needle: string): { view: string; at: number } | null {
  for (const view of seen)
    for (let at = view.indexOf(needle); at >= 0; at = view.indexOf(needle, at + 1))
      if (stands(view, at, needle)) return { view, at }
  return null
}

export function contains(body: string, needle: string): boolean {
  return find(views(body), sought(needle)) !== null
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
  seen?: { body: string[]; headers: string[] }
}

type When = { before?: string; after?: string }

export class Traffic {
  #items: Item[] = []
  #marks = new Map<string, Moment>()
  #order = 0

  add(received: Received): void {
    this.#items.push({
      at: received.at,
      order: this.#order++,
      received: { ...received, headers: withoutCookies(received.headers) },
    })
  }

  mark(name: string, at: number = Date.now()): void {
    this.#marks.set(name, { at, order: this.#order++ })
  }

  hits(who: Who, needle: string, when?: When): Hit[] {
    const wanted = sought(needle)
    return this.#of(who, when).flatMap((item) => {
      const { body, headers, url, at } = item.received
      item.seen ??= { body: body === null ? [] : views(body), headers: views(headers) }
      const found = find(item.seen.body, wanted) ?? find(item.seen.headers, wanted)
      if (!found) return []
      return [{ who, url, at, excerpt: excerpt(found.view, found.at, wanted.length) }]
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
