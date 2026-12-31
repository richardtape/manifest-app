/**
 * ENDS THE PROGRAMS OUR SERVER STARTED HERE, and says so only when they are gone: a `docker exec` that is
 * dropped leaves its program running.
 *
 *   ended.mjs <mark> [but]    each whose mark begins with this one; never those marked `but`
 *   ended.mjs --all           every program there is, but those that keep the container up (`endAll`)
 *
 * A mark is in the environment they were started with (place.ts), and what they start has it too, so nothing
 * of the app's is taken for one by its name. What they started without it goes as well while they are its
 * parent. The app under trial is neither: it goes when the container stops, or with `--all`, which a room of the
 * platform's needs since it may go on from one leg to the next.
 */
import { readdirSync, readFileSync } from 'node:fs'

const [mark, but] = process.argv.slice(2)
if (!mark) process.exit(2)
if (mark === '--all') process.exit((await endAll()) ? 0 : 1)
const NAME = 'MFA_PI_PROGRAM='
/** Our server has 5 seconds for all of a Stop. */
const PATIENCE_MS = 1_500

function programs() {
  const found = []
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue
    const pid = Number(name)
    try {
      // After the name, which is pi's to choose, and may hold a `)`.
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
      const [state, parent] = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
      // Ended already, and only waiting to be noticed.
      if (state === 'Z' || state === 'X') continue
      const its = readFileSync(`/proc/${pid}/environ`, 'utf8')
        .split('\0')
        .find((one) => one.startsWith(NAME))
        ?.slice(NAME.length)
      found.push({ pid, parent: Number(parent), its })
    } catch {
      // It ended as we looked, or is not pi's user's.
    }
  }
  return found
}

function wanted() {
  const all = programs()
  const spared = new Set(
    all
      .filter(({ pid, its }) => pid === process.pid || (its !== undefined && its === but))
      .map(({ pid }) => pid),
  )
  const those = new Set(
    all
      .filter(({ pid, its }) => its?.startsWith(mark) && !spared.has(pid))
      .map(({ pid }) => pid),
  )
  for (let before = -1; before !== those.size;) {
    before = those.size
    for (const { pid, parent } of all)
      if (those.has(parent) && !spared.has(pid)) those.add(pid)
  }
  return those
}

const until = performance.now() + PATIENCE_MS
for (let left = wanted(); left.size > 0; left = wanted()) {
  if (performance.now() > until) process.exit(1)
  for (const pid of left)
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Gone by itself.
    }
  await new Promise((done) => setTimeout(done, 20))
}

/** What the kernel says of a process, whoever's it is; null once it has gone. */
function kernels(pid) {
  let stat
  let threads
  try {
    stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    threads = readdirSync(`/proc/${pid}/task`).length
  } catch (error) {
    // Any other fault is thrown: what cannot be looked at is not gone.
    if (error.code === 'ENOENT' || error.code === 'ESRCH') return null
    throw error
  }
  const its = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  // Ended, and only waiting to be noticed. One whose first thread has ended looks the same while its others go on.
  if ((its[0] === 'Z' || its[0] === 'X') && threads < 2) return null
  return { pid, parent: Number(its[1]), began: Number(its[19]) }
}

/**
 * ENDS ALL THAT RUNS HERE, by nothing that pi could have written: no mark, no name, no file with a number in it. Spared
 * are this program, those that wait for it, process 1, and the container's own command, without which it would stop.
 *
 * WHICH ONE IS THE CONTAINER'S COMMAND (start-room, and then the `sleep` it becomes): the child of process 1 that began
 * first. A room's process 1 is Docker's small init, and starts that command before anything else can be there; and
 * when it ends, the container does. So it is always there, and whatever else process 1 has, as a program whose own
 * parent has gone, began later. When a process began is the kernel's word, which no program can change of itself,
 * by a new name or by becoming another program.
 * Without an init the command is process 1 itself, and nothing else is spared.
 *
 * NOBODY RUNS AWAY FROM IT: one that starts another and goes, again and again, is never found by looking. So all are
 * first stopped where they stand by one signal to every process at once (-1), which no program can refuse, and
 * during which the kernel lets none be born. It does not go to process 1, nor to this one. Then they are looked at.
 *
 * What it cannot see: a program of pi's that has written itself into one we spare, as a debugger does.
 */
async function endAll() {
  const until = performance.now() + 10_000
  for (;;) {
    signal(-1, 'SIGSTOP')
    const all = readdirSync('/proc')
      .filter((name) => /^\d+$/.test(name))
      .flatMap((name) => kernels(Number(name)) ?? [])
    const spared = new Set([1])
    const byPid = new Map(all.map((one) => [one.pid, one]))
    for (let one = byPid.get(process.pid); one; one = byPid.get(one.parent))
      spared.add(one.pid)
    if (!isItsOwnCommand(1)) {
      const [first] = all
        .filter(({ parent }) => parent === 1)
        .sort((a, b) => a.began - b.began || a.pid - b.pid)
      if (first !== undefined) spared.add(first.pid)
    }
    const left = all.filter(({ pid }) => !spared.has(pid))
    for (const { pid } of left) signal(pid, 'SIGKILL')
    for (const pid of spared) if (pid !== 1) signal(pid, 'SIGCONT')
    if (left.length === 0) return true
    if (performance.now() > until) return false
    await new Promise((done) => setTimeout(done, 20))
  }
}

/** Whether it is what start-room becomes, and so not an init with that as its child. */
function isItsOwnCommand(pid) {
  return readFileSync(`/proc/${pid}/cmdline`, 'utf8') === 'sleep\0infinity\0'
}

function signal(pid, which) {
  try {
    process.kill(pid, which)
  } catch {
    // It has gone, or is not ours to signal: the next look says whether it is still there.
  }
}
