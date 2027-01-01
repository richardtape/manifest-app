import type { MockupPage, MockupsView, MockupView } from '@manifest-app/server/progress'
import { Button, StateChip } from '@manifest-app/ui'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { words } from '../../words.js'
import { ChooseThis } from './choose.js'
import { frameName, SealedFrame } from './frame.js'
import {
  drawnSoFar,
  isRedraw,
  isWaiting,
  placesOf,
  smallOf,
  type Place,
} from './model.js'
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
  const html = usePage(pages, of, useSeen(at))
  const name = frameName(design, page)
  const id = viewId(design.id, page.key)
  return (
    <div className="mockup__view" ref={at}>
      <div aria-hidden="true">
        <SealedFrame key={keyOf(of)} isSmall name={name} size="laptop" html={html} />
        <p className="mockup__page caption">{page.title}</p>
      </div>
      <button
        id={id}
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
}: {
  pages: Pages
  design: MockupView
  canChoose: boolean
  isEarly: boolean
  disabled: boolean
  onOpen: Open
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
            <ChooseThis isEarly={isEarly} disabled={disabled} describedBy={name} />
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

const MINUTE_MS = 60_000
const LONG_ENOUGH_MS = 5_000

/** What was said last, and when. */
export interface Spoken {
  line: string | null
  at: number
}

/**
 * What a screen reader is told of it, and when: the latest, once a minute at most, for it changes every 15 seconds and
 * there are three. Said, it is taken away: the same words stand in their place for whoever reads the page.
 * `last` is the screen's, so that a visit to one of them starts no minute anew.
 */
function useSaidNowAndThen(line: string | null, last: RefObject<Spoken>): string {
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (line === null || line === last.current.line) return
    const timer = setTimeout(
      () => {
        last.current = { line, at: Date.now() }
        setSaid(line)
      },
      Math.max(0, last.current.at + MINUTE_MS - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [line, last])
  useEffect(() => {
    if (said === '') return
    const timer = setTimeout(() => setSaid(''), LONG_ENOUGH_MS)
    return () => clearTimeout(timer)
  }, [said])
  return said
}

/** ALL OF THEM, SIDE BY SIDE: each in a place of its own from the first, so that nothing moves as another comes. */
export function Three({
  pages,
  mockups,
  isDrawn,
  canChoose,
  disabled,
  spoken,
  onOpen,
}: {
  pages: Pages
  mockups: MockupsView
  /** More are to come, by themselves. */
  isDrawn: boolean
  canChoose: boolean
  disabled: boolean
  spoken: RefObject<Spoken>
  onOpen: Open
}) {
  const places = placesOf(mockups, isDrawn)
  const waits = isWaiting(mockups)
  /** The one furthest on is the one to tell of. */
  const furthest = places
    .flatMap((place) => (place.kind === 'coming' && place.drawn ? [place.drawn] : []))
    .toSorted((a, b) => b.ready / b.of - a.ready / a.of)[0]
  const said = useSaidNowAndThen(waits ? null : drawnSoFar(furthest ?? null), spoken)
  return (
    <>
      <p className="visually-hidden" role="status">
        {said}
      </p>
      {/* A list with its marks taken off is none to Safari, unless it says so. */}
      <ul className="mockups__three" role="list">
        {places.map((place) => (
          <li key={place.id} className="mockup">
            {place.kind === 'ready' ? (
              <Ready
                design={place.design}
                isEarly={isDrawn}
                {...{ pages, canChoose, disabled, onOpen }}
              />
            ) : (
              <Coming place={place} isWaiting={waits} />
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
