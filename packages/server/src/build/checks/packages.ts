import { LOCK_FILE, packagesOf, sameDependencies } from '../../platform/optional.js'

/**
 * A PACKAGE ADDED, BY A BUILDER THAT CAN RUN npm (`Builder.mayAddPackages`). The build runs
 * `npm ci` on the two files as they are committed, so what is committed is all that is installed:
 * each version exact, the lockfile saying the same, every address npm's own, and what the app
 * came with left alone. A reason names the package and says what to do, since a coding agent acts
 * on it.
 */

/** The blueprint's skeleton, by name: a test holds this to the skeleton's own package.json. */
export const SKELETON_PACKAGES = [
  'connect-mongo',
  'express',
  'express-session',
  'mongodb',
  'passport',
  'passport-ubcshib',
  'ubc-genai-toolkit-llm',
]

/** What a commit may never change: the skeleton's packages, and the pieces of ours the app has. */
export const pinnedIn = (packageJson: unknown): string[] => [
  ...SKELETON_PACKAGES,
  ...packagesOf(packageJson).filter(
    (name) => name.startsWith('ubc-manifest-') || name === 'ubc-web-components',
  ),
]

/** Only this, and with the slash: `https://registry.npmjs.org.elsewhere/` is somebody else's. */
const REGISTRY = 'https://registry.npmjs.org/'
/** The sections npm installs from, each a name to a version. */
const SECTIONS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/
/** An override's `$name`: the version the app's own dependency of that name has. */
const SAME_AS = /^\$(@[\w.-]+\/)?[\w.-]+$/
const UNREADABLE = `${LOCK_FILE} cannot be read: send the whole file as npm writes it (lockfile version 2 or 3)`

type Data = Record<string, unknown>
const isData = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const dataIn = (value: unknown): Data => (isData(value) ? value : {})

function read(text: string): Data | null {
  try {
    const value: unknown = JSON.parse(text)
    return isData(value) ? value : null
  } catch {
    return null
  }
}

const notExact = (where: string, value: unknown) =>
  `package.json: ${where} is ${JSON.stringify(value)}, and must be one exact version, such as "1.2.3": no ^, ~, *, tag, address or file (npm install --save-exact)`

/** The first override that is not one exact version or a `$name`, however deep. */
function overrideRefused(overrides: unknown, where: string): string | null {
  if (!isData(overrides)) return notExact(where, overrides)
  for (const [name, value] of Object.entries(overrides)) {
    const at = `${where}.${name}`
    if (isData(value)) {
      const why = overrideRefused(value, at)
      if (why !== null) return why
    } else if (typeof value !== 'string' || !(EXACT.test(value) || SAME_AS.test(value)))
      return notExact(at, value)
  }
  return null
}

function versionsRefused(pkg: Data): string | null {
  if (pkg['workspaces'] !== undefined)
    return 'package.json: workspaces install from folders, not from npm: take them out'
  for (const section of SECTIONS) {
    const listed = pkg[section]
    if (listed === undefined) continue
    if (!isData(listed)) return `package.json: ${section} must be an object`
    const loose = Object.entries(listed).find(
      ([, version]) => typeof version !== 'string' || !EXACT.test(version),
    )
    if (loose !== undefined) return notExact(`${section}.${loose[0]}`, loose[1])
  }
  return pkg['overrides'] === undefined
    ? null
    : overrideRefused(pkg['overrides'], 'overrides')
}

/** A pinned package the app had, at the same version and in the same places as before. */
function pinnedRefused(before: Data, after: Data, pinned: string[]): string | null {
  const given = (pkg: Data, name: string) => {
    const override = dataIn(pkg['overrides'])[name]
    return JSON.stringify([
      ...SECTIONS.map((section) => dataIn(pkg[section])[name] ?? null),
      // An object under the name is about what it depends on; only "." is about itself.
      (isData(override) ? override['.'] : override) ?? null,
    ])
  }
  const had = dataIn(before['dependencies'])
  const moved = pinned.find(
    (name) => name in had && given(before, name) !== given(after, name),
  )
  return moved === undefined
    ? null
    : `package.json: ${moved} came with the app and stays as it was: put it back in dependencies at ${String(had[moved])}, and name it nowhere else`
}

/** `npm ci` installs what the lockfile says, so each entry is held, not only the root. */
function lockRefused(pkg: Data, text: string): string | null {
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
    const from = entry['resolved']
    // npm writes no address for a package that comes inside another's tarball, and only then.
    const bundled = entry['inBundle'] === true && key.lastIndexOf('node_modules/') > 0
    const fine =
      entry['link'] !== true &&
      key.startsWith('node_modules/') &&
      (from === undefined
        ? bundled
        : typeof from === 'string' && from.startsWith(REGISTRY))
    if (!fine)
      return `${LOCK_FILE}: ${key} does not come from npm: every package's "resolved" address must start with ${REGISTRY}, with no link or file`
  }
  return null
}

/** Why the two files of packages may not be committed, or null. `before` is the app as it is. */
export function packagesRefused(
  before: { packageJson: unknown },
  after: { packageJson: string; lockfile: string | null },
  pinned: string[],
): string | null {
  const was = dataIn(before.packageJson)
  const is = read(after.packageJson)
  if (is === null) return 'package.json must stay valid JSON'
  // Scripts and the like change nothing npm installs, and need no lockfile.
  if (after.lockfile === null && sameDependencies(was, is)) return null
  if (after.lockfile === null)
    return `package.json changes what is installed, so ${LOCK_FILE} must change in the same commit: run npm install, and send both`
  return (
    versionsRefused(is) ??
    pinnedRefused(was, is, pinned) ??
    lockRefused(is, after.lockfile)
  )
}
