/** A piece's guide, by its folder's name: read by the builder of an app that has its package. */
export interface Guided {
  name: string
  /** Where the pack has it, as the pack's own text points to it. */
  path: string
  /** SKILL.md without its front matter, as the lead reads it; or GUIDE.md or EXTRAS.md, whole. */
  guide: string
  /**
   * GUIDE.md: how to use the piece, setting by setting; EXTRAS.md: what few apps need of it. For whoever builds,
   * never the planner, which says what an app does and not how its pages are put together.
   */
  builder?: true
  /**
   * EXTRAS.md's: the version of the package that it tells of (`isAlike`). An app made earlier stays on its own, and would
   * be told of things it does not have.
   */
  version?: string
}

/**
 * PIECES AN APP HAS ONLY IF IT NEEDS THEM (better apps, Task 7). The lead may never add a package,
 * and nothing here can work out a lockfile (FE-32), so each piece comes from the platform with both
 * package files made beforehand, and our server, never a model, commits them. An app's own
 * package.json says whether it has one.
 */
export interface Optional extends Guided {
  /** What it is for, as the planner reads it. */
  description: string
  /** The blueprint's own package.json with this piece's package added, and its lockfile. */
  packageJson: string
  /** Ours to commit, whole: never a model's, a log's or the page's. */
  lockfile: string
}

export const PACKAGE_FILE = 'package.json'
export const LOCK_FILE = 'package-lock.json'
const FOLDER = 'optional/'

/**
 * THE PIECES EVERY NEW APP HAS (Task 8): the platform serves the guide of each here, a second and a third one
 * for a piece that needs them, and no more.
 */
const INSTALLED = /^pieces\/([^/]+)\/SKILL\.md$/

export const SIGNIN_PACKAGE = 'ubc-manifest-signin'
export const LIVE_PACKAGE = 'ubc-manifest-live'
export const COMPONENTS_PACKAGE = 'ubc-web-components'
/** The pieces whose package is not `ubc-manifest-` and their name, a line each. */
const PACKAGES = new Map([['components', COMPONENTS_PACKAGE]])
/** The package a piece installs: *live* is `ubc-manifest-live`. */
export const packageOfPiece = (name: string) =>
  PACKAGES.get(name) ?? `ubc-manifest-${name}`

/** An object of a JSON text: neither a list nor null. */
export type Data = Record<string, unknown>
export const isData = (value: unknown): value is Data =>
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

/** SKILL.md's front matter and what follows it; null when either is missing. */
function skillOf(skill: string): { front: string; guide: string } | null {
  const [, front, body] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(skill) ?? []
  const guide = body?.trim() ?? ''
  return front === undefined || guide === '' ? null : { front, guide }
}

/** One piece, or null when any part of it is missing or cannot be read. */
function pieceFrom(folder: string, files: Map<string, string>): Optional | null {
  const skill = files.get('SKILL.md')
  const packageJson = files.get(PACKAGE_FILE)
  const lockfile = files.get(LOCK_FILE)
  if (skill === undefined || packageJson === undefined || lockfile === undefined)
    return null
  const read = skillOf(skill)
  if (read === null) return null
  const description = valueOf(read.front, 'description')
  if (valueOf(read.front, 'name') !== folder || description === null) return null
  const dependencies = parsed(packageJson)?.['dependencies']
  if (!isData(dependencies) || !(packageOfPiece(folder) in dependencies)) return null
  if (parsed(lockfile) === null) return null
  const path = `${FOLDER}${folder}/SKILL.md`
  return { name: folder, path, description, guide: read.guide, packageJson, lockfile }
}

/** Whether a file of the knowledge pack belongs to a piece, so is no part of the pack's text. */
export const isPiece = (path: string) =>
  path.startsWith(FOLDER) || path.startsWith('pieces/')

/** The version of a package that a new app has: by the package.json of any optional piece, which is the blueprint's. */
function versionIn(files: { path: string; content: string }[], name: string) {
  for (const { path, content } of files) {
    if (!path.startsWith(FOLDER) || !path.endsWith(`/${PACKAGE_FILE}`)) continue
    const version = versionOf(parsed(content), name)
    if (version !== undefined) return version
  }
  return undefined
}

/** The guides of the pieces every new app has. One we cannot read is left out, and said by its name alone. */
export const installedIn = (files: { path: string; content: string }[]): Guided[] =>
  files.flatMap(({ path, content }) => {
    const name = INSTALLED.exec(path)?.[1]
    if (name === undefined) return []
    const guide = skillOf(content)?.guide
    if (guide !== undefined) {
      const more = (file: string) => {
        const its = `pieces/${name}/${file}`
        const text = files.find((one) => one.path === its)?.content.trim()
        return text ? [{ name, path: its, guide: text, builder: true as const }] : []
      }
      const version = versionIn(files, packageOfPiece(name))
      return [
        { name, path, guide },
        ...more('GUIDE.md'),
        // With no version known, nobody could say which apps it is true of.
        ...(version === undefined
          ? []
          : more('EXTRAS.md').map((one) => ({ ...one, version }))),
      ]
    }
    console.warn(`An installed piece's guide cannot be read, and is left out: ${name}`)
    return []
  })

/** The pack's pieces. One that is not whole is left out, and said by its name alone. */
export function optionalIn(files: { path: string; content: string }[]): Optional[] {
  const folders = new Map<string, Map<string, string>>()
  for (const { path, content } of files) {
    if (!path.startsWith(FOLDER)) continue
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

/** The names of the packages an app has, by its own package.json; none when we cannot read it. */
export function packagesOf(packageJson: unknown): string[] {
  const dependencies = isData(packageJson) ? packageJson['dependencies'] : null
  return isData(dependencies) ? Object.keys(dependencies) : []
}

/** The version of a package as its dependencies name it. */
export const versionOf = (packageJson: unknown, name: string): string | undefined => {
  const dependencies = isData(packageJson) ? packageJson['dependencies'] : null
  const version = isData(dependencies) ? dependencies[name] : undefined
  return typeof version === 'string' ? version : undefined
}

/** package.json, from its text; null for none, or not JSON. */
export const packageFrom = (text: string | null): unknown =>
  text === null ? null : parsed(text)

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
  const its = packageOfPiece(piece.name)
  if (packagesOf(packageJson).includes(its)) return 'has'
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
  stateOf(piece, packageFrom(packageJson))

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

/** What the planner is shown of them: the first guide of each. */
export const forPlanner = (pieces: Guided[]) => pieces.filter(({ builder }) => !builder)

/** The knowledge pack, then these guides. */
export const withAll = (pack: string, pieces: Guided[]) =>
  [pack, ...pieces.map(({ path, guide }) => `## ${path}\n\n${guide}`)].join('\n\n')

/**
 * Whether a guide to one version holds for the other: only their last number may differ, for that one moves with
 * a mended fault, and the one before it with something new. A candidate (`-rc.1`) is like itself alone.
 */
function isAlike(one: string, other: string | undefined): boolean {
  const line = (version: string) => /^(\d+\.\d+)\.\d+$/.exec(version)?.[1] ?? version
  return other !== undefined && line(one) === line(other)
}

/** The guides of the pieces this app has, at the version it has. */
export function piecesOf(pieces: Guided[], packageJson: unknown): Guided[] {
  const has = packagesOf(packageJson)
  return pieces.filter(({ name, version }) => {
    const its = packageOfPiece(name)
    return (
      has.includes(its) &&
      (version === undefined || isAlike(version, versionOf(packageJson, its)))
    )
  })
}

/** The knowledge pack as an app's builder reads it: then the guide of each piece this app has. */
export const withGuides = (pack: string, pieces: Guided[], packageJson: unknown) =>
  withAll(pack, piecesOf(pieces, packageJson))
