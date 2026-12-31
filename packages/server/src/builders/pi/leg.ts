import { CAPABLE_MODEL } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Desk, Instruction, Job, Went, Working } from '../builder.js'
import { RoomWait } from '../rooms.js'
import { wholeApp } from './app-files.js'
import { briefOf } from './briefing.js'
import { hasTheBrief } from './conversation.js'
import { guideFiles } from './guides.js'
import { mustWait } from './heard.js'
import { levelsOf } from './level.js'
import { JOB } from './paths.js'
import type { Place } from './place.js'
import { sayingsOf, type Sayings } from './sayings.js'
import { savesOf } from './saving.js'
import {
  BEGIN,
  BEGIN_AGAIN,
  CARRY_ON,
  leaveAlone,
  PLAN_IS_THEIRS,
  reportOf,
  theyMet,
  together,
  triedBefore,
} from './telling.js'
import { betweenThem } from './theirs.js'
import { hashOfWords, remembering } from './where.js'
import { atWork, STOPPED, type Timing } from './work.js'
import { workspace } from './workspace.js'

/** Our own check costs no try of the round's, so nothing of its would end a pi that keeps failing it. */
const MOST_HOLDS = 3

/**
 * ONE LEG OF pi's WORK. Nothing is held back at `open`: each `go` makes sure of the containers, brings the workspace
 * to the app as it is, says to pi what it has not been told, and saves what it made. pi itself is ended with
 * each `go`, so nothing writes while the app is built; its conversation is in the place, and goes on.
 */
export function working(place: Place, job: Job, desk: Desk, timing: Timing): Working {
  const { run } = desk
  const where = remembering(desk)
  const between = betweenThem(desk, where)
  /** What a leg leaves for the next (`Desk.memory`): `level` is level.ts's own. */
  const mine = () => (desk.memory() ?? {}) as { level?: unknown; unsaved?: Sayings }
  const levels = levelsOf(
    place,
    {
      ...{ run, read: desk.read, base: desk.base },
      memory: () => mine().level,
      remember: (level) => desk.remember({ ...mine(), level }),
    },
    timing,
  )
  let plan = job.plan
  /** Our commit of their words, straight after pi's last save: what the workspace has yet to take. */
  let joined: { from: string; to: string } | null = null
  let lastDone: string | null = null
  /**
   * Somebody else changed the app as we saved, or the platform was away for it: what we were about to say of that save. pi
   * is not asked, and paid, to go on with work that it has done.
   */
  let unsaved: Sayings | null = mine().unsaved ?? null
  let brief: Buffer | null = null
  let unheard: (() => void) | null = null
  /** The containers, as we last saw them: an `end` may have stopped them, or may not have ended pi. */
  let containers: 'run' | 'look' | 'unknown' = 'unknown'
  /** The workspace went in the middle of this `go`, with all of its work: nothing goes on before the next. */
  let isLost = false

  /** For the next leg, which is another `working` than this. */
  function remember(sayings: Sayings | null) {
    const { level } = mine()
    if (sayings !== null || mine().unsaved !== undefined)
      desk.remember({ level, ...(sayings === null ? {} : { unsaved: sayings }) })
  }

  /** Nothing of the work is in there, whatever we remember: neither its conversation nor a save we do not know of. */
  const nothingThere = () => where.set({ session: null, saving: null })

  /** The containers, with the key of now; and what pi reads before it begins, since pi's own folder is made afresh. */
  async function up(): Promise<'new' | 'as-it-was'> {
    pi.look()
    // Until whoever asked has all of it: one that ends half way may leave a place that runs, and has nothing in it.
    containers = 'unknown'
    const { key, baseUrl } = desk.model
    unheard ??= place.heard(run, (answer) => {
      // The app pi tries has models of its own, and theirs are no answers to pi.
      if (answer.model === CAPABLE_MODEL) pi.heard(answer)
    })
    const level = await levels.forUp()
    const stopped = () => desk.stopped()
    const given = { key, baseUrl, stopped, ...level }
    const is = await place.up(run, given).catch(async (error: unknown) => {
      // Too large to be opened, and only a mark keeps it: ours of a save that we have known of since. Without the mark the
      // work begins again from what was saved. When we do not know of a save, it may be the only copy.
      const isLarge = error instanceof PlatformRefusal && error.code === 'ROOM_TOO_LARGE'
      if (!isLarge || where.is.saving !== null) throw error
      await place.doubt(run, false)
      return place.up(run, given)
    })
    if (is === 'stopped') throw STOPPED
    // The round waits, and begins this leg again by itself.
    if (typeof is === 'object') throw new RoomWait({ kind: 'line', place: is.waiting })
    levels.isUp(level)
    if (is === 'new') nothingThere()
    if (brief === null) {
      const instructor = await desk.instructor()
      const { puid, email } = instructor ?? {}
      const staff = puid === undefined || email === undefined ? [] : [{ puid, email }]
      brief = Buffer.from(briefOf({ ...job, plan }, staff))
    }
    pi.look()
    await place.put(run, [
      { path: `${JOB}/brief.md`, bytes: brief },
      ...guideFiles(job.guides, desk.packageJson()),
    ])
    return is
  }
  async function ready() {
    // Said each time: whoever asked for a sentence alone hears no failure, and goes on to save.
    if (isLost) throw mustWait(place)
    if (containers === 'run') return
    try {
      if (containers === 'unknown') throw new Error('pi was not seen to be gone')
      await place.there(run)
      containers = 'run'
    } catch {
      // Stopped as pi was ended, or by Docker: `up` says which, and stops whatever still runs first.
      const is = await up()
      // One made by an `up` that then failed is as it was, and as empty: only the workspace can say so.
      isLost = is === 'new' || (await workspace(place, run).base()) === null
      if (isLost) {
        nothingThere()
        // Its files went with it. Nobody need press anything: our next try begins again, on the app as it is.
        console.warn(
          'pi’s containers were lost in the middle of its work, and it begins again.',
        )
        throw mustWait(place)
      }
      containers = 'run'
    }
  }
  const ended = (sure: boolean) => void (containers = sure ? 'look' : 'unknown')
  async function conversationIsThere() {
    const { session } = where.is
    return session !== null && hasTheBrief(place, run, session)
  }
  function fromTheBrief() {
    const { untouched, overlaps } = where.is
    const theirs = between.said(
      desk.messages().map((_, n) => n),
      [],
    )
    return together([
      BEGIN_AGAIN,
      ...(untouched.length > 0 ? [leaveAlone(untouched)] : []),
      ...(theirs === null ? [] : [theirs]),
      ...(overlaps.length > 0 ? [theyMet(overlaps)] : []),
    ])
  }
  const pi = atWork({
    ...{ place, desk, where, between, timing },
    ...{ ready, ended, conversationIsThere, fromTheBrief, meanwhile: levels.look },
  })

  /**
   * Brings the workspace to the app as it is. `afresh`: it was made from nothing. `large`: files that are not in it,
   * which pi may not know of.
   */
  async function bring(files: ReturnType<typeof workspace>): Promise<{
    afresh: boolean
    planSetAside: boolean
    large: string[]
  }> {
    const as = { afresh: false, planSetAside: false, large: [] }
    const [is, now] = [await files.base(), desk.base()]
    const took = joined
    joined = null
    if (is === now) return as
    if (is !== null && took?.from === is && took.to === now) {
      const { setAside } = await files.agreed(plan, now)
      return { ...as, planSetAside: setAside }
    }
    const app = await wholeApp(desk, pi.look)
    pi.look()
    // Each before the workspace says that it is on this commit: after that nobody would find it out again.
    if (is === null) {
      // What only the workspace had has gone with it, a save we do not know of too.
      where.set({ untouched: app.unread, overlaps: [], met: false, saving: null })
      await files.begin(app.files, now)
      return { ...as, afresh: true }
    }
    const large = app.unread.filter((path) => !where.is.untouched.includes(path))
    where.set({ untouched: app.unread })
    await files.bringIn(app.files, now, (overlaps) => {
      if (overlaps.length === 0) return
      where.set({
        overlaps: [...new Set([...where.is.overlaps, ...overlaps])],
        met: false,
      })
    })
    return { ...as, large }
  }

  /** Counts our own check's failures. Its report is told from a build's by `Kept.last`, where the round names it. */
  function notice({ report, failures }: Instruction) {
    if (report === null) {
      if (where.is.done) where.set({ holds: 0 })
      return
    }
    const its = hashOfWords(JSON.stringify([report, failures]))
    if (its === where.is.report) return
    const ours = desk.kept().last?.kind === 'holds'
    where.set({ report: its, told: false, holds: ours ? where.is.holds + 1 : 0 })
  }

  /**
   * What pi is to be told as this `go` begins, by what it has been told already; null when there is nothing, and
   * what it made is only to be saved again. `had`: it has it.
   */
  function opening(
    { report, failures }: Instruction,
    {
      first,
      afresh,
      planSetAside,
      large,
    }: { first: boolean } & Awaited<ReturnType<typeof bring>>,
  ): { text: string; had: () => void } | null {
    const { overlaps, met, untouched, told, done } = where.is
    const meets = overlaps.length > 0 && (first || !met)
    const news = report !== null && (first || !told)
    // The brief holds none of what they wrote since: a new conversation is told all of it.
    const words = first ? desk.messages().map((_, n) => n) : between.waiting()
    const set = between.nowSet()
    const theirs = between.said(words, set)
    const begun = !afresh || desk.standing().committed.length > 0
    const not = first ? untouched : large
    const parts = [
      ...(first ? [begun ? BEGIN_AGAIN : BEGIN] : []),
      ...(not.length > 0 ? [leaveAlone(not)] : []),
      ...(news ? [reportOf(report)] : []),
      ...(news && failures.length > 0 ? [triedBefore(failures)] : []),
      ...(theirs === null ? [] : [theirs]),
      ...(planSetAside ? [PLAN_IS_THEIRS] : []),
      ...(meets ? [theyMet(overlaps)] : []),
    ]
    if (parts.length === 0 && unsaved !== null) return null
    // Left in the middle, it is told so: their new words alone would be all that it does.
    const goesOn = !first && !news && set.length === 0 && !meets
    if (goesOn && (!done || parts.length === 0)) parts.unshift(CARRY_ON)
    return {
      text: together(parts),
      had() {
        where.set({ ...(news ? { told: true } : {}), met: true })
        between.toldOf(set)
        between.gave(words)
      },
    }
  }

  /** Puts a question to pi for a sentence alone. What becomes of it stops nothing but a Stop. */
  async function sentence(question: string): Promise<string | null> {
    try {
      const said = await pi.tell(question, { alone: true })
      return said === 'wait' ? null : said.last
    } catch (error) {
      if (error === STOPPED) throw error
      return null
    }
  }

  async function turn(instruction: Instruction): Promise<Went> {
    pi.look()
    notice(instruction)
    if (where.is.holds >= MOST_HOLDS) {
      where.set({ holds: 0 })
      return { kind: 'limit', reason: 'our own check failed three times in a row' }
    }
    // Stored before there is a place, so that one is never there without a run that has it.
    where.set({})
    isLost = false
    await up()
    containers = 'run'
    const files = workspace(place, run)
    const brought = await bring(files)
    pi.look()
    const first = brought.afresh || !(await conversationIsThere())
    if (first) where.set({ session: null })
    let telling = opening(instruction, { first, ...brought })
    where.set({ done: false })
    const doubt = (is: boolean) => place.doubt(run, is)
    const saves = savesOf({ desk, where, between, files, ready, doubt, look: pi.look })
    let sayings = unsaved
    unsaved = null
    remember(null)

    for (;;) {
      if (telling !== null) {
        const how = await pi.tell(telling.text, { had: telling.had })
        if (how === 'wait') return { kind: 'waiting' }
        telling = newWords()
        if (telling !== null) continue
        const shown = () => where.is.line
        let anything: Promise<boolean> | null = null
        const ask = async (question: string, of: 'account' | 'cannot') => {
          const some = await (anything ??= saves.any())
          // What cannot be done is said of work that is saved already, too.
          const over = desk.standing().landed || where.is.saving !== null
          return some || (of === 'cannot' && over) ? sentence(question) : null
        }
        sayings = await sayingsOf(how.last, { kind: job.kind, shown, ask })
        await pi.end()
      }
      const out = await saves.save(sayings!).catch((error: unknown) => {
        const isAway =
          error instanceof PlatformRefusal && error.code === 'PLATFORM_UNAVAILABLE'
        if (isAway) remember(sayings)
        throw error
      })
      if (out === 'moved') {
        unsaved = sayings
        return { kind: 'conflict' }
      }
      if (!('landed' in out)) {
        if ('limit' in out) return { kind: 'limit', reason: out.limit }
        telling = { text: out.tell, had: () => {} }
        continue
      }
      pi.look()
      sayings = out.landed
      telling = newWords()
      if (telling !== null) {
        if (out.behind) {
          await ready()
          await bring(files)
        }
        continue
      }
      saves.keep(sayings)
      where.set({ done: true })
      lastDone = desk.base()
      return { kind: 'done', ...sayings, heard: between.heard() }
    }
  }

  /** What they wrote that pi has not had. */
  function newWords() {
    const words = between.waiting()
    const set = between.nowSet()
    const text = between.said(words, set)
    if (text === null) {
      between.gave(words)
      return null
    }
    return {
      text,
      had() {
        between.toldOf(set)
        between.gave(words)
      },
    }
  }

  return {
    async go(instruction) {
      try {
        const went = await turn(instruction)
        await pi.end()
        await levels.last()
        return went
      } catch (error) {
        if (error === STOPPED) return { kind: 'stopped' }
        throw error
      } finally {
        await pi.end()
        await levels.over()
      }
    },
    forget() {
      joined = null
    },
    agreed(text) {
      plan = text
      brief = null
      if (lastDone !== null) joined = { from: lastDone, to: desk.base() }
    },
    async close() {
      unheard?.()
      await pi.end()
    },
  }
}
