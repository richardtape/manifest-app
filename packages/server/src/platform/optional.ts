/**
 * PIECES AN APP HAS ONLY IF IT NEEDS THEM (better apps, Task 7). The lead may never add a package,
 * and nothing here can work out a lockfile (FE-32), so each piece comes from the platform with both
 * package files made beforehand, and our server, never a model, commits them. An app's own
 * package.json says whether it has one.
 */
export interface Optional {
  name: string
  /** What it is for, as the planner reads it. */
  description: string
  /** SKILL.md without its front matter, as the lead reads it. */
  guide: string
  /** The blueprint's own package.json with this piece's package added, and its lockfile. */
  packageJson: string
  /** Ours to commit, whole: never a model's, a log's or the page's. */
  lockfile: string
}

export const PACKAGE_FILE = 'package.json'
export const LOCK_FILE = 'package-lock.json'
const FOLDER = 'optional/'

/** The package a piece installs: *live* is `ubc-manifest-live`. */
const packageOf = (name: string) => `ubc-manifest-${name}`

type Data = Record<string, unknown>
const isData = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parsed(text: string): Data | null {
  try {
    const value: unknown = JSON.parse(text)
    return isData(value) ? value : null
  } catch {
    return null
  }
}

/**
 * What decides what npm installs: every one of these must stay exactly as it was. `npm ci` reads
 * the peer and bundled ones, and the workspaces, against the lock too (minors m26); npm takes
 * either spelling of the bundled.
 */
const LOCKED = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
  'bundleDependencies',
  'bundledDependencies',
  'overrides',
  'workspaces',
] as const

function sorted(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value ?? null
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
}

/** Whether one lockfile serves both: the same packages, each at the same version. */
export const sameDependencies = (one: Data, other: Data): boolean =>
  LOCKED.every(
    (key) => JSON.stringify(sorted(one[key])) === JSON.stringify(sorted(other[key])),
  )

/** `key: value` on one line of SKILL.md's front matter, plain or quoted; a block (`>`, `|`) is not read. */
function valueOf(front: string, key: string): string | null {
  const said = new RegExp(`^${key}:[ \\t]+(.+?)[ \\t]*\\r?$`, 'm').exec(front)?.[1]
  if (said === undefined || /^[>|]/.test(said)) return null
  const quoted = /^(["'])(.*)\1$/.exec(said)
  return (quoted?.[2] ?? said).trim() || null
}

/** One piece, or null when any part of it is missing or cannot be read. */
function pieceFrom(folder: string, files: Map<string, string>): Optional | null {
  const skill = files.get('SKILL.md')
  const packageJson = files.get(PACKAGE_FILE)
  const lockfile = files.get(LOCK_FILE)
  if (skill === undefined || packageJson === undefined || lockfile === undefined)
    return null
  const [, front, body] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(skill) ?? []
  if (front === undefined || body === undefined || body.trim() === '') return null
  const description = valueOf(front, 'description')
  if (valueOf(front, 'name') !== folder || description === null) return null
  const dependencies = parsed(packageJson)?.['dependencies']
  if (!isData(dependencies) || !(packageOf(folder) in dependencies)) return null
  if (parsed(lockfile) === null) return null
  return { name: folder, description, guide: body.trim(), packageJson, lockfile }
}

/** Whether a file of the knowledge pack belongs to a piece, so is no part of the pack's text. */
export const isOptional = (path: string) => path.startsWith(FOLDER)

/** The pack's pieces. One that is not whole is left out, and said by its name alone. */
export function optionalIn(files: { path: string; content: string }[]): Optional[] {
  const folders = new Map<string, Map<string, string>>()
  for (const { path, content } of files) {
    if (!isOptional(path)) continue
    const [name = '', ...rest] = path.slice(FOLDER.length).split('/')
    const its = folders.get(name) ?? new Map<string, string>()
    folders.set(name, its.set(rest.join('/'), content))
  }
  return [...folders].flatMap(([name, its]) => {
    const piece = pieceFrom(name, its)
    if (piece !== null) return [piece]
    console.warn(`An optional piece is not whole, and is left out: ${name}`)
    return []
  })
}

/**
 * WHETHER AN APP HAS A PIECE, by its own package.json: `has` it, at whatever version; `plain`, so it
 * can be given it: exactly the piece's own dependencies without the piece; or `other`, whose
 * lockfile neither of ours would match.
 */
export function stateOf(
  piece: Optional,
  packageJson: unknown,
): 'has' | 'plain' | 'other' {
  if (!isData(packageJson)) return 'other'
  const its = packageOf(piece.name)
  const dependencies = packageJson['dependencies']
  if (isData(dependencies) && its in dependencies) return 'has'
  const known = parsed(piece.packageJson)!
  const without = Object.fromEntries(
    Object.entries(known['dependencies'] as Data).filter(([name]) => name !== its),
  )
  return sameDependencies(packageJson, { ...known, dependencies: without })
    ? 'plain'
    : 'other'
}

/** `stateOf`, for package.json as text; none, or not JSON, is `other`. */
export const stateOfText = (piece: Optional, packageJson: string | null) =>
  stateOf(piece, packageJson === null ? null : parsed(packageJson))

/**
 * The two files that give a plain app a piece: its own package.json, everything in it kept but its
 * dependencies, which are the piece's; and the piece's lockfile as it came, since `npm ci` never
 * compares its name with package.json's (measured 2026-12-22).
 */
export const filesOf = (
  piece: Optional,
  packageJson: string,
): { path: string; content: string }[] => {
  const { dependencies } = parsed(piece.packageJson)!
  return [
    {
      path: PACKAGE_FILE,
      content: `${JSON.stringify({ ...parsed(packageJson), dependencies }, null, 2)}\n`,
    },
    { path: LOCK_FILE, content: piece.lockfile },
  ]
}

/** The knowledge pack as the lead reads it: then the guide of each piece this app has. */
export const withGuides = (pack: string, optional: Optional[], packageJson: unknown) =>
  [
    pack,
    ...optional
      .filter((piece) => stateOf(piece, packageJson) === 'has')
      .map(({ name, guide }) => `## ${name}\n\n${guide}`),
  ].join('\n\n')
