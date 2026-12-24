import { LOCK_FILE, packagesOf, sameDependencies } from '../../platform/optional.js'
import {
  dataIn,
  EXACT,
  isData,
  lockRefused,
  read,
  SECTIONS,
  type Data,
} from './lockfile.js'

/**
 * A PACKAGE ADDED, BY A BUILDER THAT CAN RUN npm (`Builder.mayAddPackages`). The build runs
 * `npm ci` on the two files as they are committed, so what is committed is all that is installed:
 * each version exact, the lockfile saying the same, every address npm's own, and what the app
 * came with left alone. A reason names the package and says what to do, since a coding agent acts
 * on it.
 */

/**
 * The packages of the blueprint's skeleton that are not a piece of ours, by name: `pinnedIn` finds those
 * in the app itself, since an older app may have none. A test holds both to the skeleton's package.json.
 */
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

/** An override's `$name`: the version the app's own dependency of that name has. */
const SAME_AS = /^\$(@[\w.-]+\/)?[\w.-]+$/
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

/** The package an override is of: `express@4.22.3` is `express`, at that version alone. */
const packageOf = (key: string) => key.replace(/(?!^)@.*$/, '')

/** A pinned package the app had, at the same version and in the same places as before. */
function pinnedRefused(before: Data, after: Data, pinned: string[]): string | null {
  const given = (pkg: Data, name: string) => {
    // An object under the name is about what it depends on; only "." is about itself.
    const overrides = Object.entries(dataIn(pkg['overrides'])).flatMap(([key, its]) => {
      const own = isData(its) ? its['.'] : its
      return packageOf(key) === name && own !== undefined
        ? [[key, JSON.stringify(own)]]
        : []
    })
    return JSON.stringify([
      ...SECTIONS.map((section) => dataIn(pkg[section])[name] ?? null),
      ...overrides.sort(([one], [other]) => (one! < other! ? -1 : 1)),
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

/** Why the two files of packages may not be committed, or null. `before` is the app as it is. */
export function packagesRefused(
  before: { packageJson: unknown },
  after: { packageJson: string; lockfile: string | null },
  pinned: string[],
): string | null {
  const is = read(after.packageJson)
  if (is === null) return 'package.json must stay valid JSON'
  // Unread, we know nothing it came with, so nothing could be held to it.
  if (!isData(before.packageJson))
    return `we cannot read the app’s package.json as it is, so cannot tell what it came with: leave package.json and ${LOCK_FILE} as they are`
  const was = before.packageJson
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
