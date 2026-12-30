import { z } from 'zod/v4'
import { ModelError, refusal } from '../../model/client.js'
import type { ModelHeard } from '../builder.js'
import type { Place } from './place-is.js'

/**
 * WHAT THE PROXY SAYS OF EACH ANSWER, AND WHAT A FAILED ONE MEANS. pi asks the model without our client, so
 * the `ModelError` the round acts on is made here (`Refusal`, builders/builder.ts), by the client's own
 * reading of the gateway's status and type.
 */
const HEARD = z.object({
  model: z.string(),
  costUsd: z.number().nullable(),
  fallback: z.boolean(),
  firstWordMs: z.number().nullable(),
  longestQuietMs: z.number().nullable(),
  status: z.number(),
  refused: z
    .string()
    .regex(/^[a-z_]{1,64}$/i)
    .optional()
    .catch(undefined),
})

/** One line of the proxy's; null for anything else. */
export function heardFrom(line: string): ModelHeard | null {
  let said: unknown
  try {
    said = JSON.parse(line)
  } catch {
    return null
  }
  const heard = HEARD.safeParse(said)
  if (!heard.success) return null
  const { refused, ...rest } = heard.data
  return refused === undefined ? rest : { ...rest, refused }
}

/** Whether it failed. When whoever asked went away (499) that was us, or pi: nobody failed. */
export const isFailed = (answer: ModelHeard | null): answer is ModelHeard =>
  answer !== null && answer.status !== 200 && answer.status !== 499

const failure = (
  code: 'MODEL_UNREACHABLE' | 'MODEL_STALLED',
  status: number | null,
  fallback: boolean | null,
) => new ModelError(code, status, null, null, null, null, fallback)

/** No sign of it for too long. `last`: the last answer there was, for which model was at work. */
export const stalled = (last: ModelHeard | null) =>
  failure('MODEL_STALLED', null, last?.firstWordMs == null ? null : last.fallback)

/** An answer began and broke off, or what came could not be used: theirs to ask again, never ours. */
export const brokeOff = (fallback = false) => failure('MODEL_UNREACHABLE', null, fallback)

/** Nothing can go on in that place now, and it is no word of a model's: the wait that the place itself throws. */
export const mustWait = (place: Pick<Place, 'wait'>): Error =>
  place.wait?.() ?? failure('MODEL_UNREACHABLE', null, null)

/** LiteLLM's own kinds that decide what the person is told, and the status each comes with. */
const KINDS: Record<string, number> = {
  budget_exceeded: 429,
  expired_key: 401,
  token_not_found_in_db: 401,
  key_model_access_denied: 403,
  team_model_access_denied: 403,
  user_model_access_denied: 403,
}

/**
 * Why a prompt of pi's ended in an error: by the proxy's own line when the last answer failed, and by what pi
 * passed on when there is no line, as when the proxy itself refused. Null: neither says, so it need not have
 * been the model.
 */
export function refusedBy(last: ModelHeard | null, said: string): ModelError | null {
  const kind = Object.keys(KINDS).find((one) => said.includes(one))
  if (!isFailed(last)) {
    const status =
      kind === undefined ? /^\D{0,20}([45]\d\d)\b/.exec(said)?.[1] : KINDS[kind]
    return status === undefined
      ? null
      : refusal(Number(status), { error: { type: kind ?? 'refused' } })
  }
  const began = last.firstWordMs !== null
  // The proxy's own, for 15 minutes of quiet: no gateway's refusal has a first word.
  if (last.status === 504) return stalled(last)
  if (began) return brokeOff(last.fallback)
  return refusal(last.status, { error: { type: last.refused ?? kind } })
}
