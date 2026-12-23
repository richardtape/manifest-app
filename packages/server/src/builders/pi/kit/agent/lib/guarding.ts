import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

/**
 * A HELP TO PI, AND NEVER THE CONTROL: it says at once what our server would send back at the end. It sees
 * only pi's `write` and `edit`, and nothing that a command writes. What holds is our server's own check of
 * every file (build/checks/files.ts); a test gives both the same paths.
 */
const BUILD =
  'the blueprint owns how the app is built: never a Dockerfile, an .npmrc, or a build block in manifest.yaml'
const SECRETS = [
  /\bmft_[A-Za-z0-9]/,
  /\bsk-[A-Za-z0-9]/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
]
/** Where pi keeps the scripts it tries the app with. */
const ITS_OWN = ['/tmp']

/** Where a path really leads: links are followed as far as the path is there. */
function leadsTo(path: string): string {
  let there = path
  while (!existsSync(there) && there !== dirname(there)) there = dirname(there)
  return join(realpathSync(there), relative(there, path))
}
const within = (path: string, folder: string) =>
  path === folder || path.startsWith(folder + sep)

const nameIn = (yaml: string) =>
  /^name:[ \t]*(["']?)([^"'#\s]+)\1[ \t]*(?:#.*)?\r?$/m.exec(yaml)?.[2]

function buildsItself(yaml: string): boolean {
  if (/^runtime:\s*\{[^}]*\bbuild\s*:/m.test(yaml)) return true
  let inRuntime = false
  for (const line of yaml.split('\n')) {
    if (/^\S/.test(line)) inRuntime = /^runtime\s*:/.test(line)
    else if (inRuntime && /^\s+build\s*:/.test(line)) return true
  }
  return false
}

function pathRefused(path: string): string | null {
  const parts = path.toLowerCase().split('/')
  if (parts.includes('.git')) return 'nothing in .git is ours to write'
  if (parts.includes('node_modules'))
    return 'node_modules is what npm installs: change package.json with npm install'
  const name = basename(path)
  if (name === 'Dockerfile' || name === '.npmrc') return `${BUILD} (${name})`
  if (name.toLowerCase() === 'npm-shrinkwrap.json')
    return 'npm-shrinkwrap.json is never written: package-lock.json is the lockfile'
  if (path === 'package-lock.json')
    return 'package-lock.json is never written by hand: npm install writes it'
  if (path === 'docs/plan.md' || path === 'docs/stories.md')
    return `${path} is what we agreed with them: build to it, and never change it`
  return null
}

interface Input {
  path?: unknown
  content?: unknown
  edits?: { oldText?: unknown; newText?: unknown }[]
}

/** The file as this would leave it. An edit pi itself will refuse is read as changing nothing. */
function leaves(tool: string, input: Input, was: string): string {
  if (tool === 'write') return String(input.content ?? '')
  return (Array.isArray(input.edits) ? input.edits : []).reduce(
    (text, { oldText, newText }) =>
      typeof oldText === 'string' && typeof newText === 'string'
        ? text.replace(oldText, () => newText)
        : text,
    was,
  )
}

/** Why pi may not write this, or null. */
export function writeRefused(
  tool: string,
  input: Input,
  app: string,
  itsOwn = ITS_OWN,
): string | null {
  if (typeof input.path !== 'string') return null
  // pi takes a path with an `@` before it, as some models write one.
  const target = resolve(app, input.path.trim().replace(/^@/, ''))
  const real = leadsTo(target)
  const root = leadsTo(app)
  if (!within(real, root))
    return itsOwn.some((folder) => within(real, leadsTo(folder)))
      ? null
      : `${input.path} is outside the app: we change only its own files`
  const path = relative(root, real)
  const why = pathRefused(path)
  if (why !== null) return why
  const was = existsSync(real) ? readFileSync(real, 'utf8') : ''
  const is = leaves(tool, input, was)
  if (SECRETS.some((shape) => shape.test(is)))
    return 'a value shaped like a secret: never put one in a file. Declare its name in manifest.yaml, and ask for it with ask_instructor'
  if (path !== 'manifest.yaml') return null
  if (buildsItself(is)) return BUILD
  const name = nameIn(was)
  return name !== undefined && nameIn(is) !== name
    ? `manifest.yaml's name stays exactly ${name}: it is the app's address, and it never changes`
    : null
}
