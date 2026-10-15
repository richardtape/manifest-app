import { ClockItem, StateChip } from '@manifest-app/ui'
import type { ReactNode } from 'react'
import { words } from '../../words.js'
import type { Step } from './steps.js'

const s = words.goingLive.steps

/**
 * THE THREE STEPS, DRAWN (F5b Task 3, D2): one numbered list in UBC's order. The current step alone
 * is a `ClockItem` card (so one clock card on the page at a time: *"Two at most on a screen"*), with
 * what the caller draws for it under it (its body by step, Tasks 6 and 7); each other step is one
 * line: its state in a word, its name, what it waits for, and what is on file. Nothing moves. **The
 * step's note is the caller's to draw** where it draws the step's card (minors m196: a card whose
 * press was refused for a way out says the way out, never the note's *"Start the change…"*).
 */
export function Steps({
  steps,
  children,
}: {
  steps: readonly [Step, Step, Step]
  children?: (step: Step, note: ReactNode) => ReactNode
}) {
  return (
    <ol className="going-live__steps" aria-label={s.label}>
      {steps.map((step) =>
        step.current ? (
          <li key={step.id} className="going-live__step going-live__step--current">
            <ClockItem
              level={2}
              title={s[step.id].title}
              body={bodyOf(step)}
              state={step.state}
              chip={step.chip}
              clockLabel={step.label}
              clockMeta={step.meta}
            />
            {children === undefined ? noteOf(step) : children(step, noteOf(step))}
          </li>
        ) : (
          <li key={step.id} className="going-live__step">
            {/* The line's layout is its own box: a grid <li> is no list item, so it would lose
                its number and its count (the walk after the merge: the current step read 1). */}
            <div className="going-live__step-line">
              <StateChip state={step.state} label={step.chip} pulse={false} />
              <div className="going-live__row-words">
                <span className="going-live__name">{s[step.id].title}</span>
                {step.next === null ? null : <p className="body-small">{step.next}</p>}
                {step.label === '' && step.meta === '' ? null : (
                  <p className="body-small">
                    {[step.label, step.meta].filter((said) => said !== '').join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </li>
        ),
      )}
    </ol>
  )
}

/** The current step's note, as the steps say it, for whoever draws the step's card. */
function noteOf(step: Step): ReactNode {
  return step.note === null ? null : (
    <p className="body-small going-live__step-note">{step.note}</p>
  )
}

/**
 * The card's body: the assessment's says what is filled in for them, and what they answer, **only
 * while there is something of theirs to start, or to check and send** (MINORS m163: never while it
 * is with the Manifest team, or with UBC).
 */
function bodyOf(step: Step): string {
  return step.id === 'assessment' && step.action !== null
    ? `${s.assessment.body} ${s.assessment.yours}`
    : s[step.id].body
}
