import { setTimeout as pause } from 'node:timers/promises'
import type { Fields } from './records.js'

/** What a prompt ended with when a line of pi's was lost for good: ours, and never pi's words. */
export const LOST = {
  /** pi is idle, and no word of a run was read: it refused the prompt, or did not begin. */
  prompt: 'pi did not say that it took the prompt',
  /** It was stopped. Its conversation is whole, and can go on with another prompt. */
  dialog: 'pi asked us something we could not read, and waited for the answer',
}

/** pi's two tools that ask us (kit/agent/extensions), and wait with no limit for what we answer. */
const ASKING = ['say', 'ask_instructor']
export const isAsking = (tool: unknown) => ASKING.includes(tool as string)

/** The prompt under way, as far as this must know it. */
export interface UnderWay {
  taken: boolean
}

/**
 * WHEN A LINE OF pi's COULD NOT BE READ, any record may have been in it, and pi says each only once. So
 * while a prompt is under way pi is asked how it is (`get_state`), and what it says stands in for the
 * record. In pi 1.10.0's own code, `isStreaming` is true from when a prompt begins until just before
 * `agent_settled`: also between `agent_end` and that, while it waits to try again, while it goes on with a
 * message, and while it shortens its conversation in a run. So:
 * - AT WORK, and we never read that it took the prompt: it took it.
 * - IDLE, and it had taken it: it has settled. It says so just before `agent_settled`, when nothing is
 *   left to come but that.
 * - IDLE, and we never read that it took it: it refused it, or is still about to begin. So this counts
 *   only when it says the same again, `patience` later.
 *
 * A LOST DIALOG looks like work: pi waits for our answer, and says it is streaming. What tells it from a
 * long command is the tool: `tool_execution_start` names `say` or `ask_instructor`, which do nothing but
 * ask us, at once; and pi runs no other tool beside one, since both are `sequential`. So when one of the
 * two has begun, no request has been read since, and pi still says it is streaming at two answers
 * `patience` apart, the request is lost. We do not know its id, so nobody can answer it: pi is told to
 * stop. A command is never cut by this, however long: its tool is another.
 * WHAT THIS CANNOT END: a dialog lost together with its `tool_execution_start`. Nothing then tells it from
 * a long command whose start was lost. Only the limit on quiet of whoever calls us ends it (work.ts): no
 * `busy` comes meanwhile.
 *
 * AN ANSWER IS ABOUT WHEN WE ASKED. By the time it is judged, lines behind it have been read: pi may have
 * taken the prompt since, or that prompt may be over and another begun. So it counts only for the prompt
 * that was under way when we asked, as that prompt then was; else it says nothing, and pi is asked again.
 *
 * ONE QUESTION AT A TIME, and `patience` from judging one answer to the next question, however many lines are
 * bad. A question whose own answer is lost is asked again.
 */
export function recovery(
  patience: number,
  on: {
    /** The prompt under way, or null: none, or it has settled. */
    prompt(): UnderWay | null
    /** pi's state; null when no answer came in `patience`. */
    state(): Promise<Fields | null>
    took(): void
    settled(lost: string | null): void
    /** pi must be stopped: it waits for what we cannot give. */
    stuck(): void
  },
) {
  /** The `say` or `ask_instructor` that has begun, until its request is read or it is over. */
  let asking: object | null = null
  /** What the last answer made us doubt, and the next one may confirm. */
  let doubt: object | null = null
  let looking = false
  let again = false

  /** What was true as pi was asked. */
  const now = () => {
    const prompt = on.prompt()
    return { prompt, taken: prompt?.taken === true, asking }
  }

  /** Whether to ask once more. */
  function judge(state: Fields, prompt: UnderWay, then: ReturnType<typeof now>): boolean {
    const { isStreaming, isCompacting } = state
    if (typeof isStreaming !== 'boolean' || then.prompt !== prompt) return true
    const before = doubt
    doubt = null
    if (isStreaming || isCompacting === true) {
      if (isStreaming && !prompt.taken) on.took()
      if (asking === null) return false
      if (then.asking !== asking) return true
      if (before === asking) {
        on.stuck()
        return false
      }
      doubt = asking
      return true
    }
    if (then.taken) on.settled(null)
    // It has taken it since: idle was before that.
    else if (prompt.taken) return true
    else if (before === prompt) on.settled(LOST.prompt)
    else {
      doubt = prompt
      return true
    }
    return false
  }

  return {
    /** A line could not be read. */
    async look() {
      // What was lost may have come after pi's answer was made: so once more after it.
      again = true
      if (looking) return
      looking = true
      while (again && on.prompt() !== null) {
        again = false
        const then = now()
        const state = await on.state()
        const prompt = on.prompt()
        if (prompt === null) break
        // No answer: the wait is over already.
        if (state === null) again = true
        else {
          if (judge(state, prompt, then)) again = true
          // From here, and not from our question: pi's two answers are to be so far apart.
          if (again) await pause(patience, undefined, { ref: false })
        }
      }
      looking = false
      doubt = null
    },
    /** `say` or `ask_instructor` has begun. */
    asks() {
      asking = {}
    },
    /** Its request was read, or no such tool runs any more. */
    asked() {
      asking = null
    },
  }
}
