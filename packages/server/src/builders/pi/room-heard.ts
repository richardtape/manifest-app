import { z } from 'zod/v4'
import type { ModelHeard } from '../builder.js'

/**
 * A LINE OF A ROOM'S DOOR, as it says each call that passed it or was refused (manifest's packages/door). It is no line
 * of our proxy's: the gateway's headers are in it as the texts they came as, and what was heard of the answer is a part
 * of its own, with a status of its own, since an answer that began with 200 may have broken off.
 */
const LINE = z.object({
  // The app under trial has a port of its own, and npm has one: theirs are no answers to pi.
  port: z.literal('agent'),
  model: z.string(),
  cost: z.string().optional().catch(undefined),
  fallbacks: z.string().optional().catch(undefined),
  heard: z.object({
    firstWordMs: z.number().nullable(),
    longestQuietMs: z.number().nullable(),
    status: z.number(),
    refused: z
      .string()
      .regex(/^[a-z_]{1,64}$/i)
      .optional()
      .catch(undefined),
  }),
})

/** What the gateway said it cost; null when it said nothing, as of every streamed answer, or no amount. */
function costIn(text = ''): number | null {
  const cost = text.trim() === '' ? NaN : Number(text)
  return Number.isFinite(cost) && cost >= 0 ? cost : null
}

/**
 * An answer to pi, or a failure to answer it; null for any other line.
 *
 * WHAT THE DOOR ITSELF REFUSED IS NULL TOO, as with our proxy, which has no line for it: no model was asked, so nobody
 * answered or failed to. pi is told of it by the door, with its status, and what pi makes of that is what we act on
 * (`refusedBy`, heard.ts): it shortens a conversation that is too large (413), and tries again when the door is busy
 * (503).
 */
export function heardAtDoor(line: unknown): ModelHeard | null {
  const its = LINE.safeParse(line)
  if (!its.success) return null
  const { model, cost, fallbacks, heard } = its.data
  const { refused, ...rest } = heard
  return {
    model,
    costUsd: costIn(cost),
    fallback: Number(fallbacks) > 0,
    ...rest,
    ...(refused === undefined ? {} : { refused }),
  }
}
