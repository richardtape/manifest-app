import type { Asked } from '../../agents/understanding.js'
import { intakeOf, planOf } from '../../api/intake-state.js'
import { pieceOf } from '../../api/piece-state.js'
import { OURS } from '../../builders/choice.js'
import type { Job } from '../../builders/job.js'
import type { Rounding } from './context.js'
import { designFor } from './design.js'
import type { Live } from './live.js'
import type { pieces } from './piece.js'

/** What a round asks of its builder. */
export function jobs(
  r: Rounding,
  parts: { piece: Pick<ReturnType<typeof pieces>, 'agreedAnswers'> },
) {
  const { deps, current, builderOf } = r
  const { store } = deps
  const { agreedAnswers } = parts.piece

  /**
   * The job, from what this leg has read already and the store: it asks the platform nothing, and
   * writes nothing. What a conversation was never asked, or agreed to, is empty.
   */
  function jobOf(live: Live): Job {
    const id = live.conversation.id
    const { kind, asked } = pieceOf(store, id)
    const { project, looks, asked: before } = intakeOf(store, id)
    const plan = planOf(store, id)?.plan
    const said = agreedAnswers(live)
    // The plan's own questions: left to us, they were agreed with no guess of ours written.
    const withPlan: Asked[] = (plan?.onlyYouKnow ?? []).map(({ id, ask }) => ({
      ask,
      answer: said[id]?.trim() || null,
      usual: '',
    }))
    // A change with a conversation of its own is described by its first words: said once.
    const first = current(live).description
    const since = asked[0] === first ? asked.slice(1) : asked
    return {
      kind,
      words: [first, ...(kind === 'change' ? since : [])],
      answers: [...before, ...withPlan],
      list: plan?.stories ?? [],
      // A later change reads docs/look.md, and may ask for another look.
      looks: kind === 'first' ? looks : null,
      design:
        kind === 'first' && builderOf(live).name !== OURS ? designFor(store, id) : null,
      plan: live.plan,
      stories: live.stories,
      change: live.change,
      fix: live.fix,
      app: { name: project?.name ?? live.slug, slug: live.slug },
      guides: { pack: live.pack ?? '', pieces: live.pieces },
    }
  }

  return { jobOf }
}
