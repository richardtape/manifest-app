import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { say } from '../lib/asks.ts'

/** `say`: one line the instructor reads as we work. What it asks and answers is in ../lib/asks.ts. */
export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: 'say',
    label: 'Say',
    description:
      'Tell the instructor what we are doing now: one short sentence, in words they would use. Never code, a file, a path or a technical word. Use it whenever we start something new.',
    promptSnippet: 'Tell the instructor, in one plain line, what we are doing now',
    // Plain JSON Schema, which is what pi checks: nothing to import, so our tests can load this.
    parameters: {
      type: 'object',
      properties: {
        line: { type: 'string', description: 'One line, of at most 200 characters.' },
      },
      required: ['line'],
    },
    executionMode: 'sequential',
    async execute(_id, params, signal, _onUpdate, ctx) {
      const { text } = await say(params as { line?: unknown }, (title, placeholder) =>
        ctx.ui.input(title, placeholder, signal ? { signal } : undefined),
      )
      return { content: [{ type: 'text', text }], details: undefined }
    },
  })
}
