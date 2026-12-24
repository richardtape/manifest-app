import type { Desk } from '../builder.js'
import { forTheRecord } from './reports.js'
import type { Sayings } from './sayings.js'
import { Unsendable } from './stranger.js'
import { isNotHere, NOTHING, reportOf } from './telling.js'
import type { Between } from './theirs.js'
import type { Remembering } from './where.js'
import type { workspace } from './workspace.js'

/** What our checks send back goes to pi so often in one `go`, whatever each says; the next asks the person. */
const MOST_SENT_BACK = 3

/** How one try to save ended. `tell`: pi has something to do first. */
type Saving = 'landed' | 'moved' | { tell: string } | { limit: string }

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
  look,
}: {
  desk: Desk
  where: Remembering
  between: Between
  files: ReturnType<typeof workspace>
  ready(): Promise<void>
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

  /**
   * A save whose answer never came, and now nothing differs from the app: it landed. The round learns that only
   * from a commit, so one file is sent as it is, and the platform says that nothing changed.
   */
  async function landedUnseen(sayings: Sayings): Promise<boolean> {
    const path = desk.paths().find((one) => /\.(?:m?js|css|html)$/.test(one))
    const file = path === undefined ? undefined : await desk.read(path)
    where.set({ saving: false })
    if (path === undefined || file === undefined || !('content' in file)) return false
    const { content } = file
    const { line, account } = sayings
    look()
    const saved = await desk.save([{ op: 'write', path, content }], {
      message: account,
      line,
      account,
    })
    return 'saved' in saved || 'already' in saved
  }

  return {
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
        if (desk.standing().landed) return 'landed'
        if (where.is.saving && (await landedUnseen(sayings))) {
          keep(sayings)
          where.set({ report: null, told: false })
          return 'landed'
        }
        if (saidNothing)
          return { limit: 'nothing was changed, though it was asked for twice' }
        saidNothing = true
        return { tell: NOTHING }
      }
      const large = changes.find(({ path }) => where.is.untouched.includes(path))
      if (large !== undefined)
        return back(`${large.path} is too large to be here`, isNotHere(large.path))

      const { line, account } = sayings
      // Until we are answered nobody knows whether it landed, and only the workspace is sure to have it.
      where.set({ saving: true })
      const saved = await desk.save(changes, { message: account, line, account })
      where.set({ saving: false })
      if ('moved' in saved) return 'moved'
      if ('refused' in saved) {
        look()
        return back(saved.refused)
      }
      // At once: a restart before it would forget that it landed.
      keep(sayings)
      where.set({ report: null, told: false })
      desk.trace({ kind: 'move', move: 'save', verdict: 'ran' })
      try {
        await files.landed(changes, desk.base())
      } catch {
        // The app has it. The workspace is brought to it as the next `go` begins, as after anybody's commit.
        console.warn(
          'pi’s workspace did not take our own commit, and takes it the next time.',
        )
      }
      return 'landed'
    },
    keep,
  }
}
