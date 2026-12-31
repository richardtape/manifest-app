import type { Needs } from '../../api/progress.js'
import { Refused } from '../../api/work.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'

export type Ending =
  | { kind: 'done' }
  | { kind: 'paused' }
  | { kind: 'stopped' }
  /** `code` names the problem behind it, for its support reference; null when it is none. */
  | {
      kind: 'needs'
      needs: Needs
      code: string | null
      /** FE-30: the platform's id for the request it refused, kept beside the reference. */
      requestId: string | null
      /** Why a model's answers were refused, when that is what ended it: kept beside it too. */
      reason: string | null
      /** An answer began, and is paid for, and broke off: theirs to ask again, never ours. */
      brokeOff: boolean
      /** A fault of the platform's that a later try may not meet (`isPassing`). */
      passing: boolean
    }
export type NeedsThem = Extract<Ending, { kind: 'needs' }>
export type Outcome = Ending | { kind: 'next' }

export const STOPPED: Ending = { kind: 'stopped' }
export const NEXT: Outcome = { kind: 'next' }
export const needs = (
  what: Needs,
  code: string | null = null,
  requestId: string | null = null,
  reason: string | null = null,
  brokeOff = false,
  passing = false,
): Ending => ({
  kind: 'needs',
  needs: what,
  code,
  requestId,
  reason,
  brokeOff,
  passing,
})

/**
 * WHETHER A LATER TRY MAY BE WELL: the platform failed at it, or was asked too often, and refused nothing. git's own
 * failure is a 409 there, whose remedy is to try again (`gitRetried`).
 */
export const isPassing = ({ code, status }: PlatformRefusal | ModelError): boolean =>
  code === 'SOURCE_GIT_FAILED' || status === 429 || (status ?? 0) >= 500

/** `openAgentRoom`'s two for the session it was given: nothing of the app's, and another session may be well. */
export const isSessionCode = (code: string): boolean =>
  ['ROOM_SESSION_INVALID', 'ROOM_KEY_MISMATCH'].includes(code)

export const isSessionRefused = (ending: Ending): boolean =>
  ending.kind === 'needs' &&
  ending.needs.kind === 'refused' &&
  isSessionCode(ending.needs.code)

/**
 * OURS, for `openAgentRoom`'s own `FORBIDDEN` (desk-rooms.ts): the conversation's token may open no room, as one from
 * before there were rooms may not. Any other call's `FORBIDDEN` says nothing of the token.
 */
export const ROOM_TOKEN_REFUSED = 'ROOM_TOKEN_REFUSED'

export const codeOf = (error: unknown): string =>
  error instanceof PlatformRefusal ||
  error instanceof ModelError ||
  error instanceof Refused
    ? error.code
    : 'INTERNAL'
