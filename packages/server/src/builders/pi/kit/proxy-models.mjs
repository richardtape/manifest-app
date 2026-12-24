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

// NO YAML PARSER: two keys are read, in the few ways people and models write them. Around them the text is
// only looked at line by line, and what we cannot follow there is doubt too: a key that is not plain, one
// that is there twice, a value that goes on below its line. `null` is doubt throughout; `undefined` is a key
// that is not there.

/** One plain or quoted word, as both a level and a model's name are. */
const WORD = `(?:([a-z][a-z0-9-]*)|'([a-z][a-z0-9-]*)'|"([a-z][a-z0-9-]*)")`
const wordOf = (text) => {
  const found = new RegExp(`^${WORD}$`).exec(text)
  return found === null ? null : (found[1] ?? found[2] ?? found[3])
}

/** `[a, 'b']` */
function listIn(text) {
  const inside = /^\[(.*)\]$/.exec(text)?.[1].trim()
  if (inside === undefined) return null
  if (inside === '') return []
  const words = inside.split(',').map((one) => wordOf(one.trim()))
  return words.includes(null) ? null : words
}

/**
 * The lines of one mapping, as `key → { inline, under }`: what is on the key's line, and the lines below
 * that belong to it. Every key must be plain, at one indentation, and there once.
 */
function mapping(lines, indent) {
  const keys = new Map()
  let current = null
  for (const line of lines) {
    const own = line.slice(0, indent).trim() === '' && /^[^ ]/.test(line.slice(indent))
    // A list may be written at its key's own indentation.
    if (!own || /^ *- /.test(line)) {
      // A value on the key's own line ends there, unless it is the mark of a longer text below.
      if (current === null || !/^(?:[|>][+-]?)?$/.test(current.inline)) return null
      current.under.push(line)
      continue
    }
    const [, key, inline] = /^([a-z_]+):(?: +(.*))?$/.exec(line.slice(indent)) ?? []
    if (key === undefined || keys.has(key)) return null
    current = { inline: uncommented(inline ?? ''), under: [] }
    keys.set(key, current)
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
    const inside = new RegExp(`^\\{ *${wanted}: +(.*?) *\\}$`).exec(its.inline)?.[1]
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
  const words = models.under.map((line) => {
    const item = /^ *- +(.*)$/.exec(line)?.[1]
    return item === undefined ? null : wordOf(uncommented(item))
  })
  return words.includes(null) ? null : words
}

function levelNamed(top) {
  const data = section(top, 'data', 'classification')
  const level = data?.get('classification')
  if (level === undefined || level.under.length > 0) return null
  const word = wordOf(level.inline)
  if (word === null) return null
  const now = Object.hasOwn(EARLIER, word) ? EARLIER[word] : word
  return LEVELS.includes(now) ? now : null
}

/**
 * What an app's manifest.yaml says of its AI: the level of its data, by its name now, and every model it names.
 * Each is null when it is in doubt, and so is a level that is not there.
 *
 * @param {string} text
 * @returns {{ level: string | null, models: string[] | null }}
 */
export function aiIn(text) {
  const doubt = { level: null, models: null }
  // Tabs and other breaks of a line are read differently by different readers.
  if (/[\t\f\v\u0085\u2028\u2029]|\r(?!\n)/.test(text)) return doubt
  const lines = text.split(/\r?\n/).filter((line) => !/^ *(?:#.*)?$/.test(line))
  // Top-level keys may be any the platform has; only these two are looked into.
  const top = mapping(lines, 0)
  if (top === null) return doubt
  return { level: levelNamed(top), models: modelsNamed(top) }
}

/**
 * The same, or null when either is in doubt.
 *
 * @param {string} text
 * @returns {{ level: string, models: string[] } | null}
 */
export function manifestIn(text) {
  const { level, models } = aiIn(text)
  return level === null || models === null ? null : { level, models }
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
