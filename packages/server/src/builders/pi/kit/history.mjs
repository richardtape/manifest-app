/**
 * THE APP AT A COMMIT, AND ANOTHER BROUGHT IN, for our server (builders/pi/workspace.ts). It runs as pi's
 * user, before pi does.
 *
 *   history.mjs begin <commit>       the workspace becomes the app at that commit
 *   history.mjs merge <old> <new>    pi's work on the old one is kept, and the new one brought in
 *
 * What the app holds at a commit is our server's own word, in /job, which is root's: apps/<commit>.json names
 * each file, and files/<hash> has its bytes. pi's git is never asked. It is written afresh each time, for pi
 * to read: the app as it was, then as it is now, and pi's own work not yet committed.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { npmsOwn } from './mirror.mjs'

/** @typedef {{ app: string, job: string, git: string, scratch: string }} Where */
/** @returns {Where} */
const inTheImage = () => ({
  app: '/workspace',
  job: '/job',
  git: '/usr/bin/git',
  scratch: tmpdir(),
})
const LOCK_FILE = 'package-lock.json'
/** Over this it is no file of an app's, and is not read: it is left as it is, and named. */
const MOST_BYTES = 8 * 1024 * 1024

/** None of pi's settings, nor anybody's: only what is written here. */
const ENV = {
  PATH: process.env.PATH,
  HOME: '/nonexistent',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Manifest',
  GIT_AUTHOR_EMAIL: 'manifest@example.invalid',
  GIT_COMMITTER_NAME: 'Manifest',
  GIT_COMMITTER_EMAIL: 'manifest@example.invalid',
}
const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex')
const listOf = ({ job }, commit) =>
  JSON.parse(readFileSync(join(job, 'apps', `${commit}.json`), 'utf8'))
const kept = ({ job }, hash) => readFileSync(join(job, 'files', hash))

/** A folder of our own while `work` runs. */
function within({ scratch }, work) {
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
    const done = spawnSync(where.git, args, { cwd: tree, env: ENV, stdio: 'ignore' })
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

function replaceGit({ app }, made) {
  rmSync(join(app, '.git'), { recursive: true, force: true })
  cpSync(made, join(app, '.git'), { recursive: true })
}

const GIVEN = 'The app as it was given to us'

/** @param {string} to @param {Where} where */
export function begin(to, where = inTheImage()) {
  const list = listOf(where, to)
  // By its bytes: a name pi gave need not be text, and would be left behind.
  for (const name of readdirSync(where.app, { encoding: 'buffer' }))
    rmSync(Buffer.concat([Buffer.from(`${where.app}/`), name]), {
      recursive: true,
      force: true,
    })
  lay(where, where.app, list)
  within(where, (folder) => replaceGit(where, historyIn(where, folder, [[list, GIVEN]])))
}

/** What is at a path of the workspace, never through a link. `leaving`: files about to be deleted. */
function look(app, path, leaving) {
  const parts = path.split('/')
  for (let n = 1; n <= parts.length; n += 1) {
    const here = parts.slice(0, n).join('/')
    const is = lstatSync(join(app, here), { throwIfNoEntry: false })
    if (is === undefined) return { is: 'nothing' }
    if (n < parts.length) {
      if (is.isDirectory()) continue
      return { is: leaving.has(here) ? 'nothing' : 'other' }
    }
    if (is.isDirectory())
      return { is: allLeaving(app, here, leaving) ? 'nothing' : 'other' }
    if (!is.isFile() || is.size > MOST_BYTES) return { is: 'other' }
    return { is: 'file', bytes: readFileSync(join(app, here)), mode: is.mode & 0o777 }
  }
}

const allLeaving = (app, folder, leaving) =>
  readdirSync(join(app, folder), { withFileTypes: true }).every((entry) => {
    const path = `${folder}/${entry.name}`
    return entry.isDirectory() ? allLeaving(app, path, leaving) : leaving.has(path)
  })

/** Both sides' changes to one file; `clean` false when they overlap; null when it is no text. */
function bothIn(where, ours, before, theirs) {
  return within(where, (folder) => {
    const files = Object.entries({ ours, before, theirs }).map(([name, bytes]) => {
      writeFileSync(join(folder, name), bytes)
      return name
    })
    const names = ['ours, not saved yet', 'the app as it was', 'the app as it is now']
    const done = spawnSync(
      where.git,
      ['merge-file', '-p', ...names.flatMap((name) => ['-L', name]), ...files],
      // Its own folder is the ceiling, so no repository around it is looked for.
      {
        cwd: folder,
        env: { ...ENV, GIT_CEILING_DIRECTORIES: where.scratch },
        maxBuffer: 4 * MOST_BYTES,
      },
    )
    // How many places overlap, 127 at most; above it, it could not.
    return done.status === null || done.status > 127
      ? null
      : { bytes: done.stdout, clean: done.status === 0 }
  })
}

/** What to write and delete for the workspace to have both, and where the two overlap. */
function planned(where, was, now) {
  const paths = [...new Set([...Object.keys(was), ...Object.keys(now)])]
    .filter((path) => was[path] !== now[path])
    .sort()
  const writes = []
  const overlaps = []
  const leaving = new Map()
  const asCompared = (path, bytes) =>
    path === LOCK_FILE ? Buffer.from(npmsOwn(bytes.toString('utf8'))) : bytes
  const gone = (path) => now[path] === undefined
  // Theirs that went, first: another of theirs may take the place.
  for (const path of paths.filter(gone)) {
    const ours = look(where.app, path, leaving)
    if (ours.is === 'file' && hashOf(asCompared(path, ours.bytes)) === was[path])
      leaving.set(path, ours)
    else if (ours.is !== 'nothing') overlaps.push(path)
  }
  for (const path of paths.filter((one) => !gone(one))) {
    const theirs = kept(where, now[path])
    const ours = look(where.app, path, leaving)
    if (ours.is === 'other') overlaps.push(path)
    else if (ours.is === 'nothing') {
      writes.push({ path, bytes: theirs })
      // We had deleted it, and they went on with it: it comes back, to be decided.
      if (was[path] !== undefined) overlaps.push(path)
    } else {
      const bytes = asCompared(path, ours.bytes)
      const hash = hashOf(bytes)
      if (hash === now[path]) continue
      if (hash === was[path]) {
        writes.push({ path, bytes: theirs, had: ours })
        continue
      }
      const before = was[path] === undefined ? Buffer.alloc(0) : kept(where, was[path])
      const both = bothIn(where, bytes, before, theirs)
      if (both === null || !both.clean) overlaps.push(path)
      if (both !== null) writes.push({ path, bytes: both.bytes, had: ours })
    }
  }
  return { writes, leaving, overlaps: overlaps.sort() }
}

/** All of it, or none. */
function apply(app, { writes, leaving }, last) {
  const undo = []
  const write = (path, bytes, mode = 0o644) => {
    const to = join(app, path)
    let made = dirname(to)
    while (!existsSync(dirname(made))) made = dirname(made)
    if (!existsSync(dirname(to))) {
      undo.push(() => rmSync(made, { recursive: true, force: true }))
      mkdirSync(dirname(to), { recursive: true })
    }
    const beside = join(dirname(to), `.mfa-pi-${process.pid}`)
    try {
      writeFileSync(beside, bytes, { mode })
      renameSync(beside, to)
    } finally {
      rmSync(beside, { force: true })
    }
  }
  const back = (path, had) =>
    undo.push(() => {
      if (had === undefined) rmSync(join(app, path), { force: true })
      else write(path, had.bytes, had.mode)
    })
  try {
    for (const [path, had] of leaving) {
      back(path, had)
      rmSync(join(app, path))
      let folder = dirname(path)
      while (folder !== '.' && readdirSync(join(app, folder)).length === 0) {
        rmdirSync(join(app, folder))
        folder = dirname(folder)
      }
    }
    for (const { path, bytes, had } of writes) {
      back(path, had)
      write(path, bytes, had?.mode)
    }
    last()
  } catch (error) {
    // As far as it can be: one that cannot be put back must not keep the others from it.
    for (const one of undo.reverse())
      try {
        one()
      } catch {
        // It was never changed, for the same reason that it cannot be now.
      }
    throw error
  }
}

/**
 * Asked again after a stop in its middle, it finishes: what was done already is then the same on both sides.
 *
 * @param {string} from @param {string} to @param {Where} where
 */
export function merge(from, to, where = inTheImage()) {
  const was = listOf(where, from)
  const now = listOf(where, to)
  const plan = planned(where, was, now)
  within(where, (folder) => {
    const made = historyIn(where, folder, [
      [was, GIVEN],
      [now, 'The app as it is now'],
    ])
    apply(where.app, plan, () => replaceGit(where, made))
  })
  return { overlaps: plan.overlaps }
}

if (import.meta.main) {
  const [command, one, other] = process.argv.slice(2)
  if (command === 'begin') {
    begin(one)
    console.log(JSON.stringify({ begun: one }))
  } else if (command === 'merge') console.log(JSON.stringify(merge(one, other)))
  else process.exit(2)
}
