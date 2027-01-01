import { RoomWait } from '../builders/rooms.js'
import { isPassing, isSessionCode, ROOM_TOKEN_REFUSED } from '../build/round/endings.js'
import { Refused } from '../api/work.js'
import { ModelError, type Limit } from '../model/client.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { Unanswered } from './programs.js'

/** What is waited for: a place in the line; a room, when there is none to be had; our models; or the platform. */
export type WaitsFor = 'line' | 'rooms' | 'model' | 'platform'

/** What a drawing does after an error. None of it is ever shown: `code` is for our records. */
export type Next = { code: string; requestId: string | null } &
  /** `isFree`: it says nothing of any design, so the first in a row is not counted, also when something was paid for. */
  (
    | { kind: 'wait'; on: WaitsFor; isFree?: true }
    /** An answer broke off, or a model said nothing for too long. It was paid for, so it is counted. */
    | { kind: 'again' }
    /** This model session will not do: another may. */
    | { kind: 'session' }
    /** The room is too full to go on in. */
    | { kind: 'room' }
    /** The session's cap, or the month: the budget says which. `limit`: what a refused start said of the month. */
    | { kind: 'spent'; limit: Limit | null }
    /** Their page is to bring another token. */
    | { kind: 'token' }
    | { kind: 'failed' }
  )

/** What one of our sessions spent is not known, and it may be too much for another: so nobody begins one yet. */
export class SpendUnsaid extends Error {
  constructor() {
    super('SESSION_SPEND_UNSAID')
    this.name = 'SpendUnsaid'
  }
}

/** The same errors as a round's (build/round/ending.ts); but a drawing asks again by itself where a round asks them. */
export function whatNext(error: unknown): Next {
  const about = (code: string, requestId: string | null = null) => ({ code, requestId })
  if (error instanceof Unanswered)
    return { ...about('ROOM_UNANSWERED'), kind: 'wait', on: 'rooms', isFree: true }
  if (error instanceof RoomWait)
    return { ...about('ROOM_WAIT'), kind: 'wait', on: error.needs.kind }
  if (error instanceof SpendUnsaid)
    return { ...about(error.message), kind: 'wait', on: 'platform' }
  if (error instanceof ModelError) {
    const its = about(error.code, error.requestId)
    switch (error.code) {
      case 'MODEL_UNREACHABLE':
        // Null: nobody answered. Else an answer began, and broke off.
        return error.fallback === null
          ? { ...its, kind: 'wait', on: 'model' }
          : { ...its, kind: 'again' }
      case 'MODEL_STALLED':
      case 'MODEL_TOO_LONG':
        return { ...its, kind: 'again' }
      case 'MODEL_BUDGET_EXHAUSTED':
        return { ...its, kind: 'spent', limit: error.limit }
      default:
        return { ...its, kind: 'session' }
    }
  }
  if (error instanceof PlatformRefusal) {
    const its = about(error.code, error.requestId)
    if (error.status === 401 || error.code === ROOM_TOKEN_REFUSED)
      return { ...its, kind: 'token' }
    if (error.code === 'PLATFORM_UNAVAILABLE' || isPassing(error))
      return { ...its, kind: 'wait', on: 'platform' }
    if (error.code === 'ROOM_TOO_LARGE') return { ...its, kind: 'room' }
    // Narrowed since: another session has the models that the app may use now.
    if (isSessionCode(error.code) || error.code === 'ROOM_MODEL_NOT_HELD')
      return { ...its, kind: 'session' }
    return { ...its, kind: 'failed' }
  }
  if (error instanceof Refused) return { ...about(error.code), kind: 'failed' }
  // Ours: a version of the components that npm has not, or a fault. Where it was thrown, and never its words: nobody has
  // said that they hold nothing of a stranger's page.
  const { name, stack = '' } = error instanceof Error ? error : new Error()
  const at = stack.split('\n').filter((line) => /^\s+at /.test(line))
  console.error([`A drawing met a fault of ours (${name}).`, ...at].join('\n'))
  return { ...about('INTERNAL'), kind: 'failed' }
}
