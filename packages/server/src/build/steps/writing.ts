import { dayOf } from '../../agents/change.js'
import { planMarkdown, readPlanMarkdown, tooLong } from '../../agents/plan.js'
import { intakeOf } from '../../api/intake-state.js'
import { heardIn } from '../../api/round-state.js'
import type { Working } from '../../builders/builder.js'
import { PLAN_FILE } from '../../platform/authoring.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { heardOf, said, type desks } from '../desk.js'
import { TRIES, type failures } from '../failures.js'
import type { Rounding } from '../round/context.js'
import { needs, STOPPED, type Outcome } from '../round/endings.js'
import type { jobs } from '../round/job.js'
import { detail, type Live } from '../round/live.js'
import type { starting } from '../round/start.js'

const CONFLICT =
  'Someone else changed the app while we worked, and nothing of that commit was written. The files are as they are now: read what you need, and commit again on them.'

/** The first step. */
export function writingStep(
  r: Rounding,
  parts: {
    desks: ReturnType<typeof desks>
    jobs: ReturnType<typeof jobs>
    starting: ReturnType<typeof starting>
    failures: ReturnType<typeof failures>
  },
) {
  const { deps, source, save, builderOf } = r
  const { store } = deps
  const { tracedSource, deskFor } = parts.desks
  const { jobOf } = parts.jobs
  const { readTree } = parts.starting
  const { next } = parts.failures

  /** WRITING THE PAGES: the builder's work, until done after a landed commit. */
  async function writing(live: Live): Promise<Outcome> {
    const d = detail(live)
    if (live.working === null) {
      const opened = builderOf(live).open(jobOf(live), deskFor(live))
      // Nothing to wait for, nothing waited: the first move is asked at once.
      live.working = opened instanceof Promise ? await opened : opened
    }
    for (;;) {
      if (live.stopped) return STOPPED
      if (live.moved) {
        live.moved = false
        live.written = null
        live.working.forget()
      }
      const went =
        live.written ??
        (await live.working.go({ report: d.unfixed ?? null, failures: d.failures }))
      switch (went.kind) {
        case 'done':
          // Done after Stop: its words are not said, and theirs are not added to the plan.
          if (live.stopped) return STOPPED
          // Nothing was written for it to be done with: never built, and never said.
          if (!d.landed) return needs({ kind: 'moves' }, 'ROUND_MOVES')
          said(live, went)
          d.heard = heardOf(store, live, went.heard)
          d.failures = []
          live.written = went
          await noteTheirWords(live, live.working)
          live.written = null
          return next(live, 'holds')
        case 'waiting':
          return { kind: 'paused' }
        case 'stopped':
          return STOPPED
        case 'conflict':
          // Decision 7: someone else committed. Read the tree again, and the builder commits on it.
          live.run.tries['conflict'] = (live.run.tries['conflict'] ?? 0) + 1
          if (live.run.tries['conflict'] >= TRIES)
            return needs({ kind: 'conflict' }, 'SOURCE_CONFLICT')
          await readTree(live)
          live.run.last = { kind: 'commit', report: CONFLICT }
          live.run.sameRefusal = null
          save(live)
          continue
        case 'limit':
          return needs({ kind: 'moves' }, 'ROUND_MOVES', null, went.reason)
        case 'refused':
          throw went.error
      }
    }
  }

  /** The leg is over, however it ended: its ending is never lost to a builder that could not close. */
  async function close(live: Live) {
    const { working, lent } = live
    live.working = null
    live.lent = null
    // Two moments: no save lands during a slow close, and a builder may keep its state as it closes.
    if (lent !== null) lent.shut = 'closing'
    try {
      await working?.close()
    } catch (error) {
      console.error(error)
    } finally {
      // A room still being opened is stopped once it is there (desk-rooms.ts). The next leg has the same room, so it
      // begins only after that.
      if (lent !== null && lent.opening !== null) await lent.opening
      if (lent !== null) lent.shut = 'closed'
    }
  }

  /**
   * F4 DECISION 10: THEIR WORDS WHILE IT WORKED JOIN THE AGREEMENT. After the lead's done, each
   * message of theirs it read this round, and not yet noted, is added to docs/plan.md's Changes in
   * their own words, in one commit of ours (its dry run first) with no model, before the build: so
   * the file stays the agreement, and the build holds it. A file that no longer reads back as ours
   * is left as it is, and their words are not marked noted (minors m28): the round's next `done`,
   * if it has one, tries again. (A later round counts its own words alone: the review of m28.)
   */
  async function noteTheirWords(live: Live, working: Working) {
    const d = detail(live)
    const read = heardIn(store, live.conversation.id, live.run.round)
      .slice(0, d.heard)
      .filter((word) => word.kind === 'message')
    const noted = d.noted ?? 0
    const fresh = read.slice(noted).map((word) => word.text)
    if (fresh.length === 0) return
    const project = intakeOf(store, live.conversation.id).project
    for (let attempt = 1; ; attempt++) {
      const file = await source.file(live.token, live.projectId, PLAN_FILE, live.base)
      const plan = 'content' in file ? readPlanMarkdown(file.content) : null
      if (plan === null) return
      const at = dayOf(deps.now())
      const markdown = planMarkdown(
        project?.name ?? plan.title,
        plan.plan,
        plan.answers,
        [...plan.changes, ...fresh.map((words) => ({ at, words }))],
      )
      // The most a plan may be (Rich, 2026-12-22): left as it is, never cut. The lead has read them.
      const long = tooLong(markdown, live.stories ?? '')
      if (long !== null) {
        console.warn(`Their words were not added to a plan: ${long}`)
        return
      }
      try {
        const made = await tracedSource(live).commit(live.token, live.projectId, {
          baseCommit: live.base,
          message: 'What they asked for while we worked',
          changes: [{ op: 'write', path: PLAN_FILE, content: markdown }],
        })
        live.base = made.commitSha
        // m204: our own commit moves the head the round knows.
        detail(live).head = made.commitSha
        live.plan = markdown
        working.agreed(markdown)
        break
      } catch (error) {
        // Someone moved main: read it again, and add their words once more on it.
        if (
          !(error instanceof PlatformRefusal) ||
          error.code !== 'SOURCE_CONFLICT' ||
          attempt > 1
        )
          throw error
        await readTree(live)
      }
    }
    d.noted = read.length
    save(live)
  }

  return { writing, close }
}
