import { explaining } from '../agents/explaining.js'
import type { BuildStep } from '../api/progress.js'
import { ModelError } from '../model/client.js'
import { askAgent } from '../runtime/agent.js'
import type { Run } from '../store/db.js'
import type { Rounding } from './round/context.js'
import { needs, NEXT, STOPPED, type Outcome } from './round/endings.js'
import { detail, type Live } from './round/live.js'
import type { signals } from './round/signals.js'

/** Decision 7: the third failure of a kind asks. */
export const TRIES = 3
const STEP_WORDS = { build: 'Building it', draft: 'Putting it on the draft address' }

/** Where a step goes when it ends: on to the next, or back to the writing with what failed. */
export function failures(r: Rounding, parts: { signals: ReturnType<typeof signals> }) {
  const { save, say } = r
  const { servingNow } = parts.signals

  function next(live: Live, step: BuildStep): Outcome {
    live.run.step = step
    // The platform did all that this step asked: the next time that it is away is another.
    detail(live).away = null
    save(live)
    return NEXT
  }

  /**
   * Back to the pages: a failure to fix (`fix`), or their words to act on. A new try, or their
   * words, starts the step's 40 moves again; a bounce off our own check (`keepMoves`) does not,
   * so a lead that keeps failing it is bounded (Review Focus 2).
   */
  function backToWriting(
    live: Live,
    last: Run['last'],
    fix: boolean,
    keepMoves = false,
  ): Outcome {
    const d = detail(live)
    live.run.step = 'pages'
    if (!keepMoves) live.run.moves = 0
    live.run.sameRefusal = null
    live.run.last = last
    if (fix) {
      d.landed = false
      // W8: what failed stays in the lead's view until a commit lands, past this one move.
      d.unfixed = last?.report ?? null
    }
    // m54: their words, after it answered: what answered is kept for a done with nothing new.
    d.answering =
      !fix && d.buildId !== null && d.releaseId !== null && d.instanceId !== null
        ? {
            base: live.base,
            buildId: d.buildId,
            releaseId: d.releaseId,
            instanceId: d.instanceId,
          }
        : null
    d.buildId = null
    d.releaseId = null
    d.instanceId = null
    save(live)
    return NEXT
  }

  /** What went wrong, in one sentence, from the platform's own words (Decision 8). */
  async function explain(live: Live, what: 'build' | 'draft', words: string[]) {
    try {
      return await askAgent(explaining, live.session!.model, { what, words })
    } catch (error) {
      if (error instanceof ModelError) return null
      throw error
    }
  }

  /** A failed build or draft: explained, counted, and either tried again or asked about. */
  async function failed(
    live: Live,
    what: 'build' | 'draft',
    words: string[],
    forLead: string[],
  ): Promise<Outcome> {
    const d = detail(live)
    const tries = (live.run.tries[what] ?? 0) + 1
    // Read before it is counted: were the platform away for it after, our next try would count, and explain, the same
    // failure again.
    const servingBefore = tries >= TRIES && (await servingNow(live))
    live.run.tries[what] = tries
    const explained = await explain(live, what, words)
    d.steps[what] = { note: explained?.note ?? null, changed: null, exact: words }
    if (explained !== null)
      say(live, 'we', {
        kind: 'explained',
        round: live.run.round,
        step: what,
        ...explained,
      })
    const told = explained === null ? '' : ` We told them: ${explained.sentence}`
    d.tried = [
      ...d.tried,
      {
        what,
        text: `${STEP_WORDS[what]} failed.${told} The platform said: ${words.slice(-5).join(' / ')}`,
      },
    ]
    save(live)
    if (live.stopped) return STOPPED
    if (tries >= TRIES)
      return needs(
        { kind: 'tries', step: what, servingBefore },
        what === 'build' ? 'BUILD_FAILED' : 'DRAFT_FAILED',
      )
    const report = [
      `${STEP_WORDS[what]} failed. Fix it with a commit, then answer done.`,
      ...(explained === null ? [] : [`What we told the person: ${explained.sentence}`]),
      ...forLead,
      "The platform's own words:",
      ...words,
    ].join('\n')
    return backToWriting(live, { kind: what, report }, true)
  }

  return { next, backToWriting, failed }
}
