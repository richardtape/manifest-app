import type { PlanView } from '@manifest-app/server/progress'
import { words } from '../../words.js'

/** The lines of the list that a correction, or a change, alters, each marked; none when it alters none. */
export function alteredIn({ stories, storyMarks }: PlanView) {
  const marks = storyMarks ?? { changed: [], removed: [] }
  return [
    ...(stories ?? [])
      .filter((line) => marks.changed.includes(line.id))
      .map(({ id, text }) => ({ key: id, text, mark: words.plan.changed })),
    ...marks.removed.map((text) => ({ key: text, text, mark: words.stories.takenOut })),
  ]
}

/** The same, said above the parts of the plan: on its own page, and above the mock-ups. */
export function AlteredLines({ plan }: { plan: PlanView }) {
  const altered = alteredIn(plan)
  if (altered.length === 0) return null
  return (
    <section className="plan__section">
      <h3 className="subheading">{words.plan.alsoChanges}</h3>
      <AlteredList altered={altered} />
    </section>
  )
}

export const AlteredList = ({ altered }: { altered: ReturnType<typeof alteredIn> }) => (
  <ul className="stories__list">
    {altered.map(({ key, text, mark }) => (
      <li key={key} className="stories__line">
        <span className="plan__changed">{mark}</span>{' '}
        <span className="stories__text">{text}</span>
      </li>
    ))}
  </ul>
)
