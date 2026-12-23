import { LOCK_FILE, PACKAGE_FILE, sameDependencies } from '../../platform/optional.js'
import type { Change, Unreadable } from '../../platform/source.js'

/**
 * THE LOCKFILE, WHICH IS WHAT IS INSTALLED. npm fetches each entry's address, but looks in its
 * cache by `integrity` first, so the hash decides what is installed: the address is held to the
 * entry's own name and version, and a package the app already has keeps its hash (`keptRefused`).
 */

/** Only this, and with the slash: `https://registry.npmjs.org.elsewhere/` is somebody else's. */
const REGISTRY = 'https://registry.npmjs.org/'
/** The sections npm installs from, each a name to a version. */
export const SECTIONS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const
export const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/
/** A package's name, scoped or not: never a part that is `.` or `..`, which an address would follow. */
const NAME = '(?:@[\\w~-][\\w.~-]*/)?[\\w~-][\\w.~-]*'
const A_NAME = new RegExp(`^${NAME}$`)
/** Where an entry goes: under node_modules/, and nowhere a path leads back out of. */
const A_PLACE = new RegExp(`^node_modules/${NAME}(?:/node_modules/${NAME})*$`)
const UNREADABLE = `${LOCK_FILE} cannot be read: send the whole file as npm writes it (lockfile version 2 or 3)`

export type Data = Record<string, unknown>
export const isData = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const dataIn = (value: unknown): Data => (isData(value) ? value : {})

export function read(text: string): Data | null {
  try {
    const value: unknown = JSON.parse(text)
    return isData(value) ? value : null
  } catch {
    return null
  }
}

/** The bytes of each hash npm writes: sha512, and sha1 for an old package. */
const HASH_BYTES: Record<string, number> = { sha512: 64, sha1: 20 }

/** One hash, written one way: no list, no options, and base64 as it encodes. */
function isOneHash(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const [, kind = '', digest = ''] =
    /^(sha512|sha1)-([A-Za-z0-9+/]+=*)$/.exec(value) ?? []
  const bytes = Buffer.from(digest, 'base64')
  return bytes.length === HASH_BYTES[kind] && bytes.toString('base64') === digest
}

/** The package an entry is: the folder's name, unless it says another (an alias). */
const nameOf = (key: string, entry: Data): unknown =>
  entry['name'] ?? key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)

/** Every entry but the app's own. */
const entriesOf = (packages: Data): [string, Data][] =>
  Object.entries(packages).flatMap(([key, entry]) =>
    key !== '' && isData(entry) ? [[key, entry]] : [],
  )

const AS_WRITTEN = `run npm install, and send ${LOCK_FILE} as npm wrote it`

/**
 * One entry, or null when it is what npm writes: the tarball of its own name at its own version
 * from npm, with its hash. The name is the folder's, unless the entry says another (an alias).
 */
function entryRefused(key: string, entry: Data): string | null {
  const from = entry['resolved']
  const hash = entry['integrity']
  // npm writes no address for a package that comes inside another's tarball, and only then.
  const bundled = entry['inBundle'] === true && key.lastIndexOf('node_modules/') > 0
  if (
    entry['link'] === true ||
    !A_PLACE.test(key) ||
    (from === undefined
      ? !bundled
      : typeof from !== 'string' || !from.startsWith(REGISTRY))
  )
    return `${LOCK_FILE}: ${key} does not come from npm: every package's "resolved" address must start with ${REGISTRY}, with no link or file`
  const noHash = `${LOCK_FILE}: ${key} must have one "integrity", sha512 or sha1, as npm writes it: ${AS_WRITTEN}`
  if (hash !== undefined && !isOneHash(hash)) return noHash
  if (from === undefined) return null
  const name = nameOf(key, entry)
  const version = entry['version']
  if (
    typeof name !== 'string' ||
    !A_NAME.test(name) ||
    typeof version !== 'string' ||
    !EXACT.test(version) ||
    // The whole address, so it cannot be another package's or another version's.
    from !== `${REGISTRY}${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz`
  )
    return `${LOCK_FILE}: ${key} is not the address of that package at that version: ${AS_WRITTEN}`
  return hash === undefined ? noHash : null
}

/** One hash under two packages is one of them installed as the other. */
function sharedRefused(entries: [string, Data][]): string | null {
  const whose = new Map<unknown, string>()
  for (const [key, entry] of entries) {
    const hash = entry['integrity']
    if (hash === undefined) continue
    const it = `${String(nameOf(key, entry))} ${String(entry['version'])}`
    const other = whose.get(hash)
    if (other !== undefined && other !== it)
      return `${LOCK_FILE}: ${key} has the same "integrity" as ${other}, and is ${it}: ${AS_WRITTEN}`
    whose.set(hash, it)
  }
  return null
}

/**
 * The version npm puts at the top for each name package.json lists: the dev one where there are
 * two, and nothing for a peer it may go without (measured, npm 11).
 */
function installedOf(pkg: Data): [string, unknown][] {
  const meta = dataIn(pkg['peerDependenciesMeta'])
  const peers = Object.entries(dataIn(pkg['peerDependencies'])).filter(
    ([name]) => dataIn(meta[name])['optional'] !== true,
  )
  return Object.entries({
    ...Object.fromEntries(peers),
    ...dataIn(pkg['dependencies']),
    ...dataIn(pkg['devDependencies']),
    // Every platform's, this one's or not: npm writes them all.
    ...dataIn(pkg['optionalDependencies']),
  })
}

/** `npm ci` installs what the lockfile says, so each entry is held, not only the root. */
export function lockRefused(pkg: Data, text: string): string | null {
  const lock = read(text)
  const version = lock?.['lockfileVersion']
  const packages = lock?.['packages']
  if ((version !== 2 && version !== 3) || !isData(packages)) return UNREADABLE
  const root = packages['']
  if (!isData(root)) return UNREADABLE
  const same = sameDependencies(
    Object.fromEntries(SECTIONS.map((section) => [section, dataIn(pkg[section])])),
    Object.fromEntries(SECTIONS.map((section) => [section, dataIn(root[section])])),
  )
  if (!same)
    return `${LOCK_FILE} does not list the same packages at the same versions as package.json: run npm install, and send both files`
  for (const [key, entry] of Object.entries(packages)) {
    if (key === '') continue
    if (!isData(entry)) return UNREADABLE
    const why = entryRefused(key, entry)
    if (why !== null) return why
  }
  const shared = sharedRefused(entriesOf(packages))
  if (shared !== null) return shared
  for (const [name, wanted] of installedOf(pkg)) {
    const key = `node_modules/${name}`
    const entry = dataIn(packages[key])
    // An alias is for what other packages depend on; under a name the app lists, it is another package.
    if (entry['version'] !== wanted || (entry['name'] ?? name) !== name)
      return `${LOCK_FILE}: ${key} must be ${name} ${String(wanted)}, as package.json says: ${AS_WRITTEN}`
  }
  return null
}

/** A lockfile's entries, or null when it cannot be read. */
function entriesIn(text: string): [string, Data][] | null {
  const packages = read(text)?.['packages']
  return isData(packages) ? entriesOf(packages) : null
}

/**
 * WHAT THE APP HAS STAYS WHAT IT WAS, against its own lockfile: a package and version it has keeps
 * its hash, wherever npm now puts it, and a place keeps its package, so that no alias takes over
 * what another package loads. Asked only when the lockfile is among the changes, and only by `save`,
 * since the app's own must be read from the platform. Null, or why it is refused.
 */
export async function keptRefused(
  changes: Change[],
  present: () => Promise<{ bytes: Uint8Array } | { unreadable: Unreadable }>,
): Promise<string | null> {
  const change = changes.find((one) => one.path === LOCK_FILE)
  if (change?.op !== 'write') return null
  const file = await present()
  const was = 'bytes' in file ? entriesIn(Buffer.from(file.bytes).toString('utf8')) : null
  if (was === null)
    return `we cannot read the app’s ${LOCK_FILE} as it is, so cannot tell what it installs now: leave ${PACKAGE_FILE} and ${LOCK_FILE} as they are`
  const names = new Map<string, unknown>()
  const hashes = new Map<string, unknown[]>()
  const it = (key: string, entry: Data) =>
    `${String(nameOf(key, entry))} ${String(entry['version'])}`
  for (const [key, entry] of was) {
    names.set(key, nameOf(key, entry))
    const hash = entry['integrity']
    if (hash !== undefined)
      hashes.set(it(key, entry), [...(hashes.get(it(key, entry)) ?? []), hash])
  }
  // `check` has refused a new one that cannot be read.
  for (const [key, entry] of entriesIn(change.content) ?? []) {
    const had = names.get(key)
    if (had !== undefined && had !== nameOf(key, entry))
      return `${LOCK_FILE}: ${key} holds ${String(had)} in the app, and must stay ${String(had)}: ${AS_WRITTEN}`
    const kept = hashes.get(it(key, entry))
    const hash = entry['integrity']
    if (kept !== undefined && hash !== undefined && !kept.includes(hash))
      return `${LOCK_FILE}: ${key} is ${it(key, entry)}, which the app already has: its "integrity" must stay as the app’s lockfile has it. Start from that file, and run npm install`
  }
  return null
}
