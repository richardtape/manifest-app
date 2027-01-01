import type { ModelHeard } from '../builders/builder.js'
import { refusal, type OnModel } from '../model/client.js'

/**
 * WHETHER OUR USUAL MODEL IS WELL, by an answer that did not come through our client, as the client tells it
 * (`onHeaders`, `onUnanswered`): which one answered, once one began; that nobody did; and nothing for a refusal of
 * ours, for a silence, or when whoever asked went away.
 */
export function tellOf(
  onModel: OnModel,
  { model, status, refused, fallback, firstWordMs }: ModelHeard,
) {
  if (status === 200 || firstWordMs !== null) return onModel(model, fallback)
  // The proxy's own two (kit/proxy.mjs), and no gateway's refusal.
  if (status === 499 || (status === 504 && refused === undefined)) return
  if (refusal(status, { error: { type: refused } }).code === 'MODEL_UNREACHABLE')
    onModel(model, null)
}
