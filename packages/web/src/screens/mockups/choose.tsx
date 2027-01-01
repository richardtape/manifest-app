import { Button } from '@manifest-app/ui'
import { words } from '../../words.js'

const w = words.mockups

/**
 * CHOOSING ONE, side by side and looked at closely: the one place for it.
 *
 * FOR THE PLAN'S TASK 10 TO FILL: `onClick` sends `choose`, with the plan's version and this design's id. Until then a
 * press does nothing.
 */
export const ChooseThis = ({
  isEarly,
  disabled,
  describedBy,
}: {
  /** Of the three, others are still to come. */
  isEarly: boolean
  disabled: boolean
  /** The id of the design's name. */
  describedBy: string
}) => (
  <>
    {isEarly ? <p className="body mockup__early">{w.likeThis}</p> : null}
    <Button kind="primary" disabled={disabled} describedBy={describedBy}>
      {w.choose}
    </Button>
  </>
)
