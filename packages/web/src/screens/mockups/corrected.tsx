import type { MockupsView, PlanView } from '@manifest-app/server/progress'
import { words } from '../../words.js'
import type { Theirs } from '../change/together.js'
import { AlteredList, alteredIn } from '../plan/altered.js'
import { OnlyYouKnow, type Answers } from '../plan/only-you-know.js'

/** What a correction changed, in the list and in the parts of the plan; when that is in neither, that it did. */
function WhatChanged({ plan }: { plan: PlanView }) {
  const altered = alteredIn(plan)
  if (altered.length + plan.changed.length === 0)
    return <p className="body-lead">{words.mockups.change.details}</p>
  return (
    <section className="plan__section corrected">
      <h2 className="subheading">{words.plan.alsoChanges}</h2>
      {altered.length === 0 ? null : <AlteredList altered={altered} />}
      {plan.changed.length === 0 ? null : (
        <dl className="plan__list">
          {plan.changed.map((row) => (
            <div className="plan__row" key={row}>
              <dt className="plan__label">
                <span>{words.plan.rows[row]}</span>{' '}
                <span className="plan__changed">{words.plan.changed}</span>
              </dt>
              <dd className="plan__text">{plan[row]}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

/**
 * THE PLAN, CORRECTED FROM THE MOCK-UPS, where its own page is behind them: what it changed, marked as that page marks it,
 * and what only they can answer, by that page's own fields. Above the mock-ups, in both views.
 */
export function Corrected({
  plan,
  corrected,
  theirs,
  answers,
  onAnswers,
}: {
  plan: PlanView | null
  corrected: MockupsView['corrected']
  theirs: Theirs
  answers: Answers
  onAnswers: (how: (current: Answers) => Answers) => void
}) {
  return (
    <>
      {/* Always there, so that a screen reader hears of it as it comes. */}
      <div role="status">
        {plan === null || corrected === null ? null : <WhatChanged plan={plan} />}
      </div>
      {corrected === null ? null : (
        <OnlyYouKnow asks={corrected.asks} {...{ theirs, answers, onAnswers }} />
      )}
    </>
  )
}
