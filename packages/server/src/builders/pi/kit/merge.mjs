/**
 * ANOTHER COMMIT BROUGHT IN, for our server (builders/pi/workspace.ts), with pi's unsaved work kept. It runs as
 * pi's user, before pi does. What each commit holds is in /job (history.mjs).
 *
 *   merge.mjs plan <old> <new>            what to write and delete, which our server records in /job/merge.json; or
 *                                         `unfinished`, another that was recorded, which is to be done first
 *   merge.mjs apply <old> <new>           does what is recorded there
 *   merge.mjs aside <old> <new> <path>    whether pi's own change to that path would be set aside by the next
 *   merge.mjs take <old> <new> <path>     the new one's file at that path, whatever pi has there
 */
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import {
  ENV,
  hashOf,
  inTheImage,
  kept,
  listOf,
  PATIENT,
  within,
  withHistory,
} from './history.mjs'
import { npmsOwn } from './mirror.mjs'

/** @typedef {import('./history.mjs').Where} Where */
const LOCK_FILE = 'package-lock.json'
/** Over this it is no file of an app's, and is not read: it is left as it is, and named. */
const MOST_BYTES = 8 * 1024 * 1024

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

/** Whose each part is, as our merge marks one that overlaps. Our server looks for these before it saves. */
const NAMES = ['ours, not saved yet', 'the app as it was', 'the app as it is now']
export const MARKS = [`<<<<<<< ${NAMES[0]}`, `>>>>>>> ${NAMES[2]}`]

/** Both sides' changes to one file; `clean` false when they overlap; null when it is no text. */
function bothIn(where, ours, before, theirs) {
  return within(where, (folder) => {
    const files = Object.entries({ ours, before, theirs }).map(([name, bytes]) => {
      writeFileSync(join(folder, name), bytes)
      return name
    })
    const done = spawnSync(
      where.git,
      ['merge-file', '-p', ...NAMES.flatMap((name) => ['-L', name]), ...files],
      // Its own folder is the ceiling, so no repository around it is looked for.
      {
        cwd: folder,
        env: { ...ENV, GIT_CEILING_DIRECTORIES: where.scratch },
        ...PATIENT,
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
    path === LOCK_FILE
      ? Buffer.from(npmsOwn(bytes.toString('utf8'), where.mirror))
      : bytes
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
function allOrNone(app, { writes, leaving }, last) {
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

/** What is at a path by its hash; null for nothing, and `other` for what is no plain file. */
function stateOf({ app }, path, leaving) {
  const { is, bytes } = look(app, path, leaving)
  return is === 'file' ? hashOf(bytes) : is === 'nothing' ? null : 'other'
}

/** What our server recorded of a step, from that commit; else null. */
function recordOf({ job }, file, from) {
  const path = join(job, file)
  const its = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
  return its?.from === from ? its : null
}
/** The merge our server recorded last, and has not yet heard to be done; else null. */
function recorded(where, from, to) {
  const its = recordOf(where, 'merge.json', from)
  return its?.to === to ? its : null
}

/**
 * Another merge from the same commit, which our server recorded and never heard to be done: it may stand half done in
 * the workspace, its marks too, and a merge made on top of that would put marks within marks. So it is finished
 * first. Null when there is none.
 *
 * @param {string} from @param {string} to @param {Where} where
 */
export function unfinished(from, to, where = inTheImage()) {
  const its = recordOf(where, 'merge.json', from)
  return its === null || its.to === to
    ? null
    : { commit: its.to, files: listOf(where, its.to) }
}

/** Whether each file is as it was when that merge was made, or as it leaves it: then it can be gone on with. */
function stillHolds(where, { writes, leaving }) {
  const going = new Map(leaving.map(({ path }) => [path]))
  return (
    writes.every(({ path, hash, had }) =>
      [hash, had].includes(stateOf(where, path, going)),
    ) &&
    leaving.every(({ path, had }) =>
      [had, null, 'other'].includes(stateOf(where, path, new Map())),
    )
  )
}

/**
 * Made once, and recorded by our server before anything is done, so that when either of us stops in the middle,
 * the next asking has the same answer. Made again only when pi has written since; what overlapped then is
 * still named. `bytes`: what is in neither commit, by its hash.
 *
 * @param {string} from @param {string} to @param {Where} where
 */
export function plan(from, to, where = inTheImage()) {
  const before = recorded(where, from, to)
  if (before !== null && stillHolds(where, before)) return { record: before, bytes: [] }
  const made = planned(where, listOf(where, from), listOf(where, to))
  const its = ({ bytes }) => hashOf(bytes)
  const known = new Set(Object.values(listOf(where, to)))
  return {
    record: {
      from,
      to,
      overlaps: [...new Set([...(before?.overlaps ?? []), ...made.overlaps])].sort(),
      writes: made.writes.map((one) => ({
        path: one.path,
        hash: its(one),
        had: one.had === undefined ? null : its(one.had),
      })),
      leaving: [...made.leaving].map(([path, had]) => ({ path, had: its(had) })),
    },
    bytes: made.writes
      .filter((one) => !known.has(its(one)))
      .map((one) => ({ hash: its(one), bytes: one.bytes })),
  }
}

/**
 * Does what is recorded, and passes over what is done already.
 *
 * @param {string} from @param {string} to @param {Where} where
 */
export function apply(from, to, where = inTheImage()) {
  const its = recorded(where, from, to)
  if (its === null || !stillHolds(where, its)) throw new Error('no merge is recorded')
  const leaving = new Map()
  for (const { path } of its.leaving) {
    const ours = look(where.app, path, new Map())
    if (ours.is === 'file') leaving.set(path, ours)
  }
  const going = new Map(its.leaving.map(({ path }) => [path]))
  const writes = []
  for (const { path, hash } of its.writes) {
    const ours = look(where.app, path, going)
    if (ours.is === 'file' && hashOf(ours.bytes) === hash) continue
    const had = ours.is === 'file' ? ours : undefined
    writes.push({ path, bytes: kept(where, hash), had })
  }
  withHistory(where, listOf(where, from), listOf(where, to), (last) =>
    allOrNone(where.app, { writes, leaving }, last),
  )
}

/**
 * Whether pi's own change to a file is set aside when we take the new one's. Once it is taken nobody could tell, so
 * our server records this answer first (/job/taken.json), and asked again it is the same.
 *
 * @param {string} from @param {string} to @param {string} path @param {Where} where
 */
export function aside(from, to, path, where = inTheImage()) {
  const its = recordOf(where, 'taken.json', from)
  if (its?.to === to && typeof its.setAside === 'boolean') return its.setAside
  const ours = stateOf(where, path, new Map())
  return ours !== (listOf(where, from)[path] ?? null) && ours !== listOf(where, to)[path]
}

/**
 * One file as the new commit has it, whatever pi has there: for what only we write. Answers as `aside`.
 *
 * @param {string} from @param {string} to @param {string} path @param {Where} where
 */
export function take(from, to, path, where = inTheImage()) {
  const was = listOf(where, from)
  const now = listOf(where, to)
  const setAside = aside(from, to, path, where)
  withHistory(where, was, now, (last) => {
    const parts = path.split('/')
    for (let n = 1; n <= parts.length; n += 1) {
      const here = join(where.app, ...parts.slice(0, n))
      const is = lstatSync(here, { throwIfNoEntry: false })
      // A folder above it must be one, and it must not. A link goes as itself, and is not followed.
      if (is !== undefined && is.isDirectory() === (n === parts.length))
        rmSync(here, { recursive: true })
    }
    allOrNone(
      where.app,
      { writes: [{ path, bytes: kept(where, now[path]) }], leaving: new Map() },
      last,
    )
  })
  return { setAside }
}

if (import.meta.main) {
  const [command, one, other, path] = process.argv.slice(2)
  const say = (what) => writeSync(1, `${JSON.stringify(what)}\n`)
  const first = command === 'plan' ? unfinished(one, other) : null
  if (first !== null) say({ unfinished: first })
  else if (command === 'plan') {
    const { record, bytes } = plan(one, other)
    for (const its of bytes) say({ hash: its.hash, bytes: its.bytes.toString('base64') })
    say(record)
  } else if (command === 'apply') apply(one, other)
  else if (command === 'aside') say({ setAside: aside(one, other, path) })
  else if (command === 'take') say(take(one, other, path))
  else process.exit(2)
}
