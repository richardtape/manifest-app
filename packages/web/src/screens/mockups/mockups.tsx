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
import { LIMITS, tooLong } from '../limits.js'
import { givenTo, type Answers } from '../plan/only-you-know.js'
import { SupportReference } from '../reference.js'
import { troubleOf, type GoingOn } from './going-on.js'
import { Again, CouldNot, HowFar, PagesSaid, useDrawnAgain, WaysOn } from './how-far.js'
import { SomethingToChange } from './change.js'
import { isOfChange, useChanging } from './changing.js'
import { Closer, CLOSER_NAME } from './closer.js'
import { Corrected } from './corrected.js'
import { useLookedAt } from './looked-at.js'
import {
  isCutShort,
  isDrawnOn,
  isOfThree,
  isDrawing,
  redrawOf,
  restWaitsFor,
  mayTryAgain,
  standingOf,
} from './model.js'
import { usePages } from './pages.js'
import { closerId, Three } from './three.js'

const w = words.mockups

/** `reference` null: nothing failed, and there is nothing to quote. */
type Notice = {
  words: string
  reference: string | null
  /** What [Try again] sends: what was pressed here. Without it there is none: another window's is not ours to send. */
  again?: Yes
}
/** Yes to the plan, and to the one they chose with it; null: built without them. */
interface Yes {
  design: string | null
  agreed: Parameters<Ours['skipMockups']>[1]
}

/**
 * THE MOCK-UPS, between the yes to the plan and the build: all of them side by side (`three.tsx`), or one looked at
 * closely (`closer.tsx`); how far we are; and the way on: one of them, or none, while there is none to choose.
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
  /** How often what they agreed to was not saved. */
  const [unsaved, setUnsaved] = useState(0)
  const pages = usePages(ours, conversation.id, expire)
  /** The one looked at closely. Null: side by side. */
  const { at, open, look, back } = useLookedAt(conversation.id)
  const closer = mockups?.designs.find(({ id }) => id === at?.design)
  const title = useRef<HTMLHeadingElement>(null)
  /** What is open, or was until now: where the focus goes as they come back. */
  const last = useRef(at)
  const wasCloser = useRef(false)
  const isCloser = closer !== undefined
  useEffect(() => {
    if (at !== null) last.current = at
  }, [at])
  useEffect(() => {
    if (wasCloser.current && !isCloser)
      (document.getElementById(last.current?.from ?? '') ?? title.current)?.focus()
    wasCloser.current = isCloser
  }, [isCloser])
  // The one they looked at was taken away, or a step forward leads to one that was.
  const isGone = at !== null && !isCloser
  useEffect(() => {
    if (isGone) back()
  }, [isGone])
  /** The refusal already on the stream when this screen came: another moment's. */
  const before = useRef(refusal)
  /** What they agreed to by their press, while it is under way: a refusal on the stream may be of another window's. */
  const asked = useRef<Yes | null>(null)
  /** Our server has taken that press: from then on the stream alone says what becomes of it. */
  const isTaken = useRef(false)
  const renewal = useRenewal({ platform, ours, conversation, steps })
  const saving = steps.some((s) => s.step === 'agreeing' && s.state === 'now')
  const name = intake.project?.name ?? conversation.title
  const changing = useChanging({
    ...{ platform, ours, conversation, mockups, version: plan?.version ?? 0, steps },
    ...{ theirs, expire, now, timeZone, name },
  })
  /** What they answer of a plan that was corrected from here: it goes with what they say yes to. */
  const [answers, setAnswers] = useState<Answers>({})
  const given = givenTo(mockups?.corrected?.asks ?? [], answers)
  const isTooLong = Object.values(given).some((one) => tooLong(one, LIMITS.sentence))
  // Each opened is the one they start from next.
  const opened = closer?.id
  useEffect(() => {
    if (opened !== undefined) changing.setFrom(opened)
  }, [opened])
  useEffect(() => {
    setPressed(false)
    // Whoever chose: a change that waited is over, and what is refused from now on is the save.
    if (saving) changing.clear()
  }, [saving])
  useEffect(() => {
    if (theirs !== null || refusal === undefined || refusal === before.current) return
    const yes = asked.current
    // Of two that may fail here, which it is: the one pressed here, or else the one whose step stopped.
    const isSave = steps.some((s) => s.step === 'agreeing' && s.state === 'halted')
    const isChange = steps.some((s) => isOfChange(s) && s.state === 'halted')
    // What they pressed last is the one that waits for its answer: a build is never begun for anything else.
    if (changing.isSent() || (isChange && !isSave)) return changing.onStream(refusal)
    // Our server had a token, and the platform refused it: as on the plan's page, renewed without a word.
    if (yes !== null && isSave && renewal.may(refusal.code)) return void send(yes, true)
    asked.current = null
    setPressed(false)
    setUnsaved((n) => n + 1)
    setNotice(
      refusal.code === 'PLAN_TOO_LONG'
        ? { words: words.plan.tooLong, reference: null }
        : {
            words: words.plan.couldntSave,
            reference: refusal.reference,
            ...(yes === null ? {} : { again: yes }),
          },
    )
  }, [refusal])
  // Our server began again in the middle of it: back here, with nothing at work and no word of a save, that press is over. A
  // refusal from now on is of another, and a build is never begun for that.
  useEffect(() => {
    if (!isTaken.current || steps.some(({ step }) => step === 'agreeing')) return
    isTaken.current = false
    asked.current = null
    setPressed(false)
  }, [conversation])

  /** What they answered on the plan's page, our server has kept: here is what was asked since. */
  function goOnWith(design: string | null) {
    renewal.anew()
    changing.clear()
    void send({ design, agreed: { version: plan?.version ?? 0, answers: given } })
  }
  async function send(yes: Yes, isRenewing = false): Promise<void> {
    asked.current = yes
    isTaken.current = false
    setNotice(undefined)
    setPressed(true)
    try {
      if (isRenewing) await renewal.renew()
      const { design, agreed } = yes
      if (design === null) await ours.skipMockups(conversation.id, agreed)
      else await ours.chooseMockup(conversation.id, { ...agreed, design })
      isTaken.current = true
    } catch (error) {
      if (error instanceof OurRefusal && renewal.may(error.code)) return send(yes, true)
      asked.current = null
      setPressed(false)
      const trouble = troubleOf(error)
      if (trouble === 'signed-out') return expire()
      // Another window's press: the stream leads on.
      if (['CONVERSATION_STATE', 'CONVERSATION_BUSY'].includes(trouble.code)) return
      if (trouble.code === 'PLAN_CHANGED')
        return setNotice({
          words: yes.design === null ? words.plan.changedElsewhere : w.changedElsewhere,
          reference: null,
        })
      setUnsaved((n) => n + 1)
      setNotice({
        words: words.plan.couldntSave,
        reference: reportProblem({
          ...trouble,
          operation: yes.design === null ? 'skipMockups' : 'chooseMockup',
        }),
        again: yes,
      })
    }
  }

  /** It goes on once its own person's page is open, and no colleague's can do that: till then nothing is drawn. */
  const isLeft = theirs !== null && mockups?.status === 'interrupted'
  const gaveUp = goingOn.gaveUp !== null || isLeft
  const standing = standingOf(mockups, goingOn.gaveUp !== null)
  const canPress = theirs === null && !saving
  const isNoneYet = isLeft && mockups.designs.length === 0
  /** More are to come. */
  const isEarly = mockups !== null && isDrawnOn(mockups, gaveUp)
  /**
   * One [Try again] at a time, where none could be drawn: the save has it first, and the drawing once that has failed
   * again. The save's is [Build it without them] then, which stands there too.
   */
  const isNoticeAgain =
    notice?.again !== undefined && !(standing === 'failed' && unsaved > 1)
  /** Nobody says yes to a plan that is being corrected. A change that waits for our models holds nobody. */
  const isOff = pressed || changing.isAtWork || isTooLong
  /** From their press: what they pressed is off then, and goes, so the keyboard is taken to where it is said. */
  const isSaving = saving || pressed
  const drawn = useDrawnAgain(goingOn, mockups)
  const { status } = drawn
  useEffect(() => {
    if (isSaving && asked.current !== null) status.current?.focus()
  }, [isSaving])

  const pick = mockups?.pick ?? null
  const isPickThere = mockups?.designs.some(({ id }) => id === pick?.id) === true
  /** How often they asked us: each time the focus goes to the name of the one we opened. */
  const [picks, setPicks] = useState(0)
  useEffect(() => {
    if (picks > 0) document.getElementById(CLOSER_NAME)?.focus()
  }, [picks])
  function showPick(id: string) {
    const from = closerId(id)
    if (at === null)
      open({ design: id, page: undefined, size: 'laptop', from, isPick: true })
    else look({ ...at, design: id, from, isPick: true })
    setPicks((n) => n + 1)
  }
  const redraw = mockups === null ? null : redrawOf(mockups, gaveUp)
  const restWaits = mockups === null ? null : restWaitsFor(mockups, gaveUp)
  const toChange =
    standing === 'some' && mockups !== null && canPress ? (
      <SomethingToChange
        {...{ mockups, changing, redraw }}
        closer={closer?.id ?? null}
        disabled={pressed}
        onPick={pick !== null && isPickThere ? () => showPick(pick.id) : null}
      />
    ) : null
  /**
   * The box says that one is drawn again: then the line above does not, to whoever hears the page. Also while the box has
   * their words still to read: it says so a moment later, and it would be heard twice.
   */
  const isInBox = redraw !== null && toChange !== null
  /** And how long that takes, once it says so. */
  const isTimeInBox = isInBox && !changing.isAtWork
  return (
    <div className="mockups">
      <h1 className="page-title">{name}</h1>
      <StartedBy theirs={theirs} />
      <div
        role="status"
        ref={status}
        tabIndex={-1}
        className={!isSaving && drawn.said !== null ? 'is-only-heard' : undefined}
      >
        {isSaving ? (
          <StateChip state="working" label={words.steps.agreeing} />
        ) : (
          drawn.said
        )}
      </div>
      {notice === undefined ? null : (
        <div role="alert">
          <Card tone="attention">
            <p className="body-lead">{notice.words}</p>
            {notice.reference === null ? null : (
              <SupportReference reference={notice.reference} />
            )}
            {notice.again === undefined || !isNoticeAgain ? null : (
              <div className="describe__actions">
                <Button
                  kind="secondary"
                  disabled={isOff}
                  onClick={() => goOnWith(notice.again!.design)}
                >
                  {words.describe.tryAgain}
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}
      {standing === 'some' && mockups !== null && !isNoneYet ? (
        <>
          <HowFar {...{ mockups, gaveUp, isInBox }} />
          <PagesSaid {...{ mockups, isCloser }} isDrawn={isEarly} />
        </>
      ) : null}
      <Corrected
        plan={plan?.plan ?? null}
        corrected={mockups?.corrected ?? null}
        {...{ theirs, answers }}
        onAnswers={setAnswers}
      />
      {closer !== undefined && at !== null ? (
        <Closer
          designs={mockups?.designs ?? []}
          design={closer}
          {...{ pages, at, canChoose: canPress, disabled: isOff }}
          isEarly={isEarly && isOfThree(mockups)}
          why={at.isPick === true && pick?.id === closer.id ? pick.why : null}
          onLook={(next) =>
            look(
              next.design === at.design ? next : { ...next, from: closerId(next.design) },
            )
          }
          onBack={back}
          onChoose={goOnWith}
        >
          {toChange}
        </Closer>
      ) : isNoneYet ? (
        <h2 className="moment">{w.noneTitle}</h2>
      ) : standing === 'some' && mockups !== null ? (
        <>
          <div className="mockups__lead">
            <h2 className="moment" ref={title} tabIndex={-1}>
              {w.title}
            </h2>
            <p className="body-lead">{w.lead}</p>
            {isDrawing(mockups, gaveUp) ? (
              <p className="body-lead">
                {w.stillDrawing}
                {!isTimeInBox ? ` ${w.tenMinutes}` : ''}
              </p>
            ) : restWaits !== null ? (
              <p className="body-lead">{restWaits}</p>
            ) : null}
          </div>
          <Three
            {...{
              pages,
              mockups,
              isDrawn: isEarly,
              canChoose: canPress,
              disabled: isOff,
            }}
            onOpen={(design, page, from) => open({ design, page, size: 'laptop', from })}
            onChoose={goOnWith}
          />
          {toChange}
        </>
      ) : null}
      {standing === 'failed' ? (
        <Card tone="attention">
          <CouldNot {...{ mockups, goingOn, theirs, now, timeZone }} />
          {canPress ? (
            <div className="plan__actions">
              <WaysOn
                goingOn={drawn.goingOn}
                isAgain={!isNoticeAgain && mayTryAgain(mockups)}
                disabled={isOff}
                onWithout={() => goOnWith(null)}
              />
            </div>
          ) : null}
        </Card>
      ) : canPress && !isCloser ? (
        <div className="plan__actions">
          {/* After a save that failed too, whose own stands above: there is no other way to those that were stopped. */}
          {standing === 'some' && mockups !== null && (gaveUp || isCutShort(mockups)) ? (
            <Again
              kind="secondary"
              isSomeThere
              goingOn={drawn.goingOn}
              disabled={pressed}
            />
          ) : null}
          {/* Once there is one, choosing it is the way on. */}
          {mockups !== null && mockups.designs.length > 0 ? null : (
            <Button kind="secondary" disabled={isOff} onClick={() => goOnWith(null)}>
              {w.without}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  )
}
