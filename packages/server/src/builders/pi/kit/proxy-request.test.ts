import { describe, expect, it } from 'vitest'
import { passedOn } from './proxy-request.mjs'

const MODEL = 'default-chat-large'
const HI = [{ role: 'user', content: 'Hi' }]
type Answered = { body?: Buffer; status?: number; refused?: string }
const pass = (more: object, port: 'pi' | 'app' = 'pi') =>
  passedOn(
    Buffer.from(JSON.stringify({ model: MODEL, messages: HI, ...more })),
    [MODEL],
    port,
  ) as Answered
const sent = (more: object, port: 'pi' | 'app' = 'pi') => {
  const { body, refused } = pass(more, port)
  expect(refused).toBeUndefined()
  return JSON.parse(body!.toString()) as Record<string, unknown>
}
const tool = (parameters: unknown) => ({
  tools: [{ type: 'function', function: { name: 'a', parameters } }],
})
const schema = (its: unknown) => ({
  response_format: { type: 'json_schema', json_schema: { name: 'a', schema: its } },
})
const WEB = 'https://a.example/x'

describe('what a field holds, and not only its name', () => {
  it.each([
    ['temperature an object', { temperature: { url: WEB } }],
    ['temperature an address', { temperature: WEB }],
    ['temperature out of its range', { temperature: 3 }],
    ['tool_choice an address', { tool_choice: WEB }],
    ['tool_choice of another kind', { tool_choice: { type: 'mcp', server_url: WEB } }],
    ['stream a word', { stream: 'yes' }],
    ['stream_options a list', { stream_options: [WEB] }],
    ['store true', { store: true }],
    ['max_tokens a text', { max_tokens: '10' }],
    ['max_completion_tokens below one', { max_completion_tokens: 0 }],
    ['reasoning_effort an address', { reasoning_effort: WEB }],
    ['response_format of a kind there is not', { response_format: { type: WEB } }],
    ['tools an object', { tools: { url: WEB } }],
    [
      'a tool’s name an object',
      { tools: [{ type: 'function', function: { name: {} } }] },
    ],
    ['a tool’s parameters an address', tool(WEB)],
    ['a message’s name an object', { messages: [{ ...HI[0], name: { url: WEB } }] }],
    [
      'tool_calls an object',
      { messages: [{ role: 'assistant', tool_calls: { url: WEB } }] },
    ],
    [
      'a picture of a kind that can point elsewhere',
      {
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: 'data:image/svg+xml;base64,PHN2Zz4=' },
              },
            ],
          },
        ],
      },
    ],
  ])('%s is refused, and not repeated', (_, more) => {
    const { status, refused } = pass(more)
    expect(status).toBe(400)
    expect(refused).not.toContain('example')
  })

  it('null is a field left out', () => {
    expect(sent({ temperature: null, tools: null, tool_choice: null })).toEqual({
      model: MODEL,
      messages: HI,
    })
  })

  it('never says who asks: `user` is dropped, and the app still answered', () => {
    expect(sent({ user: 'somebody' }, 'app')).not.toHaveProperty('user')
    expect(sent({ user: 'somebody' })).not.toHaveProperty('user')
  })
})

describe('a schema', () => {
  it.each(['$ref', '$dynamicRef', '$recursiveRef'])(
    'whose %s leads out of it is refused, however deep',
    (name) => {
      for (const to of ['http://a.example/s.json#/x', 'file:///etc/passwd', 'other.json'])
        for (const its of [
          { [name]: to },
          { properties: { a: { anyOf: [{ type: 'null' }, { [name]: to }] } } },
        ]) {
          expect(pass(tool(its)).status).toBe(400)
          expect(pass(schema(its)).status).toBe(400)
        }
    },
  )

  it('may point into itself, and have a property of that name', () => {
    const its = {
      $defs: { item: { type: 'string' } },
      type: 'object',
      properties: { a: { $ref: '#/$defs/item' }, $ref: { type: 'string' } },
    }
    expect(sent(tool(its))).toMatchObject(tool(its))
    expect(sent(schema(its))).toMatchObject(schema(its))
  })
})

describe('what a schema gives as data', () => {
  const out = { $ref: 'https://a.example/x' }
  it.each<[string, object]>([
    ['an example', { type: 'object', examples: [out, { deep: [out] }] }],
    ['a default', { properties: { a: { type: 'object', default: out } } }],
    ['the one value it may have', { $defs: { a: { const: out } }, $ref: '#/$defs/a' }],
  ])('%s may hold a property named $ref, whatever it says', (_, its) => {
    expect(sent(tool(its))).toMatchObject(tool(its))
    expect(sent(schema(its))).toMatchObject(schema(its))
  })

  it.each<[string, object]>([
    ['a property that is only named default', { properties: { default: out } }],
    ['a definition that is only named const', { $defs: { const: out } }],
    ['a pattern that is only named examples', { patternProperties: { examples: out } }],
    // Pointed at, it is read as a schema, and whoever reads it would fetch what it names.
    ['data that the schema itself points into', { default: out, $ref: '#/default' }],
    [
      'the same, by a longer way',
      { $defs: { a: { default: out } }, items: { $ref: '#/$defs/a/default' } },
    ],
  ])('%s is a schema, and refused', (_, its) => {
    expect(pass(tool(its)).status).toBe(400)
    expect(pass(schema(its)).status).toBe(400)
  })
})

describe('an app’s own settings', () => {
  const settings = {
    top_p: 0.5,
    stop: ['END', 'STOP'],
    seed: 7,
    n: 1,
    presence_penalty: -1,
    frequency_penalty: 2,
    parallel_tool_calls: false,
  }

  it('are passed on from the app’s port, and pi has none', () => {
    expect(sent(settings, 'app')).toMatchObject(settings)
    expect(sent({ stop: 'END' }, 'app')).toMatchObject({ stop: 'END' })
    expect(sent(settings)).toEqual({ model: MODEL, messages: HI })
  })

  it.each([
    { top_p: 1.5 },
    { top_p: WEB },
    { stop: { url: WEB } },
    { stop: ['a', 'b', 'c', 'd', 'e'] },
    { stop: [{ url: WEB }] },
    { seed: 1.5 },
    { n: 2 },
    { n: '1' },
    { presence_penalty: 3 },
    { frequency_penalty: [] },
    { parallel_tool_calls: 'no' },
  ])('%j is refused, and says which', (more) => {
    const { status, refused } = pass(more, 'app')
    expect(status).toBe(400)
    expect(refused).toContain(Object.keys(more)[0])
  })
})

describe('a model’s own reasoning, given back to it', () => {
  const back = (reasoning_details: unknown) => ({
    messages: [{ role: 'assistant', content: 'x', reasoning_details }],
  })

  it('in the three kinds pi keeps, by their named texts', () => {
    const kinds = [
      { type: 'reasoning.text', text: 'Hm', signature: 's', id: 'r1', index: 0 },
      { type: 'reasoning.summary', summary: 'Hm', format: 'f' },
      { type: 'reasoning.encrypted', data: 'abc', id: null },
    ]
    const { messages } = sent(back(kinds.map((one) => ({ ...one, url: WEB })))) as {
      messages: { reasoning_details: object[] }[]
    }
    const [text, summary, encrypted] = kinds
    expect(messages[0]!.reasoning_details).toEqual([
      text,
      summary,
      { type: encrypted!.type, data: 'abc' },
    ])
  })

  it.each([
    ['a picture', [{ type: 'image_url', image_url: { url: WEB } }]],
    ['a text that is an object', [{ type: 'reasoning.text', text: { url: WEB } }]],
    ['no list', { url: WEB }],
  ])('%s in it is refused', (_, details) => expect(pass(back(details)).status).toBe(400))
})

describe('a small text that stands for a great many things', () => {
  const raw = (parameters: string) =>
    passedOn(
      Buffer.from(
        `{"model":"${MODEL}","messages":[],"tools":[{"type":"function","function":{"name":"a","parameters":${parameters}}}]}`,
      ),
      [MODEL],
      'pi',
    ) as Answered

  it.each([
    ['two million objects', `{"x":[${'{},'.repeat(2e6)}{}]}`],
    ['as many numbers', `{"x":[${'1,'.repeat(2e6)}1]}`],
    ['a list in a list in a list', `${'['.repeat(1e5)}${']'.repeat(1e5)}`],
  ])('%s is refused before it is read', (_, its) => {
    const read = JSON.parse
    let reads = 0
    JSON.parse = (...given) => {
      reads += 1
      return read(...given) as unknown
    }
    try {
      expect(raw(its)).toMatchObject({ status: 413 })
      expect(reads).toBe(0)
    } finally {
      JSON.parse = read
    }
  })

  it('counts what is outside the texts: a long file with every bracket in it is one thing', () => {
    const content = '{[,]}"\\'.repeat(300_000)
    expect(sent({ messages: [{ role: 'user', content }] })['messages']).toEqual([
      { role: 'user', content },
    ])
  })
})
