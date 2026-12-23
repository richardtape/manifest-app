import { randomUUID } from 'node:crypto'
import { KIT, nameOf, USER, WORKSPACE } from './containers.js'
import type { Docker } from './docker.js'
import { inTime } from './in-time.js'
import { linesOf } from './lines.js'
import type { Pipe } from './rpc.js'

/**
 * A PROGRAM IN pi's CONTAINER, and its sure end: only place.ts imports this. A `docker exec` that is dropped
 * leaves its program running, so each has a mark of ours in its environment, which what it starts has too,
 * and is ended by it from inside (kit/ended.mjs).
 */
const MARK = 'MFA_PI_PROGRAM'

/** All of an end within the 5 seconds a Stop may take, whatever goes wrong: 4.8 at the most. */
const BY_ITSELF_MS = 800
const ENDED_MS = 2_000
const KILLED_MS = 1_500
const LET_GO_MS = 500

export function program(docker: Docker, run: string, command: string[]): Pipe {
  const agent = nameOf(run, 'agent')
  const pis = command[0] === 'pi'
  const mark = `${pis ? 'pi' : 'other'}.${randomUUID()}`
  const child = docker.open([
    ...['exec', '-i', '--user', USER, '-w', WORKSPACE, '-e', `${MARK}=${mark}`, agent],
    // One pi at a time: two would write in one conversation, and in one workspace.
    ...(pis ? ['sh', '-c', `node ${KIT}/ended.mjs pi. "$0" && exec "$@"`, mark] : []),
    ...command,
  ])
  let ending: Promise<void> | null = null

  async function end() {
    child.end()
    await inTime(child.gone, BY_ITSELF_MS)
    // Also when it went by itself: what it started may not have.
    const ended = await docker.ask(
      ['exec', '--user', USER, agent, 'node', `${KIT}/ended.mjs`, mark],
      { within: ENDED_MS },
    )
    // Not seen to be gone, as when pi has used up every process there may be: then all of it goes. What
    // it wrote is kept, and the next `up` starts it again.
    if (ended.code !== 0) await docker.ask(['kill', agent], { within: KILLED_MS })
    if (!(await inTime(child.gone, LET_GO_MS))) child.kill()
  }

  return {
    write: (line) => child.write(`${line}\n`),
    lines: linesOf(child.out),
    closed: child.gone.then(async (code) => {
      await ending
      return code
    }),
    end: () => void (ending ??= end()),
  }
}
