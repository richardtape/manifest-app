import { MACHINERY } from '../../../../web/src/screens/machinery.js'
import { alreadyKnown } from '../../agents/asking.js'
import { APPROVED } from '../../builders/manifest.js'
import { APP_MODELS, EMBEDDING } from '../../model/app-models.js'

const KNOWN = 'we already know that, or it is ours to decide: go on without asking'
/** A secret's name as the platform takes it (M1). Checked by the guard, never as a schema pattern. */
const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,127}$/

/**
 * Words a faculty member never reads from the lead: F1's machinery (C3), the code it is
 * writing, and "it works" (moment 6: "It started and answered", never "It works").
 */
const CODE_WORDS = [
  'npm',
  'node',
  'express',
  'mongo',
  'mongodb',
  'docker',
  'dockerfile',
  'git',
  'commit',
  'committing',
  'committed',
  'deploy',
  'deploying',
  'deployed',
  'json',
  'api',
  'endpoint',
  'middleware',
  'passport',
  'saml',
  'repository',
  'dependency',
  'dependencies',
  'lockfile',
]
const FILE =
  /\b[\w.-]+\.(?:js|mjs|cjs|ts|json|ya?ml|html|css|md|env)\b|\b[\w.-]+\/[\w./-]+/i
/**
 * m57: ordinary English that holds a machinery word or a slash, set aside before the words are
 * judged (and a chat that is the default one, which is a model's name too), so only what is left is: *"an instance"* is still refused, *"for instance"* is not.
 */
const ORDINARY =
  /\b(?:for instance|committed to (?:one|a|an|each|every|their|the same)|and\/or|either\/or|his\/her|he\/she|s\/he|default-chat (?:rooms?|groups?|channels?|spaces?|pages?|threads?|messages?))\b/gi

/**
 * The models by the platform's names for them, each whole: *ubc-terrace* is a place. And a level of data as
 * manifest.yaml has it, only where it is said of data: *a very-high score* is English.
 */
const MODEL = new RegExp(
  `(?<![\\w-])(?:${[...new Set([...Object.keys(APPROVED), ...Object.keys(APP_MODELS), EMBEDDING])].join('|')})(?![\\w-])`,
  'i',
)
const OF_DATA = '(?:data|information|levels?)'
const LEVEL = new RegExp(
  `\\bvery-high ${OF_DATA}\\b|\\b${OF_DATA}:?(?: (?:is|are|was|now|at|as|of|to))* very-high(?![\\w-])`,
  'i',
)
const ANOTHER_WAY = 'otherwise write it another way'

/** The builder's `line` and `account`: plain words the person reads (C3), and never "it works". */
export function wordsRefused(said: string): string | null {
  if (/\bit works\b/i.test(said))
    return 'never say "it works": say what happened, as "It started and answered"'
  const text = said.replace(ORDINARY, ' ')
  const lower = text.toLowerCase()
  const machine = [...MACHINERY, ...CODE_WORDS].find((word) =>
    new RegExp(`\\b${word}\\b`).test(lower),
  )
  if (machine !== undefined)
    return `say what the person will see, never how it is built ("${machine}")`
  if (FILE.test(text)) return 'say what the person will see, never a file or a path'
  if (MODEL.test(text))
    return `never a model's name ("${MODEL.exec(text)![0]}"). If you mean the app's AI, say what it does for them; ${ANOTHER_WAY}`
  if (LEVEL.test(text))
    return `never a level as manifest.yaml has it ("very-high"). If you mean the app's data, say what kind of information it is; ${ANOTHER_WAY}`
  return null
}

/** Whether it names one of the platform's models, or a level of data: `wordsRefused`'s last two alone. */
export function modelOrLevelNamed(said: string): boolean {
  const text = said.replace(ORDINARY, ' ')
  return MODEL.test(text) || LEVEL.test(text)
}

/** The most each thing the person reads may be, in characters: the lead's schema asks for the same. */
export const MOST = { line: 200, account: 200, cannot: 120, ask: 300, fallback: 300 }

/**
 * `wordsRefused`, empty, and too long: what a builder says to the person as `what`. An empty fallback
 * is let through, and only spaces are, as the lead's schema lets them.
 */
export const saidRefused = (what: keyof typeof MOST, said: string): string | null =>
  wordsRefused(said) ??
  (what !== 'fallback' && said === '' ? 'it is empty: say it in words' : null) ??
  (said.length > MOST[what]
    ? `say it in fewer words: at most ${MOST[what]} characters`
    : null)

/** A question for the person: never one we know the answer to, unless it asks for a secret's value. */
export const questionRefused = (ask: string, secret: string | null): string | null =>
  secret === null && alreadyKnown(ask) ? KNOWN : null

/** The whole of a question: what it asks, the words they read, their length, and a secret's name. */
export const askRefused = (
  ask: string,
  fallback: string | null,
  secret: string | null,
): string | null =>
  questionRefused(ask, secret) ??
  saidRefused('ask', ask) ??
  (fallback === null ? null : saidRefused('fallback', fallback)) ??
  (secret === null || SECRET_NAME.test(secret)
    ? null
    : "a secret's name is capitals, digits and underscores, starting with a capital: SIS_KEY")
