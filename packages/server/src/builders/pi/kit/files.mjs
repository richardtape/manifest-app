/**
 * THE WORKSPACE'S FILES, IN AND OUT, for our server (builders/pi/place.ts, workspace.ts). What it says of the
 * workspace is only pi's word: it runs as pi's user, beside whatever pi left running, so our server
 * checks each line again (stranger.ts).
 *
 *   files.mjs put <folder>     writes what standard input names, in that folder alone
 *   files.mjs list <commit>    a line of JSON for each file, but what .gitignore leaves out
 *   files.mjs base             which commit the workspace is on, and the app's files at it
 */
import { spawnSync } from 'node:child_process'
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, normalize, sep } from 'node:path'
import { ENV } from './history.mjs'

const JOB = '/job'
/** The most the platform takes of one file: a larger one is told by its size. */
const MOST_BYTES = 2 * 1024 * 1024
const MOST_FILES = 20_000
const MOST_DEEP = 64
/** For git to read .gitignore, each time it is asked: pi may write one that takes for ever. */
const PATIENCE_MS = 10_000
/** What npm installs, and pi's own git: never the app's, whatever .gitignore says. */
const NEVER = new Set(['node_modules', '.git'])

/**
 * Which of these .gitignore leaves out, as git itself reads it. The repository it is asked in is an empty one
 * of the image's, so nothing pi set in its own (excludes, a watcher, a hook) is read or run.
 * Null: it did not come back in time.
 */
function ignored(app, paths, git, none, patience) {
  if (paths.length === 0) return new Set()
  const asked = spawnSync(git, ['check-ignore', '--no-index', '-z', '--stdin'], {
    cwd: app,
    // `./`, since a name may begin with a colon, which git would read as an instruction.
    input: paths.map((path) => `./${path}\0`).join(''),
    maxBuffer: 512 * 1024 * 1024,
    timeout: patience,
    killSignal: 'SIGKILL',
    env: { ...ENV, GIT_DIR: none, GIT_WORK_TREE: app },
  })
  if (asked.error?.code === 'ETIMEDOUT') return null
  // 1 is "none of them".
  if (asked.status !== 0 && asked.status !== 1)
    throw new Error('git could not read .gitignore')
  return new Set(
    asked.stdout
      .toString('utf8')
      .split('\0')
      .map((path) => path.slice(2)),
  )
}

/** One file, never through a link, and never waiting for a pipe's other end. Null when it has gone since it was seen. */
function fileAt(app, path) {
  let from
  try {
    from = openSync(
      join(app, path),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    )
    const { size } = fstatSync(from)
    if (size > MOST_BYTES) return { path, size }
    // One byte more than there may be, so that a file still growing is seen to be over.
    const bytes = Buffer.alloc(MOST_BYTES + 1)
    let read = 0
    for (let n = 1; n > 0 && read < bytes.length; read += n)
      n = readSync(from, bytes, read, bytes.length - read, null)
    return read > MOST_BYTES
      ? { path, size: Math.max(read, fstatSync(from).size) }
      : { path, bytes: bytes.toString('base64', 0, read) }
  } catch (error) {
    return error.code === 'ENOENT' ? null : { path, kind: 'unreadable' }
  } finally {
    if (from !== undefined) closeSync(from)
  }
}

/**
 * What keeps git from reading a folder's .gitignore: it waits at a pipe, and reads any size to its end. Null
 * when there is none, or it is a plain file of an app's size.
 */
function badIgnore(app, folder) {
  const path = folder === '' ? '.gitignore' : `${folder}/.gitignore`
  const is = lstatSync(join(app, path), { throwIfNoEntry: false })
  if (is === undefined) return null
  if (!is.isFile()) return { path, kind: 'ignore' }
  return is.size > MOST_BYTES ? { path, size: is.size } : null
}

/**
 * Every file of the app, a folder's whole level at a time, so that a folder left out is never looked into.
 * `known`: the app's own files, which stay the app's though .gitignore names them, as in git.
 *
 * @param {string} app
 * @param {Record<string, string>} known
 * @returns {Generator<{ path?: string, bytes?: string, size?: number, kind?: string }>}
 */
export function* listing(
  app,
  known,
  {
    git = '/usr/bin/git',
    none = '/opt/manifest-pi/none/.git',
    most = MOST_FILES,
    patience = PATIENCE_MS,
  } = {},
) {
  const above = new Set()
  for (const path of Object.keys(known))
    for (let up = dirname(path); up !== '.'; up = dirname(up)) above.add(up)
  let level = ['']
  let count = 0
  for (let deep = 0; level.length > 0; deep += 1) {
    const found = []
    for (const folder of level) {
      let entries
      try {
        const bad = badIgnore(app, folder)
        if (bad !== null) {
          // Nothing in it can be told from what it leaves out: pi mends it first.
          yield bad
          continue
        }
        entries = readdirSync(join(app, folder), {
          withFileTypes: true,
          encoding: 'buffer',
        })
      } catch (error) {
        if (error.code !== 'ENOENT' || folder === '')
          yield { path: folder, kind: 'unreadable' }
        continue
      }
      for (const entry of entries) {
        const name = entry.name.toString('utf8')
        if (NEVER.has(name.toLowerCase())) continue
        const path = folder === '' ? name : `${folder}/${name}`
        // A name that is no text cannot be asked for by it, nor sent.
        if (!Buffer.from(name).equals(entry.name)) yield { path, kind: 'name' }
        else found.push({ path, entry })
      }
    }
    const out = ignored(
      app,
      found.map(({ path }) => path),
      git,
      none,
      patience,
    )
    if (out === null) return void (yield { kind: 'slow' })
    level = []
    for (const { path, entry } of found) {
      if (entry.isDirectory()) {
        if (out.has(path) && !above.has(path)) continue
        if (deep < MOST_DEEP) level.push(path)
        else yield { path, kind: 'deep' }
        continue
      }
      if (out.has(path) && !Object.hasOwn(known, path)) continue
      count += 1
      if (count > most) return void (yield { kind: 'many' })
      if (entry.isSymbolicLink()) yield { path, kind: 'link' }
      else if (entry.isFile()) {
        const its = fileAt(app, path)
        if (its !== null) yield its
      } else yield { path, kind: 'other' }
    }
  }
}

/** Lines cut at a line feed alone: a path may hold what readline takes for the end of one. */
async function* linesIn(from) {
  let rest = []
  for await (const part of from) {
    let begun = 0
    for (let at = part.indexOf(10); at !== -1; at = part.indexOf(10, begun)) {
      yield Buffer.concat([...rest, part.subarray(begun, at)]).toString('utf8')
      rest = []
      begun = at + 1
    }
    rest.push(part.subarray(begun))
  }
}

/** Where a new file goes, with its folders made: only within `root`, wherever pi's links lead. */
function placeFor(path, root) {
  if (
    typeof path !== 'string' ||
    path !== normalize(path) ||
    !path.startsWith(root + sep)
  )
    throw new Error('a path outside the folder')
  const folder = dirname(path)
  let there = folder
  while (!existsSync(there)) there = dirname(there)
  const real = realpathSync(there)
  const top = realpathSync(root)
  if (real !== top && !real.startsWith(top + sep))
    throw new Error('a path that leads out of the folder')
  mkdirSync(folder, { recursive: true })
  return path
}

/**
 * `{"path","bytes"}` a line, then `{"end": how many}`. Each is whole or not there: written beside, then
 * moved, which takes the place of a link and never follows it.
 *
 * @param {AsyncIterable<Uint8Array>} from
 * @param {string} root
 */
export async function put(from, root) {
  let count = 0
  for await (const line of linesIn(from)) {
    const { path, bytes, end } = JSON.parse(line)
    if (end !== undefined) {
      if (end !== count) throw new Error('not every file came')
      return count
    }
    const to = placeFor(path, root)
    // By a name our server knows (stranger.ts), should a stop come just here.
    const beside = join(dirname(to), `.mfa-pi-${process.pid}`)
    writeFileSync(beside, Buffer.from(bytes, 'base64'))
    renameSync(beside, to)
    count += 1
  }
  throw new Error('the end did not come')
}

/** The app's files at a commit, each by the hash its bytes are kept under. */
const listOf = (commit) => JSON.parse(readFileSync(`${JOB}/apps/${commit}.json`, 'utf8'))

/** As much as the reader takes, and no more held. */
const say = (line) =>
  new Promise((done) => {
    if (process.stdout.write(`${JSON.stringify(line)}\n`)) done()
    else process.stdout.once('drain', done)
  })

if (import.meta.main) {
  const [command, what] = process.argv.slice(2)
  if (command === 'put') await say({ put: await put(process.stdin, what) })
  else if (command === 'list') {
    lstatSync('/workspace')
    let count = 0
    for (const line of listing('/workspace', listOf(what))) {
      await say(line)
      count += 1
    }
    // So that a list cut off is never taken for an app with fewer files.
    await say({ end: count })
  } else if (command === 'base') {
    let at = null
    try {
      at = readFileSync(`${JOB}/app`, 'utf8')
    } catch (error) {
      // Only that there is none is a no: our server begins the workspace anew at that, and empties it.
      if (error.code !== 'ENOENT') throw error
    }
    await say(at === null ? { commit: null } : { commit: at, files: listOf(at) })
  } else process.exit(2)
}
