import type { MockupPage, MockupsView, MockupView } from '@manifest-app/server/progress'
import { words } from '../../words.js'
import { monthResetsAt, whenWords } from '../describe/model.js'

const w = words.mockups

/** The ids of the three, in the order they are shown; any other is one drawn again. */
const THREE = ['one', 'two', 'three']
export const isRedraw = (id: string) => !THREE.includes(id)

/** Those of the three that are ready. A redraw is no part of how far the three are. */
const readyOf = ({ designs }: MockupsView) =>
  designs.filter(({ from }) => from === null).length

/**
 * WHAT THERE IS FOR THEM. `none`: no mock-ups here, or they chose to build without them, before there was one. `failed`:
 * none came, and none will by itself. `some`: one is ready, or one is to come.
 */
export function standingOf(
  mockups: MockupsView | null,
  gaveUp: boolean,
): 'none' | 'failed' | 'some' {
  if (mockups === null) return 'none'
  if (mockups.designs.length > 0) return 'some'
  if (mockups.status === 'stopped') return 'none'
  return mockups.status === 'failed' || gaveUp ? 'failed' : 'some'
}

/** More are to come, and by themselves: what says that we draw is true. */
export const isDrawnOn = (mockups: MockupsView, gaveUp: boolean) =>
  mockups.coming.length > 0 && !gaveUp

/** They chose before all three were there, and nothing was built: those that were stopped may still be drawn. */
export const isCutShort = ({ status, designs, coming }: MockupsView) =>
  status === 'stopped' &&
  !THREE.every((id) => coming.includes(id) || designs.some((one) => one.id === id))

/** In line, or with nothing to draw with: nothing is being drawn, and how long it takes nobody knows. */
export const isWaiting = ({ status }: MockupsView) =>
  status === 'line' || status === 'away'

/** What it waits for, in Rich's words. Our models, or whatever we make them with: we ask again by ourselves. */
const waitsFor = ({ status }: MockupsView): string | null =>
  status === 'line'
    ? words.building.needs.line
    : status === 'away'
      ? words.building.needs.rooms
      : null

/** One is being drawn: then we say so, and how long it takes, for one drawn again takes as long. */
export const isDrawing = (mockups: MockupsView, gaveUp: boolean) =>
  isDrawnOn(mockups, gaveUp) && !isWaiting(mockups)

/** Those of the three are still to come: until then, one that is there may be chosen early. */
export const isOfThree = ({ coming }: MockupsView) => coming.some((id) => !isRedraw(id))

/** The redraw that is drawn, or is next, with how many of its pages there are; null while there is none, or we wait. */
export function redrawOf(mockups: MockupsView, gaveUp: boolean) {
  const id = mockups.coming.find(isRedraw)
  if (id === undefined || gaveUp || isWaiting(mockups)) return null
  return { id, drawn: mockups.drawing.find((one) => one.id === id) ?? null }
}

/** How far we are, in one line: as each comes; and while none of them is there to speak of, what it waits for. */
export function howFar(mockups: MockupsView, gaveUp: boolean): string {
  const ready = readyOf(mockups)
  const { coming, designs } = mockups
  if (ready > 0 && isOfThree(mockups)) return w.ready[Math.min(ready, 3) as 1 | 2 | 3]
  // Of the three there is no more to say while another is drawn.
  const isDone = ready > 0 && (coming.length === 0 || gaveUp)
  if (isDone && ready === 3 && designs.length === 3) return w.ready[3]
  // Fewer than three, or more: "the first" would promise another, and "all three" leave one out.
  if (isDone) return w.allThere[designs.length === 1 ? 1 : 2]
  return waitsFor(mockups) ?? (ready > 0 ? w.drawingAgain : w.drawing)
}

/** What the rest of the three wait for, while `howFar` speaks of those that are ready; null when nothing is left unsaid. */
export const restWaitsFor = (mockups: MockupsView, gaveUp: boolean): string | null =>
  isDrawnOn(mockups, gaveUp) && isOfThree(mockups) && readyOf(mockups) > 0
    ? waitsFor(mockups)
    : null

/** None came, and to try again may bring some. */
export const mayTryAgain = (mockups: MockupsView | null) =>
  mockups?.failure?.isFinal !== true

/** Why there is none: a spent month as the plan says it, or that we could not. */
export function failedWords(
  mockups: MockupsView | null,
  /** A colleague's reading it: whose month is spent, and how much that is, is not for them. */
  isTheirs: boolean,
  now: Date,
  timeZone: string | undefined,
): string {
  const allowance = mockups?.failure?.allowance ?? null
  if (allowance === null || isTheirs) return w.failed
  const { monthlyUsd, resetsAt } = allowance
  return words.plan.allowanceUsed(
    `$${monthlyUsd.toFixed(2)}`,
    whenWords(resetsAt === null ? monthResetsAt(now) : new Date(resetsAt), timeZone),
  )
}

/** A place for each: those that are ready, and, while we draw, those to come. */
export type Place =
  | { kind: 'ready'; id: string; design: MockupView }
  | { kind: 'coming'; id: string; drawn: { ready: number; of: number } | null }

/** The three in their order, whichever comes first, and then those drawn again. */
export function placesOf(mockups: MockupsView, isDrawn: boolean): Place[] {
  const { designs, coming, drawing } = mockups
  const all: Place[] = [
    ...designs.map((design) => ({ kind: 'ready' as const, id: design.id, design })),
    ...(isDrawn ? coming : []).map((id) => ({
      ...{ kind: 'coming' as const, id },
      drawn: drawing.find((one) => one.id === id) ?? null,
    })),
  ]
  const at = ({ id }: Place) => (isRedraw(id) ? THREE.length : THREE.indexOf(id))
  return all.toSorted((a, b) => at(a) - at(b))
}

/**
 * The ones they may start from, as they are spoken of: by their place on the screen, and one drawn again by its name. With
 * one of the three lost, the third stands second: then each goes by its name.
 */
export function startsOf({ designs, coming }: MockupsView) {
  const areAll = THREE.every(
    (id) => coming.includes(id) || designs.some((one) => one.id === id),
  )
  const ordinals: Record<string, string> = areAll ? w.change.ordinals : {}
  return designs.map(({ id, name }) => ({ value: id, label: ordinals[id] ?? name }))
}

/** *"Three of six pages drawn so far"*; null while there is none to speak of. */
export const drawnSoFar = (drawn: { ready: number; of: number } | null) =>
  drawn === null || drawn.ready === 0 ? null : w.pagesDrawn(drawn.ready, drawn.of)

export const frontOf = (pages: MockupPage[]): MockupPage | undefined =>
  pages.find(({ key }) => key === 'front') ?? pages[0]

/** The pages shown small: the front page, the one before signing in when there is one, and on to three. */
export function smallOf(pages: MockupPage[]): MockupPage[] {
  const front = frontOf(pages)
  if (front === undefined) return []
  const rest = pages.filter((page) => page !== front)
  const before = rest.filter(({ key }) => key === 'welcome')
  return [front, ...before, ...rest.filter((page) => !before.includes(page))].slice(0, 3)
}

/** One, and not several: *everybody needs*, and *students need*. */
const ONE = /^(?:(?:every|any|some)(?:body|one)|each|every|an?|one)\b/i

/** What is asked of a page, of the people it is for, by the words the design has for them. */
export const askOf = ({ key, who }: MockupPage): string =>
  key === 'welcome'
    ? w.label.ask(w.label.somebodyNew, true)
    : w.label.ask(who, ONE.test(who))
