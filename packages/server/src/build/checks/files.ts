import { partAsked } from '../../agents/parts.js'
import { aiIn } from '../../builders/manifest.js'
import { PLAN_FILE, STORIES_FILE } from '../../platform/authoring.js'
import { LOCK_FILE, PACKAGE_FILE, sameDependencies } from '../../platform/optional.js'
import type { Change } from '../../platform/source.js'
import { packagesRefused, pinnedIn } from './packages.js'

/**
 * THE GUARDS (F3 Task 6; Review Focus 1), OpenAI's tool input guardrails: a reason to
 * send a move back, or null. Each runs before any request, and its reason is what the builder is
 * told. A reason never repeats a secret it found.
 */

const OUTSIDE =
  "a path outside the app's own files: relative, with no '..', no leading '/', no backslash, and nothing inside .git"
const BUILD =
  'the blueprint owns how the app is built: never a Dockerfile, an .npmrc, or a build block in manifest.yaml (the knowledge pack, D13)'
const PACKAGES =
  'we cannot add a package the app does not already have, or change the lockfile: nothing here can regenerate package-lock.json (FE-32). Build it with what the app already depends on, or, if it cannot be done without one, say so plainly to the person in your line'
const agreed = (file: string) =>
  `${file} is what we agreed with them: build to it, never change it`
const TOGETHER = `${PACKAGE_FILE} and ${LOCK_FILE} must come in the same commit: run npm install, and send both whole`
const INSTALLED =
  'node_modules is what npm installs from package.json: never write or delete anything in it'
const SHRINKWRAP = 'npm-shrinkwrap.json'
const SHRINKWRAPPED = `${SHRINKWRAP} is never written or deleted: npm would install from it, and not from what we check. Keep ${LOCK_FILE}, and send it with ${PACKAGE_FILE}`
const SECRET =
  'a value shaped like a secret: never put one in a file. Declare it in manifest.yaml and ask the person for its value'

const LEVEL =
  "manifest.yaml names an AI model, so it must say how sensitive the app's data is, once, plainly and on a line of its own: `data:`, and under it `classification:` with low (public information), medium (internal, not personal), high (any personal information: students' names, ID numbers, grades) or very-high (health, government ID, financial records, passwords). Take it from what the app holds, never from the model you want"

/** Never that the level is missing: it may be there. */
const UNREAD =
  "we cannot read this manifest.yaml, which may name an AI model, so we cannot tell how sensitive it says the app's data is. Write each top-level value on one line, or under `>` on the lines below its key; `data:` on a line of its own, with `classification:` and its level on the next, and `ai:` and `models:` the same way; each key once, without quotes; and no tabs"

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

/** Half of a pair, alone: JSON carries it, and no file can. */
const HALF = /\p{Surrogate}/u
const halved = (what: string) =>
  `${what} holds half of a character, so it is not whole text: write it again`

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

/**
 * A MODEL, AND NO LEVEL WE CAN READ. The platform takes a level that is not there for medium, so an app that keeps
 * health records, and forgot the line, would send them to a cloud model. What we cannot follow may name a model:
 * wherever it could be written, `models` is there as it is, or hidden by an escape.
 */
function levelRefused(yaml: string): string | null {
  const { level, models } = aiIn(yaml)
  if (typeof level === 'string') return null
  if (models === null ? !/models|\\/.test(yaml) : models.length === 0) return null
  return level === null ? UNREAD : LEVEL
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

/**
 * THE PLATFORM'S OWN LIMITS (its authoring guide, *Images, PDFs and fonts* and *What is refused*),
 * said before it is asked, with the file and its size: its refusal names neither to a builder.
 */
const MOST_TEXT = 1024 * 1024
export const MOST_BYTES = 2 * 1024 * 1024
const MOST_FILES = 500
const MOST_REQUEST = 8 * 1024 * 1024
const BINARY_ENDINGS = /\.(png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|otf)$/i
/** How each kind the platform takes begins, as latin1: any of them at any of the endings. */
const BINARY_HEADS =
  /^(\x89PNG\r\n\x1a\n|\xff\xd8\xff|GIF8[79]a|RIFF[^]{4}WEBP|\0\0\x01\0|%PDF-|wOFF|wOF2|\0\x01\0\0|OTTO)/

/** The platform's own rule for text (git's): UTF-8, with no NUL in its first 8000 bytes. */
function isText(bytes: Buffer): boolean {
  if (bytes.subarray(0, 8000).includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return true
  } catch {
    return false
  }
}

function textRefused(path: string, content: string): string | null {
  const size = Buffer.byteLength(content, 'utf8')
  if (size > MOST_TEXT)
    return `${path} is ${size} bytes: a text file may be at most ${MOST_TEXT} bytes (1 MiB). Split it, or leave it out of the app`
  return content.includes('\0')
    ? `${path} (${size} bytes) holds a NUL character, so it is not text: only a picture, PDF or font may be sent as bytes`
    : null
}

function bytesRefused(path: string, content: string): string | null {
  const bytes = Buffer.from(content, 'base64')
  const size = bytes.length
  if (size > MOST_BYTES)
    return `${path} is ${size} bytes: a picture, PDF or font may be at most ${MOST_BYTES} bytes (2 MiB). Make it smaller, or leave it out of the app`
  if (bytes.toString('base64') !== content)
    return `${path} is not sent as standard base64, padded and with no line breaks`
  if (isText(bytes))
    return `${path} (${size} bytes) is text: send it as text, without base64`
  return BINARY_ENDINGS.test(path) &&
    BINARY_HEADS.test(bytes.subarray(0, 12).toString('latin1'))
    ? null
    : `${path} (${size} bytes) is not a picture, PDF or font we can commit: no other binary file is taken. Its name must end in .png, .jpg, .jpeg, .gif, .webp, .ico, .pdf, .woff, .woff2, .ttf or .otf, and its contents be one of those kinds`
}

/** The whole request as it is sent (the longer of its two, the dry run): base64 at its own size. */
export function requestRefused(changes: Change[], message: string): string | null {
  const body = { baseCommit: '0'.repeat(40), message, changes, dryRun: true }
  const size = Buffer.byteLength(JSON.stringify(body), 'utf8')
  if (size <= MOST_REQUEST) return null
  const sizes = changes.map((change) => ({
    path: change.path,
    size: change.op === 'write' ? Buffer.byteLength(change.content, 'utf8') : 0,
  }))
  const largest = sizes.sort((a, b) => b.size - a.size)[0]!
  return `this commit is ${size} bytes as it is sent, and may be at most ${MOST_REQUEST} (8 MiB): send it in several commits (the largest is ${largest.path}, ${largest.size} bytes)`
}

/** Both files of packages, for a builder that may add one. */
function addedRefused(changes: Change[], packageJson: unknown): string | null {
  const written = (path: string) => {
    const change = changes.find((one) => one.path === path)
    return change?.op === 'write' ? change.content : null
  }
  const pkg = written(PACKAGE_FILE)
  if (pkg === null) return TOGETHER
  return packagesRefused(
    { packageJson },
    { packageJson: pkg, lockfile: written(LOCK_FILE) },
    pinnedIn(packageJson),
  )
}

/** Why no commit of a builder's may change this path, whatever is done to it; null when one may. */
export function pathRefused(path: string, mayAddPackages: boolean): string | null {
  if (outside(path)) return `${OUTSIDE} (${path})`
  if (HALF.test(path)) return halved(`the name ${JSON.stringify(path)}`)
  // The build copies the app over what `npm ci` installed, so a file there replaces a package.
  const folded = path.toLowerCase().split('/')
  if (folded.includes('node_modules')) return `${INSTALLED} (${path})`
  if (folded.at(-1) === SHRINKWRAP) return mayAddPackages ? SHRINKWRAPPED : PACKAGES
  const name = basename(path)
  if (name === 'Dockerfile' || name === '.npmrc') return BUILD
  if (path === LOCK_FILE && !mayAddPackages) return PACKAGES
  // Nor a part of it, or of the plan (`docs/plan.md:2`): a path to read, never one to write.
  // Their words join the plan by a commit of ours, which is no builder's (`noteTheirWords`).
  const named = partAsked(path)?.path ?? path
  return named === STORIES_FILE || named === PLAN_FILE ? agreed(named) : null
}

/** A commit's changes, against the tree they are made on and `package.json` as last read. */
export function filesRefused(
  changes: Change[],
  tree: { paths: string[] },
  packageJson: unknown,
  mayAddPackages = false,
): string | null {
  if (changes.length > MOST_FILES)
    return `${changes.length} files are too many for one commit, which takes at most ${MOST_FILES}: send them in several commits`
  const seen = new Set<string>()
  /** The two files of packages are held together, so once for both. */
  let held = false
  for (const change of changes) {
    const whyNot = pathRefused(change.path, mayAddPackages)
    if (whyNot !== null) return whyNot
    if (seen.has(change.path))
      return `${change.path} is here twice: change each file once, whole`
    seen.add(change.path)
    const packages = change.path === PACKAGE_FILE || change.path === LOCK_FILE
    if (change.op === 'delete') {
      if (packages) return `${change.path} is never deleted`
      if (!tree.paths.includes(change.path))
        return `there is no file ${change.path} to delete`
      continue
    }
    const limit =
      change.encoding === 'base64'
        ? bytesRefused(change.path, change.content)
        : textRefused(change.path, change.content)
    if (limit !== null) return limit
    if (change.encoding !== 'base64' && HALF.test(change.content))
      return halved(change.path)
    // Base64 is not the file's text: the platform reads a binary file's own letters for secrets.
    if (
      change.encoding !== 'base64' &&
      SECRETS.some((shape) => shape.test(change.content))
    )
      return `${SECRET} (${change.path})`
    if (change.path === 'manifest.yaml') {
      if (runtimeBuild(change.content)) return BUILD
      const why = levelRefused(change.content)
      if (why !== null) return why
    }
    if (mayAddPackages) {
      if (!packages || held) continue
      held = true
      const why = addedRefused(changes, packageJson)
      if (why !== null) return why
    } else if (change.path === PACKAGE_FILE) {
      const changed = packagesChanged(packageJson, change.content)
      if (changed === 'unreadable') return 'package.json must stay valid JSON'
      if (changed) return PACKAGES
    }
  }
  return requestRefused(changes, '')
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
