import type {
  Conversation,
  Intake,
  MockupsView,
  PlanView,
} from '@manifest-app/server/progress'
import { Button, Card, StateChip } from '@manifest-app/ui'
import { useEffect, useRef, useState } from 'react'
import { OurRefusal, reportProblem, type Ours } from '../../ours/api.js'
import type { ConversationView, Step } from '../../ours/conversation.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { StartedBy, type Theirs } from '../change/together.js'
import { useRenewal } from '../making/renew.js'
import { SupportReference } from '../reference.js'
import { troubleOf, type GoingOn } from './going-on.js'
import { Again, CouldNot, HowFar, WaysOn } from './how-far.js'
import { isDrawnOn, standingOf } from './model.js'

const w = words.mockups

/** `reference` null: nothing failed, and there is nothing to quote. */
type Notice = { words: string; reference: string | null }
type Agreement = Parameters<Ours['skipMockups']>[1]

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
  /** What they agreed to by their press, while it is under way: a refusal on the stream may be of another window's. */
  const asked = useRef<Agreement | null>(null)
  const renewal = useRenewal({ platform, ours, conversation, steps })
  const saving = steps.some((s) => s.step === 'agreeing' && s.state === 'now')
  useEffect(() => setPressed(false), [saving])
  useEffect(() => {
    if (theirs !== null || refusal === undefined || refusal === before.current) return
    const agreed = asked.current
    // Our server had a token, and the platform refused it: as on the plan's page, renewed without a word.
    if (agreed !== null && renewal.may(refusal.code)) return void send(agreed, true)
    asked.current = null
    setPressed(false)
    setNotice(
      refusal.code === 'PLAN_TOO_LONG'
        ? { words: words.plan.tooLong, reference: null }
        : { words: words.plan.couldntSave, reference: refusal.reference },
    )
  }, [refusal])

  /** What they answered on the plan's page, our server has kept. */
  function without() {
    renewal.anew()
    void send({ version: plan?.version ?? 0, answers: {} })
  }
  async function send(agreed: Agreement, isRenewing = false): Promise<void> {
    asked.current = agreed
    setNotice(undefined)
    setPressed(true)
    try {
      if (isRenewing) await renewal.renew()
      await ours.skipMockups(conversation.id, agreed)
    } catch (error) {
      if (error instanceof OurRefusal && renewal.may(error.code))
        return send(agreed, true)
      asked.current = null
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

  const gaveUp = goingOn.gaveUp !== null
  const standing = standingOf(mockups, gaveUp)
  const canPress = theirs === null && !saving
  /** One [Try again] at a time: while the save has its own, the drawing's waits. */
  const isNoticeAgain = notice !== undefined && notice.reference !== null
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
                  <Button kind="secondary" disabled={pressed} onClick={without}>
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
          {isDrawnOn(mockups, gaveUp) ? (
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
          <CouldNot {...{ mockups, goingOn, theirs, now, timeZone }} />
          {canPress ? (
            <div className="plan__actions">
              <WaysOn
                goingOn={goingOn}
                isAgain={!isNoticeAgain}
                disabled={pressed}
                onWithout={without}
              />
            </div>
          ) : null}
        </Card>
      ) : canPress ? (
        <div className="plan__actions">
          {standing === 'some' && gaveUp && !isNoticeAgain ? (
            <Again kind="secondary" goingOn={goingOn} disabled={pressed} />
          ) : null}
          {/*
           * INTERIM, for the plan's Task 10 to take away. By the design this is there only until the first mock-up has
           * come; it stays after that while nothing can be chosen, or there would be no way on. Once [Choose this one]
           * exists, it goes as the first comes.
           */}
          <Button kind="secondary" disabled={pressed} onClick={without}>
            {w.without}
          </Button>
        </div>
      ) : null}
      {saving ? <StateChip state="working" label={words.steps.agreeing} /> : null}
    </div>
  )
}
