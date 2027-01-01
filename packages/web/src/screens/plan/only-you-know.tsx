import type { PlanView } from '@manifest-app/server/progress'
import { Card, FormField } from '@manifest-app/ui'
import { words } from '../../words.js'
import type { Theirs } from '../change/together.js'
import { countProp } from '../limits.js'

type Ask = PlanView['onlyYouKnow'][number]
export type Answers = Record<string, string>

/**
 * An answer belongs to its question: its id and its words. Found on the real platform: a correction can ask a new question
 * under an old id, so an answer is kept by the question it was typed for.
 */
const answerKey = (q: Ask) => `${q.id}\n${q.ask}`

/**
 * Their answers to what is asked here, and nothing else: a correction can change the questions, and our server refuses an
 * answer to one it never asked (the final review).
 */
export const givenTo = (asks: Ask[], answers: Answers): Answers =>
  Object.fromEntries(
    asks
      .map((q) => [q.id, (answers[answerKey(q)] ?? '').trim()] as const)
      .filter(([, answer]) => answer !== ''),
  )

/** WHAT ONLY THEY KNOW, asked with the plan, or above the mock-ups when it was corrected from there. */
export function OnlyYouKnow({
  asks,
  theirs,
  answers,
  onAnswers,
}: {
  asks: Ask[]
  theirs: Theirs
  answers: Answers
  onAnswers: (how: (current: Answers) => Answers) => void
}) {
  if (asks.length === 0) return null
  if (theirs !== null)
    // Another's: what it asks them, to read; only they answer (F6b D3).
    return (
      <Card tone="waiting" title={words.together.onlyTheyKnow(asks.length, theirs.name)}>
        <ul className="plan__assumed">
          {asks.map((q) => (
            <li key={q.id}>{q.ask}</li>
          ))}
        </ul>
        <p className="body">{words.together.onlyThey(theirs.name)}</p>
      </Card>
    )
  return (
    <Card tone="waiting" title={words.plan.onlyYouKnow(asks.length)}>
      {asks.map((q) => {
        const key = answerKey(q)
        return (
          <FormField
            key={q.id}
            id={`plan-answer-${q.id}`}
            label={q.ask}
            value={answers[key] ?? ''}
            onChange={(e) => {
              const { value } = e.target
              onAnswers((current) => ({ ...current, [key]: value }))
            }}
            {...countProp(answers[key] ?? '')}
          />
        )
      })}
    </Card>
  )
}
