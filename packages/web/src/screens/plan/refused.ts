import type { Allowance } from '@manifest-app/server/progress'
import { words } from '../../words.js'
import { monthResetsAt, whenWords } from '../describe/model.js'

/** What is said of a problem, and the one way on. */
export interface Said {
  words: string
  tone: 'attention' | 'waiting'
  button: 'carryOn' | 'tryAgain'
}

const COULDNT_WRITE: Said = {
  words: words.plan.couldntWrite,
  tone: 'attention',
  button: 'carryOn',
}

/**
 * WHAT STOPPED THE PLAN BEING WRITTEN, IN WORDS: Rich's for a spent allowance (whose, and when
 * it resets, in their own time) and for what waits on an administrator; the walk-through's
 * for a plan that came back wrong. By code, never by message.
 */
export function planRefused(
  code: string,
  allowance: Allowance | undefined,
  now: Date,
  timeZone: string | undefined,
  /** The slower model: the smaller one was writing it when it stopped. */
  smaller = false,
): Said {
  if (smaller && (code === 'MODEL_STALLED' || code === 'MODEL_TOO_LONG'))
    return {
      words: words.stalled.smaller(words.describe.tryAgain),
      tone: 'attention',
      button: 'tryAgain',
    }
  switch (code) {
    case 'MODEL_BUDGET_EXHAUSTED': {
      if (allowance === undefined) return COULDNT_WRITE
      // Before a first session there is no reset: the contract's rule, the first of the month.
      const resets =
        allowance.resetsAt === null ? monthResetsAt(now) : new Date(allowance.resetsAt)
      return {
        words: words.plan.allowanceUsed(
          `$${allowance.monthlyUsd.toFixed(2)}`,
          whenWords(resets, timeZone),
        ),
        tone: 'attention',
        button: 'carryOn',
      }
    }
    case 'MODEL_NOT_AVAILABLE':
    case 'MODEL_GATEWAY_REFUSED':
      return { words: words.plan.waitingOnAdmin, tone: 'waiting', button: 'carryOn' }
    // A1: our own, when the session offers no model we write plans with: Manifest's, not an
    // administrator's.
    case 'PLAN_MODEL_NONE':
      return { words: words.plan.noModel, tone: 'waiting', button: 'carryOn' }
    case 'MODEL_ANSWER_INVALID':
      return { words: words.plan.didntComeOut, tone: 'attention', button: 'tryAgain' }
    // F5 Decision 14: the model's answer stopped coming, or went on too long.
    case 'MODEL_STALLED':
      return { words: words.stalled.quiet, tone: 'attention', button: 'tryAgain' }
    case 'MODEL_TOO_LONG':
      return { words: words.stalled.ceiling, tone: 'attention', button: 'tryAgain' }
    case 'MODEL_UNREACHABLE':
    case 'MODEL_KEY_REFUSED':
    case 'PLATFORM_UNAVAILABLE':
    case 'UNREACHABLE':
    case 'TOKEN_MISSING':
    case 'TOKEN_REFUSED':
      return COULDNT_WRITE
    default:
      return { words: words.refused.body, tone: 'attention', button: 'carryOn' }
  }
}
