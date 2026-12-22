import { CAPABLE_MODEL, type OnModel } from './client.js'

/**
 * WHAT OUR SERVER LAST HEARD OF THE CAPABLE MODEL (the slower model). Measured 2026-12-21: when the
 * usual model fails, the gateway's headers come only with the fallback's first word, 44 to 54 s after
 * a plan is asked for. So the first person cannot be told sooner, and the next one can: a plan or a
 * round that starts while the last answer heard fell back says so at once.
 *
 * When nobody answers, no smaller model is at work, so that clears it too.
 *
 * One moment, shared by everyone and nobody's, in memory alone: a restart forgets it. From the headers
 * only, never from slowness. An app on another model by choice neither reads it nor sets it.
 */
const FRESH_MS = 10 * 60_000

export interface LastHeard {
  heard: OnModel
  /** Whether the last answer heard of this model fell back, less than ten minutes ago. */
  fellBack(model: string): boolean
}

export function createLastHeard(now: () => number = Date.now): LastHeard {
  /** When the last answer came, if the fallback gave it. */
  let fellBackAt: number | null = null
  return {
    heard(asked, fallback) {
      if (asked === CAPABLE_MODEL) fellBackAt = fallback === true ? now() : null
    },
    fellBack: (model) =>
      model === CAPABLE_MODEL && fellBackAt !== null && now() - fellBackAt < FRESH_MS,
  }
}
