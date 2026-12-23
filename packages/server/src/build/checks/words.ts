import { MACHINERY } from '../../../../web/src/screens/machinery.js'
import { alreadyKnown } from '../../agents/asking.js'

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
 * judged, so only what is left is: *"an instance"* is still refused, *"for instance"* is not.
 */
const ORDINARY =
  /\b(?:for instance|committed to (?:one|a|an|each|every|their|the same)|and\/or|either\/or|his\/her|he\/she|s\/he)\b/gi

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
  return null
}

/** A question for the person: never one we know the answer to, unless it asks for a secret's value. */
export const questionRefused = (ask: string, secret: string | null): string | null =>
  secret === null && alreadyKnown(ask) ? KNOWN : null

/** The whole of a question: what it asks, the words they read, and a secret's name. */
export const askRefused = (
  ask: string,
  fallback: string | null,
  secret: string | null,
): string | null =>
  questionRefused(ask, secret) ??
  wordsRefused(ask) ??
  (fallback === null ? null : wordsRefused(fallback)) ??
  (secret === null || SECRET_NAME.test(secret)
    ? null
    : "a secret's name is capitals, digits and underscores, starting with a capital: SIS_KEY")
