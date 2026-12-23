import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { ask } from '../lib/asks.ts'

/** `ask_instructor`: a question only they can answer. What it asks and answers is in ../lib/asks.ts. */
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: 'ask_instructor',
    label: 'Ask the instructor',
    description:
      'Ask the instructor something only they can answer, in their words, never code. Give the default we will go on with while they decide. For a secret the app needs, such as a key to another service, give secret and no default: the work stops there until they have set it.',
    promptSnippet: 'Ask the instructor what only they can answer, with a default',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'At most 300 characters.' },
        default: {
          type: 'string',
          description:
            'The answer we go on with, of at most 300 characters. Always, but for a secret.',
        },
        secret: {
          type: 'string',
          description:
            'Only for a secret: the name the app reads it by, as LIBRARY_KEY. Never its value.',
        },
      },
      required: ['question'],
    },
    executionMode: 'sequential',
    async execute(_id, params, signal, _onUpdate, ctx) {
      const { text, stop } = await ask(params as object, (title, placeholder) =>
        ctx.ui.input(title, placeholder, signal ? { signal } : undefined),
      )
      return { content: [{ type: 'text', text }], details: undefined, terminate: stop }
    },
  })
}
