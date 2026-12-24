import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { wordsRefused } from '../build/checks/words.js'
import { HAS_IT, largerFact, largerIn, NO_AI, PRIVATE, THERE } from './larger.js'

const app = (level: string, models: string) =>
  `manifest: 1\nai:\n  models: ${models}\ndata:\n  classification: ${level}\n`

describe('whether there is a larger AI model for an app', () => {
  it.each([
    ['at very-high', app('very-high', '[default-chat-onprem]'), PRIVATE],
    ['with no level', 'ai:\n  models: [ubc-luna]\n', PRIVATE],
    ['with a level that is none', app('secret', '[ubc-luna]'), PRIVATE],
    ['whose models we cannot read', app('high', '&all [ubc-luna]'), PRIVATE],
    ['with no manifest.yaml we can read', null, PRIVATE],
    ['at high, on the small one', app('high', '[ubc-luna, default-embed]'), THERE],
    ['at high, on the larger one', app('high', '[ubc-terra]'), HAS_IT],
    ['with no AI', 'data:\n  classification: low\n', NO_AI],
    ['with AI that answers nobody', app('low', '[default-embed]'), NO_AI],
    ['at very-high, with no AI', app('very-high', '[]'), `${NO_AI} ${PRIVATE}`],
  ])('an app %s', (_, text, fact) => {
    expect(largerFact(largerIn(text))).toBe(fact)
  })

  it('names no level, no model and no machinery, for the planner may say it back to them', () => {
    for (const fact of [PRIVATE, THERE, HAS_IT, NO_AI]) {
      expect(fact).not.toMatch(/very-high|ubc-|default-|luna|terra|\blevel|classif/i)
      expect(wordsRefused(fact)).toBeNull()
      expect(machineryIn(fact)).toEqual([])
    }
  })
})
