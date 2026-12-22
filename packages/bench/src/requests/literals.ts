/**
 * The data written into what a browser is served: a JSON body, and in a page its scripts'
 * object literals (with or without quoted keys), JSON kept in a string or an attribute, and
 * the attributes themselves. Nothing is run. What could not be read is handed back as
 * `rest`, so that a rule can say so and never take it for nothing found.
 *
 * Known limits: values passed by place (`add('x', true)`), a template with `${}` in it, and
 * data that points into itself by number are not followed.
 */
export type Value =
  string | number | boolean | null | undefined | Value[] | { [key: string]: Value }

export interface Read {
  /** Each piece of data, and the name it was given where it stands, if any. */
  found: { key: string | null; value: Value }[]
  /** Code and comments that are no data we could read. */
  rest: string[]
}

export const isObject = (value: Value): value is { [key: string]: Value } =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const DEEPEST = 200
/** JSON in a string in a script in an attribute. */
const LAYERS = 5

class NotData extends Error {}

const SPACE = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y
const NUMBER = /[-+]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(?![\w$])/y
const WORD = /[A-Za-z_$][\w$]*/y
const CONSTANT = /(?:(true|!0)|(false|!1)|(null)|(undefined|void 0|NaN))(?![\w$.(])/y
const DATE = /new\s+Date\s*\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|(\d+))\s*\)/y
const ESCAPED: Record<string, string> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: '\b',
  f: '\f',
  v: '\v',
  '0': '\0',
  '\n': '',
}

/** The string that starts at `at`, or null: an apostrophe, or a template with code in it. */
function stringAt(text: string, at: number): { value: string; end: number } | null {
  const quote = text[at]!
  let value = ''
  let from = at + 1
  for (let i = from; i < text.length; i++) {
    const one = text[i]!
    if (one === quote) return { value: value + text.slice(from, i), end: i + 1 }
    if (one === '\n' && quote !== '`') return null
    if (one === '$' && quote === '`' && text[i + 1] === '{') return null
    if (one !== '\\') continue
    value += text.slice(from, i)
    const coded = /^(?:u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2}))/.exec(
      text.slice(i + 1, i + 10),
    )
    if (coded) {
      const point = parseInt((coded[1] ?? coded[2] ?? coded[3])!, 16)
      value += point <= 0x10ffff ? String.fromCodePoint(point) : ''
      i += coded[0].length
    } else {
      const next = text[i + 1] ?? ''
      value += ESCAPED[next] ?? next
      i++
    }
    from = i + 1
  }
  return null
}

/** The object or array that starts at `at`, or null when it is code. */
function literalAt(text: string, at: number): { value: Value; end: number } | null {
  let i = at
  const take = (shape: RegExp) => {
    shape.lastIndex = i
    const match = shape.exec(text)
    if (match) i = shape.lastIndex
    return match
  }
  const string = (): string => {
    const found = stringAt(text, i)
    if (!found) throw new NotData()
    i = found.end
    return found.value
  }
  /** The members up to `close`, a comma after the last one allowed. */
  const members = (close: string, member: () => void) => {
    i++
    for (;;) {
      take(SPACE)
      if (text[i] === close) return void i++
      member()
      take(SPACE)
      if (text[i] === ',') i++
      else if (text[i] !== close) throw new NotData()
    }
  }
  const value = (depth: number): Value => {
    if (depth > DEEPEST) throw new NotData()
    take(SPACE)
    const next = text[i]
    if (next === undefined) throw new NotData()
    if (next === '[') {
      const list: Value[] = []
      members(']', () => list.push(value(depth + 1)))
      return list
    }
    if (next === '{') {
      const entries: [string, Value][] = []
      members('}', () => {
        const key = /["']/.test(text[i]!) ? string() : (take(NUMBER) ?? take(WORD))?.[0]
        take(SPACE)
        if (key === undefined || text[i] !== ':') throw new NotData()
        i++
        entries.push([key, value(depth + 1)])
      })
      return Object.fromEntries(entries)
    }
    if (/["'`]/.test(next)) return string()
    const constant = take(CONSTANT)
    if (constant)
      return constant[1] ? true : constant[2] ? false : constant[3] ? null : undefined
    const number = take(NUMBER)
    if (number) return Number(number[0])
    const date = take(DATE)
    if (date) return date[1] ?? date[2] ?? Number(date[3])
    throw new NotData()
  }
  try {
    return { value: value(0), end: i }
  } catch (error) {
    if (error instanceof NotData) return null
    throw error
  }
}

const nothing = (): Read => ({ found: [], rest: [] })
function join(into: Read, more: Read): void {
  into.found.push(...more.found)
  into.rest.push(...more.rest)
}

const TAG = /<[a-z][^\s/>]*(?:\s|\/|>)/i

/** What the strings of a value hold, when they hold data or a page themselves. */
function within(value: Value, layer: number): Read {
  const read = nothing()
  const walk = (one: Value) => {
    if (typeof one === 'string') {
      if (layer < LAYERS && (/[[{]/.test(one) || TAG.test(one)))
        join(read, TAG.test(one) ? page(one, layer + 1) : script(one, layer + 1))
      // Too deep to look into is not looked into.
      else if (/[[{]/.test(one)) read.rest.push(one)
    } else if (Array.isArray(one)) one.forEach(walk)
    else if (isObject(one)) Object.values(one).forEach(walk)
  }
  walk(value)
  return read
}

/** `name = ` or `name: ` before a value. */
const NAMED = /([\w$]+)["']?\s*[=:]\s*$/

function script(text: string, layer = 0): Read {
  const read = nothing()
  let rest = ''
  let from = 0
  for (let i = 0; i < text.length;) {
    const one = text[i]!
    if (/["'`]/.test(one)) {
      const string = stringAt(text, i)
      if (!string) {
        i++
        continue
      }
      // `JSON.parse('…')` and its like: the data is in the string.
      if (/[[{]/.test(string.value) && layer < LAYERS) {
        const inside = within(string.value, layer)
        if (inside.found.length) {
          join(read, inside)
          rest += `${text.slice(from, i)}""`
          from = string.end
        }
      }
      i = string.end
      continue
    }
    const literal = one === '{' || one === '[' ? literalAt(text, i) : null
    // Another argument beside it (`ask(options, 2)`) may be what tells: so it stays unread.
    if (
      literal &&
      !/^\s*,\s*(?:\d|true|false|!|["'`])/.test(text.slice(literal.end, literal.end + 40))
    ) {
      const { value, end } = literal
      const key = NAMED.exec(text.slice(Math.max(0, i - 80), i))?.[1] ?? null
      read.found.push({ key, value })
      join(read, within(value, layer))
      rest += `${text.slice(from, i)}0`
      from = i = end
    } else if (/^\/[/*]/.test(text.slice(i, i + 2))) {
      SPACE.lastIndex = i
      SPACE.exec(text)
      i = Math.max(i + 1, SPACE.lastIndex)
    } else i++
  }
  rest += text.slice(from)
  if (rest.trim()) read.rest.push(rest)
  return read
}

const ENTITY = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}
export const unescaped = (text: string) =>
  text.replace(ENTITY, (_, decimal, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()]!
    const point = decimal ? Number(decimal) : parseInt(hex, 16)
    return point <= 0x10ffff ? String.fromCodePoint(point) : ''
  })

const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g
const COMMENT = /<!--([\s\S]*?)-->/g
const SCRIPT = /<script\b((?:"[^"]*"|'[^']*'|[^"'>])*)>([\s\S]*?)(?:<\/script\s*>|$)/gi

/** A page without its scripts and comments, and those alone. */
export const markupOf = (html: string) => html.replace(COMMENT, '').replace(SCRIPT, '')
export const scriptsOf = (html: string) =>
  [...html.matchAll(COMMENT), ...html.matchAll(SCRIPT)].map(([whole]) => whole).join('\n')

export interface Element {
  tag: string
  attributes: Record<string, string | true>
  /** Where it begins and ends in the page's markup. */
  at: number
  end: number
  /** What is written after it, up to the end of the page. */
  after: string
  /** What is in it, tags and all; empty for one that holds nothing, as a field. */
  content: string
  /** The element it is in. */
  parent: Element | null
}

const TAGS = /<(\/?)([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi
const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/
/** Closed by the next of its kind, when its end is left out. */
const UNCLOSED = /^(?:li|option|p|tr|td|th|dt|dd)$/

/** The elements of a page outside its scripts and comments, in order. */
export function elementsOf(html: string): Element[] {
  const plain = markupOf(html)
  const all: Element[] = []
  const open: { tag: string; from: number; element: Element }[] = []
  const closeTo = (depth: number, end: number) => {
    for (const one of open.splice(depth)) {
      one.element.content = plain.slice(one.from, end)
      one.element.end = end
    }
  }
  for (const match of plain.matchAll(TAGS)) {
    const [whole, slash, name, written] = match as unknown as [
      string,
      string,
      string,
      string,
    ]
    const tag = name.toLowerCase()
    if (slash) {
      const depth = open.findLastIndex((one) => one.tag === tag)
      if (depth >= 0) closeTo(depth, match.index)
      continue
    }
    if (UNCLOSED.test(tag) && open.at(-1)?.tag === tag)
      closeTo(open.length - 1, match.index)
    const from = match.index + whole.length
    const element: Element = {
      tag,
      attributes: Object.fromEntries(
        [...written.matchAll(ATTRIBUTE)].map((one) => {
          const value = one[2] ?? one[3] ?? one[4]
          return [one[1]!.toLowerCase(), value === undefined ? true : unescaped(value)]
        }),
      ),
      at: match.index,
      end: from,
      after: plain.slice(from),
      content: '',
      parent: open.at(-1)?.element ?? null,
    }
    all.push(element)
    if (!VOID.test(tag)) open.push({ tag, from, element })
  }
  closeTo(0, plain.length)
  return all
}

const INLINE =
  /<\/?(?:a|abbr|b|bdi|cite|code|em|i|mark|q|s|small|span|strong|sub|sup|u)\b(?:"[^"]*"|'[^']*'|[^"'>])*>/gi
/** The words of a page, shown or hidden, a line for each block. */
export function wordsOf(html: string): string {
  const plain = html
    .replace(COMMENT, '')
    .replace(SCRIPT, '')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '')
    .replace(/\s+/g, ' ')
  return unescaped(plain.replace(INLINE, '').replace(TAGS, '\n'))
}

function page(html: string, layer = 0): Read {
  const read = nothing()
  // Scripts first: `<!--` inside one opens no comment.
  const rest = html.replace(SCRIPT, (_, _attributes, code: string) => {
    join(read, script(code, layer))
    return ''
  })
  for (const comment of rest.matchAll(COMMENT)) join(read, script(comment[1]!, layer))
  for (const { attributes } of elementsOf(rest)) {
    read.found.push({ key: null, value: attributes })
    const { name, value, type } = attributes
    if (type === 'hidden' && typeof name === 'string')
      read.found.push({ key: name, value: value ?? '' })
    for (const [name, value] of Object.entries(attributes))
      if (typeof value === 'string' && (/^on|^[@:]|^x-/.test(name) || /[[{]/.test(value)))
        join(read, script(value, layer + 1))
  }
  return read
}

export const isHtml = (body: string, type: string) =>
  /html|svg/i.test(type) || /^\s*<(?:!|[a-z])/i.test(body)

/** All the data in a body, whatever it was sent as. */
export function dataIn(body: string, type: string): Read {
  try {
    const value = JSON.parse(body) as Value
    const read: Read = { found: [{ key: null, value }], rest: [] }
    join(read, within(value, 0))
    return read
  } catch {
    return isHtml(body, type) ? page(body) : script(body)
  }
}

/** Every object in the data, at any depth, with the key it stands under. */
export function objectsIn(
  read: Read,
): { key: string | null; object: { [key: string]: Value } }[] {
  const all: { key: string | null; object: { [key: string]: Value } }[] = []
  const walk = (key: string | null, value: Value) => {
    if (Array.isArray(value)) for (const one of value) walk(key, one)
    else if (isObject(value)) {
      all.push({ key, object: value })
      for (const [name, one] of Object.entries(value)) walk(name, one)
    }
  }
  for (const { key, value } of read.found) walk(key, value)
  return all
}
