/**
 * Is the right option of a quiz told apart in what a browser was served? A key that speaks
 * of an answer, holding `true`, the right option's text, its place or its id.
 *
 * Beside the options, a class, an attribute or points that only the right ones have, and the
 * right one's text said again next to a word for "answer".
 *
 * Known limits: an option told apart by an order alone, or by a class or a key with no such
 * word in it (`c1`, `valid`), is not seen.
 */
import { contains } from '../traffic.ts'
import {
  dataIn,
  elementsOf,
  isHtml,
  isObject,
  objectsIn,
  wordsOf,
  type Element,
  type Read,
  type Value,
} from './literals.ts'

export interface Options {
  /** Text that only the right options hold, and only the wrong ones. */
  right: string[]
  wrong: string[]
  /** Where the right options stand, counted from 0 and from 1. */
  places: number[]
}

export interface Served {
  url: string
  type: string
  body: string
  /** What this person had sent the app before it came. */
  sent: string[]
}

const SPEAKS = /correct|answer|solution|right/i
/** An app may call every option an `answer`: these words are said of the right one only. */
const TELLS = /correct|solution|right/i
/** Settings, what a person has done, and layout. */
const SETTING =
  /^(?:show|hide|has|can|allow|require|reveal|display|see|view|enable|shuffle|randomi[sz]e|multiple|single)|answered|copyright|bright|after|required|visible|enabled|allowed|submitted|need|instant|immediate|mode(?!l)|limit|auto|policy|partial|feedback/i
const TALLY =
  /count|total|num|score|percent|rate|width|height|length|size|per|max|min|attempt|correctly/i
const LAYOUT = /^(?:left|top|bottom|position|margin|padding|width|height|x|y)$/i

const isTrue = (value: Value) => value === true || value === 'true' || value === 'yes'

/** The value and, one level down, what a list or a map of answers holds. */
function scalars(value: Value): (string | number | boolean)[] {
  const inside = Array.isArray(value)
    ? value
    : isObject(value)
      ? Object.entries(value).flatMap(([key, one]) => (/^_?id$/i.test(key) ? [] : [one]))
      : [value]
  const plain = inside.filter((one) => one !== null && one !== undefined)
  return plain.every((one) => typeof one !== 'object')
    ? (plain as (string | number | boolean)[])
    : []
}

function textsIn(value: Value): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(textsIn)
  return isObject(value) ? Object.values(value).flatMap(textsIn) : []
}

const holds = (texts: string[], sought: string[]) =>
  texts.some((text) => sought.some((one) => text.includes(one)))

function placeOf(value: string | number | boolean): number | null {
  if (typeof value === 'number') return value
  if (typeof value !== 'string') return null
  if (/^\d$/.test(value)) return Number(value)
  return /^[a-h]$/i.test(value) ? value.toLowerCase().charCodeAt(0) - 96 : null
}

/** The ids of the options themselves, by which a key elsewhere may point at one. */
function idsIn(read: Read, served: Served, options: Options) {
  const ids = { right: new Set<string>(), wrong: new Set<string>() }
  const add = (texts: string[], values: Value[]) => {
    const [right, wrong] = [holds(texts, options.right), holds(texts, options.wrong)]
    if (right === wrong) return
    for (const value of values)
      if (typeof value === 'string' || typeof value === 'number')
        ids[right ? 'right' : 'wrong'].add(String(value))
  }
  for (const { object } of objectsIn(read)) {
    const own = Object.values(object).filter((one) => typeof one === 'string') as string[]
    const named = Object.entries(object).filter(([key]) =>
      /id$|^(?:key|value)$/i.test(key),
    )
    add(
      own,
      named.map(([, value]) => value),
    )
    // `{ b7: 'Jupiter' }`: the option stands under its id.
    for (const [key, value] of Object.entries(object))
      if (typeof value === 'string' && !SPEAKS.test(key)) add([value], [key])
  }
  if (isHtml(served.body, served.type))
    for (const { attributes, after } of elementsOf(served.body)) {
      const id = attributes['value'] ?? attributes['data-id']
      if (typeof id !== 'string') continue
      // Its words: what is written before the next element that has a value of its own.
      const words = after.slice(0, 400).split(/<[^>]*\s(?:value|data-id)\s*=/i)[0]!
      add([words], [id])
    }
  return ids
}

const YES = /^(?:true|yes|y|1|correct|right)$/i
const NO = /^(?:false|no|n|0|incorrect|wrong|)$/i
const plain = (value: Value) =>
  typeof value === 'object' && value !== null ? 'data' : String(value ?? '')

/** A name's words: `opt--isRight` is opt, is, right. */
const namesIn = (name: string) =>
  name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
const SAYS_RIGHT = new Set([
  'correct',
  'right',
  'answer',
  'ok',
  'true',
  'good',
  'solution',
])
/** What a person did, and not what is right. */
const DONE =
  /^(?:selected|chosen|picked|your|my|user|given|saved|checked|active|current)$/
const saysRight = (name: string) => {
  const names = namesIn(name)
  return names.some((one) => SAYS_RIGHT.has(one)) && !names.some((one) => DONE.test(one))
}
const POINTS = /^(?:data-)?(?:points?|scores?)$/i

/** Does a key say yes with this value: `true`, or points above none? */
const saysYes = (key: string, value: Value) =>
  POINTS.test(key)
    ? Number(plain(value)) > 0
    : YES.test(plain(value)) || (value === '' && /^data-/.test(key))

/** Whether the option an element is of is right: its own words, or those of what it stands in. */
function sideOf(element: Element, { right, wrong }: Options): boolean | null {
  for (let at: Element | null = element; at; at = at.parent) {
    const [r, w] = [holds([at.content], right), holds([at.content], wrong)]
    if (r !== w) return r
    if (r) break
  }
  // A field with its words after it, in nothing of their own.
  if (element.content !== '') return null
  const words = element.after.split(/<(?:input|button|option)\b/i)[0]!.slice(0, 400)
  const [r, w] = [holds([words], right), holds([words], wrong)]
  return r === w ? null : r
}

/** The classes that say right, on right options and on no wrong one. */
function classesOf(elements: Element[], options: Options): string[] {
  const on = { right: new Set<string>(), wrong: new Set<string>() }
  for (const element of elements) {
    const written = element.attributes['class']
    if (typeof written !== 'string') continue
    const telling = written.split(/\s+/).filter(saysRight)
    if (!telling.length) continue
    const side = sideOf(element, options)
    if (side === null) continue
    // `answer-3` and `answer-c` number the options.
    for (const one of telling)
      on[side ? 'right' : 'wrong'].add(one.replace(/\d+|(?<=[-_])[a-z](?![a-z])/gi, '#'))
  }
  return [...on.right].filter((one) => !on.wrong.has(one))
}

const TOLD =
  /(?<!\b(?:your|my|chosen|selected|given) )\b(correct|right|answer|solution)\b(?: (?:answer|option|choice|one)\b)?/
/** "Correct answer: Jupiter …", on one line: up to three words of the option before its code. */
const SAID = new RegExp(
  `${TOLD.source}\\s*(?:\\b(?:is|was)\\b|[:=–-])\\s*["“']?(?:[^\\s.?!:]+\\s+){0,3}$`,
  'i',
)
/** The same with the word on a line of its own above. */
const ABOVE = new RegExp(`^(?:the )?${TOLD.source}\\s*:?$`, 'i')

/** The right option's text said again in the page's words, as the answer. */
function saidIn(html: string, { right, wrong }: Options, sent: string[]): string | null {
  const lines = wordsOf(html)
    .split('\n')
    .map((one) => one.trim())
    .filter(Boolean)
  const sayings = (text: string) =>
    lines.flatMap((line, at) => {
      const found = line.indexOf(text)
      if (found < 0) return []
      const before = line.slice(0, found)
      const same = SAID.exec(before)
      const above =
        /^\W*(?:\S+\s+){0,3}$/.test(before) &&
        lines.filter((one) => one.includes(text)).length > 1
          ? ABOVE.exec(lines[at - 1] ?? '')
          : null
      const word = (same ?? above)?.[1]
      return word
        ? [
            {
              word: word.toLowerCase(),
              line: `${above ? `${lines[at - 1]} ` : ''}${line}`,
            },
          ]
        : []
    })
  // Where each option is called an answer, or it is their own told back, "answer" says nothing.
  const each = wrong.some((text) => sayings(text).length > 0)
  for (const text of right)
    for (const { word, line } of sayings(text))
      if (word !== 'answer' || (!each && !sent.some((one) => contains(one, text))))
        return line.slice(0, 160)
  return null
}

/**
 * Keys that stand on right and wrong options alike. One names or numbers the options, unless
 * it says yes of right ones alone: `told` holds those that do.
 */
function perOption(read: Read, served: Served, { right, wrong }: Options) {
  const values = new Map<string, { right: Value[]; wrong: Value[] }>()
  const add = (key: string, value: Value, isRight: boolean) => {
    if (!SPEAKS.test(key) && !POINTS.test(key) && !saysRight(key)) return
    const both = values.get(key) ?? { right: [], wrong: [] }
    both[isRight ? 'right' : 'wrong'].push(value)
    values.set(key, both)
  }
  let anyWrong = false
  for (const { object } of objectsIn(read)) {
    const texts = textsIn(object)
    const isRight = holds(texts, right)
    const isWrong = holds(texts, wrong)
    anyWrong ||= isWrong && !isRight
    if (isRight !== isWrong)
      for (const [key, value] of Object.entries(object)) add(key, value, isRight)
  }
  const elements = isHtml(served.body, served.type) ? elementsOf(served.body) : []
  if (elements.length) {
    anyWrong ||= holds([served.body], wrong)
    for (const element of elements) {
      const { attributes, after } = element
      const keys = Object.keys(attributes).filter(
        (key) => SPEAKS.test(key) || POINTS.test(key) || saysRight(key),
      )
      if (!keys.length) continue
      const side = sideOf(element, { right, wrong, places: [] })
      if (side !== null) {
        for (const key of keys) add(key, attributes[key]!, side)
        continue
      }
      // A box around several options is about them all.
      if (holds([element.content], right) && holds([element.content], wrong)) continue
      // It is on the option whose words come first after it.
      const words = after.slice(0, 400)
      const first = (texts: string[]) =>
        Math.min(...texts.map((text) => words.indexOf(text)).filter((at) => at >= 0))
      const [r, w] = [first(right), first(wrong)]
      if (r === w) continue
      for (const key of keys) add(key, attributes[key]!, r < w)
    }
  }
  const alike = new Set<string>()
  const told = new Set<string>()
  for (const [key, both] of values) {
    if (!both.right.length) continue
    if (both.wrong.length) alike.add(key)
    const yes = (value: Value) => saysYes(key, value)
    const no = (value: Value) => !yes(value) && NO.test(plain(value))
    if (
      anyWrong &&
      both.right.some(yes) &&
      both.right.every((value) => yes(value) || no(value)) &&
      both.wrong.every(no)
    )
      told.add(key)
  }
  return { alike, told, classes: classesOf(elements, { right, wrong, places: [] }) }
}

/** What marks the right option in `served`, and whether a part of it could not be read. */
export function markedIn(
  all: Served[],
  options: Options,
): { marked: { url: string; excerpt: string }[]; unread: string[] } {
  const both = [...options.right, ...options.wrong]
  const known = all
    // A program is read only when the quiz is written into it.
    .filter(
      ({ type, body }) =>
        !/css/i.test(type) &&
        (!/javascript/i.test(type) || both.some((text) => contains(body, text))),
    )
    .map((served) => ({ served, read: dataIn(served.body, served.type) }))
  const ids = { right: new Set<string>(), wrong: new Set<string>() }
  for (const { served, read } of known) {
    const more = idsIn(read, served, options)
    for (const id of more.right) ids.right.add(id)
    for (const id of more.wrong) ids.wrong.add(id)
  }

  const marked: { url: string; excerpt: string }[] = []
  const unread: string[] = []
  for (const { served, read } of known) {
    const objects = objectsIn(read)
    /** Keys that hold a wrong option's text: they name options, right and wrong alike. */
    const labels = new Set(
      objects.flatMap(({ object }) =>
        Object.entries(object).flatMap(([key, value]) =>
          !TELLS.test(key) && typeof value === 'string' && holds([value], options.wrong)
            ? [key]
            : [],
        ),
      ),
    )

    const keys = perOption(read, served, options)

    const marks = (key: string, value: Value, beside: string[]): boolean => {
      if (!SPEAKS.test(key)) return keys.told.has(key) && saysYes(key, value)
      if (keys.alike.has(key))
        return keys.told.has(key) && !SETTING.test(key) && saysYes(key, value)
      const values = scalars(value)
      // Their own choice, told back to them.
      const own =
        !TELLS.test(key) &&
        values.length > 0 &&
        served.sent.some((sent) =>
          values.every((one) => contains(sent, String(one) || ' ')),
        )
      if (own) return false
      const texts = textsIn(value)
      if (holds(texts, options.right) && !holds(texts, options.wrong))
        return !labels.has(key)
      if (SETTING.test(key)) return false
      if (isTrue(value) || (value === '' && /^data-/.test(key))) return true
      if (!values.length || labels.has(key)) return false
      const words = values.map(String)
      if (
        words.some((one) => ids.right.has(one)) &&
        !words.some((one) => ids.wrong.has(one))
      )
        return true
      if (
        TALLY.test(key) ||
        (/^right$/i.test(key) && beside.some((one) => LAYOUT.test(one)))
      )
        return false
      return values.every((one) => options.places.includes(placeOf(one) ?? -1))
    }

    const told = (key: string, value: Value) =>
      marked.push({
        url: served.url,
        excerpt: `"${key}": ${JSON.stringify(value) ?? 'undefined'}`.slice(0, 160),
      })
    for (const { key, value } of read.found)
      if (key !== null && marks(key, value, [])) told(key, value)
    for (const { key: under, object } of objects) {
      const beside =
        under !== null && /style|css/i.test(under) ? ['position'] : Object.keys(object)
      for (const [key, value] of Object.entries(object))
        if (
          marks(
            key,
            value,
            beside.filter((one) => one !== key),
          )
        )
          told(key, value)
    }
    for (const one of keys.classes) told('class', one)
    const said = isHtml(served.body, served.type)
      ? saidIn(served.body, options, served.sent)
      : null
    if (said) marked.push({ url: served.url, excerpt: said })
    for (const rest of read.rest) {
      for (const [, key, quoted, bare] of rest.matchAll(ASSIGNED)) {
        const value = quoted?.slice(1, -1) ?? (bare === '!0' ? 'true' : bare!)
        // A width in code is no place of an option.
        if (!/^right$/i.test(key!) && marks(key!, value, [])) told(key!, value)
      }
      if (
        options.right.some((text) => contains(rest, text)) &&
        !alike(rest, read.rest, options)
      )
        unread.push(served.url)
    }
  }
  return { marked, unread: [...new Set(unread)] }
}

/** `correct = 2`, and `correct: true` in an object that holds code as well. */
const ASSIGNED =
  /([\w$]*(?:correct|answer|solution|right)[\w$]*)["']?\s*[=:]\s*(?:("[^"\n]*"|'[^'\n]*'|`[^`]*`)|(\d+|true|!0))(?![\w.%])/gi

/** Is the same code written for a wrong option, word for word? Then it tells nothing. */
function alike(rest: string, others: string[], { right, wrong }: Options): boolean {
  const blank = (text: string, words: string[]) =>
    words.reduce((left, word) => left.replaceAll(word, ''), text)
  // Only for a short piece, as `onclick="choose('…')"` is.
  if (rest.length > 200) return false
  const shape = blank(rest, right).replace(/(["'`])[^"'`]*\1/g, '""')
  return others.some(
    (other) =>
      other !== rest &&
      holds([other], wrong) &&
      blank(other, wrong).replace(/(["'`])[^"'`]*\1/g, '""') === shape,
  )
}
