import type { MockupsView } from '@manifest-app/server/progress'
import { Button } from '@manifest-app/ui'
import { words } from '../../words.js'
import { SupportReference } from '../reference.js'
import type { Theirs } from '../change/together.js'
import type { GoingOn } from './going-on.js'
import { failedWords, howFar, isDrawnOn, isTenMinutes } from './model.js'

const w = words.mockups

/** One line, said again as it changes: always there, so that a screen reader hears each. */
export const HowFar = ({ mockups }: { mockups: MockupsView }) => (
  <p className="body-lead" role="status">
    {howFar(mockups)}
  </p>
)

/** None came: why, and its reference. To a colleague, only that none did: the reference is its person's to quote. */
export function CouldNot({
  mockups,
  goingOn,
  theirs,
  now,
  timeZone,
}: {
  mockups: MockupsView | null
  goingOn: GoingOn
  theirs: Theirs
  now: () => Date
  timeZone: string | undefined
}) {
  const isTheirs = theirs !== null
  const reference = isTheirs ? undefined : (goingOn.gaveUp ?? mockups?.failure?.reference)
  return (
    <>
      <p className="body-lead">{failedWords(mockups, isTheirs, now(), timeZone)}</p>
      {reference === undefined ? null : <SupportReference reference={reference} />}
    </>
  )
}

/** The drawing, gone on with by a press of theirs. */
export const Again = ({
  kind,
  goingOn,
  disabled,
}: {
  kind: 'primary' | 'secondary'
  goingOn: GoingOn
  disabled: boolean
}) => (
  <Button kind={kind} disabled={disabled || goingOn.isAsking} onClick={goingOn.again}>
    {words.describe.tryAgain}
  </Button>
)

/** Both ways on, when none came. */
export const WaysOn = ({
  goingOn,
  isAgain,
  disabled,
  onWithout,
}: {
  goingOn: GoingOn
  /** False while something else on the page has a [Try again], which means another thing. */
  isAgain: boolean
  disabled: boolean
  onWithout: () => void
}) => (
  <>
    {isAgain ? <Again kind="primary" goingOn={goingOn} disabled={disabled} /> : null}
    <Button kind="secondary" disabled={disabled} onClick={onWithout}>
      {w.without}
    </Button>
  </>
)

/** The box beside the plan, as it reads while there are mock-ups: what is asked of them, and how far we are. */
export function MockupsLead({
  mockups,
  goingOn,
}: {
  mockups: MockupsView
  goingOn: GoingOn
}) {
  const gaveUp = goingOn.gaveUp !== null
  return (
    <>
      <p className="body-lead">
        {/* Once there are no more to come, or we could not go on, we draw nothing. */}
        {isDrawnOn(mockups, gaveUp) ? `${w.whileYouRead} ` : ''}
        {w.next}
      </p>
      <HowFar mockups={mockups} />
      {mockups.designs.length === 0 && isTenMinutes(mockups, gaveUp) ? (
        <p className="body-lead">{w.proposed.tenMinutes}</p>
      ) : null}
    </>
  )
}
