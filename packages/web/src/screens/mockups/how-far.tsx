import type { MockupsView } from '@manifest-app/server/progress'
import { Button } from '@manifest-app/ui'
import { words } from '../../words.js'
import { SupportReference } from '../reference.js'
import type { GoingOn } from './going-on.js'
import { failedWords, howFar } from './model.js'

const w = words.mockups

/** One line, said again as it changes: always there, so that a screen reader hears each. */
export const HowFar = ({ mockups }: { mockups: MockupsView }) => (
  <p className="body-lead" role="status">
    {howFar(mockups)}
  </p>
)

/** None came: why, and its reference. */
export function CouldNot({
  mockups,
  goingOn,
  now,
  timeZone,
}: {
  mockups: MockupsView | null
  goingOn: GoingOn
  now: () => Date
  timeZone: string | undefined
}) {
  const reference = goingOn.gaveUp ?? mockups?.failure?.reference
  return (
    <>
      <p className="body-lead">{failedWords(mockups, now(), timeZone)}</p>
      {reference === undefined ? null : <SupportReference reference={reference} />}
    </>
  )
}

/** Both ways on, when none came. */
export const WaysOn = ({
  goingOn,
  disabled,
  onWithout,
}: {
  goingOn: GoingOn
  disabled: boolean
  onWithout: () => void
}) => (
  <>
    <Button
      kind="primary"
      disabled={disabled || goingOn.isAsking}
      onClick={goingOn.again}
    >
      {words.describe.tryAgain}
    </Button>
    <Button kind="secondary" disabled={disabled} onClick={onWithout}>
      {w.without}
    </Button>
  </>
)

/** The box beside the plan, as it reads while there are mock-ups: what is asked of them, and how far we are. */
export function MockupsLead({ mockups }: { mockups: MockupsView }) {
  return (
    <>
      <p className="body-lead">
        {/* Once there are no more to come, we draw nothing. */}
        {mockups.coming.length > 0 ? `${w.whileYouRead} ` : ''}
        {w.next}
      </p>
      <HowFar mockups={mockups} />
    </>
  )
}
