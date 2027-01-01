import { Button } from '@manifest-app/ui'
import { words } from '../../words.js'
import { shapeOf } from './frame.js'
import type { Size } from './pages.js'

/**
 * IN THE PLACE OF A PAGE THAT COULD NOT BE FETCHED, and as large: that it did not load, and the press that asks again. Ours,
 * and never inside a frame. Whoever draws it puts the focus somewhere that stays, for the button goes as it is pressed.
 */
export const NotLoaded = ({
  size,
  isSmall = false,
  isSaid = false,
  of,
  onAgain,
}: {
  size: Size
  isSmall?: boolean
  /** Called out to whoever hears the page: for the one they look at, and not for nine small ones at once. */
  isSaid?: boolean
  /** The id of what names the page. */
  of: string
  onAgain: () => void
}) => (
  <div
    className={isSmall ? 'not-loaded not-loaded--small' : 'not-loaded'}
    style={shapeOf(size)}
    role={isSaid ? 'alert' : undefined}
  >
    <p>{words.mockups.notLoaded}</p>
    <Button
      kind="secondary"
      describedBy={of}
      onClick={onAgain}
      {...(isSmall ? { size: 'sm' as const } : {})}
    >
      {words.describe.tryAgain}
    </Button>
  </div>
)
