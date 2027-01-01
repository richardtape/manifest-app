import { randomUUID } from 'node:crypto'
import type { Rooms } from '../rooms.js'
import { seenToEnd } from './calm-end.js'
import { inTime } from './in-time.js'
import { KIT } from './paths.js'
import type { Pipe } from './rpc.js'

/**
 * A PROGRAM IN A ROOM, and its sure end, as programs.ts has it for our own containers: only room-place.ts imports this.
 * The platform ends a program whose talk is dropped, but not what it started. So each has a mark of ours in its
 * environment, which what it starts has too, and is ended by it from inside (kit/ended.mjs). A room gives a program no
 * environment of ours: the command itself sets it.
 */
const MARK = 'MFA_PI_PROGRAM'
const ENDED = `${KIT}/ended.mjs`

/**
 * Ends all that runs in the room but what keeps it up, whoever started it and with a mark or none: for before a leg
 * begins. The app under trial is among it, and what pi started and hid.
 */
export const END_ALL = ['node', ENDED, '--all']

/** As a program that was killed says it. Here: gone, by what we saw, and with no code of its own. */
const KILLED = 137

/**
 * How long each part of an end may take. All of them within the 5 seconds that a Stop may, but for `calmMs`, the time of
 * one that nobody waits for.
 */
export interface EndTiming {
  calmMs: number
  byItselfMs: number
  endedMs: number
  letGoMs: number
  restedMs: number
}

/** Reads what a program prints and keeps none of it: one whose lines nobody reads is made to wait. */
export async function unread({ lines }: Pipe) {
  for await (const line of lines) void line
}

/** The code it ended with within so long; null when it did not, or its talk was cut off. */
async function codeWithin(closed: Promise<number | null>, ms: number) {
  return (await inTime(closed, ms)) ? closed : null
}

/** `stopRoom`: when nobody could see that it has gone. Whether the room has stopped; it never rejects. */
export function roomProgram(
  rooms: Rooms,
  command: string[],
  stopRoom: () => Promise<boolean>,
  { calmMs, byItselfMs, endedMs, letGoMs, restedMs }: EndTiming,
): Pipe {
  const pis = command[0] === 'pi'
  const mark = `${pis ? 'pi' : 'other'}.${randomUUID()}`
  const child = rooms.run([
    ...['env', `${MARK}=${mark}`],
    // One pi at a time: two would write in one conversation, and in one workspace.
    ...(pis ? ['sh', '-c', `node ${ENDED} pi. "$0" && exec "$@"`, mark] : []),
    ...[`${KIT}/in-room`, ...command],
  ])
  let ending: Promise<number | null> | null = null

  /** Null: nobody could look, or not in so long. */
  async function look(ms: number): Promise<number | null> {
    let ender: Pipe
    try {
      ender = rooms.run(['node', ENDED, mark])
    } catch {
      // There is no room any more, or none that we know of.
      return null
    }
    void unread(ender)
    const code = await codeWithin(ender.closed, ms)
    ender.end()
    return code
  }

  async function end(): Promise<number | null> {
    child.end()
    await inTime(child.closed, byItselfMs)
    // Also when it went by itself: what it started may not have.
    const ended = (await look(endedMs)) === 0
    // A code is the platform's word that it ended. Null is not: a talk that broke off says nothing of its program, nor
    // does one that `end` itself cut after 2 seconds.
    const code = await codeWithin(child.closed, letGoMs)
    if (ended && code !== null) return code
    // Not seen to be gone, as when pi has used up every process there may be; or said to be gone, while its talk goes
    // on: a program may drop our mark. Then all of it goes. What it wrote is kept, and the next `up` starts it again.
    let stopped = false
    await inTime(
      stopRoom().then((so) => (stopped = so)),
      restedMs,
    )
    return stopped ? KILLED : null
  }

  let hurry = () => {}
  const hurried = new Promise<void>((done) => (hurry = done))
  async function calmly(): Promise<number | null> {
    // Its input stays open: closing it would cut its talk 2 seconds later, and the word of its end with it.
    await inTime(Promise.race([child.closed, hurried]), byItselfMs)
    const its = { look: () => look(calmMs), closed: child.closed, hurried, ms: calmMs }
    const code = (await seenToEnd(its)) ? await child.closed : null
    return code ?? end()
  }

  return {
    write: (line) => child.write(line),
    lines: child.lines,
    // Asked anew each time: one that went by itself may be ended after that, and what it left takes a moment to go.
    get closed() {
      return child.closed.then((code) => ending ?? code)
    },
    end(how) {
      if (how === undefined) hurry()
      ending ??= how === undefined ? end() : calmly()
    },
  }
}
