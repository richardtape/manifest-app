import { Button } from '@manifest-app/ui'
import { words } from '../../words.js'

const w = words.mockups

/** CHOOSING ONE, side by side and looked at closely: yes to the plan and to this design, and the build begins. */
export const ChooseThis = ({
  isEarly,
  disabled,
  describedBy,
  onChoose,
}: {
  /** Of the three, others are still to come. */
  isEarly: boolean
  disabled: boolean
  /** The id of the design's name. */
  describedBy: string
  onChoose: () => void
}) => (
  <>
    {isEarly ? <p className="body mockup__early">{w.likeThis}</p> : null}
    <Button
      kind="primary"
      disabled={disabled}
      describedBy={describedBy}
      onClick={onChoose}
    >
      {w.choose}
    </Button>
  </>
)
