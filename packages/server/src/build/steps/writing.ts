import { dayOf } from '../../agents/change.js'
import { lead } from '../../agents/lead.js'
import { partAsked } from '../../agents/parts.js'
import { planMarkdown, readPlanMarkdown, tooLong } from '../../agents/plan.js'
import { intakeOf } from '../../api/intake-state.js'
import { heardIn } from '../../api/round-state.js'
import { ModelError } from '../../model/client.js'
import { PLAN_FILE } from '../../platform/authoring.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { run as runMoves, type Stop } from '../../runtime/run.js'
import { TRIES, type failures } from '../failures.js'
import type { Rounding } from '../round/context.js'
import { needs, STOPPED, type Outcome } from '../round/endings.js'
import type { leading } from '../round/leading.js'
import { detail, type Live } from '../round/live.js'
import type { starting } from '../round/start.js'

/** Decision 9: 40 moves a step. */
const MAX_MOVES = 40
const CONFLICT =
  'Someone else changed the app while we worked, and nothing of that commit was written. The files are as they are now: read what you need, and commit again on them.'

/** The first step. */
export function writingStep(
  r: Rounding,
  parts: {
    leading: ReturnType<typeof leading>
    starting: ReturnType<typeof starting>
    failures: ReturnType<typeof failures>
  },
) {
  const { deps, source, save, tracing } = r
  const { store } = deps
  const { tracedSource, roundContext, movesFor, view } = parts.leading
  const { readTree } = parts.starting
  const { next } = parts.failures

  /** WRITING THE PAGES: the lead's moves, until done after a landed commit. */
  async function writing(live: Live): Promise<Outcome> {
    const d = detail(live)
    const tools = movesFor(live)
    for (;;) {
      let stop: Stop
      try {
        stop = await runMoves({
          agent: lead,
          tools,
          context: roundContext(live),
          view: (state) => view(live, state),
          state: {
            runId: live.run.id,
            step: 'pages',
            moves: live.run.moves,
            last: live.run.last,
            sameRefusal: live.run.sameRefusal,
          },
          model: live.session!.model,
          maxMoves: MAX_MOVES,
          stopped: () => live.stopped,
          save(state) {
            live.run.moves = state.moves
            live.run.last = state.last
            live.run.sameRefusal = state.sameRefusal
            d.heard = live.shown
            save(live)
          },
          trace: tracing(live),
          stopWhen: (state) =>
            (state.sameRefusal?.count ?? 0) >= TRIES
              ? { kind: 'limit', limit: 'refusals' }
              : null,
        })
      } catch (error) {
        if (!(error instanceof PlatformRefusal) || error.code !== 'SOURCE_CONFLICT')
          throw error
        // Decision 7: someone else committed. Read the tree again, and the lead commits on it.
        live.run.tries['conflict'] = (live.run.tries['conflict'] ?? 0) + 1
        if (live.run.tries['conflict'] >= TRIES)
          return needs({ kind: 'conflict' }, 'SOURCE_CONFLICT')
        await readTree(live)
        live.run.last = { kind: 'commit', report: CONFLICT }
        live.run.sameRefusal = null
        save(live)
        continue
      }
      switch (stop.kind) {
        case 'done':
          d.line = stop.line
          d.failures = []
          await noteTheirWords(live)
          return next(live, 'holds')
        case 'paused':
          return { kind: 'paused' }
        case 'stopped':
          return STOPPED
        case 'limit':
          return needs({ kind: 'moves' }, 'ROUND_MOVES')
        case 'refused':
          // FE-34: a request the provider refused (422) would be refused again: the round's refusal.
          if (
            stop.error instanceof ModelError &&
            stop.error.code === 'MODEL_ANSWER_INVALID' &&
            stop.error.status !== 422
          ) {
            // Not one move of the five, twice: it costs a move, and it is told.
            live.run.moves += 1
            live.run.last = {
              kind: 'answer',
              report:
                'Your answer was not one of the moves. Answer with exactly one move.',
            }
            save(live)
            if (live.run.moves >= MAX_MOVES)
              return needs({ kind: 'moves' }, 'ROUND_MOVES', null, stop.error.reason)
            continue
          }
          throw stop.error
      }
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
  async function noteTheirWords(live: Live) {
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
        live.known.delete(PLAN_FILE)
        // W8 (the review's Minor 2): nor shown as it was.
        live.files = live.files.filter(
          (file) => (partAsked(file.path)?.path ?? file.path) !== PLAN_FILE,
        )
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

  return { writing }
}
