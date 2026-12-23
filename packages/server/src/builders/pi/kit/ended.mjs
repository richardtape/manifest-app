/**
 * ENDS THE PROGRAMS OUR SERVER STARTED HERE, and says so only when they are gone: a `docker exec` that is
 * dropped leaves its program running.
 *
 *   ended.mjs <mark> [but]    each whose mark begins with this one; never those marked `but`
 *
 * A mark is in the environment they were started with (place.ts), and what they start has it too, so nothing
 * of the app's is taken for one by its name. What they started without it goes as well while they are its
 * parent. The app under trial is neither: it goes when the container stops.
 */
import { readdirSync, readFileSync } from 'node:fs'

const [mark, but] = process.argv.slice(2)
if (!mark) process.exit(2)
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
