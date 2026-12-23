import { partAsked } from '../../agents/parts.js'
import { STORIES_FILE } from '../../platform/authoring.js'
import { sameDependencies } from '../../platform/optional.js'
import type { Change } from '../../platform/source.js'

/**
 * THE LEAD'S GUARDS (F3 Task 6; Review Focus 1), OpenAI's tool input guardrails: a reason to
 * send a move back, or null. Each runs before any request, and its reason is what the lead is
 * told. A reason never repeats a secret it found.
 */

const OUTSIDE =
  "a path outside the app's own files: relative, with no '..', no leading '/', no backslash, and nothing inside .git"
const BUILD =
  'the blueprint owns how the app is built: never a Dockerfile, an .npmrc, or a build block in manifest.yaml (the knowledge pack, D13)'
const PACKAGES =
  'we cannot add a package the app does not already have, or change the lockfile: nothing here can regenerate package-lock.json (FE-32). Build it with what the app already depends on, or, if it cannot be done without one, say so plainly to the person in your line'
const AGREED = 'docs/stories.md is what we agreed with them: build to it, never change it'
const SECRET =
  'a value shaped like a secret: never put one in a file. Declare it in manifest.yaml and ask the person for its value'

/** The platform's secret shapes (F3 M4 met the AWS one), each at a word's start. */
const SECRETS = [
  /\bmft_[A-Za-z0-9]/,
  /\bsk-[A-Za-z0-9]/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
]

function outside(path: string): boolean {
  if (path === '' || path.startsWith('/') || path.includes('\\')) return true
  if (/[\u0000-\u001f]/.test(path)) return true
  return path
    .split('/')
    .some(
      (part) =>
        part === '' || part === '.' || part === '..' || part.toLowerCase() === '.git',
    )
}

const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/**
 * A `build` key under `runtime` in manifest.yaml, block or flow style. No YAML parser: a
 * dependency is not ours to add. Top-level keys start in column 0; `runtime`'s own keys are
 * indented beneath it.
 */
function runtimeBuild(yaml: string): boolean {
  if (/^runtime:\s*\{[^}]*\bbuild\s*:/m.test(yaml)) return true
  let inRuntime = false
  for (const line of yaml.split('\n')) {
    if (/^\S/.test(line)) inRuntime = /^runtime\s*:/.test(line)
    else if (inRuntime && /^\s+build\s*:/.test(line)) return true
  }
  return false
}

/** manifest.yaml's own `name`: a key in column 0, plain or quoted, a comment after it or not. */
function nameOf(yaml: string): string | undefined {
  return /^name:[ \t]*(["']?)([^"'#\s]+)\1[ \t]*(?:#.*)?\r?$/m.exec(yaml)?.[2]
}

function packagesChanged(before: unknown, content: string): 'unreadable' | boolean {
  let after: unknown
  try {
    after = JSON.parse(content)
  } catch {
    return 'unreadable'
  }
  if (typeof after !== 'object' || after === null) return 'unreadable'
  const was = (typeof before === 'object' && before !== null ? before : {}) as Record<
    string,
    unknown
  >
  const is = after as Record<string, unknown>
  return !sameDependencies(was, is)
}

export function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** A commit's changes, against the tree they are made on and `package.json` as last read. */
export function filesRefused(
  changes: Change[],
  tree: { paths: string[] },
  packageJson: unknown,
): string | null {
  for (const change of changes) {
    if (outside(change.path)) return `${OUTSIDE} (${change.path})`
    const name = basename(change.path)
    if (name === 'Dockerfile' || name === '.npmrc') return BUILD
    if (change.path === 'package-lock.json') return PACKAGES
    // Nor a part of it, or of the plan (`docs/plan.md:2`): a path to read, never one to write.
    if (change.path === STORIES_FILE || partAsked(change.path) !== null) return AGREED
    if (change.op === 'delete') {
      if (change.path === 'package.json') return 'package.json is never deleted'
      if (!tree.paths.includes(change.path))
        return `there is no file ${change.path} to delete`
      continue
    }
    if (SECRETS.some((shape) => shape.test(change.content)))
      return `${SECRET} (${change.path})`
    if (change.path === 'manifest.yaml' && runtimeBuild(change.content)) return BUILD
    if (change.path === 'package.json') {
      const changed = packagesChanged(packageJson, change.content)
      if (changed === 'unreadable') return 'package.json must stay valid JSON'
      if (changed) return PACKAGES
    }
  }
  return null
}

/**
 * manifest.yaml's `name` is the app's address, fixed when the app was made. A lead that wrote
 * another was refused five times and stopped (381F-2DC7): only the platform's message names the
 * right one, and that is never read (FE-29). We know it, so the reason says it.
 */
export function nameRefused(changes: Change[], slug: string): string | null {
  const manifest = changes.find((change) => change.path === 'manifest.yaml')
  if (manifest === undefined || manifest.op === 'delete') return null
  return nameOf(manifest.content) === slug
    ? null
    : `manifest.yaml's name must be exactly ${slug}: it is the app's address, and it never changes. Write the file again with that name`
}
