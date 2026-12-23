import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { movesOf } from './tool.js'
import { tools } from './tools.testing.js'

describe('one structured move a turn (Decision 1)', () => {
  it("sends the moves wrapped as { move }: the schema's root is an object, never an anyOf (M1)", () => {
    const schema = z.toJSONSchema(movesOf(tools)) as Record<string, unknown>
    expect(schema['type']).toBe('object')
    expect(schema).not.toHaveProperty('anyOf')
    expect(schema).not.toHaveProperty('oneOf')
    const move = (schema['properties'] as Record<string, Record<string, unknown>>)['move']
    expect(move?.['anyOf'] ?? move?.['oneOf']).toHaveLength(tools.length)
  })

  it("puts `kind` first in every move: strict output writes fields in the schema's order, so a `kind` written last is picked by the field before it", () => {
    const schema = z.toJSONSchema(movesOf(tools)) as Record<string, unknown>
    const move = (schema['properties'] as Record<string, Record<string, unknown>>)['move']
    const branches = (move?.['anyOf'] ?? move?.['oneOf']) as {
      properties: object
      required: string[]
    }[]
    expect(branches).toHaveLength(tools.length)
    for (const branch of branches) {
      expect(Object.keys(branch.properties)[0]).toBe('kind')
      expect(branch.required[0]).toBe('kind')
    }
  })

  it('refuses a kind no tool has', () => {
    expect(movesOf(tools).safeParse({ move: { kind: 'deploy' } }).success).toBe(false)
    expect(movesOf(tools).safeParse({ kind: 'done', line: 'x' }).success).toBe(false)
  })
})
