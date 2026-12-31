import { isPassing, isSessionCode } from '../../build/round/endings.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Desk } from '../builder.js'
import { RoomWait } from '../rooms.js'
import type { Sayings } from './sayings.js'

/** What pi said as it finished; `sayings` once that is in words for the person. */
export interface LastWord {
  last: string | null
  sayings: Sayings | null
}

/**
 * Nothing was wrong with the work: the platform, its room or our models were away, or failed at what they were asked, or
 * would not have the session. After each of these the round may go on by itself (build/round/endings.ts).
 */
const isAway = (error: unknown) =>
  error instanceof RoomWait ||
  error instanceof ModelError ||
  (error instanceof PlatformRefusal &&
    (error.status === null || isPassing(error) || isSessionCode(error.code)))

/**
 * WHAT pi SAID LAST, FROM WHEN IT HAS FINISHED UNTIL ITS WORK IS SAVED, through every wait that comes between: it is not
 * asked, and paid, to go on with work that it has done. Kept from one leg to the next (`Desk.memory`), beside what level.ts
 * keeps there, and gone at a Stop. Whoever finds that the workspace has gone forgets it: that work is to be done again.
 */
export function lastWordOf(desk: Pick<Desk, 'memory' | 'remember'>) {
  const mine = () => (desk.memory() ?? {}) as { level?: unknown; word?: LastWord }
  return {
    now: () => mine().word ?? null,
    keep: (word: LastWord) => desk.remember({ ...mine(), word }),
    forget() {
      const { level, word } = mine()
      if (word !== undefined) desk.remember({ level })
    },
    /** Nor is it kept through any other fault, which may be of what pi made: pi is asked again then, as ever. */
    through(error: unknown) {
      if (!isAway(error)) this.forget()
    },
    /** For level.ts, as if the memory were its own. */
    beside: {
      memory: () => mine().level,
      remember: (level: unknown) => desk.remember({ ...mine(), level }),
    },
  }
}
