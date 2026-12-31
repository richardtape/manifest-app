import type { Change } from '../../platform/source.js'
import type { Desk } from '../builder.js'
import { MARKS } from './kit/merge.mjs'
import { forTheRecord } from './reports.js'
import type { Sayings } from './sayings.js'
import { Unsendable, writeOf } from './stranger.js'
import { isNotHere, NOTHING, reportOf, stillMarked } from './telling.js'
import type { Between } from './theirs.js'
import type { Remembering, Sent } from './where.js'
import type { workspace } from './workspace.js'

/** What our checks send back goes to pi so often in one `go`, whatever each says; the next asks the person. */
const MOST_SENT_BACK = 3

/** So many files are tried, one by one, when we ask whether a save had landed. */
const MOST_ASKED = 5

/**
 * How one try to save ended. `landed`: with what the person reads of it; `behind`: the workspace is still on the
 * commit before. `tell`: pi has something to do first.
 */
type Saving =
  { landed: Sayings; behind: boolean } | 'moved' | { tell: string } | { limit: string }

/** Whether a mark of our own merge is in it: a whole line of ours, since an app may hold `<<<<<<<` honestly. */
const isMarked = (change: Change) =>
  change.op === 'write' &&
  change.encoding !== 'base64' &&
  change.content.split(/\r?\n/).some((line) => MARKS.includes(line))

/**
 * WHAT pi MADE, SAVED: all that changed, in one commit, through the desk. Called only once pi and what it started
 * have ended, so that no file is read half written.
 */
export function savesOf({
  desk,
  where,
  between,
  files,
  ready,
  doubt,
  look,
}: {
  desk: Desk
  where: Remembering
  between: Between
  files: ReturnType<typeof workspace>
  ready(): Promise<void>
  /** Says to what keeps the workspace whether a save is in doubt (`Place.doubt`). */
  doubt(is: boolean): Promise<void>
  /** Throws once they pressed Stop: nothing is saved after it. */
  look(): void
}) {
  let sentBack = 0
  let saidNothing = false

  /** In the trace, that it was sent back and why: how else would we learn what pi stumbles on. */
  function back(why: string, tell = reportOf(why)): Saving {
    desk.trace({
      kind: 'move',
      move: 'save',
      verdict: 'guarded',
      reason: forTheRecord(why),
    })
    sentBack += 1
    return sentBack > MOST_SENT_BACK ? { limit: forTheRecord(why) } : { tell }
  }

  /** `heard` with it, and what the round says of the work when nothing is left to do. */
  const keep = (sayings: Sayings) =>
    desk.keep(
      { ...desk.kept(), heard: between.heard() },
      between.waiting().length > 0
        ? undefined
        : { account: sayings.account, cannot: sayings.cannot },
    )

  /** `saving`: one that we still do not know of. */
  const landed = (saving: Sent | null = null) =>
    where.set({ saving, report: null, told: false, overlaps: [], met: false })

  /**
   * After each answer: nothing is in doubt any more, unless an earlier save still is. When that cannot be said the work
   * goes on, since all it costs is that its place may be kept for longer than it need be.
   */
  async function answered() {
    if (where.is.saving !== null) return
    try {
      await doubt(false)
    } catch {
      console.warn('That a save of pi’s is no longer in doubt could not be said.')
    }
  }

  /**
   * A save whose answer never came, and now nothing differs from the app. Only the platform can say that it landed, and
   * it does when the same is sent again: what was in that save, as the app has it, so that what the person reads
   * names what did change; and what it deleted, which nothing can be asked with, beside it. When it will not take
   * all of it, a part is asked with, and then any file of the app.
   * Null: it had not landed, or nobody could say, and then we still do not know.
   */
  async function landedUnseen(
    sent: Sent,
    sayings: Sayings,
  ): Promise<Sayings | 'moved' | null> {
    const account = sent.account ?? sayings.account
    const all = desk.paths()
    const its = sent.paths.filter((path) => all.includes(path))
    const lost = [
      ...its.map((path) => ({ op: 'write' as const, path })),
      ...sent.deleted
        .filter((path) => !all.includes(path))
        .map((path) => ({ op: 'delete' as const, path })),
    ]
    const others = all.filter(
      (path) => /\.(?:m?js|css|html)$/.test(path) && !its.includes(path),
    )
    const each = [...its.slice(0, MOST_ASKED), ...others.slice(0, MOST_ASKED)]
    for (const paths of [its, ...each.map((path) => [path])]) {
      const changes: Change[] = []
      for (const path of paths) {
        const file = await desk.bytes(path)
        if ('bytes' in file) changes.push(writeOf(path, Buffer.from(file.bytes)))
      }
      if (changes.length === 0) continue
      look()
      const { line } = sayings
      const said = { message: account, line, account }
      const saved = await desk.save(changes, lost.length === 0 ? said : { ...said, lost })
      if ('moved' in saved) return 'moved'
      if (!('refused' in saved)) return { ...sayings, account }
      look()
      // The app has not moved since the round last knew it: so that save never landed.
      if (saved.code === 'SOURCE_NOTHING_TO_COMMIT') {
        where.set({ saving: null })
        await answered()
        return null
      }
    }
    return null
  }

  return {
    /**
     * Whether there is anything to save, asked while pi still runs, so of no more use than that: before pi is asked,
     * and paid, to word a sentence about it. What cannot be sent goes back to pi first, so that is a no.
     */
    async any(): Promise<boolean> {
      await ready()
      try {
        return (await files.changes()).length > 0
      } catch (error) {
        look()
        if (error instanceof Unsendable) return false
        throw error
      }
    },
    async save(sayings: Sayings): Promise<Saving> {
      await ready()
      let changes
      try {
        changes = await files.changes()
      } catch (error) {
        look()
        if (error instanceof Unsendable) return back(error.message)
        throw error
      }
      look()
      if (changes.length === 0) {
        const before = where.is.saving
        // First: an earlier save of this round may have landed too, and is not the one that they are to read of.
        const unseen = before === null ? null : await landedUnseen(before, sayings)
        if (unseen === 'moved') return 'moved'
        if (unseen !== null) {
          keep(unseen)
          landed()
          await answered()
          return { landed: unseen, behind: false }
        }
        const { landed: has, committed } = desk.standing()
        if (has) {
          // One that we still do not know of stays so, and its place is kept for it.
          landed(where.is.saving)
          // What pi says now is of nothing: the account is the one of what did land.
          const account = committed.at(-1)?.account ?? sayings.account
          return { landed: { ...sayings, account }, behind: false }
        }
        if (saidNothing)
          return { limit: 'nothing was changed, though it was asked for twice' }
        saidNothing = true
        return { tell: NOTHING }
      }
      const large = changes.find(({ path }) => where.is.untouched.includes(path))
      if (large !== undefined)
        return back(`${large.path} is too large to be here`, isNotHere(large.path))
      const marked = changes.filter(isMarked).map(({ path }) => path)
      if (marked.length > 0) return back(stillMarked(marked))

      const { line, account } = sayings
      // Until we are answered nobody knows whether it landed, and only the workspace is sure to have it. One before it
      // that we never heard of stays so, whatever becomes of this one but its landing.
      const before = where.is.saving
      const now = new Map(changes.map(({ op, path }) => [path, op]))
      const both = (op: Change['op'], earlier: string[] = []) => [
        ...earlier.filter((path) => !now.has(path)),
        ...changes.flatMap((one) => (one.op === op ? [one.path] : [])),
      ]
      const paths = both('write', before?.paths)
      const deleted = both('delete', before?.deleted)
      // First, and before we remember it: when it throws nothing was sent, and nothing is in doubt.
      await doubt(true)
      where.set({ saving: { paths, deleted, account } })
      const saved = await desk.save(changes, { message: account, line, account })
      if ('moved' in saved || 'refused' in saved) {
        where.set({ saving: before })
        await answered()
        if ('moved' in saved) return 'moved'
        look()
        return back(saved.refused)
      }
      // At once: a restart before it would forget that it landed.
      keep(sayings)
      landed()
      await answered()
      desk.trace({ kind: 'move', move: 'save', verdict: 'ran' })
      try {
        await files.landed(changes, desk.base())
        return { landed: sayings, behind: false }
      } catch {
        // The app has it. The workspace is brought to it before pi goes on, as after anybody's commit.
        console.warn('pi’s workspace did not take our own commit, and is brought to it.')
        return { landed: sayings, behind: true }
      }
    },
    keep,
  }
}
