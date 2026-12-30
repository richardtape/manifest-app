import { CAPABLE_MODEL, ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Rooms } from '../rooms.js'
import { hearers } from './hearers.js'
import { inTime } from './in-time.js'
import { KIT } from './paths.js'
import type { Place } from './place-is.js'
import { forRoom, ROOM_HERE, SAYS_WHERE } from './room-files.js'
import { heardAtDoor } from './room-heard.js'
import { END_ALL, roomProgram, unread, type EndTiming } from './room-program.js'
import { inTurn } from './turns.js'

/** `lookMs`: between two looks at Stop. `stepMs`: how long one step of an `up` may take in there. */
export interface RoomTiming extends EndTiming {
  lookMs: number
  stepMs: number
}
const TIMING: RoomTiming = {
  ...{ lookMs: 250, stepMs: 60_000 },
  ...{ byItselfMs: 700, endedMs: 1_900, letGoMs: 300, restedMs: 2_000 },
}

/** The name by which the platform's administrator allows our image (scripts/pi-image.sh). */
const IMAGE = 'agent'
/** The image's own command makes pi's folder at each start, and then this mark (kit/start-room). */
const IS_MARKED = ['sh', '-c', 'until [ -e /tmp/.fresh ]; do sleep 0.2; done']
const MAKE_FRESH = ['node', `${KIT}/fresh.mjs`]
/** At the door, only what comes from now on: an earlier leg has heard and counted what came before. */
const FROM_NOW = Number.MAX_SAFE_INTEGER

/** Refusals that say there is no room to be had now, or no more: nothing of the app's, and nothing a person can mend. */
const NO_ROOM = new Set([
  ...['ROOMS_NOT_OFFERED', 'ROOM_ENGINE', 'ROOM_IMAGE_MISSING'],
  ...['ROOM_WALL_TOO_WEAK', 'ROOM_NOT_RUNNING'],
])

const STOPPED = Symbol('stopped')

/**
 * `Place` OVER ONE OF THE PLATFORM'S CLOSED ROOMS. What it promises is in place-is.ts. The room, its walls, its door and
 * its database are the platform's, and how many may run is too: here is only what our kit needs in one.
 *
 * ONE FOR EACH DESK. The `Rooms` it is made over are those of one run, whose room it always is: the run's name is asked
 * for only since `Place` has it.
 */
export function roomPlace({
  log = (line) => console.warn(line),
  timing = {},
}: {
  log?: (line: string) => void
  timing?: Partial<RoomTiming>
} = {}): (rooms: Rooms) => Place {
  const times = { ...TIMING, ...timing }
  return (rooms) => overRoom(rooms, log, times)
}

function overRoom(rooms: Rooms, log: (line: string) => void, times: RoomTiming): Place {
  const turns = inTurn()
  /** One after another: an `up` begins after a `rest` that nobody waited for. */
  const after = <T>(work: () => Promise<T>) => turns('the room', work)
  const listeners = hearers()
  /** Stops listening at its door. May be called again. */
  let hush = () => {}
  /** The last `up` that came to its end. `lost`: its room is being stopped, or has gone, so nothing may begin there. */
  type Up = { run: string; lost: boolean }
  let isUp: Up | null = null

  function away(why: string): ModelError {
    log(`pi cannot work, and we wait: ${why}`)
    return new ModelError('MODEL_UNREACHABLE')
  }
  const isNoRoom = (error: unknown): error is PlatformRefusal =>
    error instanceof PlatformRefusal && NO_ROOM.has(error.code)
  const meaning = (error: unknown) =>
    isNoRoom(error) ? away(`of its room the platform says ${error.code}`) : error
  async function asked<T>(work: Promise<T>): Promise<T> {
    try {
      return await work
    } catch (error) {
      throw meaning(error)
    }
  }
  /** For what nobody waits for: a room stopped, or taken away. */
  async function tidied(what: string, work: Promise<void>) {
    try {
      await work
    } catch (error) {
      if (!isNoRoom(error)) throw error
      log(`pi’s room could not be ${what}: the platform says ${error.code}`)
      throw new ModelError('MODEL_UNREACHABLE')
    }
  }

  /** The run that is up, for whatever is to begin in its room. */
  function here(run: string): Up {
    if (isUp?.run !== run) throw new Error('this run is not up')
    if (isUp.lost) throw away('its room is being stopped, or has gone')
    return isUp
  }

  /** Listens until it has stopped, so that the last answers there are still heard. */
  async function halt() {
    try {
      await rooms.rest()
    } finally {
      hush()
    }
  }
  /** Stopped, since a program of `its` could not be seen to end. Whether that is sure: it may be the platform that fails. */
  function lose(its: Up): Promise<boolean> {
    its.lost = true
    return after(async () => {
      // An `up` since then has ended all that ran before it, and this room is its.
      if (isUp === null || isUp === its) await halt()
      return true
    }).catch(() => false)
  }

  const put = async (files: Parameters<typeof forRoom>[0]) => {
    for (const { where, files: its } of forRoom(files)) await rooms.put(where, its)
  }

  /** One after another, with a look at Stop between them and as each goes on. */
  async function begin(run: string, goOn: () => void) {
    /** What is left behind when they press Stop ends with the room, and nobody hears how. */
    async function watched<T>(work: Promise<T>): Promise<T> {
      work.catch(() => undefined)
      while (!(await inTime(work, times.lookMs))) goOn()
      goOn()
      return work
    }
    /** One of the kit's own programs, to its end. Counted in looks: a laptop that slept has not waited for hours. */
    async function step(what: string, command: string[]) {
      const pipe = rooms.run(command)
      void unread(pipe)
      try {
        let over = false
        for (let ms = 0; !over && ms < times.stepMs; ms += times.lookMs) {
          over = await inTime(pipe.closed, times.lookMs)
          goOn()
        }
        const code = over ? await pipe.closed : 'not in time'
        if (code === 0) return
        // One that was killed as its room stopped may have a code too.
        if (code === null || !(await rooms.runs()))
          throw away(`its room stopped, or was cut off from us, while ${what}`)
        log(`pi’s room: ${what} did not work (${code})`)
        throw new Error(`pi’s room: ${what} did not work`)
      } finally {
        // Nothing, for one that has ended.
        pipe.end()
      }
    }

    hush = rooms.door(FROM_NOW, (_n, line) => {
      const heard = heardAtDoor(line)
      if (heard !== null) listeners.tell(run, heard)
    })
    // First: with one that was cut off as the room stopped, the mark would never come.
    await watched(put(SAYS_WHERE))
    // The image's own fresh.mjs is over by then: two at once would move pi's conversations from under each other.
    await step('waiting for its start', IS_MARKED)
    // A room that ran already goes on with all that was in it: only its door is new.
    await step('ending what ran there before', END_ALL)
    // Again, since the one at its start may have had no word of where things are.
    await step('making pi’s own folder afresh', MAKE_FRESH)
  }

  return {
    mirror: ROOM_HERE.mirror,

    up: (run, { stopped, level = null }) =>
      after(async () => {
        const goOn = () => {
          if (stopped()) throw STOPPED
        }
        isUp = null
        hush()
        try {
          goOn()
          const is = await rooms.open({ image: IMAGE, agentModel: CAPABLE_MODEL, level })
          goOn()
          if (is.state === 'waiting') return { waiting: is.place }
          await begin(run, goOn)
          isUp = { run, lost: false }
          return is.state
        } catch (error) {
          // Whatever `open` said: its answer may have been lost. When this fails too, whoever closes asks again.
          await halt().catch(() => undefined)
          // `open` throws one of its own once they have pressed Stop.
          if (error === STOPPED || stopped()) return 'stopped'
          throw meaning(error)
        }
      }),

    run(run, command) {
      const its = here(run)
      try {
        return roomProgram(rooms, command, () => lose(its), times)
      } catch {
        // It was there when `up` ended: so the platform has removed it since.
        its.lost = true
        throw away('its room has gone')
      }
    },

    async put(run, files) {
      const going = forRoom(files)
      here(run)
      for (const { where, files: its } of going) await asked(rooms.put(where, its))
    },

    heard: listeners.heard,

    doubt: (_run, inDoubt) => asked(rooms.set({ inDoubt })),
    level: (_run, level) => asked(rooms.set({ level })),

    async there(run) {
      if (isUp?.run !== run || isUp.lost || !(await asked(rooms.runs())))
        throw away('its room has stopped')
    },

    rest: () =>
      after(() => {
        isUp = null
        return tidied('stopped', halt())
      }),

    down: () =>
      after(() => {
        isUp = null
        return tidied('taken away', rooms.remove()).finally(hush)
      }),

    sweep: async () => ({ gone: [], left: [] }),
  }
}
