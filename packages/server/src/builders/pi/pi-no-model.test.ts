import { describe, expect, it } from 'vitest'
import { STRAIGHT } from '../../build/testing/harness.js'
import { LINE, made, say } from './pi-round.testing.js'
import { answer, refusal } from './pretend-place.testing.js'
import { roomRound } from './pretend-rooms.testing.js'

/**
 * AN APP THAT LOSES pi's MODEL, in pi's own order of events: it keeps its conversation as it starts, and only then is asked
 * anything. What ours makes of the work is in build/round/no-large-model.test.ts.
 */

const LARGE = ['default-chat-large', 'default-embed']
const CAMPUS = ['default-chat-onprem', 'default-embed']
/** None that pi asks. */
const NONE_OF_ITS = ['default-chat', 'default-embed']
const refused = { proxy: refusal(403, 'key_model_access_denied') }
const failed = { fail: '403 key_model_access_denied' }

const round = (turn: Parameters<typeof roomRound>[0][number], then = CAMPUS) =>
  roomRound([turn, made()], {
    script: STRAIGHT,
    choice: { everybody: 'pi', people: {} },
    modelsOf: (n) => (n === 0 ? LARGE : then),
    narrowed: (n) => (n === 0 ? then : undefined),
  })

describe('pi’s model is withdrawn', () => {
  it('at its first question, with its conversation kept already, for none that it asks: the work is ours’, with nothing to press', async () => {
    const { h, id, reaches, its } = await round([refused, failed], NONE_OF_ITS)
    await reaches('done')
    expect(h.store.latestRun(id)).toMatchObject({ builder: 'ours', place: null })
    // pi had started, and was asked once.
    expect(its.prompts()).toHaveLength(1)
  })

  it.each([
    ['a whole answer', [{ proxy: answer() }, say(LINE), refused, failed]],
    [
      'the beginning of one, which its proxy never told of',
      [{ emit: { type: 'message_update' } }, refused, failed],
    ],
  ])('after %s: they are asked, and it stays pi’s', async (_, turn) => {
    const { h, id, reaches, kept } = await round(turn)
    await reaches('needs-you', 'withdrawn')
    expect(h.store.latestRun(id)?.builder).toBe('pi')
    expect(kept()).not.toBeNull()
  })
})
