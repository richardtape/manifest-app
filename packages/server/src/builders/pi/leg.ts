import { CAPABLE_MODEL, ModelError } from '../../model/client.js'
import type { Desk, Instruction, Job, Went, Working } from '../builder.js'
import { wholeApp } from './app-files.js'
import { briefOf } from './briefing.js'
import { guideFiles } from './guides.js'
import type { Place } from './place.js'
import { sayingsOf, type Sayings } from './sayings.js'
import { savesOf } from './saving.js'
import {
  BEGIN,
  BEGIN_AGAIN,
  CARRY_ON,
  HAS_THE_BRIEF,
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
  let plan = job.plan
  /** Our commit of their words, straight after pi's last save: what the workspace has yet to take. */
  let joined: { from: string; to: string } | null = null
  let lastDone: string | null = null
  /** Somebody else changed the app as we saved: what we were about to say of that save. */
  let unsaved: Sayings | null = null
  let brief: Buffer | null = null
  let unheard: (() => void) | null = null
  /** An `end` may have stopped the containers. */
  let isUp = false

  /** The containers, with the key of now; and what pi reads before it begins, since pi's own folder is made afresh. */
  async function up(): Promise<'new' | 'as-it-was'> {
    pi.look()
    const { key, baseUrl } = desk.model
    unheard ??= place.heard(run, (answer) => {
      // The app pi tries has models of its own, and theirs are no answers to pi.
      if (answer.model === CAPABLE_MODEL) pi.heard(answer)
    })
    const is = await place.up(run, { key, baseUrl, stopped: () => desk.stopped() })
    if (is === 'stopped') throw STOPPED
    isUp = true
    if (brief === null) {
      const instructor = await desk.instructor()
      const { puid, email } = instructor ?? {}
      const staff = puid === undefined || email === undefined ? [] : [{ puid, email }]
      brief = Buffer.from(briefOf({ ...job, plan }, staff))
    }
    pi.look()
    await place.put(run, [
      { path: '/job/brief.md', bytes: brief },
      ...guideFiles(job.guides, desk.packageJson()),
    ])
    return is
  }
  async function ready() {
    if (isUp) return
    try {
      await place.there(run)
      isUp = true
    } catch {
      // Stopped as pi was ended, or by Docker: `up` says which.
      if ((await up()) === 'new') {
        // Its files went with it. Nobody need press anything: our next try begins again, on the app as it is.
        console.warn(
          'pi’s containers were lost in the middle of its work, and it begins again.',
        )
        throw new ModelError('MODEL_UNREACHABLE')
      }
    }
  }
  const ended = () => void (isUp = false)
  async function conversationIsThere() {
    const { session } = where.is
    if (session === null) return false
    // As a text in its JSON begins, so that no file or answer that only names the brief is taken for it.
    const looks = ['grep', '-qF', `"${HAS_THE_BRIEF}`, session]
    return (await place.run(run, looks).closed) === 0
  }
  function fromTheBrief() {
    const { untouched } = where.is
    const theirs = between.said(
      desk.messages().map((_, n) => n),
      [],
    )
    return together([
      BEGIN_AGAIN,
      ...(untouched.length > 0 ? [leaveAlone(untouched)] : []),
      ...(theirs === null ? [] : [theirs]),
    ])
  }
  const pi = atWork({
    ...{ place, desk, where, between, timing },
    ...{ ready, ended, conversationIsThere, fromTheBrief },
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
    if (is === null) {
      await files.begin(app.files, now)
      // What only the workspace had has gone with it, a save we do not know of too.
      where.set({ untouched: app.unread, overlaps: [], saving: false })
      return { ...as, afresh: true }
    }
    const { overlaps } = await files.bringIn(app.files, now)
    const large = app.unread.filter((path) => !where.is.untouched.includes(path))
    where.set({
      untouched: app.unread,
      overlaps: [...new Set([...where.is.overlaps, ...overlaps])],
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
    const { overlaps, untouched, told, done } = where.is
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
      ...(overlaps.length > 0 && !first ? [theyMet(overlaps)] : []),
    ]
    if (parts.length === 0 && unsaved !== null) return null
    // Left in the middle, it is told so: their new words alone would be all that it does.
    const goesOn = !first && !news && set.length === 0 && overlaps.length === 0
    if (goesOn && (!done || parts.length === 0)) parts.unshift(CARRY_ON)
    return {
      text: together(parts),
      had() {
        where.set({ ...(news ? { told: true } : {}), overlaps: [] })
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
    await up()
    const files = workspace(place, run)
    const brought = await bring(files)
    pi.look()
    const first = brought.afresh || !(await conversationIsThere())
    if (first) where.set({ session: null })
    let telling = opening(instruction, { first, ...brought })
    where.set({ done: false })
    const saves = savesOf({ desk, where, between, files, ready, look: pi.look })
    let sayings = unsaved
    unsaved = null

    for (;;) {
      if (telling !== null) {
        const how = await pi.tell(telling.text, { had: telling.had })
        if (how === 'wait') return { kind: 'waiting' }
        telling = newWords()
        if (telling !== null) continue
        const shown = () => where.is.line
        sayings = await sayingsOf(how.last, { kind: job.kind, shown, ask: sentence })
        await pi.end()
      }
      const out = await saves.save(sayings!)
      if (out === 'moved') {
        unsaved = sayings
        return { kind: 'conflict' }
      }
      if (out !== 'landed') {
        if ('limit' in out) return { kind: 'limit', reason: out.limit }
        telling = { text: out.tell, had: () => {} }
        continue
      }
      pi.look()
      telling = newWords()
      if (telling !== null) continue
      saves.keep(sayings!)
      where.set({ done: true })
      lastDone = desk.base()
      return { kind: 'done', ...sayings!, heard: between.heard() }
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
        return await turn(instruction)
      } catch (error) {
        if (error === STOPPED) return { kind: 'stopped' }
        throw error
      } finally {
        await pi.end()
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
