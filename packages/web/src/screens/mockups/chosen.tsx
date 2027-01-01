import type { MockupsView } from '@manifest-app/server/progress'
import { useId, useRef } from 'react'
import type { Ours } from '../../ours/api.js'
import { words } from '../../words.js'
import { frameName, SealedFrame } from './frame.js'
import { frontOf } from './model.js'
import { keyOf, usePage, usePages, useSeen } from './pages.js'

type Chosen = NonNullable<ReturnType<typeof chosenOf>>

/** The one they chose, and its front page; null for whoever chose none. */
export function chosenOf(mockups: MockupsView | null) {
  const design = mockups?.designs.find(({ id }) => id === mockups.chosen)
  const page = design === undefined ? undefined : frontOf(design.pages)
  return design === undefined || page === undefined ? null : { design, page }
}

/** THE MOCK-UP THEY CHOSE, beside the build that keeps to it: its front page, small, and sealed as all of them are. */
export function ChosenMockup({
  ours,
  conversationId,
  chosen: { design, page },
  isTheirs,
  expire,
}: {
  ours: Ours
  conversationId: string
  chosen: Chosen
  /** Somebody else chose it: a colleague reads this. */
  isTheirs: boolean
  expire: () => void
}) {
  const pages = usePages(ours, conversationId, expire)
  const at = useRef<HTMLDivElement>(null)
  const title = useId()
  const of = { design, page, size: 'laptop' } as const
  const html = usePage(pages, of, useSeen(at))
  return (
    <section className="chosen" aria-labelledby={title} ref={at}>
      <h2 className="chosen__title" id={title}>
        {isTheirs ? words.mockups.chosenByThem : words.mockups.chosen}
      </h2>
      <div className="chosen__view" aria-hidden="true">
        <SealedFrame
          key={keyOf(of)}
          isSmall
          name={frameName(design, page)}
          size="laptop"
          html={html}
        />
      </div>
      <p className="building__quiet">{design.name}</p>
    </section>
  )
}
