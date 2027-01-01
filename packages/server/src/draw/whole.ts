import { isDeepStrictEqual } from 'node:util'
import { JOB, WORKSPACE } from '../builders/index.js'
import type { Drawn } from './drawer.js'
import { madeOf, PRINTED_MOST, TOO_LARGE } from './made.js'
import type { Programs } from './programs.js'

/** One design, as a `draw` asks for it. */
export interface ToDraw {
  id: string
  prompt: string
  /** Whether it begins with a copy of the conversation that had the ideas. */
  forks: boolean
  /** What it is, and its pages; or what it lacks before we can say. */
  is(): Promise<Pick<Drawn, 'design' | 'is'> | { lacks: string }>
  /** The design that it is drawn from: one with all of its pages, as they were, is no new one. */
  from?: Drawn
}

/** The design, when all of it is there; else what is missing, for pi, and the same for our records. */
export type Whole = { design: Drawn } | { lacks: string[]; why: string }

/** WHETHER A DESIGN IS WHOLE: read out of its room, and made safe (made.ts). */
export const wholeIn =
  (programs: Programs, during: <T>(what: Promise<T>) => Promise<T>, stepMs: number) =>
  async (draw: ToDraw): Promise<Whole> => {
    const its = await draw.is()
    if ('lacks' in its) return { lacks: [its.lacks], why: 'it did not say what it is' }
    const { code, lines } = await programs.ran(
      ['node', `${JOB}/read-out.mjs`, `${WORKSPACE}/${draw.id}`],
      // 3: all but what it had no room for, or could not read. 4: there is no such folder.
      { most: PRINTED_MOST, ms: stepMs, answers: [0, 3, 4] },
    )
    if (code === null) return { lacks: [TOO_LARGE], why: 'its files were too large,' }
    const made = await during(madeOf(lines, its.is))
    const { pages, files, lacks } = made
    if (pages.length > 0 && isDeepStrictEqual(pages, draw.from?.pages))
      return {
        lacks: [
          `nothing has changed: every frozen page is the same as in ${WORKSPACE}/${draw.from!.id}. Make the change they ask for, and freeze the pages again`,
          ...lacks,
        ],
        why: 'it was the same as the one that it was drawn from,',
      }
    if (lacks.length === 0) return { design: { id: draw.id, ...its, pages, files } }
    const all = 2 * its.is.length
    return { lacks, why: `${all - pages.length} of its ${all} pages were not there` }
  }
