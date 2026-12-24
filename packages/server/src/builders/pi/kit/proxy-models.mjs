import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs'

/** What pi's own port may ask: the one model we build with, whatever the app's data. */
export const BUILDING = ['default-chat-large']

/** Least sensitive first: UBC's four levels, and the platform's earlier names for three of them. */
const LEVELS = ['low', 'medium', 'high', 'very-high']
const EARLIER = { public: 'low', internal: 'medium', confidential: 'very-high' }

/**
 * The most sensitive data each of the platform's chat models may be given: its catalogue
 * (`infra/litellm/config.yaml`), which a test holds this to. The platform registers three more, each at a level
 * its administrator sets, which nothing we ask of it tells us: so they stand here. `ubc-luna` and `ubc-terra`,
 * the two sizes of an app's own AI, are at high (Rich, 2026-12-23), and never very-high.
 * `default-chat-large` builds apps, and no new app is given it. It stays here at medium for an app that has it
 * already; one above medium that names it is refused, though the platform might not.
 */
export const APPROVED = {
  'default-chat': 'medium',
  'default-chat-reasoning': 'medium',
  'default-chat-large': 'medium',
  'ubc-luna': 'high',
  'ubc-terra': 'high',
  'default-chat-onprem': 'very-high',
  'default-chat-onprem-reasoning': 'very-high',
}

/** What an app may ask while its level is not known, or cannot be read: it is fit for any data. */
const IN_DOUBT = ['default-chat-onprem']

/** Far more than any manifest.yaml: past it, something is wrong, and we are in doubt. */
const MOST = 64 * 1024

// NO YAML PARSER: two keys are read, in the few ways people and models write them. Around them a value is only
// followed to its end, so that nothing in it is taken for a key; and what we cannot follow is doubt: a key that is
// not plain, one that is there twice, a quote or a bracket that never closes. `null` is doubt throughout;
// `undefined` is a key that is not there. On the platform's own parser, this reads less than it does, and never
// otherwise.

/** One plain or quoted word, as both a level and a model's name are. */
const WORD = `(?:([a-z][a-z0-9-]*)|'([a-z][a-z0-9-]*)'|"([a-z][a-z0-9-]*)")`
const wordOf = (text) => {
  const found = new RegExp(`^${WORD}$`).exec(text)
  return found === null ? null : (found[1] ?? found[2] ?? found[3])
}

/** `[a, 'b']` */
function listIn(text) {
  // A comma may stand after the last.
  const inside = /^\[(.*)\]$/
    .exec(text)?.[1]
    .trim()
    .replace(/([^,\s]) *,$/, '$1')
  if (inside === undefined) return null
  if (inside === '') return []
  const words = inside.split(',').map((one) => wordOf(one.trim()))
  return words.includes(null) ? null : words
}

const BLANK = /^ *(?:#.*)?$/
const indentOf = (line) => /^ */.exec(line)[0].length

/**
 * A value that begins with a quote or a bracket, followed to where it closes: on one line, without the comments
 * in it. Null when it never closes, when anything but a comment stands after it, or when it holds what we do not
 * follow. Quoted text that goes on must stay deeper than its key, as the platform has it too.
 */
function closed(lines, indent) {
  const text = lines.join('\n')
  let kept = ''
  let depth = 0
  // Only at the start of a word is a quote a quote: in `it's` it is a letter.
  let starts = true
  for (let at = 0; at < text.length; at += 1) {
    const one = text[at]
    if (one === '"' || one === "'") {
      if (starts) {
        const quote = one === '"' ? /"(?:[^"\\]|\\[^])*"/y : /'(?:[^']|'')*'/y
        quote.lastIndex = at
        const its = quote.exec(text)?.[0]
        if (its === undefined) return null
        const below = its.split('\n').slice(1)
        if (below.some((line) => line.trim() !== '' && indentOf(line) <= indent))
          return null
        kept += its.replaceAll('\n', ' ')
        at += its.length - 1
        // A colon straight after a quoted key needs no space.
        if (depth > 0 && text[at + 1] === ':') {
          kept += ':'
          at += 1
          continue
        }
        starts = false
      } else kept += one
    } else if (one === '#' && (at === 0 || /\s/.test(text[at - 1]))) {
      const end = text.indexOf('\n', at)
      at = (end === -1 ? text.length : end) - 1
      continue
    } else if (one === '[' || one === '{') {
      if (!starts) return null
      depth += 1
      kept += one
    } else if (one === ']' || one === '}') {
      depth -= 1
      kept += one
      starts = false
    } else if (/\s/.test(one)) {
      kept += ' '
      continue
    } else {
      if (starts && /[&*!|>%@`]/.test(one)) return null
      kept += one
      starts = one === ',' || (one === ':' && /\s/.test(text[at + 1] ?? ' '))
    }
    if (depth <= 0) {
      const rest = text.slice(at + 1)
      return depth === 0 && /^(?: *| +#[^\n]*)(?:\n *(?:#[^\n]*)?)*$/.test(rest)
        ? kept.trim()
        : null
    }
  }
  return null
}

/** How plain text begins, for text that goes on below its line: never a mark that means something else. */
const PLAIN = /^[^\s[\]{},"'|>&*!%@`#?:-]/

/** One key's value: what is on its line, and the lines below that belong to it. Null in doubt. */
function valueOf([first, ...below], indent) {
  if (/^["'[{]/.test(first)) {
    const inline = closed([first, ...below], indent)
    return inline === null ? null : { inline, under: [] }
  }
  const inline = uncommented(first)
  const under = below.filter((line) => !BLANK.test(line))
  // The value itself is below it, or a longer text by its mark.
  if (under.length === 0 || /^(?:[|>][+-]?)?$/.test(inline)) return { inline, under }
  // Or plain text goes on there: it holds no key, and a comment ends it.
  const text = [first, ...under]
  return PLAIN.test(first) &&
    !text.some((line) => /:(?: |$)/.test(line)) &&
    !text.slice(0, -1).some((line) => / #/.test(line))
    ? { inline, under }
    : null
}

/** The lines of one mapping, as `key → valueOf`. Every key must be plain, at one indentation, and there once. */
function mapping(lines, indent) {
  const raw = new Map()
  let current = null
  for (const line of lines) {
    if (BLANK.test(line)) {
      current?.push(line)
      continue
    }
    const deep = indentOf(line)
    // At its key's own indentation there may be a list, and the bracket that closes one.
    const goesOn =
      deep > indent ||
      (deep === indent &&
        current !== null &&
        ((/^ *- /.test(line) && uncommented(current[0]) === '') ||
          (/^ *[\]}]/.test(line) && /^[[{]/.test(current[0]))))
    if (goesOn) {
      if (current === null) return null
      current.push(line)
      continue
    }
    const [, key, first] = /^([a-z_]+):(?: +(.*))?$/.exec(line.slice(indent)) ?? []
    if (deep < indent || key === undefined || raw.has(key)) return null
    current = [first ?? '']
    raw.set(key, current)
  }
  const keys = new Map()
  for (const [key, its] of raw) {
    const value = valueOf(its, indent)
    if (value === null) return null
    keys.set(key, value)
  }
  return keys
}
/** Without the comment after it. A `#` with no space before it is part of the word. */
const uncommented = (text) => {
  const from = ` ${text}`.indexOf(' #')
  return (from === -1 ? text : text.slice(0, from)).trim()
}

/** One top-level section's own keys, whether below it or in braces with the one key we want. */
function section(top, name, wanted) {
  const its = top.get(name)
  if (its === undefined) return new Map()
  // Longer than either is ever written, and slow to match: pi would only be holding itself up.
  if (its.inline.length > 500) return null
  if (its.inline !== '') {
    const inside = new RegExp(`^\\{ *${wanted}: +(.*?) *,? *\\}$`).exec(its.inline)?.[1]
    if (inside === undefined || its.under.length > 0) return null
    return new Map([[wanted, { inline: inside, under: [] }]])
  }
  const indent = /^ */.exec(its.under[0] ?? '')[0].length
  return its.under.length === 0
    ? new Map()
    : indent === 0
      ? null
      : mapping(its.under, indent)
}

function modelsNamed(top) {
  const ai = section(top, 'ai', 'models')
  if (ai === null) return null
  const models = ai.get('models')
  if (models === undefined) return []
  if (models.inline !== '') return models.under.length > 0 ? null : listIn(models.inline)
  if (models.under.length === 0) return null
  // One deeper than the first goes on from the one above it.
  if (new Set(models.under.map(indentOf)).size > 1) return null
  const words = models.under.map((line) => {
    const item = /^ *- +(.*)$/.exec(line)?.[1]
    return item === undefined ? null : wordOf(uncommented(item))
  })
  return words.includes(null) ? null : words
}

/** Undefined too when what is there is no level at all: `secret`, `High`. */
function levelNamed(top) {
  const data = section(top, 'data', 'classification')
  if (data === null) return null
  const level = data.get('classification')
  if (level === undefined) return undefined
  if (level.under.length > 0) return null
  const word = wordOf(level.inline)
  if (word === null) return /^(["']?)[\w -]*\1$/.test(level.inline) ? undefined : null
  const now = Object.hasOwn(EARLIER, word) ? EARLIER[word] : word
  return LEVELS.includes(now) ? now : undefined
}

/**
 * A non-breaking space and its like: a space to JavaScript, and to YAML a letter as any other. So it is made one,
 * which no key, level or model has: doubt there, and only text in a description.
 */
const UNUSUAL = /[^\S \t\r\n]/g

/**
 * The lines of the one document there is, without the marks of its beginning and its end. A tab is read only in a
 * comment, or after what looks like one: anywhere else it may stand for an indentation. Null in doubt.
 */
function linesOf(text) {
  if (/[\f\v\u0085\u2028\u2029]|\r(?!\n)/.test(text)) return null
  const lines = text
    .replace(UNUSUAL, '·')
    .split(/\r?\n/)
    .map((line) => {
      const from = ` ${line}`.indexOf(' #')
      return from === -1
        ? line
        : line.slice(0, from) + line.slice(from).replaceAll('\t', ' ')
    })
  if (lines.some((line) => line.includes('\t'))) return null
  const isMark = (at, mark) =>
    at !== -1 && uncommented(lines[at]) === mark && lines[at][0] === mark[0]
  const first = lines.findIndex((line) => !BLANK.test(line))
  if (isMark(first, '---')) lines[first] = ''
  const last = lines.findLastIndex((line) => !BLANK.test(line))
  if (isMark(last, '...')) lines.splice(last)
  return lines
}

/**
 * What an app's manifest.yaml says of its AI: the level of its data, by its name now, and every model it names.
 * Each is null when it is in doubt, and a level is undefined when none of the platform's is there.
 *
 * @param {string} text
 * @returns {{ level: string | null | undefined, models: string[] | null }}
 */
export function aiIn(text) {
  const lines = linesOf(text)
  // Top-level keys may be any the platform has; only these two are looked into.
  const top = lines === null ? null : mapping(lines, 0)
  if (top === null) return { level: null, models: null }
  return { level: levelNamed(top), models: modelsNamed(top) }
}

/**
 * The same, or null when either is in doubt, or no level is there.
 *
 * @param {string} text
 * @returns {{ level: string, models: string[] } | null}
 */
export function manifestIn(text) {
  const { level, models } = aiIn(text)
  return level == null || models === null ? null : { level, models }
}

/** The chat models an app with this manifest.yaml may ask: those it names that its level allows. */
export function modelsIn(text) {
  const read = manifestIn(text)
  if (read === null) return IN_DOUBT
  const rank = LEVELS.indexOf(read.level)
  return [...new Set(read.models)].filter(
    (name) => Object.hasOwn(APPROVED, name) && LEVELS.indexOf(APPROVED[name]) >= rank,
  )
}

/**
 * The same, from the file, read afresh: pi writes it as it works. pi could put anything there, so it is
 * opened only if it is itself an ordinary file: never through a link, and never waiting on a pipe.
 */
export function modelsOf(path) {
  let file
  try {
    file = openSync(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    )
    if (!fstatSync(file).isFile()) return IN_DOUBT
    const bytes = Buffer.alloc(MOST + 1)
    const length = readSync(file, bytes, 0, bytes.length, 0)
    if (length > MOST) return IN_DOUBT
    return modelsIn(bytes.toString('utf8', 0, length))
  } catch {
    return IN_DOUBT
  } finally {
    if (file !== undefined) closeSync(file)
  }
}
