import { z } from 'zod/v4'
import { askRefused, MOST } from '../../../build/checks/words.js'
import { defineTool, type MoveResult } from '../tool.js'
import type { RoundContext } from './context.js'

export const askPerson = defineTool({
  kind: 'ask_person',
  describe:
    'ask_person { ask, default, secret }: ask the person something only they can answer, with a default when there is a sensible one. For a value that must never be shown (a key), secret is the name the app reads it by, in capitals (SIS_KEY), and the default is null; otherwise secret is null.',
  input: z.object({
    ask: z.string().min(1).max(MOST.ask),
    default: z.string().max(MOST.fallback).nullable(),
    secret: z.string().max(128).nullable(),
  }),
  guard: ({ ask, default: fallback, secret }) => askRefused(ask, fallback, secret),
  async run(
    { ask, default: fallback, secret },
    context: RoundContext,
  ): Promise<MoveResult> {
    const answer = context.desk.ask(ask, fallback, secret)
    if (answer === 'wait')
      return {
        report: `We asked: "${ask}", and wait for their answer.`,
        // By its number this round: the desk alone knows its id.
        stop: { kind: 'paused', questionId: `q-${context.desk.asked().length}` },
      }
    if ('refused' in answer) return { report: answer.refused, refused: answer.refused }
    return {
      report: `We asked: "${ask}", and went on with: "${answer.goOnWith}". They can change it.`,
    }
  },
})
