// WHETHER A COMMAND OF pi's MOVES ITS DESIGN ON, and an end for one that does not: bash.mjs runs each through this.
//
// There is no limit on how long a command may take. At each look the files that the work is made of are compared with
// those of the look before. Something changed: it is left alone. Nothing did: it is stuck, as a server started in the
// foreground is, and it alone is ended. pi goes on, and reads why in what the command answers.
//
// What a command prints is no sign, for a stuck server may print for ever; and nor are the files it may print into: so
// only the kinds that a page or its programs are made of count. Nor what the other designs change, which are drawn in
// the same room at the same moment. freeze.mjs needs no word here: it writes in the design's folder at every page.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const KINDS =
  /\.(?:html|css|svg|png|jpe?g|webp|gif|woff2?|ttf|otf|json|[cm]?js|ts|py|sh)$/i
/** Of the design's own files, and of npm's, looked at in all. */
const MOST = 20_000
/** What an end may take, before pi goes on without it: something of the command's may have got away. */
const GONE_MS = 5_000

/** A file that is read for its word. Of a larger one the size is all that counts. */
const READ_MOST = 2 * 1024 * 1024
const { O_NOFOLLOW, O_NONBLOCK, O_RDONLY } = fs.constants

/** Each file under `whole` that is looked at, in one order. A link is neither read nor followed. */
function look(whole, left, sees) {
  if (left.now-- <= 0) return
  try {
    const its = fs.lstatSync(whole)
    if (its.isDirectory())
      for (const name of fs.readdirSync(whole).sort())
        look(path.join(whole, name), left, sees)
    else if (its.isFile()) sees(whole, its)
  } catch {
    // It went as we looked, or is shut.
  }
}

/**
 * The files of the design, and what npm has installed, as one short word: another once any of them is another. By what
 * each folder says it holds, so a link is neither read nor followed. `design`: its folder, or `ideas` for ideas.json.
 */
export function signOf(design, workspace = '/workspace') {
  const sign = createHash('sha256')
  const add = (whole, { size, mtimeMs }) => sign.update(`${whole}\0${size}\0${mtimeMs}\0`)
  const own = design === 'ideas' ? 'ideas.json' : design
  look(path.join(workspace, own), { now: MOST }, (file, its) => {
    if (KINDS.test(file)) add(file, its)
  })
  // Everybody's: npm writes there for whoever asks it, and does not say for whom.
  look(path.join(workspace, 'node_modules'), { now: MOST }, add)
  return sign.digest('hex')
}

/**
 * The same of the design's own files alone, and by what is in them: a page that is frozen anew and comes out as it was is
 * no getting on. Null while there is none. Our server asks for it between two goings-on (signs.mjs).
 */
export function wordOf(design, workspace = '/workspace') {
  const word = createHash('sha256')
  let many = 0
  const folder = path.join(workspace, design)
  look(folder, { now: MOST }, (whole, { size }) => {
    if (!KINDS.test(whole)) return
    const text = size > READ_MOST ? '' : textOf(whole, size)
    word.update(`${path.relative(folder, whole)}\0${size}\0`).update(text)
    many += 1
  })
  return many === 0 ? null : word.digest('hex')
}

/** Without waiting, and never through a link: it may be another by now than it was a moment ago. */
function textOf(whole, size) {
  const file = fs.openSync(whole, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
  try {
    const bytes = Buffer.alloc(size)
    return bytes.subarray(0, fs.readSync(file, bytes, 0, size, 0))
  } finally {
    fs.closeSync(file)
  }
}

const minutes = (ms) => `${Math.max(1, Math.round(ms / 60_000))} minutes`
const said = (ms) =>
  `[We ended this command: for ${minutes(ms)} it ran and nothing of the design changed. If it was a server or a watcher, it never returns: start it in the background, with its output in a file in /tmp, and look at that. If it was real work, run it again in smaller steps.]`

/**
 * pi's own way to run a command (`BashOperations.exec`), with an eye on it. All that pi sees of one that returns is as
 * it was. `every`: between two looks. `stuck`: one was, and is ended. `gaveUp`: when `most` in a row were, and nothing had
 * changed between them.
 */
export function watched(exec, { every, most, sign, stuck, gaveUp }) {
  let row = 0
  let last = null
  return async (command, cwd, options) => {
    const ours = new AbortController()
    const { signal, onData } = options
    let before = sign()
    let isStuck = false
    let left
    let goOn = () => {}
    const leaves = new Promise((done) => (goOn = done))
    const looking = setInterval(() => {
      // So that pi says something, and our server knows by it that somebody still looks.
      onData(Buffer.alloc(0))
      const now = sign()
      if (now !== before) {
        before = now
        return
      }
      clearInterval(looking)
      isStuck = true
      ours.abort()
      left = setTimeout(goOn, GONE_MS)
    }, every)
    const running = exec(command, cwd, {
      ...options,
      signal: signal ? AbortSignal.any([signal, ours.signal]) : ours.signal,
    })
    try {
      const its = await Promise.race([running, leaves])
      if (its !== undefined && !isStuck) return its
    } catch (error) {
      // pi's own stop, its own time limit and a fault stay what they are.
      if (!isStuck || signal?.aborted) throw error
    } finally {
      clearInterval(looking)
      clearTimeout(left)
    }
    running.catch(() => {})
    stuck()
    row = before === last ? row + 1 : 1
    last = before
    if (row >= most) gaveUp()
    onData(Buffer.from(`\n${said(every)}\n`))
    // As `timeout` ends: an ordinary failure, with all that the command had printed.
    return { exitCode: 124 }
  }
}
