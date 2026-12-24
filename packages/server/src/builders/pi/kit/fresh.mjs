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
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'

const ASIDE = '.mfa-pi-aside-'
const MOST_BEGINNING = 64 * 1024

const at = (path) => lstatSync(path, { throwIfNoEntry: false })

/**
 * What is at a path moved, never what a link leads to; of a folder, what is in it, since Docker cannot move one
 * that came with the image. Answers where it is now, or null when there was nothing.
 */
function moved(path, aside) {
  const is = at(path)
  if (is === undefined) return null
  const to = join(aside, 'it')
  if (!is.isDirectory()) renameSync(path, to)
  else {
    chmodSync(path, 0o755)
    mkdirSync(to)
    // By its bytes: a name pi gave need not be text.
    for (const name of readdirSync(path, { encoding: 'buffer' })) {
      const child = Buffer.concat([Buffer.from(`${path}/`), name])
      // A shut folder cannot be moved to another: its own entry for the one above it is written.
      if (at(child)?.isDirectory()) chmodSync(child, 0o700)
      renameSync(child, Buffer.concat([Buffer.from(`${to}/`), name]))
    }
  }
  return to
}

/** Opens each folder so that it can be emptied. Never a link: `lstat` says what it is. */
function open(path) {
  if (!at(path)?.isDirectory()) return
  chmodSync(path, 0o700)
  for (const name of readdirSync(path)) open(join(path, name))
}

/** As far as it can be. What cannot is out of the way, and is tried again the next time. */
function remove(path) {
  try {
    open(path)
  } catch {
    // A name that is no text, or a path too long to say.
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

export function fresh({
  home = '/home/agent',
  kit = '/opt/manifest-pi/agent',
  workspace = '/workspace',
} = {}) {
  // Neither can be anything but a folder: what each is in is root's. But pi may have shut them.
  chmodSync(home, 0o755)
  chmodSync(workspace, 0o755)
  for (const name of readdirSync(home))
    if (name.startsWith(ASIDE)) remove(join(home, name))

  const settings = mkdtempSync(join(home, ASIDE))
  moved(join(home, '.pi'), settings)
  cpSync(kit, join(home, '.pi/agent'), { recursive: true })

  const conversations = mkdtempSync(join(home, ASIDE))
  const old = moved(join(home, 'sessions'), conversations)
  mkdirSync(join(home, 'sessions'), { recursive: true })
  if (old !== null && at(old).isDirectory())
    for (const name of readdirSync(old))
      if (isConversation(join(old, name)))
        renameSync(join(old, name), join(home, 'sessions', name))

  remove(settings)
  remove(conversations)
}

if (import.meta.main) fresh()
