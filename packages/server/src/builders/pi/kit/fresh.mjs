/**
 * pi's OWN FOLDER AS THE KIT HAS IT, WHATEVER STANDS THERE. pi's user can write in all of its home, so a file, a
 * link or a shut folder may be where a folder of ours goes, and must never keep a run from starting again: its
 * unsaved work is behind that. It runs as pi's user, before anything of pi's does.
 *
 * What is there is moved aside by its name, which works for anything and follows nothing, and only then
 * looked at or removed. pi's conversations come back when they are plain files that begin as one does: pi
 * itself passes over a line that is broken, but not a missing beginning.
 */
import {
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readlinkSync,
  readSync,
  renameSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { dirname, join } from 'node:path'

const ASIDE = '.mfa-pi-aside-'
/** Where pi's conversations are until they are back: what an earlier start left here is theirs still. */
const TALKS = '.mfa-pi-talks-'
const OURS = '.mfa-pi-'
const MOST_BEGINNING = 64 * 1024

const at = (path) => lstatSync(path, { throwIfNoEntry: false })
/** By its bytes: a name pi gave need not be text. */
const within = (folder) =>
  readdirSync(folder, { encoding: 'buffer' }).map((name) => [
    name,
    Buffer.concat([Buffer.from(folder), Buffer.from('/'), name]),
  ])

/** All of it, and nothing that a link leads to. A pipe or a socket holds nothing, and is left behind. */
function copy(from, to) {
  const is = at(from)
  if (is.isSymbolicLink()) symlinkSync(readlinkSync(from, { encoding: 'buffer' }), to)
  else if (is.isDirectory()) {
    chmodSync(from, 0o700)
    mkdirSync(to)
    for (const [name, child] of within(from))
      copy(child, Buffer.concat([Buffer.from(to), Buffer.from('/'), name]))
  } else if (is.isFile()) {
    chmodSync(from, 0o600)
    copyFileSync(from, to)
  }
}

/**
 * Moved by its name. Between two file systems it is copied beside its new place first, and then given its name, so
 * that a stop in the middle leaves the old one, and never half of a new one under that name.
 */
function move(from, to, rename) {
  try {
    rename(from, to)
  } catch (error) {
    if (error.code !== 'EXDEV') throw error
    const half = join(dirname(to.toString()), `${OURS}half`)
    remove(half)
    copy(from, half)
    if (at(half) !== undefined) rename(half, to)
    remove(from)
  }
}

/**
 * What is at a path moved, never what a link leads to; of a folder, what is in it, since Docker cannot move one
 * that came with the image. Answers where it is now, or null when there was nothing.
 */
function moved(path, aside, rename) {
  const is = at(path)
  if (is === undefined) return null
  const to = join(aside, 'it')
  if (!is.isDirectory()) move(path, to, rename)
  else {
    chmodSync(path, 0o755)
    mkdirSync(to)
    for (const [name, child] of within(path)) {
      // A shut folder cannot be moved to another: its own entry for the one above it is written.
      if (at(child)?.isDirectory()) chmodSync(child, 0o700)
      move(child, Buffer.concat([Buffer.from(`${to}/`), name]), rename)
    }
  }
  return to
}

/** Opens each folder so that it can be emptied. Never a link: `lstat` says what it is. */
function open(path) {
  if (!at(path)?.isDirectory()) return
  chmodSync(path, 0o700)
  for (const [, child] of within(path)) open(child)
}

/** As far as it can be. What cannot is out of the way, and is tried again the next time. */
function remove(path) {
  try {
    open(path)
  } catch {
    // A path too long to say.
  }
  try {
    rmSync(path, { recursive: true, force: true })
  } catch {
    // It stays, where nothing looks.
  }
}

function isConversation(path) {
  const is = at(path)
  if (!is?.isFile()) return false
  let from
  try {
    chmodSync(path, 0o600)
    from = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    const bytes = Buffer.alloc(MOST_BEGINNING)
    const text = bytes.toString('utf8', 0, readSync(from, bytes, 0, bytes.length, 0))
    const first = JSON.parse(text.split('\n')[0])
    return first?.type === 'session' && typeof first.id === 'string'
  } catch {
    return false
  } finally {
    if (from !== undefined) closeSync(from)
  }
}

/** The conversations in a folder of ours, by their names; none in what is no folder, or cannot be opened. */
function conversationsIn(folder) {
  try {
    if (!at(folder)?.isDirectory()) return []
    chmodSync(folder, 0o700)
    return readdirSync(folder).filter(
      (name) => !name.startsWith(OURS) && isConversation(join(folder, name)),
    )
  } catch {
    return []
  }
}

export function fresh({
  home = '/home/agent',
  kit = '/opt/manifest-pi/agent',
  workspace = '/workspace',
  rename = renameSync,
} = {}) {
  // Neither can be anything but a folder: what each is in is root's. But pi may have shut them.
  chmodSync(home, 0o755)
  chmodSync(workspace, 0o755)
  const left = (which) =>
    readdirSync(home)
      .filter((name) => name.startsWith(which))
      .map((name) => join(home, name))
  for (const one of left(ASIDE)) remove(one)

  const settings = mkdtempSync(join(home, ASIDE))
  moved(join(home, '.pi'), settings, rename)
  cpSync(kit, join(home, '.pi/agent'), { recursive: true })

  // The container may have died here before, with them set aside: none of those goes before they are all back.
  const sessions = join(home, 'sessions')
  const before = left(TALKS)
  const now = mkdtempSync(join(home, TALKS))
  moved(sessions, now, rename)
  mkdirSync(sessions, { recursive: true })
  // Those of now first: one of the same name from before is the older.
  for (const aside of [now, ...before])
    for (const name of conversationsIn(join(aside, 'it')))
      if (at(join(sessions, name)) === undefined)
        move(join(aside, 'it', name), join(sessions, name), rename)

  for (const one of [settings, now, ...before]) remove(one)
}

if (import.meta.main) fresh()
