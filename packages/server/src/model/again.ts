/**
 * NEITHER MODEL CAN BE REACHED (Rich, 2026-12-21: *"we've paused … and we'll carry on when they're
 * back"*): a round of work and the plan each try again by themselves, after 1, 2 and 5 minutes, then
 * every 10, for a day; then today's words, and Carry on is theirs.
 */
const MINUTE = 60_000
export const AGAIN_MS = [1, 2, 5, 10].map((minutes) => minutes * MINUTE)
/** The platform's own restart takes some seconds: so the first tries after it went away come soon, before those. */
export const SOON_MS = [5_000, 10_000, 20_000]
export const AWAY_MS = 24 * 60 * MINUTE

/** How long before the try that follows `tries` of them (from 1): the last wait again and again. */
export const waitFor = (tries: number, every: readonly number[] = AGAIN_MS): number =>
  every[Math.min(tries, every.length) - 1] ?? 10 * MINUTE
