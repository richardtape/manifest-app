import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { scripted } from '../model/scripted.js'
import { openStore } from '../store/db.js'
import { askAgent, defineAgent } from './agent.js'
import { storeTrace } from './trace.js'

describe('what never leaves the run (Global Constraints)', () => {
  it('m38: a model row written before F5 sitting 2 reads back without received, and the type says it may', () => {
    const store = openStore(':memory:')
    store.recordTrace('run-3', {
      kind: 'model',
      agent: 'lead',
      asked: 'default-chat-large',
      answered: 'default-chat-large',
      fallback: false,
      usage: null,
    })
    const [row] = storeTrace(store).list('run-3')
    expect(row?.kind === 'model' ? row.received : 'not a model row').toBeUndefined()
    if (row?.kind === 'model')
      // @ts-expect-error m38: a reader must say what it does without `received` (TS18048).
      expect(() => row.received.chars).toThrow(TypeError)
  })

  it('a platform entry says what it named, with its time, and a token is refused', () => {
    const trace = storeTrace(openStore(':memory:'))
    trace.record('run-2', {
      kind: 'platform',
      operation: 'startBuild',
      code: null,
      named: '60088ac3-31b8-42a0-9a4b-0ac3a0803070',
    })
    trace.record('run-2', {
      kind: 'platform',
      operation: 'deploy',
      code: null,
      named: 'sandbox',
    })
    const rows = trace.list('run-2')
    expect(rows.map((r) => (r.kind === 'platform' ? r.named : null))).toEqual([
      '60088ac3-31b8-42a0-9a4b-0ac3a0803070',
      'sandbox',
    ])
    expect(rows[0]?.at).toMatch(/^\d{4}-\d\d-\d\dT/)
    expect(trace.list('run-1')).toEqual([])
    expect(() =>
      trace.record('run-2', {
        kind: 'platform',
        operation: 'startBuild',
        code: null,
        named: 'mft_0123_abcd',
      }),
    ).toThrow(/credential/)
  })
})

describe('askAgent: one structured answer (agents as tools)', () => {
  it("sends the instructions, the brief, and the check built from this call's input", async () => {
    const naming = defineAgent({
      name: 'naming',
      instructions: 'Suggest one name.',
      brief: (taken: string[]) => [
        { role: 'user' as const, content: `Taken: ${taken.join(', ')}` },
      ],
      answer: z.object({ name: z.string() }),
      check: (taken: string[]) => (answer) =>
        taken.includes(answer.name) ? 'a name already taken' : null,
    })
    const model = scripted({ naming: [{ name: 'posts' }, { name: 'responses' }] })
    expect(await askAgent(naming, model, ['posts'])).toEqual({ name: 'responses' })
    expect(model.calls[0]?.messages).toEqual([
      { role: 'system', content: 'Suggest one name.' },
      { role: 'user', content: 'Taken: posts' },
    ])
  })
})
