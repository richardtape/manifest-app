import { z } from 'zod/v4'
import type { Model } from './client.js'
import { scripted } from './scripted.js'

/** The scripted model, with the fields each call's answer must have, and each call's prompt. */
export function shaped(answers: Record<string, unknown[]>) {
  const model = scripted(answers)
  const fields: string[][] = []
  const seen: Model = {
    complete(agent, schema, messages, check) {
      const json = z.toJSONSchema(schema) as { required?: string[] }
      fields.push(json.required ?? [])
      return model.complete(agent, schema, messages, check)
    },
  }
  return {
    model: seen,
    fields,
    prompt: (n = 0) => model.calls[n]!.messages[1]!.content,
  }
}
