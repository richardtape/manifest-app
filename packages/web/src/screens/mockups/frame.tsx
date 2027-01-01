import type { MockupPage, MockupView } from '@manifest-app/server/progress'
import { useLayoutEffect, useRef, type CSSProperties, type Ref } from 'react'
import type { Size } from './pages.js'

/** The two sizes each page was drawn at. */
const DRAWN_AT: Record<Size, { width: number; height: number }> = {
  laptop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
}

/** The room that a page takes, whatever stands in it. */
export const shapeOf = (size: Size): CSSProperties => ({
  aspectRatio: `${DRAWN_AT[size].width} / ${DRAWN_AT[size].height}`,
})

export const frameName = (design: MockupView, page: MockupPage) =>
  `${design.name}: ${page.title}`

/**
 * A STRANGER'S PAGE, AND THE ONLY PLACE ONE IS SHOWN: in a frame with every permission withheld (`sandbox=""`), as its
 * document and never as an address. Never in our own page, whatever the reason.
 *
 * It is laid out at its true size and made smaller as a whole, so a laptop's page is a laptop's on a phone too. Whoever
 * draws one gives it a `key` of its page: another page is another frame, for a frame that changes its document adds a
 * step to the browser's own Back.
 */
export function SealedFrame({
  name,
  size,
  html,
  isSmall = false,
  describedBy,
  frame,
}: {
  name: string
  size: Size
  /** Null until it is here: its room is kept. */
  html: string | null
  /** One to open, not to read: the keyboard and the pointer pass it by. */
  isSmall?: boolean
  describedBy?: string
  frame?: Ref<HTMLIFrameElement>
}) {
  const box = useRef<HTMLDivElement>(null)
  const { width, height } = DRAWN_AT[size]
  useLayoutEffect(() => {
    const its = box.current
    if (its === null) return
    const fit = () => its.style.setProperty('--fit', String(its.clientWidth / width))
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watching = new ResizeObserver(fit)
    watching.observe(its)
    return () => watching.disconnect()
  }, [width])
  return (
    <div
      ref={box}
      className={isSmall ? 'sealed sealed--small' : 'sealed'}
      style={shapeOf(size)}
    >
      {html === null ? null : (
        // `sandbox` stands first: React sets them in this order, and it must be there before there is a document.
        <iframe
          sandbox=""
          srcDoc={html}
          ref={frame}
          title={name}
          className="sealed__frame"
          style={{ width, height }}
          tabIndex={isSmall ? -1 : undefined}
          aria-describedby={describedBy}
        />
      )}
    </div>
  )
}
