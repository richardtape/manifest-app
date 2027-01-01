import { randomUUID } from 'node:crypto'
import { seenToEnd } from './calm-end.js'
import { USER } from './containers.js'
import type { Docker } from './docker.js'
import { inTime } from './in-time.js'
import { linesOf } from './lines.js'
import { KIT, WORKSPACE } from './paths.js'
import type { Pipe } from './rpc.js'

/**
 * A PROGRAM IN pi's CONTAINER, and its sure end: only place.ts imports this. A `docker exec` that is dropped
 * leaves its program running, so each has a mark of ours in its environment, which what it starts has too,
 * and is ended by it from inside (kit/ended.mjs).
 */
const MARK = 'MFA_PI_PROGRAM'

/** All of an end within the 5 seconds a Stop may take, whatever goes wrong: 4.9 at the most. */
const BY_ITSELF_MS = 700
const ENDED_MS = 1_900
const KILLED_MS = 1_500
const LET_GO_MS = 400
/** All of one that nobody waits for. */
const CALM_MS = 30_000

/** `agent`: the container by its id, which nobody else's can have. */
export function program(docker: Docker, agent: string, command: string[]): Pipe {
  const pis = command[0] === 'pi'
  const mark = `${pis ? 'pi' : 'other'}.${randomUUID()}`
  const child = docker.open([
    ...['exec', '-i', '--user', USER, '-w', WORKSPACE, '-e', `${MARK}=${mark}`, agent],
    // One pi at a time: two would write in one conversation, and in one workspace.
    ...(pis ? ['sh', '-c', `node ${KIT}/ended.mjs pi. "$0" && exec "$@"`, mark] : []),
    ...command,
  ])
  let ending: Promise<void> | null = null

  const look = (within: number) =>
    docker.ask(
      ['exec', '--user', USER, '-w', '/', agent, 'node', `${KIT}/ended.mjs`, mark],
      { within },
    )
  async function end() {
    child.end()
    await inTime(child.gone, BY_ITSELF_MS)
    // Also when it went by itself: what it started may not have.
    const ended = await look(ENDED_MS)
    // Not seen to be gone, as when pi has used up every process there may be; or said to be gone, while its
    // own `docker exec` goes on: a program may drop our mark. Then all of it goes. What it wrote is
    // kept, and the next `up` starts it again.
    if (ended.code !== 0 || !(await inTime(child.gone, LET_GO_MS))) {
      await docker.ask(['kill', agent], { within: KILLED_MS })
      if (!(await inTime(child.gone, LET_GO_MS))) child.kill()
    }
  }

  let hurry = () => {}
  const hurried = new Promise<void>((done) => (hurry = done))
  async function calmly() {
    child.end()
    await inTime(Promise.race([child.gone, hurried]), BY_ITSELF_MS)
    const its = { closed: child.gone, hurried, ms: CALM_MS }
    if (!(await seenToEnd({ ...its, look: async () => (await look(CALM_MS)).code })))
      await end()
  }

  return {
    write: (line) => child.write(`${line}\n`),
    lines: linesOf(child.out),
    // Asked anew each time: one that went by itself may be ended after that, and what it left takes a moment to go.
    get closed() {
      return child.gone.then(async (code) => {
        await ending
        return code
      })
    },
    end(how) {
      if (how === undefined) hurry()
      ending ??= how === undefined ? end() : calmly()
    },
  }
}
