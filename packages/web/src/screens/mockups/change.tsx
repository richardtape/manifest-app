import type { MockupsView } from '@manifest-app/server/progress'
import { useRef } from 'react'
import { Button, Card, FieldCount, SegmentedControl, StateChip } from '@manifest-app/ui'
import { words } from '../../words.js'
import { countOf, LIMITS, tooLong } from '../limits.js'
import { SupportReference } from '../reference.js'
import type { Changing } from './changing.js'
import { drawnSoFar, isRedraw, startsOf, type redrawOf } from './model.js'

const w = words.mockups.change

/** What is to be said of the last thing they asked: what we cannot do as soon as we know it, the rest as it is over. */
function Outcome({
  changing: { cannot, done, undrawn, isAsWritten, notice },
  isNoMore,
  mayAsk,
}: {
  changing: Changing
  isNoMore: boolean
  /** There is another drawing to be had: only then is it a help that one does not count. */
  mayAsk: boolean
}) {
  const isNothing =
    done !== null && !done.did && !done.noneLeft && cannot.length === 0 && isAsWritten
  return (
    <>
      {cannot.length === 0 ? null : (
        <p className="body-lead">
          {cannot.length === 1
            ? words.nameIt.cannotOne(cannot[0]!)
            : words.nameIt.cannotMany(cannot.join('; '))}
        </p>
      )}
      {undrawn && mayAsk ? <p className="body-lead">{w.undrawn}</p> : null}
      {isNoMore ? <p className="body-lead">{w.noMore}</p> : null}
      {isNothing && notice === undefined ? (
        <p className="body-lead">{w.nothing}</p>
      ) : null}
    </>
  )
}

/** A redraw under way, in both views. How many pages there are changes often, and is told apart (`PagesSaid`). */
function DrawnAgain({ drawn }: { drawn: Parameters<typeof drawnSoFar>[0] }) {
  const far = drawnSoFar(drawn)
  return (
    <>
      <StateChip state="working" label={words.mockups.drawingAgain} />
      {far === null ? null : (
        <p className="body-lead" aria-live="off">
          {far}
        </p>
      )}
      <p className="body-lead">{words.mockups.tenMinutes}</p>
    </>
  )
}

/**
 * ANYTHING MISSING, OR NOT QUITE RIGHT? One box for how it looks and for what the app does: which of them it is, our server
 * finds out. In both views; side by side they say which mock-up they mean.
 */
export function SomethingToChange({
  mockups,
  changing,
  redraw,
  closer,
  disabled,
  onPick,
}: {
  mockups: MockupsView
  changing: Changing
  redraw: ReturnType<typeof redrawOf>
  /** The one looked at closely: then it is the one they mean. Null side by side. */
  closer: string | null
  /** Something else that they pressed is under way. */
  disabled: boolean
  /** Opens the one that we would pick; null while there is none to open. */
  onPick: (() => void) | null
}) {
  const { typed, setTyped, step, waits, notice } = changing
  const status = useRef<HTMLDivElement>(null)
  const starts = startsOf(mockups)
  const start = starts.find(({ value }) => value === changing.from) ?? starts[0]
  if (start === undefined) return null
  const from = closer ?? start.value
  const count = countOf(typed, LIMITS.sentence)
  const isOff = disabled || changing.isAtWork || waits !== undefined
  const cannotSend = isOff || typed.trim() === '' || tooLong(typed, LIMITS.sentence)
  function send() {
    // Both presses are taken away, or turned off: what comes of them is said here.
    status.current?.focus()
    changing.press({ from, words: typed.trim() })
  }
  /** As a wish ends by it, it is heard with what came of that; else it only stands there. */
  const isNoMore = mockups.redrawsLeft === 0
  /** The last that they may have is not there yet: "choose the closest" is for later. */
  const isLastToCome = mockups.coming.some(isRedraw)
  const isOver = isNoMore && !isLastToCome
  const isEndedByIt =
    (isNoMore && changing.done?.noneLeft === true) || (isOver && changing.undrawn)
  return (
    <div className="change">
      <div className="mf-field">
        <label className="change__title heading" htmlFor="mockups-change">
          {w.title}
        </label>
        <p id="mockups-change-help" className="mf-field__hint">
          {w.help}
        </p>
        <textarea
          id="mockups-change"
          className="mf-field__input name-it__looks"
          rows={3}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-describedby={
            count === undefined
              ? 'mockups-change-help'
              : 'mockups-change-help mockups-change-count'
          }
        />
        {count === undefined ? null : <FieldCount id="mockups-change-count" {...count} />}
      </div>
      {closer === null && starts.length > 1 ? (
        <div className="change__from">
          <span className="body" aria-hidden="true">
            {w.startFrom}
          </span>
          <SegmentedControl
            role="radiogroup"
            label={w.startFrom}
            options={starts}
            value={from}
            onChange={changing.setFrom}
          />
        </div>
      ) : null}
      {isOver && !isEndedByIt ? <p className="body-lead">{w.noMore}</p> : null}
      {notice === undefined ? null : (
        <div role="alert">
          <Card tone={notice.tone}>
            <p className="body-lead">{notice.words}</p>
            {notice.reference === undefined ? null : (
              <SupportReference reference={notice.reference} />
            )}
            {notice.button === undefined ? null : (
              <div className="describe__actions">
                <Button kind="secondary" disabled={cannotSend} onClick={send}>
                  {words.describe[notice.button]}
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}
      {/* Always there, so that a screen reader hears each as it comes. */}
      <div role="status" ref={status} tabIndex={-1}>
        {step !== null ? (
          <>
            <StateChip
              state="working"
              label={words.steps[step.step as keyof typeof words.steps]}
            />
            {step.step === 'writing' && step.smaller === true ? (
              <p className="body-lead">{words.plan.smallerWriting}</p>
            ) : null}
          </>
        ) : waits !== undefined ? (
          <>
            <Card tone="waiting">
              <p className="body-lead">{words.paused}</p>
              {waits.reference === undefined ? null : (
                <SupportReference reference={waits.reference} />
              )}
            </Card>
            {/* Theirs alone, and with one to choose: nobody else has this box, and nor is it there before that. */}
            {disabled ? null : <p className="body-lead">{w.mayChoose}</p>}
          </>
        ) : null}
        <Outcome changing={changing} isNoMore={isEndedByIt} mayAsk={!isOver} />
        {redraw !== null && step === null ? <DrawnAgain drawn={redraw.drawn} /> : null}
      </div>
      <div className="plan__actions">
        <Button kind="secondary" disabled={cannotSend} onClick={send}>
          {w.button}
        </Button>
        {onPick === null ? null : (
          <Button kind="secondary" onClick={onPick}>
            {w.pick}
          </Button>
        )}
      </div>
    </div>
  )
}
