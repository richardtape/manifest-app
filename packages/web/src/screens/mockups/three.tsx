import type { MockupPage, MockupsView, MockupView } from '@manifest-app/server/progress'
import { Button, StateChip } from '@manifest-app/ui'
import { useRef } from 'react'
import { words } from '../../words.js'
import { ChooseThis } from './choose.js'
import { frameName, SealedFrame } from './frame.js'
import {
  drawnSoFar,
  isOfThree,
  isRedraw,
  isWaiting,
  placesOf,
  smallOf,
  type Place,
} from './model.js'
import { NotLoaded } from './not-loaded.js'
import { keyOf, usePage, useSeen, type Pages } from './pages.js'

const w = words.mockups

/** What was pressed, so that the focus goes back to it. */
export const closerId = (design: string) => `closer-${design}`
const viewId = (design: string, page: string) => `view-${design}-${page}`

/** Opens one of them, at a page; `from` is the id of what was pressed. */
export type Open = (design: string, page: string | undefined, from: string) => void

/** One page, small: the sealed page to look at, and over it a button of ours to press. */
function SmallView({
  pages,
  design,
  page,
  onOpen,
}: {
  pages: Pages
  design: MockupView
  page: MockupPage
  onOpen: Open
}) {
  const at = useRef<HTMLDivElement>(null)
  const of = { design, page, size: 'laptop' } as const
  const { html, again } = usePage(pages, of, useSeen(at))
  const name = frameName(design, page)
  const id = viewId(design.id, page.key)
  const open = useRef<HTMLButtonElement>(null)
  return (
    <div className="mockup__view" ref={at}>
      {again === null ? (
        <div aria-hidden="true">
          <SealedFrame key={keyOf(of)} isSmall name={name} size="laptop" html={html} />
        </div>
      ) : (
        <NotLoaded
          size="laptop"
          isSmall
          of={id}
          onAgain={() => {
            again()
            open.current?.focus()
          }}
        />
      )}
      <p className="mockup__page caption" aria-hidden="true">
        {page.title}
      </p>
      <button
        id={id}
        ref={open}
        type="button"
        className="mockup__open"
        aria-label={name}
        onClick={() => onOpen(design.id, page.key, id)}
      />
    </div>
  )
}

function Ready({
  pages,
  design,
  canChoose,
  isEarly,
  disabled,
  onOpen,
  onChoose,
}: {
  pages: Pages
  design: MockupView
  canChoose: boolean
  isEarly: boolean
  disabled: boolean
  onOpen: Open
  onChoose: (design: string) => void
}) {
  const id = closerId(design.id)
  const name = `mockup-${design.id}`
  return (
    <>
      <div className="mockup__views">
        {smallOf(design.pages).map((page) => (
          <SmallView key={page.key} {...{ pages, design, page, onOpen }} />
        ))}
      </div>
      <div className="mockup__about">
        <h3 className="heading" id={name}>
          {design.name}
        </h3>
        <p className="body-lead">{design.say}</p>
        {design.old ? <p className="body mockup__old">{w.old}</p> : null}
        <div className="mockup__actions">
          <Button
            id={id}
            kind="secondary"
            describedBy={name}
            onClick={() => onOpen(design.id, undefined, id)}
          >
            {w.lookCloser}
          </Button>
          {canChoose ? (
            <ChooseThis
              {...{ isEarly, disabled }}
              describedBy={name}
              onChoose={() => onChoose(design.id)}
            />
          ) : null}
        </div>
      </div>
    </>
  )
}

/** A place still empty. While we wait for a room nothing is being drawn, and it says nothing. */
function Coming({
  place,
  isWaiting,
}: {
  place: Extract<Place, { kind: 'coming' }>
  isWaiting: boolean
}) {
  if (isWaiting) return <div className="mockup__empty" aria-hidden="true" />
  const far = drawnSoFar(place.drawn)
  return (
    <div className="mockup__empty">
      <StateChip
        state="working"
        label={isRedraw(place.id) ? w.drawingAgain : w.drawingThis}
      />
      {far === null ? null : <p className="body">{far}</p>}
    </div>
  )
}

/** ALL OF THEM, SIDE BY SIDE: each in a place of its own from the first, so that nothing moves as another comes. */
export function Three({
  pages,
  mockups,
  isDrawn,
  canChoose,
  disabled,
  onOpen,
  onChoose,
}: {
  pages: Pages
  mockups: MockupsView
  /** More are to come, by themselves. */
  isDrawn: boolean
  canChoose: boolean
  disabled: boolean
  onOpen: Open
  onChoose: (design: string) => void
}) {
  const places = placesOf(mockups, isDrawn)
  const waits = isWaiting(mockups)
  return (
    // A list with its marks taken off is none to Safari, unless it says so.
    <ul className="mockups__three" role="list">
      {places.map((place) => (
        <li key={place.id} className="mockup">
          {place.kind === 'ready' ? (
            <Ready
              design={place.design}
              isEarly={isDrawn && isOfThree(mockups)}
              {...{ pages, canChoose, disabled, onOpen, onChoose }}
            />
          ) : (
            <Coming place={place} isWaiting={waits} />
          )}
        </li>
      ))}
    </ul>
  )
}
