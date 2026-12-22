import type { Intake, Question } from '@manifest-app/server/progress'
import { Button, Choice, FormField, StateChip } from '@manifest-app/ui'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { words } from '../../words.js'
import { countProp, LIMITS, tooLong } from '../limits.js'

/** *Something else*, as a radio's value: never sent, and never a choice of the model's. */
const ELSE = '(something else)'

/**
 * A ROUND OF QUESTIONS (moment 3): at most three. Each says beforehand what a blank means, and each
 * with choices has *Something else*, ours, whose words are what is sent. *That's enough* sends what
 * they had typed too.
 */
export function Questions({
  questions,
  after,
  given,
  working,
  notice,
  again,
  onAnswer,
}: {
  questions: Question[]
  /** What this round follows: their answers, *That's not it*, or nothing (the first). */
  after: 'answers' | 'wrong' | null
  /** What they have answered so far: a round sent and never read is not typed twice. */
  given: Intake['asked']
  /** What we are doing with their words, or null. */
  working: string | null
  notice?: ReactNode
  /** Set at each press: the same press, made again with what the page holds then. */
  again: RefObject<(() => void) | null>
  onAnswer: (answers: Record<string, string>, enough: boolean) => void
}) {
  const [chosen, setChosen] = useState<Record<string, string>>(() => {
    const before: Record<string, string> = {}
    for (const { id, ask, choices } of questions) {
      const answer = given.find((one) => one.ask === ask)?.answer
      if (choices !== null && answer != null)
        before[id] = choices.includes(answer) ? answer : ELSE
    }
    return before
  })
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      questions.flatMap(({ id, ask, choices }) => {
        const answer = given.find((one) => one.ask === ask)?.answer
        return answer == null || choices?.includes(answer) ? [] : [[id, answer]]
      }),
    ),
  )
  const [opened, setOpened] = useState<string>()
  const answerTo = ({ id, choices }: Question) =>
    choices === null || chosen[id] === ELSE ? (typed[id] ?? '') : (chosen[id] ?? '')
  const send = (enough: boolean) => {
    const answers = questions.flatMap((q) => {
      const answer = answerTo(q).trim()
      return answer === '' ? [] : [[q.id, answer]]
    })
    onAnswer(Object.fromEntries(answers), enough)
  }
  const latest = useRef(send)
  latest.current = send
  // A round's own press alone; after a reload, the one that was sent and never answered.
  useEffect(() => {
    const sent = questions.some(({ ask }) => given.some((one) => one.ask === ask))
    again.current = sent ? () => latest.current(false) : null
    // Once a round: this screen is drawn anew for the next.
  }, [])
  const press = (enough: boolean) => {
    again.current = () => latest.current(enough)
    send(enough)
  }
  const waits = questions.some((q) => tooLong(answerTo(q), LIMITS.sentence))
  const box = (q: Question, label: string, describedBy?: string) => (
    <FormField
      id={`question-${q.id}`}
      label={label}
      value={typed[q.id] ?? ''}
      onChange={(e) => {
        const { value } = e.target
        setTyped((current) => ({ ...current, [q.id]: value }))
      }}
      describedBy={describedBy}
      {...countProp(typed[q.id] ?? '')}
    />
  )
  return (
    <div className="describe__main">
      <h1 className="page-title">
        {after === 'wrong'
          ? words.describe.questionsAgain
          : after === 'answers'
            ? words.describe.questionsMore(questions.length)
            : words.describe.questionsTitle}
      </h1>
      {notice}
      {questions.map((q) => {
        const said = q.usual === undefined || q.usual === '' ? undefined : q.usual
        const note = said === undefined ? undefined : `question-${q.id}-usual`
        return (
          <div key={q.id} className="describe__question">
            {q.choices === null ? (
              box(q, q.ask, note)
            ) : (
              <fieldset className="describe__question">
                <legend className="mf-field__label">{q.ask}</legend>
                <Choice
                  name={`question-${q.id}`}
                  label={q.ask}
                  value={chosen[q.id]}
                  onChange={(value) => {
                    setChosen((current) => ({ ...current, [q.id]: value }))
                    setOpened(value === ELSE ? q.id : undefined)
                  }}
                  options={[
                    ...q.choices.map((choice) => ({ title: choice, value: choice })),
                    { title: words.describe.somethingElse, value: ELSE },
                  ]}
                  describedBy={note}
                />
                {chosen[q.id] === ELSE ? (
                  <Focused on={opened === q.id}>
                    {box(q, words.describe.ownWords)}
                  </Focused>
                ) : null}
              </fieldset>
            )}
            {said === undefined ? null : (
              <p id={note} className="describe__usual">
                {words.describe.notSure(said)}
              </p>
            )}
          </div>
        )
      })}
      <div className="describe__actions">
        {working !== null ? (
          <StateChip state="working" label={working} />
        ) : (
          <>
            <Button kind="primary" disabled={waits} onClick={() => press(false)}>
              {words.describe.carryOn}
            </Button>
            <Button kind="tertiary" disabled={waits} onClick={() => press(true)}>
              {words.describe.enough}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

/** Its field takes the focus as it opens, when they have just asked for it. */
function Focused({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <div
      ref={(element) => {
        if (element === null || !on || element.dataset['focused'] !== undefined) return
        element.dataset['focused'] = ''
        element.querySelector('input')?.focus()
      }}
    >
      {children}
    </div>
  )
}
