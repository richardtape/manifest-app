import type { MockupsView } from '@manifest-app/server/progress'
import { words } from '../../words.js'
import { monthResetsAt, whenWords } from '../describe/model.js'

const w = words.mockups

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

/** How far we are, in one line: as each comes; and while the first has not, what it waits for. */
export function howFar(mockups: MockupsView): string {
  const ready = readyOf(mockups)
  if (ready > 0) return w.ready[Math.min(ready, 3) as 1 | 2 | 3]
  if (mockups.status === 'line') return words.building.needs.line
  // Our models, or whatever we make them with: we ask again by ourselves.
  if (mockups.status === 'away') return words.building.needs.rooms
  return w.drawing
}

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
