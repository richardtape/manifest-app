import type { MockupsView } from '@manifest-app/server/progress'
import { Button, Card, FieldCount, SegmentedControl, StateChip } from '@manifest-app/ui'
import { words } from '../../words.js'
import { countOf, LIMITS, tooLong } from '../limits.js'
import { SupportReference } from '../reference.js'
import type { Changing } from './changing.js'
import { startsOf } from './model.js'

const w = words.mockups.change

/** What came of the last thing they asked, when that is to be said. */
function Outcome({ changing }: { changing: Changing }) {
  const { done, isAsWritten } = changing
  if (done === null) return null
  const { did, noneLeft, cannot } = done
  if (cannot.length > 0)
    return (
      <p className="body-lead">
        {cannot.length === 1
          ? words.nameIt.cannotOne(cannot[0]!)
          : words.nameIt.cannotMany(cannot.join('; '))}
      </p>
    )
  return !did && !noneLeft && isAsWritten ? (
    <p className="body-lead">{w.nothing}</p>
  ) : null
}

/**
 * ANYTHING MISSING, OR NOT QUITE RIGHT? One box for how it looks and for what the app does: which of them it is, our server
 * finds out. In both views; side by side they say which mock-up they mean.
 */
export function SomethingToChange({
  mockups,
  changing,
  closer,
  disabled,
  onPick,
}: {
  mockups: MockupsView
  changing: Changing
  /** The one looked at closely: then it is the one they mean. Null side by side. */
  closer: string | null
  /** Something else that they pressed is under way. */
  disabled: boolean
  /** Opens the one that we would pick; null while there is none to open. */
  onPick: (() => void) | null
}) {
  const { typed, setTyped, step, waits, notice } = changing
  const starts = startsOf(mockups)
  const start = starts.find(({ value }) => value === changing.from) ?? starts[0]
  if (start === undefined) return null
  const from = closer ?? start.value
  const count = countOf(typed, LIMITS.sentence)
  const isOff = disabled || changing.isAtWork || waits !== undefined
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
      {mockups.redrawsLeft === 0 ? <p className="body-lead">{w.noMore}</p> : null}
      {notice === undefined ? null : (
        <div role="alert">
          <Card tone={notice.tone}>
            <p className="body-lead">{notice.words}</p>
            {notice.reference === undefined ? null : (
              <SupportReference reference={notice.reference} />
            )}
            {notice.retry === undefined || notice.button === undefined ? null : (
              <div className="describe__actions">
                <Button kind="secondary" disabled={isOff} onClick={notice.retry}>
                  {words.describe[notice.button]}
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}
      {/* Always there, so that a screen reader hears each as it comes. */}
      <div role="status">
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
          <Card tone="waiting">
            <p className="body-lead">{words.paused}</p>
            {waits.reference === undefined ? null : (
              <SupportReference reference={waits.reference} />
            )}
          </Card>
        ) : notice === undefined ? (
          <Outcome changing={changing} />
        ) : null}
      </div>
      <div className="plan__actions">
        <Button
          kind="secondary"
          disabled={isOff || typed.trim() === '' || tooLong(typed, LIMITS.sentence)}
          onClick={() => changing.press({ from, words: typed.trim() })}
        >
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
