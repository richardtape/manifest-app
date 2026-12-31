import { CAPABLE_MODEL } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { NoRoom, RoomWait, type Rooms } from '../rooms.js'
import { hearers } from './hearers.js'
import { inTime } from './in-time.js'
import { KIT } from './paths.js'
import type { Place } from './place-is.js'
import { forRoom, ROOM_HERE, SAYS_WHERE } from './room-files.js'
import { heardAtDoor } from './room-heard.js'
import { END_ALL, roomProgram, unread, type EndTiming } from './room-program.js'

/** `lookMs`: between two looks at Stop. `stepMs`: how long one step of an `up` may take in there. */
export interface RoomTiming extends EndTiming {
  lookMs: number
  stepMs: number
}
export const ROOM_TIMING: RoomTiming = {
  ...{ lookMs: 250, stepMs: 60_000 },
  ...{ byItselfMs: 700, endedMs: 1_900, letGoMs: 300, restedMs: 2_000 },
}

/** The name by which the platform's administrator allows our image (scripts/pi-image.sh). */
const IMAGE = 'agent'
/** The image's own command makes pi's folder at each start, and then this mark (kit/start-room). */
const IS_MARKED = ['sh', '-c', 'until [ -e /tmp/.fresh ]; do sleep 0.2; done']
const MAKE_FRESH = ['node', `${KIT}/fresh.mjs`]
/**
 * At the door, only what comes from now on: an earlier leg has heard and counted what came before. The price: until a
 * first line has come nothing says where we were, so what a door says while our talk with it is broken off is then lost.
 */
const FROM_NOW = Number.MAX_SAFE_INTEGER

/** Refusals that say there is no room to be had now, or no more: nothing of the app's, and nothing a person can mend. */
const NO_ROOM = new Set([
  ...['ROOMS_NOT_OFFERED', 'ROOM_ENGINE', 'ROOM_IMAGE_MISSING'],
  ...['ROOM_WALL_TOO_WEAK', 'ROOM_NOT_RUNNING'],
  // From before there were any (contract 1.11.0).
  'ROUTE_NOT_FOUND',
])
/** Those that say there are none for us at all, until an administrator puts it right: the next try is no better. */
const NONE_AT_ALL = new Set([
  ...['ROOMS_NOT_OFFERED', 'ROOM_WALL_TOO_WEAK', 'ROUTE_NOT_FOUND'],
  ...['ROOM_IMAGE_MISSING', 'ROOM_IMAGE_NOT_ALLOWED'],
])
const isNoneAtAll = (error: unknown): error is PlatformRefusal =>
  error instanceof PlatformRefusal && NONE_AT_ALL.has(error.code)

const isGone = (error: unknown) =>
  error instanceof NoRoom ||
  (error instanceof PlatformRefusal && error.code === 'NOT_FOUND')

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
  const times = { ...ROOM_TIMING, ...timing }
  const named = new Set<string>()
  /** Once for each reason, whoever's work meets it: everybody's does, and each tries again every few seconds. */
  const nameSetting = (code: string) => {
    if (named.has(code)) return
    named.add(code)
    log(
      `The platform has no room for pi (${code}), so no work of pi’s can begin. Give it rooms (its RUNBOOK, Agents’ rooms), or start our server with MANIFEST_APP_BUILDER=ours, which gives everybody’s next work to our older builder. Work that pi has already goes on waiting for a room.`,
    )
  }
  return (rooms) => overRoom(rooms, log, times, nameSetting)
}

function overRoom(
  rooms: Rooms,
  log: (line: string) => void,
  times: RoomTiming,
  nameSetting: (code: string) => void,
): Place {
  const listeners = hearers()
  /** Stops listening at its door. May be called again. */
  let hush = () => {}
  /**
   * The last `up` that came to its end. `lost`: its room is being stopped, or has gone, so nothing may begin there.
   * `gone`: whether what ran there is sure to have ended, once somebody has asked for that.
   */
  type Up = { run: string; lost: boolean; gone: Promise<boolean> | null }
  let isUp: Up | null = null
  /** How many times an `up`, a rest or a down was asked for: an `up` that is no longer the last has lost its room. */
  let asks = 0
  /** The last `up` was told to wait: nothing of the run runs, so there is nothing to ask the platform to stop. */
  let isWaiting = false

  const said = (what: string) => (why: string) => {
    log(`${what}: ${why}`)
    return new RoomWait({ kind: 'rooms' })
  }
  const away = said('pi cannot work, and we wait')
  /** Nobody waits for it: pi works on, and it is said again. */
  const levelUnsaid = said('An app’s data level could not be said to pi’s room')
  const isNoRoom = (error: unknown): error is PlatformRefusal =>
    error instanceof PlatformRefusal && NO_ROOM.has(error.code)
  const meaning = (error: unknown, told = away) =>
    isNoRoom(error) ? told(`of its room the platform says ${error.code}`) : error
  /**
   * For what is asked of the room that was up. One that is not there any more was removed since, as the platform clears
   * them: no fault of the app's, and the next `up` makes another.
   */
  async function asked<T>(work: Promise<T>, told = away): Promise<T> {
    const its = isUp
    try {
      return await work
    } catch (error) {
      if (!isGone(error)) throw meaning(error, told)
      if (its !== null) its.lost = true
      throw told('its room has gone')
    }
  }
  /** For what nobody waits for: a room stopped, or taken away. */
  async function tidied(what: string, work: Promise<void>) {
    try {
      await work
    } catch (error) {
      if (!isNoRoom(error)) throw error
      log(`pi’s room could not be ${what}: the platform says ${error.code}`)
      throw new RoomWait({ kind: 'rooms' })
    }
  }

  /** The run that is up, for whatever is to begin in its room. */
  function here(run: string): Up {
    if (isUp?.run !== run) throw new Error('this run is not up')
    if (isUp.lost) throw away('its room is being stopped, or has gone')
    return isUp
  }

  /**
   * EVERY STOP IS ASKED FOR IN THE SAME STEP AS WHOEVER WANTS IT, and never later: here nothing waits its turn. Whoever
   * closes does not wait for it, and the next leg has another place over the same room. Only what is asked at once is
   * over before that leg's `open` (`Rooms`, whose calls take their turns); one asked later would stop the room that
   * the next leg has just opened.
   */
  async function stop(how: () => Promise<void>) {
    // Its listener goes last, so that the last answers there are still heard.
    const itsHush = hush
    try {
      await how()
    } finally {
      itsHush()
    }
  }
  const sure = (stopping: Promise<void>) =>
    stopping.then(
      () => true,
      () => false,
    )
  /** They close: what is up is no more, and an `up` under way has lost its room. */
  function closed(what: string, how: () => Promise<void>) {
    asks += 1
    const its = isUp
    isUp = null
    const stopping = stop(how)
    if (its !== null) its.gone ??= sure(stopping)
    return tidied(what, stopping)
  }
  /** A program of `its` could not be seen to end, so all of it is stopped, unless that was asked for since. */
  function lose(its: Up): Promise<boolean> {
    its.lost = true
    return (its.gone ??= sure(stop(rooms.rest)))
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

    // The one of the last leg goes only now: until its room was opened again it had more to say.
    hush()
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

    async up(run, { stopped, level = null }) {
      const mine = (asks += 1)
      isWaiting = false
      const before = isUp
      isUp = null
      const goOn = () => {
        if (stopped()) throw STOPPED
        if (asks !== mine) throw away('its room was stopped as it began')
      }
      // What ran before it is gone once this one has begun: until then nobody can say so.
      let begun: (sure: boolean) => void = () => {}
      const gone = new Promise<boolean>((done) => (begun = done))
      if (before !== null) before.gone ??= gone
      try {
        goOn()
        const is = await rooms.open({ image: IMAGE, agentModel: CAPABLE_MODEL, level })
        goOn()
        if (is.state === 'waiting') {
          hush()
          begun(true)
          isWaiting = true
          return { waiting: is.place }
        }
        await begin(run, goOn)
        isUp = { run, lost: false, gone: null }
        begun(true)
        return is.state
      } catch (error) {
        // Whatever `open` said: its answer may have been lost. When this fails too, whoever closes asks again. Not when
        // they closed meanwhile: that has stopped it, and the room may be the next leg's by now.
        begun(asks === mine && (await sure(stop(rooms.rest))))
        // Looked at again, since that took a while. One that came later has ended our listener as it began its own, or
        // will, and so has whoever closed: the one there is now may be theirs.
        if (asks === mine) hush()
        // `open` throws one of its own once they have pressed Stop.
        if (error === STOPPED || stopped()) return 'stopped'
        const why = meaning(error)
        if (isNoneAtAll(error)) nameSetting(error.code)
        throw why
      }
    },

    run(run, command) {
      const its = here(run)
      try {
        return roomProgram(rooms, command, () => lose(its), times)
      } catch (error) {
        if (!(error instanceof NoRoom)) throw error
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
    level: (_run, level) => asked(rooms.set({ level }), levelUnsaid),

    async there(run) {
      if (isUp?.run !== run || isUp.lost || !(await asked(rooms.runs())))
        throw away('its room has stopped')
    },

    rest: async () => {
      if (!isWaiting) await closed('stopped', rooms.rest)
    },
    wait: () => new RoomWait({ kind: 'rooms' }),
    down: () => closed('taken away', rooms.remove),

    sweep: async () => ({ gone: [], left: [] }),
  }
}
