import type { MockupsView } from '@manifest-app/server/progress'
import { Button } from '@manifest-app/ui'
import { useEffect, useRef, useState } from 'react'
import { words } from '../../words.js'
import { SupportReference } from '../reference.js'
import type { Theirs } from '../change/together.js'
import type { GoingOn } from './going-on.js'
import {
  drawnSoFar,
  failedWords,
  howFar,
  isRedraw,
  isDrawing,
  isWaiting,
  standingOf,
} from './model.js'

const w = words.mockups

/**
 * One line, said again as it changes: always there, so that a screen reader hears each. `isInBox`: of a redraw it hears in
 * the box that it was asked for in (`change.tsx`), and not here too.
 */
export function HowFar({
  mockups,
  gaveUp,
  isInBox = false,
}: {
  mockups: MockupsView
  gaveUp: boolean
  isInBox?: boolean
}) {
  const line = howFar(mockups, gaveUp)
  return (
    <p className="body-lead" role="status">
      {isInBox && line === w.drawingAgain ? <span aria-hidden="true">{line}</span> : line}
    </p>
  )
}

const MINUTE_MS = 60_000
const LONG_ENOUGH_MS = 5_000

/** What was said last, and when. */
interface Spoken {
  line: string | null
  at: number
}

/**
 * What a screen reader is told of it, and when: the latest, once a minute at most, for it changes every 15 seconds and
 * there are three. Said, it is taken away: the same words stand in their place for whoever reads the page.
 * It is the screen's, above both views, so that a visit to one of them starts no minute anew.
 */
function useSaidNowAndThen(line: string | null): string {
  const last = useRef<Spoken>({ line: null, at: -Infinity })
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
  }, [line])
  useEffect(() => {
    if (said === '') return
    const timer = setTimeout(() => setSaid(''), LONG_ENOUGH_MS)
    return () => clearTimeout(timer)
  }, [said])
  return said
}

/**
 * The pages drawn so far, for a screen reader alone: of the one furthest on. Looked at closely nothing is seen of the three
 * that are to come, and nothing is said of them.
 */
export function PagesSaid({
  mockups,
  isDrawn,
  isCloser,
}: {
  mockups: MockupsView
  /** More are to come, by themselves. */
  isDrawn: boolean
  isCloser: boolean
}) {
  const furthest = mockups.drawing
    .filter(({ id }) => mockups.coming.includes(id) && (!isCloser || isRedraw(id)))
    .toSorted((a, b) => b.ready / b.of - a.ready / a.of)[0]
  const isSaid = isDrawn && !isWaiting(mockups)
  const said = useSaidNowAndThen(isSaid ? drawnSoFar(furthest ?? null) : null)
  return (
    <p className="visually-hidden" role="status">
      {said}
    </p>
  )
}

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

/**
 * [Draw the missing ones] AND [Try again], PRESSED: the button is off at once, and then gone, so the keyboard is taken to
 * `status`, which is always there; and there it is said, for a screen reader alone, that we draw. It stands on the page for
 * everybody else, and so is soon taken away: at once when nothing is drawn after all.
 */
export function useDrawnAgain(goingOn: GoingOn, mockups: MockupsView | null) {
  const status = useRef<HTMLDivElement>(null)
  const [said, setSaid] = useState<string | null>(null)
  const { gaveUp } = goingOn
  const isSomeThere = standingOf(mockups, gaveUp !== null) === 'some'
  const isNotDrawn = gaveUp !== null || (mockups !== null && isWaiting(mockups))
  useEffect(() => {
    if (said === null) return
    if (isNotDrawn) return setSaid(null)
    const timer = setTimeout(() => setSaid(null), LONG_ENOUGH_MS)
    return () => clearTimeout(timer)
  }, [said, isNotDrawn])
  return {
    status,
    said: said === null ? null : <span className="visually-hidden">{said}</span>,
    goingOn: {
      ...goingOn,
      again() {
        status.current?.focus()
        setSaid(isSomeThere ? w.stillDrawing : w.drawing)
        goingOn.again()
      },
    },
  }
}

/** The drawing, gone on with by a press of theirs. With some there it says what it does: another thing may be tried again. */
export const Again = ({
  kind,
  isSomeThere = false,
  goingOn,
  disabled,
}: {
  kind: 'primary' | 'secondary'
  isSomeThere?: boolean
  goingOn: GoingOn
  disabled: boolean
}) => (
  <Button kind={kind} disabled={disabled || goingOn.isAsking} onClick={goingOn.again}>
    {isSomeThere ? w.drawMissing : words.describe.tryAgain}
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
  /** False while something else on the page has a [Try again], which means another thing; and where it would be in vain. */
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
        {/* Once there are no more to come, or we could not go on, or while we wait for a room, we draw nothing. */}
        {isDrawing(mockups, gaveUp) ? `${w.whileYouRead} ` : ''}
        {w.next}
      </p>
      <HowFar mockups={mockups} gaveUp={gaveUp} />
      {mockups.designs.length === 0 && isDrawing(mockups, gaveUp) ? (
        <p className="body-lead">{w.tenMinutes}</p>
      ) : null}
    </>
  )
}
