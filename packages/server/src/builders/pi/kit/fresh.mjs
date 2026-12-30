/**
 * pi's OWN FOLDER AS THE KIT HAS IT, WHATEVER STANDS THERE. pi's user can write in all of its home, so a file, a
 * link or a shut folder may be where a folder of ours goes, and must never keep a run from starting again: its
 * unsaved work is behind that. It runs as pi's user, before anything of pi's does. Where pi's model is, it writes in
 * there too, as this room has it (room.env.mjs).
 *
 * What is there is moved aside by its name, which works for anything and follows nothing, and only then
 * looked at or removed. pi's conversations come back when they are plain files that begin as one does: pi
 * itself passes over a line that is broken, but not a missing beginning. They are never out of their own folder: that
 * is a volume in a room of the platform's, where the home is memory, and all in it is lost when the room stops.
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
  readFileSync,
  readlinkSync,
  readSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { roomHere } from './room.env.mjs'

const ASIDE = '.mfa-pi-aside-'
/** Where pi's conversations are until they are back, in their own folder: an earlier start's are theirs still. */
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
 * that came with the image. `but`: how the names begin that stay, as `aside` itself where it is in there.
 */
function moved(path, aside, rename, but) {
  const is = at(path)
  if (is === undefined) return
  const to = join(aside, 'it')
  if (!is.isDirectory()) move(path, to, rename)
  else {
    chmodSync(path, 0o755)
    mkdirSync(to)
    for (const [name, child] of within(path)) {
      if (but !== undefined && name.toString().startsWith(but)) continue
      // A shut folder cannot be moved to another: its own entry for the one above it is written.
      if (at(child)?.isDirectory()) chmodSync(child, 0o700)
      move(child, Buffer.concat([Buffer.from(`${to}/`), name]), rename)
    }
  }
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

/** The kit's own list of models does not say where they are: that is the room's to say. */
function pointed(models, { agentModels }) {
  const its = JSON.parse(readFileSync(models, 'utf8'))
  for (const provider of Object.values(its.providers)) provider.baseUrl = agentModels
  writeFileSync(models, `${JSON.stringify(its, null, 2)}\n`)
}

export function fresh({
  home = '/home/agent',
  sessions = '/sessions',
  kit = '/opt/manifest-pi/agent',
  workspace = '/workspace',
  room = roomHere(),
  rename = renameSync,
} = {}) {
  // None can be anything but a folder: what each is in is root's. But pi may have shut them.
  for (const folder of [home, sessions, workspace]) chmodSync(folder, 0o755)
  const left = (folder, which) =>
    readdirSync(folder)
      .filter((name) => name.startsWith(which))
      .map((name) => join(folder, name))
  for (const one of left(home, ASIDE)) remove(one)

  const settings = mkdtempSync(join(home, ASIDE))
  moved(join(home, '.pi'), settings, rename)
  cpSync(kit, join(home, '.pi/agent'), { recursive: true })
  pointed(join(home, '.pi/agent/models.json'), room)

  // The container may have died here before, with them set aside: none of those goes before they are all back.
  const before = left(sessions, TALKS)
  const now = mkdtempSync(join(sessions, TALKS))
  moved(sessions, now, rename, TALKS)
  // Those of now first: one of the same name from before is the older. A link by such a name is pi's, and is not
  // looked behind: what it leads to may be the app's.
  const folders = [now, ...before].filter((aside) => at(aside)?.isDirectory())
  for (const aside of folders)
    for (const name of conversationsIn(join(aside, 'it')))
      if (at(join(sessions, name)) === undefined)
        move(join(aside, 'it', name), join(sessions, name), rename)

  for (const one of [settings, now, ...before]) remove(one)
}

if (import.meta.main)
  try {
    fresh()
  } catch (error) {
    // In one line: a room's start tries again each second until it works (start-room).
    process.stderr.write(`fresh.mjs: ${error.message}\n`)
    process.exitCode = 1
  }
