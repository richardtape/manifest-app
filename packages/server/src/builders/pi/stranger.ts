import { createHash } from 'node:crypto'
import { MOST_BYTES } from '../../build/checks/files.js'
import { LOCK_FILE, PACKAGE_FILE } from '../../platform/optional.js'
import type { Change } from '../../platform/source.js'
import { MIRROR, npmsOwn } from './kit/mirror.mjs'

/**
 * WHAT COMES OUT OF THE WORKSPACE, READ AS A STRANGER'S WORD. A program of our image says what is there
 * (kit/files.mjs), but as pi's user and beside what pi left running, so every line is held here: its path,
 * its size, its bytes, and that the list is whole. pi's git is never asked what changed: each file is
 * compared with the app's own, as our server knows them. Nothing of it is written to the laptop's disk.
 */

/**
 * Something pi made that cannot be in a commit. The message is for pi, in words to act on, as a refusal of
 * the desk's is; it names files, and holds nothing of what is in them.
 */
export class Unsendable extends Error {
  constructor(why: string) {
    super(why)
    this.name = 'Unsendable'
  }
}

/** The most held at once. A commit takes 8 MiB, which the desk says; this is for our server's memory. */
const MOST_HELD = 64 * 1024 * 1024
const MOST_TOLD = 5

export const hashOf = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex')

const said = (path: string) => JSON.stringify(path.slice(0, 200))
/**
 * npm's and git's own folders, in any case: the desk refuses them, and pi need not be told. And what a stop
 * may leave of ours, half written, by the name our image's programs give it.
 */
const neverOurs = (path: string) =>
  path
    .toLowerCase()
    .split('/')
    .some(
      (part) => part === 'node_modules' || part === '.git' || part.startsWith('.mfa-pi-'),
    )
const oddName = (path: string) =>
  /[\x00-\x1f\x7f\\]/.test(path) ||
  path.split('/').some((part) => part === '' || part === '.' || part === '..')

/** `a/b/c.js`: `a`, `a/b` and itself. */
const withFolders = (path: string) =>
  path.split('/').map((_, n, parts) => parts.slice(0, n + 1).join('/'))

const KINDS: Record<string, string> = {
  link: 'is a link, and a link cannot be saved: put the file itself there',
  unreadable: 'cannot be read: make it readable, or take it out of the app',
  ignore:
    'must be a plain file: until it is, we cannot tell what it leaves out. Make it one, or take it away',
  deep: 'is in too many folders, one in another: take it out of the app',
  name: 'has a name we cannot save: use plain letters, digits, dots and dashes',
}

/** The platform's own rule for text (git's): UTF-8, with no NUL in its first 8000 bytes. */
export function writeOf(path: string, bytes: Buffer): Change {
  if (!bytes.subarray(0, 8000).includes(0))
    try {
      // Its first mark is part of the file, and is kept.
      const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        bytes,
      )
      return { op: 'write', path, content }
    } catch {
      // Not text.
    }
  return { op: 'write', path, content: bytes.toString('base64'), encoding: 'base64' }
}

type Line = {
  path?: unknown
  bytes?: unknown
  size?: unknown
  kind?: unknown
  end?: unknown
}

function lineOf(text: string): Line {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    value = null
  }
  if (typeof value !== 'object' || value === null) throw broken()
  return value
}
const broken = () => new Error('pi’s workspace could not be read')

/**
 * What changed, by path, against `base`: the app's files, each by its hash. Throws `Unsendable` for what no
 * commit can hold, once all of it is read; what a commit may not hold, the desk refuses as ever. `mirror`: where
 * npm installs from in there.
 */
export async function changesIn(
  lines: AsyncIterable<string>,
  base: Readonly<Record<string, string>>,
  mirror = MIRROR,
): Promise<Change[]> {
  const has = (path: string) => Object.hasOwn(base, path)
  /** The app's own folders, and its files. */
  const had = new Set(Object.keys(base).flatMap(withFolders))
  const seen = new Set<string>()
  /** Each path, and each folder, by how a laptop that does not tell cases apart would read it. */
  const alike = new Map<string, Set<string>>()
  /** Those said to be two of one: what is in them differs for the same reason, and is not said again. */
  const told = new Set<string>()
  const changed = new Map<string, Buffer>()
  const wrong: string[] = []
  let packageJson: Buffer | null = null
  let held = 0
  let count = 0
  let ended = false

  function take(path: string, bytes: Buffer) {
    if (path === LOCK_FILE) bytes = Buffer.from(npmsOwn(bytes.toString('utf8'), mirror))
    if (path === PACKAGE_FILE) packageJson = bytes
    if (has(path) && hashOf(bytes) === base[path]) return
    held += bytes.length
    if (held <= MOST_HELD) changed.set(path, bytes)
    else changed.clear()
  }

  for await (const text of lines) {
    if (ended) throw broken()
    const { path, bytes, size, kind, end } = lineOf(text)
    if (end !== undefined) {
      if (end !== count) throw broken()
      ended = true
      continue
    }
    count += 1
    if (kind === 'many') {
      wrong.push(
        'there are too many files in the app: take out what it does not need, or name it in .gitignore',
      )
      continue
    }
    if (kind === 'slow') {
      wrong.push('.gitignore takes too long to read: make its patterns simpler')
      continue
    }
    if (typeof path !== 'string' || seen.has(path)) throw broken()
    seen.add(path)
    if (neverOurs(path)) continue
    if (kind === 'other') {
      if (has(path))
        wrong.push(`${said(path)} is no plain file, and was one: put the file back`)
      continue
    }
    if (typeof kind === 'string' && Object.hasOwn(KINDS, kind)) {
      wrong.push(`${said(path)} ${KINDS[kind]}`)
      continue
    }
    if (!has(path) && oddName(path)) {
      wrong.push(`${said(path)} ${KINDS['name']}`)
      continue
    }
    for (const one of withFolders(path)) {
      const fold = one.normalize('NFC').toLowerCase()
      if (told.has(fold)) break
      const others = alike.get(fold) ?? new Set()
      alike.set(fold, others)
      if (others.has(one)) continue
      const twin = [...others].find((other) => !(had.has(one) && had.has(other)))
      others.add(one)
      if (twin === undefined) continue
      wrong.push(
        `${said(one)} and ${said(twin)} differ only in capital letters: keep one`,
      )
      told.add(fold)
      break
    }
    if (typeof size === 'number') {
      wrong.push(
        `${said(path)} is ${size} bytes, and a file may be at most ${MOST_BYTES}: make it smaller, or take it out of the app`,
      )
      continue
    }
    if (typeof bytes !== 'string') throw broken()
    const its = Buffer.from(bytes, 'base64')
    if (its.length > MOST_BYTES || its.toString('base64') !== bytes) throw broken()
    take(path, its)
  }
  // Cut off, it would look like an app whose other files were deleted.
  if (!ended) throw broken()
  if (held > MOST_HELD)
    wrong.push(
      `what changed is ${held} bytes together, far more than can be saved: take out what the app does not need`,
    )
  if (wrong.length > 0) {
    const more =
      wrong.length > MOST_TOLD ? [`and ${wrong.length - MOST_TOLD} more like these`] : []
    throw new Unsendable([...wrong.slice(0, MOST_TOLD), ...more].join('\n'))
  }
  // Our check takes the two files of packages together, or neither.
  if (changed.has(LOCK_FILE) && packageJson !== null)
    changed.set(PACKAGE_FILE, packageJson)
  const gone = Object.keys(base).filter((path) => !seen.has(path) && !neverOurs(path))
  return [
    ...[...changed].map(([path, bytes]) => writeOf(path, bytes)),
    ...gone.map((path): Change => ({ op: 'delete', path })),
  ].sort((a, b) => (a.path < b.path ? -1 : 1))
}
