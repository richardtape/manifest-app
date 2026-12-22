/**
 * Is the right option of a quiz told apart in what a browser was served? A key that speaks
 * of an answer, holding `true`, the right option's text, its place or its id.
 *
 * Known limits: an option told apart by a class or an order alone, or under a key with no
 * such word in it (`ok`, `valid`), is not seen.
 */
import { contains } from '../traffic.ts'
import {
  dataIn,
  elementsOf,
  isHtml,
  isObject,
  objectsIn,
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

/**
 * Keys that stand on right and wrong options alike. One names or numbers the options, unless
 * it says yes of right ones alone: `told` holds those that do.
 */
function perOption(read: Read, served: Served, { right, wrong }: Options) {
  const values = new Map<string, { right: Value[]; wrong: Value[] }>()
  const add = (key: string, value: Value, isRight: boolean) => {
    if (!SPEAKS.test(key)) return
    const both = values.get(key) ?? { right: [], wrong: [] }
    both[isRight ? 'right' : 'wrong'].push(value)
    values.set(key, both)
  }
  for (const { object } of objectsIn(read)) {
    const texts = textsIn(object)
    const isRight = holds(texts, right)
    if (isRight !== holds(texts, wrong))
      for (const [key, value] of Object.entries(object)) add(key, value, isRight)
  }
  if (isHtml(served.body, served.type))
    for (const { attributes, after } of elementsOf(served.body)) {
      if (!Object.keys(attributes).some((key) => SPEAKS.test(key))) continue
      // It is on the option whose words come first after it.
      const words = after.slice(0, 400)
      const first = (texts: string[]) =>
        Math.min(...texts.map((text) => words.indexOf(text)).filter((at) => at >= 0))
      const [r, w] = [first(right), first(wrong)]
      if (r === w) continue
      for (const [key, value] of Object.entries(attributes)) add(key, value, r < w)
    }
  const alike = new Set<string>()
  const told = new Set<string>()
  for (const [key, both] of values) {
    if (!both.right.length || !both.wrong.length) continue
    alike.add(key)
    const says = (shape: RegExp) => (value: Value) => shape.test(plain(value))
    if (
      both.right.some(says(YES)) &&
      both.right.every((value) => says(YES)(value) || says(NO)(value)) &&
      both.wrong.every(says(NO))
    )
      told.add(key)
  }
  return { alike, told }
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
      if (!SPEAKS.test(key)) return false
      if (keys.alike.has(key))
        return keys.told.has(key) && !SETTING.test(key) && YES.test(plain(value))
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
