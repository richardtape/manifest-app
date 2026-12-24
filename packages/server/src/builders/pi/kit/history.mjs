/**
 * THE APP AT A COMMIT, for our server (builders/pi/workspace.ts). It runs as pi's user, before pi does. What
 * another commit changes is merge.mjs's.
 *
 *   history.mjs begin <commit>       the workspace becomes the app at that commit
 *   history.mjs base <old> <new>     only the history: the workspace already has the new one, or later work
 *
 * What the app holds at a commit is our server's own word, in /job, which is root's: apps/<commit>.json names
 * each file, and files/<hash> has its bytes. pi's git is never asked. It is written afresh each time, for pi
 * to read: the app as it was, then as it is now, and pi's own work not yet committed.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

/**
 * `mirror`: where npm installs from here; the platform's, when it is not said.
 *
 * @typedef {{ app: string, job: string, git: string, scratch: string, mirror?: string }} Where
 */
/** @returns {Where} */
export const inTheImage = () => ({
  app: '/workspace',
  job: '/job',
  git: '/usr/bin/git',
  scratch: tmpdir(),
  // As the image was built, which is what npm in it goes by.
  mirror: process.env.NPM_CONFIG_REGISTRY || undefined,
})

/** Nothing here waits for ever on what pi left. */
export const PATIENT = { timeout: 30_000, killSignal: 'SIGKILL' }

/**
 * None of pi's settings, nor anybody's: only what is written here. And no work of git's own in the background: it
 * begins after a commit and goes on after git has ended, and its lock comes and goes as we copy what git made.
 */
export const ENV = {
  PATH: process.env.PATH,
  HOME: '/nonexistent',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Manifest',
  GIT_AUTHOR_EMAIL: 'manifest@example.invalid',
  GIT_COMMITTER_NAME: 'Manifest',
  GIT_COMMITTER_EMAIL: 'manifest@example.invalid',
  GIT_CONFIG_COUNT: '2',
  GIT_CONFIG_KEY_0: 'maintenance.auto',
  GIT_CONFIG_VALUE_0: 'false',
  GIT_CONFIG_KEY_1: 'gc.auto',
  GIT_CONFIG_VALUE_1: '0',
}
export const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const listOf = ({ job }, commit) =>
  JSON.parse(readFileSync(join(job, 'apps', `${commit}.json`), 'utf8'))
export const kept = ({ job }, hash) => readFileSync(join(job, 'files', hash))

/** A folder of our own while `work` runs. */
export function within({ scratch }, work) {
  const folder = mkdtempSync(join(scratch, 'history-'))
  try {
    return work(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

function lay(where, folder, list) {
  for (const [path, hash] of Object.entries(list)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), kept(where, hash))
  }
}

/** A git folder with these, a commit each. */
function historyIn(where, folder, commits) {
  const tree = join(folder, 'tree')
  const run = (...args) => {
    const done = spawnSync(where.git, args, {
      ...PATIENT,
      cwd: tree,
      env: ENV,
      stdio: 'ignore',
    })
    if (done.status !== 0) throw new Error(`git ${args[0]} did not work`)
  }
  mkdirSync(tree)
  run('init', '-q', '--template=', '--initial-branch=main')
  for (const [list, message] of commits) {
    for (const name of readdirSync(tree))
      if (name !== '.git') rmSync(join(tree, name), { recursive: true })
    lay(where, tree, list)
    // Those .gitignore names too: the app has them.
    run('add', '--all', '--force', '.')
    run('commit', '-q', '--allow-empty', '-m', message)
  }
  return join(tree, '.git')
}

/** How often a folder is removed again when something in it was made meanwhile, and how long between. */
const AGAIN = 40
const A_MOMENT_MS = 25
const moment = () =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, A_MOMENT_MS)

/**
 * A folder of pi's gone, or a file. pi's own git may still be at some work of its own in there, which it began by
 * itself after a commit: what it makes or takes away as we remove the rest is no failure, and it ends soon.
 */
function gone(path) {
  for (let n = 1; ; n += 1)
    try {
      return rmSync(path, { recursive: true, force: true })
    } catch (error) {
      if (n === AGAIN || !['ENOTEMPTY', 'ENOENT', 'EEXIST'].includes(error.code))
        throw error
      moment()
    }
}

function replaceGit({ app }, made) {
  gone(join(app, '.git'))
  cpSync(made, join(app, '.git'), { recursive: true })
}

/** The two commits pi may read, made and then put in the place of pi's own. `first`: what else is done. */
export function withHistory(where, was, now, first) {
  within(where, (folder) => {
    const made = historyIn(where, folder, [
      [was, GIVEN],
      [now, 'The app as it is now'],
    ])
    first(() => replaceGit(where, made))
  })
}

const GIVEN = 'The app as it was given to us'

/** @param {string} to @param {Where} where */
export function begin(to, where = inTheImage()) {
  const list = listOf(where, to)
  // By its bytes: a name pi gave need not be text, and would be left behind.
  for (const name of readdirSync(where.app, { encoding: 'buffer' }))
    gone(Buffer.concat([Buffer.from(`${where.app}/`), name]))
  lay(where, where.app, list)
  within(where, (folder) => replaceGit(where, historyIn(where, folder, [[list, GIVEN]])))
}

/** @param {string} from @param {string} to @param {Where} where */
export const base = (from, to, where = inTheImage()) =>
  withHistory(where, listOf(where, from), listOf(where, to), (last) => last())

if (import.meta.main) {
  const [command, one, other] = process.argv.slice(2)
  if (command === 'begin') begin(one)
  else if (command === 'base') base(one, other)
  else process.exit(2)
}
