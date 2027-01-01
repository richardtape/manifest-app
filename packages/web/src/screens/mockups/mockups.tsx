import type {
  Conversation,
  Intake,
  MockupsView,
  PlanView,
} from '@manifest-app/server/progress'
import { Button, Card, StateChip } from '@manifest-app/ui'
import { useEffect, useRef, useState } from 'react'
import { reportProblem, type Ours } from '../../ours/api.js'
import type { ConversationView, Step } from '../../ours/conversation.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { StartedBy, type Theirs } from '../change/together.js'
import { SupportReference } from '../reference.js'
import { troubleOf, withToken, type GoingOn } from './going-on.js'
import { CouldNot, HowFar, WaysOn } from './how-far.js'
import { standingOf } from './model.js'

const w = words.mockups

/** `reference` null: nothing failed, and there is nothing to quote. */
type Notice = { words: string; reference: string | null }

/**
 * AT THE MOCK-UPS, UNTIL THEY HAVE THEIR SCREEN (the plan's Task 8): how far we are, those that are ready by their names,
 * and the one way on there is until one can be chosen.
 */
export function MockupsScreen({
  platform,
  ours,
  conversation,
  intake,
  plan,
  mockups,
  goingOn,
  steps,
  refusal,
  theirs,
  expire,
  now,
  timeZone,
}: {
  platform: Platform
  ours: Ours
  conversation: Conversation
  intake: Intake
  plan: { version: number; plan: PlanView } | null
  mockups: MockupsView | null
  goingOn: GoingOn
  steps: Step[]
  refusal: ConversationView['refusal']
  theirs: Theirs
  expire: () => void
  now: () => Date
  timeZone: string | undefined
}) {
  const [pressed, setPressed] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  /** The refusal already on the stream when this screen came: another moment's. */
  const before = useRef(refusal)
  const saving = steps.some((s) => s.step === 'agreeing' && s.state === 'now')
  useEffect(() => setPressed(false), [saving])
  useEffect(() => {
    if (theirs !== null || refusal === undefined || refusal === before.current) return
    setPressed(false)
    setNotice(
      refusal.code === 'PLAN_TOO_LONG'
        ? { words: words.plan.tooLong, reference: null }
        : { words: words.plan.couldntSave, reference: refusal.reference },
    )
  }, [refusal])

  /** What they answered on the plan's page, our server has kept. */
  async function without() {
    setNotice(undefined)
    setPressed(true)
    const agreement = { version: plan?.version ?? 0, answers: {} }
    try {
      await withToken(platform, ours, conversation, () =>
        ours.skipMockups(conversation.id, agreement),
      )
    } catch (error) {
      setPressed(false)
      const trouble = troubleOf(error)
      if (trouble === 'signed-out') return expire()
      // Another window's press: the stream leads on.
      if (['CONVERSATION_STATE', 'CONVERSATION_BUSY'].includes(trouble.code)) return
      if (trouble.code === 'PLAN_CHANGED')
        return setNotice({ words: words.plan.changedElsewhere, reference: null })
      setNotice({
        words: words.plan.couldntSave,
        reference: reportProblem({ ...trouble, operation: 'skipMockups' }),
      })
    }
  }

  const standing = standingOf(mockups, goingOn.gaveUp !== null)
  const canPress = theirs === null && !saving
  return (
    <div className="plan-wait">
      <h1 className="page-title">{intake.project?.name ?? conversation.title}</h1>
      <StartedBy theirs={theirs} />
      {notice === undefined ? null : (
        <div role="alert">
          <Card tone="attention">
            <p className="body-lead">{notice.words}</p>
            {notice.reference === null ? null : (
              <>
                <SupportReference reference={notice.reference} />
                <div className="describe__actions">
                  <Button
                    kind="secondary"
                    disabled={pressed}
                    onClick={() => void without()}
                  >
                    {words.describe.tryAgain}
                  </Button>
                </div>
              </>
            )}
          </Card>
        </div>
      )}
      {standing === 'some' && mockups !== null ? (
        <>
          <HowFar mockups={mockups} />
          {mockups.coming.length > 0 ? (
            <p className="body-lead">{w.stillDrawing}</p>
          ) : null}
          {mockups.designs.map(({ id, name, say }) => (
            <Card key={id} title={name}>
              <p className="body-lead">{say}</p>
            </Card>
          ))}
        </>
      ) : null}
      {standing === 'failed' ? (
        <Card tone="attention">
          <CouldNot {...{ mockups, goingOn, now, timeZone }} />
          {canPress ? (
            <div className="plan__actions">
              <WaysOn
                goingOn={goingOn}
                disabled={pressed}
                onWithout={() => void without()}
              />
            </div>
          ) : null}
        </Card>
      ) : canPress ? (
        <div>
          <Button kind="secondary" disabled={pressed} onClick={() => void without()}>
            {w.without}
          </Button>
        </div>
      ) : null}
      {saving ? <StateChip state="working" label={words.steps.agreeing} /> : null}
    </div>
  )
}
