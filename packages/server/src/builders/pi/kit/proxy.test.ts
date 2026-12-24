import { spawn } from 'node:child_process'
import {
  createServer,
  request,
  type ClientRequest,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import {
  createServer as createSocketServer,
  type AddressInfo,
  type Socket,
} from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelHeard } from '../../builder.js'
import { listening } from './proxy-answer.mjs'
import { startProxy } from './proxy.mjs'

/** Made up, and shaped like one, so that a line or an answer that held it would show it. */
const KEY = ['sk', 'made-up-for-this-test'].join('-')
const PICTURE = 'data:image/png;base64,iVBORw0KGgo='
const SECRET_WORDS = 'the words of the person'

type Asked = {
  method: string
  url: string
  headers: IncomingMessage['headers']
  body: string
}

/** What the pretend gateway does with one request. */
type Answering = (res: ServerResponse) => void | Promise<void>

const chunk = (delta: object) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const streamed: Answering = (res) => {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'x-litellm-response-cost': '0.0123',
    'x-litellm-attempted-fallbacks': '0',
    'x-litellm-model-api-base': 'https://somewhere.example',
  })
  res.end(`${chunk({ role: 'assistant' })}${chunk({ content: 'Hello' })}data: [DONE]\n\n`)
}

let folder: string
let gateway: Server
let asked: Asked[]
let answering: Answering
let lines: string[]
let proxy: Awaited<ReturnType<typeof startProxy>>

const heard = () => lines.map((line) => JSON.parse(line) as ModelHeard)
const until = async (so: () => boolean) => {
  for (let n = 0; n < 200 && !so(); n += 1) await wait(10)
  expect(so()).toBe(true)
}
const manifest = (level: string) =>
  writeFileSync(
    join(folder, 'manifest.yaml'),
    `ai:\n  models: [default-chat, default-chat-onprem]\ndata:\n  classification: ${level}\n`,
  )
const at = (port: 'pi' | 'app', path: string, init?: RequestInit) =>
  fetch(`http://127.0.0.1:${proxy.ports[port]}${path}`, init)
const ask = (port: 'pi' | 'app', body: object, headers: Record<string, string> = {}) =>
  at(port, '/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({
      messages: [{ role: 'user', content: SECRET_WORDS }],
      ...body,
    }),
  })
const large = (more: object = {}) => ({
  model: 'default-chat-large',
  stream: true,
  ...more,
})

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'kit-proxy-'))
  asked = []
  lines = []
  answering = streamed
  gateway = createServer((req, res) => {
    const parts: Buffer[] = []
    req.on('data', (part: Buffer) => parts.push(part))
    req.on('end', () => {
      asked.push({
        method: req.method!,
        url: req.url!,
        headers: req.headers,
        body: Buffer.concat(parts).toString('utf8'),
      })
      void answering(res)
    })
  })
  await new Promise<void>((done) => gateway.listen(0, '127.0.0.1', done))
  await begin()
})
const begin = async (more: object = {}) => {
  proxy = await startProxy({
    key: KEY,
    gateway: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}/v1`,
    manifest: join(folder, 'manifest.yaml'),
    ports: { pi: 0, app: 0 },
    print: (line: string) => lines.push(line),
    ...more,
  })
}
afterEach(async () => {
  await proxy.close()
  gateway.closeAllConnections()
  await new Promise((done) => gateway.close(done))
  rmSync(folder, { recursive: true })
})

describe('what may be asked', () => {
  it.each([
    ['POST', '/key/generate'],
    ['GET', '/key/info'],
    ['POST', '/v1/embeddings'],
    ['POST', '/v1/responses'],
    ['GET', '/v1/chat/completions'],
    ['POST', '/v1/models'],
    ['GET', '/v1/models/default-chat-large'],
    ['POST', '/v1/chat/completions?user=another'],
    ['POST', '/v1/chat/completions/../../key/generate'],
    ['POST', '//v1/chat/completions'],
  ])('refuses %s %s, on both ports, and asks nobody', async (method, path) => {
    for (const port of ['pi', 'app'] as const) {
      const answer = await at(port, path, {
        method,
        ...(method === 'POST' ? { body: JSON.stringify(large()) } : {}),
      })
      expect(answer.status).toBe(403)
    }
    expect(asked).toEqual([])
    expect(lines).toEqual([])
  })

  it.each([
    ['another model', 'default-chat'],
    ['no model', undefined],
    ['a list of models', ['default-chat-large']],
    ['the model with something after it', 'default-chat-large,default-chat'],
  ])('pi’s port refuses %s, and asks nobody', async (_, model) => {
    const answer = await ask('pi', { model })
    expect(answer.status).toBe(403)
    expect(asked).toEqual([])
  })

  it('an app at very-high is refused default-chat, and may ask the one on campus', async () => {
    manifest('very-high')
    expect((await ask('app', { model: 'default-chat' })).status).toBe(403)
    expect(asked).toEqual([])
    expect((await ask('app', { model: 'default-chat-onprem' })).status).toBe(200)
  })

  it('an app at high may ask the small and the larger model, and at very-high neither', async () => {
    const named = (level: string) =>
      writeFileSync(
        join(folder, 'manifest.yaml'),
        `ai:\n  models: [ubc-luna, ubc-terra]\ndata:\n  classification: ${level}\n`,
      )
    named('high')
    expect((await ask('app', { model: 'ubc-luna' })).status).toBe(200)
    expect((await ask('app', { model: 'ubc-terra' })).status).toBe(200)
    expect((await ask('app', { model: 'default-chat-large' })).status).toBe(403)
    named('very-high')
    expect((await ask('app', { model: 'ubc-luna' })).status).toBe(403)
    expect((await ask('app', { model: 'ubc-terra' })).status).toBe(403)
    expect(asked).toHaveLength(2)
  })

  it('reads the app’s level at each request', async () => {
    expect((await ask('app', { model: 'default-chat' })).status).toBe(403)
    manifest('low')
    expect((await ask('app', { model: 'default-chat' })).status).toBe(200)
    manifest('high')
    const refused = await ask('app', { model: 'default-chat' })
    expect(refused.status).toBe(403)
    // It says where to look, and never what it read there.
    expect(await refused.text()).not.toMatch(/high|default-chat\b(?!-)/)
  })

  it('answers each port’s own list of models by itself', async () => {
    manifest('low')
    const listed = async (port: 'pi' | 'app') =>
      (
        (await (await at(port, '/v1/models')).json()) as { data: { id: string }[] }
      ).data.map(({ id }) => id)
    expect(await listed('pi')).toEqual(['default-chat-large'])
    expect(await listed('app')).toEqual(['default-chat', 'default-chat-onprem'])
    expect(asked).toEqual([])
    expect(lines).toEqual([])
  })

  it('refuses what is no request at all', async () => {
    const send = (body: string) =>
      at('pi', '/v1/chat/completions', { method: 'POST', body })
    expect((await send('{')).status).toBe(400)
    expect((await send('null')).status).toBe(400)
    expect(asked).toEqual([])
  })
})

describe('what is passed on', () => {
  it('the key in place of whatever came, and no header pi chose', async () => {
    await ask('pi', large(), {
      authorization: 'Bearer something-else',
      'x-litellm-tags': 'free',
      'x-litellm-api-key': 'another',
      'api-key': 'another',
      cookie: 'a=b',
      'user-agent': 'pi',
    })
    const { method, url, headers } = asked[0]!
    expect([method, url]).toEqual(['POST', '/v1/chat/completions'])
    expect(headers.authorization).toBe(`Bearer ${KEY}`)
    expect(Object.keys(headers).sort()).toEqual([
      'accept',
      'accept-encoding',
      'authorization',
      'connection',
      'content-length',
      'content-type',
      'host',
    ])
  })

  it('the fields pi and the toolkit send, as they are', async () => {
    const tool = { name: 'read', description: 'Reads', parameters: { type: 'object' } }
    const body = {
      model: 'default-chat-large',
      messages: [
        { role: 'system', content: 'Rules' },
        { role: 'user', content: [{ type: 'text', text: 'Look' }] },
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            { id: 'c1', type: 'function', function: { name: 'read', arguments: '{}' } },
          ],
        },
        { role: 'tool', tool_call_id: 'c1', content: 'A file' },
        {
          role: 'user',
          content: [{ type: 'image_url', image_url: { url: PICTURE } }],
        },
      ],
      stream: true,
      stream_options: { include_usage: true },
      store: false,
      max_completion_tokens: 100,
      max_tokens: 100,
      temperature: 0,
      reasoning_effort: 'high',
      tools: [{ type: 'function', function: tool }],
      tool_choice: 'auto',
      response_format: { type: 'json_object' },
    }
    await ask('pi', body)
    expect(JSON.parse(asked[0]!.body)).toEqual(body)
  })

  it('drops every field it does not know, at the top and inside', async () => {
    await ask('pi', {
      ...large(),
      api_base: 'https://elsewhere.example',
      api_key: 'another',
      fallbacks: ['default-chat'],
      metadata: { tags: ['free'] },
      mock_response: 'x',
      extra_body: { a: 1 },
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'Hi', cache: 1 }], file: 'x' },
      ],
    })
    expect(JSON.parse(asked[0]!.body)).toEqual({
      ...large(),
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }],
    })
  })

  it.each([
    [
      'a web address',
      { type: 'image_url', image_url: { url: 'https://a.example/x.png' } },
    ],
    [
      'a web address as plain text',
      { type: 'image_url', image_url: 'https://a.example/x' },
    ],
    [
      'an address on the laptop',
      { type: 'image_url', image_url: { url: 'http://127.0.0.1' } },
    ],
    ['a file’s', { type: 'image_url', image_url: { url: 'file:///etc/passwd' } }],
    [
      'one that is data and no image',
      { type: 'image_url', image_url: { url: 'data:text/html,x' } },
    ],
    ['a file to fetch', { type: 'file', file: { file_id: 'https://a.example/x.pdf' } }],
    [
      'a kind we do not know',
      { type: 'video_url', video_url: { url: 'https://a.example' } },
    ],
  ])('refuses an image that is not in the request itself: %s', async (_, part) => {
    for (const role of ['user', 'tool'])
      expect(
        (await ask('pi', large({ messages: [{ role, content: [part] }] }))).status,
      ).toBe(400)
    expect(asked).toEqual([])
  })

  it('refuses a tool the gateway would run itself', async () => {
    const tools = [{ type: 'mcp', server_url: 'https://a.example' }]
    expect((await ask('pi', large({ tools }))).status).toBe(400)
    expect(asked).toEqual([])
  })
})

describe('what comes back', () => {
  it('the answer whole, and none of the gateway’s own headers', async () => {
    const answer = await ask('pi', large())
    expect(await answer.text()).toBe(
      `${chunk({ role: 'assistant' })}${chunk({ content: 'Hello' })}data: [DONE]\n\n`,
    )
    expect([...answer.headers.keys()].filter((name) => name.startsWith('x-'))).toEqual([])
  })

  it('each piece as it comes', async () => {
    let more = () => {}
    answering = async (res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(chunk({ content: 'One' }))
      await new Promise<void>((done) => (more = done))
      res.end(chunk({ content: 'Two' }))
    }
    const reader = (await ask('pi', large())).body!.getReader()
    const read = async () => new TextDecoder().decode((await reader.read()).value)
    expect(await read()).toBe(chunk({ content: 'One' }))
    expect(lines).toEqual([])
    more()
    expect(await read()).toBe(chunk({ content: 'Two' }))
  })

  it('never the key, though the gateway says it: refused, or in the middle of an answer', async () => {
    answering = (res) => {
      res.writeHead(401, { 'content-type': 'application/json', 'x-key': KEY })
      res.end(
        JSON.stringify({
          error: { message: `Key ${KEY} has ended`, type: 'expired_key' },
        }),
      )
    }
    const refused = await ask('pi', large())
    expect(refused.status).toBe(401)
    const said = await refused.text()
    expect(said).toContain('expired_key')
    expect(said).not.toContain(KEY)

    answering = async (res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(`data: {"error":"${KEY.slice(0, 9)}`)
      await wait(20)
      res.end(`${KEY.slice(9)}"}\n\ndata: [DONE]\n\n`)
    }
    expect(await (await ask('pi', large())).text()).toBe(
      'data: {"error":"…"}\n\ndata: [DONE]\n\n',
    )

    // An answer that is no stream, and has no line's end to wait for.
    answering = async (res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.write(`{"a":"${KEY.slice(0, 9)}`)
      await wait(20)
      res.end(`${KEY.slice(9)}"}`)
    }
    expect(await (await ask('pi', large())).text()).toBe('{"a":"…"}')
    expect(lines.join('\n')).not.toContain(KEY)
  })

  it('a refusal in the gateway’s words, which pi acts on; a spent budget so that pi does not ask again', async () => {
    const refuse = (status: number, error: object) => {
      answering = (res) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error }))
      }
      return ask('pi', large()).then((answer) => answer.text())
    }
    expect(await refuse(400, { message: 'maximum context length is 400000' })).toContain(
      'maximum context length is 400000',
    )
    expect(await refuse(429, { message: 'x', type: 'budget_exceeded' })).toContain(
      'budget_exceeded: out of budget',
    )
    expect(heard().map(({ status }) => status)).toEqual([400, 429])
  })

  it('the line names the kind of a refusal, which tells a spent budget from too many at once: never its words, nor the key', async () => {
    const refuse = async (status: number, body: string) => {
      answering = (res) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(body)
      }
      await (await ask('pi', large())).text()
    }
    const words = 'the words of the gateway'
    const of = (type: string) => JSON.stringify({ error: { message: words, type } })
    await refuse(429, of('budget_exceeded'))
    await refuse(429, of('throttling_error'))
    await refuse(403, of('key_model_access_denied'))
    await refuse(429, of(`x_${KEY}`))
    await refuse(500, 'no JSON')
    await until(() => lines.length === 5)
    expect(heard().map(({ refused }) => refused)).toEqual([
      'budget_exceeded',
      'throttling_error',
      'key_model_access_denied',
      undefined,
      undefined,
    ])
    expect(lines.join('\n')).not.toContain(words)
    expect(lines.join('\n')).not.toContain(KEY)
  })

  it('no header of the gateway’s, and what kind of answer it is in our words', async () => {
    answering = (res) => {
      res.writeHead(200, { 'content-type': `application/json; x=${KEY}` })
      res.end('{}')
    }
    expect((await ask('pi', large())).headers.get('content-type')).toBe(
      'application/json',
    )
    answering = (res) => {
      res.writeHead(429, { 'retry-after': KEY })
      res.end(JSON.stringify({ error: { message: 'x', type: KEY.replaceAll('-', '_') } }))
    }
    expect((await ask('pi', large())).headers.get('retry-after')).toBeNull()
    answering = (res) => {
      res.writeHead(429, { 'retry-after': '20' })
      res.end('{}')
    }
    expect((await ask('pi', large())).headers.get('retry-after')).toBe('20')
  })

  it('502 when the gateway is not there', async () => {
    gateway.closeAllConnections()
    await new Promise((done) => gateway.close(done))
    expect((await ask('pi', large())).status).toBe(502)
    expect(heard()).toEqual([
      {
        model: 'default-chat-large',
        costUsd: null,
        fallback: false,
        firstWordMs: null,
        longestQuietMs: null,
        status: 502,
      },
    ])
  })
})

describe('the line it prints for each answer', () => {
  it('model, cost, fallback, times and status: no key, and no word of either side', async () => {
    await (await ask('pi', large())).text()
    await until(() => lines.length === 1)
    expect(heard()).toEqual([
      {
        model: 'default-chat-large',
        costUsd: 0.0123,
        fallback: false,
        firstWordMs: expect.any(Number),
        longestQuietMs: expect.any(Number),
        status: 200,
      },
    ])
    expect(lines[0]).not.toContain(KEY)
    expect(lines[0]).not.toContain(SECRET_WORDS)
    expect(lines[0]).not.toContain('Hello')
    expect(lines[0]).not.toContain('\n')
  })

  it('the first word is not the headers, nor an empty beginning; the longest quiet is after it, to the end', () => {
    let clock = 0
    const headers = {
      'content-type': 'text/event-stream',
      'x-litellm-attempted-fallbacks': '1',
    }
    const ear = listening('default-chat-large', headers, () => clock)
    const at = (ms: number, line: string) => {
      clock = ms
      ear.line(line)
    }
    at(900, chunk({ role: 'assistant', content: '' }))
    at(1000, chunk({ reasoning_content: 'Hm' }))
    at(1300, chunk({ content: 'Hello' }))
    at(1350, 'data: [DONE]')
    expect(ear.whole()).toBe(true)
    // The gateway did not say what it cost, so it is not known: never nought.
    const line = { model: 'default-chat-large', costUsd: null, fallback: true }
    expect(ear.heard(200, 100)).toEqual({
      ...line,
      firstWordMs: 900,
      longestQuietMs: 300,
      status: 200,
    })
    clock = 5300
    expect(ear.heard(504, 100).longestQuietMs).toBe(4000)
  })

  it('a stream that stops without its end is not whole, nor one with an error in it', () => {
    const ear = () => listening('m', { 'content-type': 'text/event-stream' })
    const cut = ear()
    cut.line(chunk({ content: 'Hel' }))
    expect(cut.whole()).toBe(false)
    const failed = ear()
    failed.line('data: {"error":{"message":"x"}}')
    failed.line('data: [DONE]')
    expect(failed.whole()).toBe(false)
  })

  it('an answer that breaks off is 502, with its first word: it had begun', async () => {
    answering = (res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(chunk({ content: 'Hel' }), () => res.destroy())
    }
    await expect(ask('pi', large()).then((answer) => answer.text())).rejects.toThrow()
    await until(() => lines.length === 1)
    expect(heard()[0]).toMatchObject({ status: 502, firstWordMs: expect.any(Number) })
  })

  it('a stream that stops without its end is broken off for whoever asked too', async () => {
    answering = (res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(chunk({ content: 'Hel' }))
    }
    await expect(ask('pi', large()).then((answer) => answer.text())).rejects.toThrow()
    await until(() => lines.length === 1)
    expect(heard()[0]!.status).toBe(502)
  })

  it('an answer that is no stream has no such end, and is whole', async () => {
    const whole = JSON.stringify({ choices: [{ message: { content: 'Hello' } }] })
    answering = (res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(whole)
    }
    const answer = await ask('pi', { model: 'default-chat-large' })
    expect(await answer.text()).toBe(whole)
    expect(heard()[0]!.status).toBe(200)
  })

  it('504 when it is quiet too long: before its first word, or after', async () => {
    await proxy.close()
    await begin({ quietMs: 80 })
    answering = () => {}
    expect((await ask('pi', large())).status).toBe(504)
    answering = (res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(chunk({ content: 'Hel' }))
    }
    await expect(ask('pi', large()).then((answer) => answer.text())).rejects.toThrow()
    await until(() => lines.length === 2)
    expect(heard()).toMatchObject([
      { status: 504, firstWordMs: null },
      { status: 504, firstWordMs: expect.any(Number) },
    ])
  })

  it('499 when whoever asked went away, and the gateway is let go', async () => {
    let gone = false
    answering = (res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(chunk({ content: 'Hel' }))
      res.on('close', () => (gone = true))
    }
    const answer = await ask('pi', large())
    await answer.body!.cancel()
    await until(() => gone && lines.length === 1)
    expect(heard()[0]!.status).toBe(499)
  })
})

describe('how much it holds', () => {
  const MB = 1024 * 1024
  const picture = (size: number) =>
    large({
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${'A'.repeat(size)}` },
            },
          ],
        },
      ],
    })

  /**
   * Part of a request, sent, and time for the last of it to be read. Not a fixed wait alone: on a busy machine some of
   * it was still on its way as the next was asked, and then the room may run out for this one, and not for the next.
   */
  const sent = async (one: ClientRequest, text: string) => {
    await new Promise<void>((done) => one.write(text, () => done()))
    await wait(150)
  }

  it('a request over the most is read to its end and then told, in words pi shortens its conversation for', async () => {
    const answer = await ask('pi', picture(21 * MB))
    expect(answer.status).toBe(413)
    expect(await answer.text()).toContain('request_too_large')
    expect(asked).toEqual([])
    expect((await ask('pi', picture(19 * MB))).status).toBe(200)
  })

  it('two large ones at once: the second is told to come back, and may when the first is sent on', async () => {
    const [head, tail] = ['{"model":', '"default-chat-large","messages":[]}']
    const { port } = new URL(`http://127.0.0.1:${proxy.ports.pi}`)
    const first = request({
      port,
      method: 'POST',
      path: '/v1/chat/completions',
      headers: { 'content-length': 15 * MB },
    })
    const answered = new Promise<number>((done) =>
      first.on('response', (res) => done(res.resume().statusCode!)),
    )
    await sent(first, head + ' '.repeat(15 * MB - head.length - tail.length))
    const second = await ask('pi', picture(15 * MB))
    expect(second.status).toBe(503)
    expect(second.headers.get('retry-after')).toBe('5')
    first.end(tail)
    expect(await answered).toBe(200)
    expect((await ask('pi', picture(15 * MB))).status).toBe(200)
  })

  it('uploads of the app’s that never end take no room of pi’s', async () => {
    manifest('low')
    const hanging = [1, 2].map(() => {
      const one = request({
        port: proxy.ports.app,
        method: 'POST',
        path: '/v1/chat/completions',
        headers: { 'content-length': 9 * MB },
      })
      one.on('error', () => {})
      return one
    })
    await Promise.all(hanging.map((one) => sent(one, ' '.repeat(6 * MB - 10))))
    const apps = { ...picture(1 * MB), model: 'default-chat' }
    expect((await ask('app', apps)).status).toBe(503)
    expect((await ask('pi', picture(19 * MB))).status).toBe(200)
    for (const one of hanging) one.destroy()
    await vi.waitFor(async () => expect((await ask('app', apps)).status).toBe(200), 5_000)
    // One request of the app's may not be as large as one of pi's.
    const over = { ...picture(11 * MB), model: 'default-chat' }
    expect((await ask('app', over)).status).toBe(413)
  })

  it('one that goes away part-way holds nothing', async () => {
    for (let n = 0; n < 3; n += 1) {
      const gone = request({
        port: proxy.ports.pi,
        method: 'POST',
        path: '/v1/chat/completions',
        headers: { 'content-length': 15 * MB },
      })
      gone.on('error', () => {})
      gone.write(' '.repeat(14 * MB))
      await wait(100)
      gone.destroy()
      await wait(30)
    }
    expect((await ask('pi', picture(15 * MB))).status).toBe(200)
  })
})

describe('a gateway that answers before it has read the whole request', () => {
  const large19 = {
    model: 'default-chat-large',
    stream: true,
    messages: [{ role: 'user', content: 'x'.repeat(19 * 1024 * 1024) }],
  }

  it.each([
    ['an answer', 200, 'text/event-stream', 'data: [DONE]\n\n'],
    ['a refusal', 429, 'application/json', '{"error":{"message":"too many"}}'],
  ])(
    '%s: its room is given back at once, and the request is ended',
    async (_, status, type, body) => {
      await proxy.close()
      const sockets: Socket[] = []
      const closed: Socket[] = []
      // By hand: Node's own server would read the rest of a request it has answered.
      const early = createSocketServer((socket) => {
        sockets.push(socket)
        socket.on('error', () => {})
        socket.on('close', () => closed.push(socket))
        socket.once('data', () => {
          socket.pause()
          socket.write(
            `HTTP/1.1 ${status} Said\r\ncontent-type: ${type}\r\ncontent-length: ${body.length}\r\n\r\n${body}`,
          )
        })
      })
      await new Promise<void>((done) => early.listen(0, '127.0.0.1', done))
      try {
        const { port } = early.address() as AddressInfo
        await begin({ gateway: `http://127.0.0.1:${port}/v1` })
        for (let n = 1; n <= 2; n += 1) {
          const answer = await ask('pi', large19)
          await answer.text()
          expect(answer.status).toBe(status)
        }
        expect(heard().map((one) => one.status)).toEqual([status, status])
        for (const socket of sockets) socket.resume()
        await until(() => closed.length === 2)
      } finally {
        for (const socket of sockets) socket.destroy()
        await new Promise((done) => early.close(done))
      }
    },
  )
})

describe('started by itself', () => {
  const PROXY = fileURLToPath(new URL('./proxy.mjs', import.meta.url))
  const run = (input: string) =>
    new Promise<{ code: number | null; said: string }>((done) => {
      const child = spawn(process.execPath, [PROXY], {
        env: { PATH: process.env['PATH'] },
      })
      let said = ''
      child.stdout.on('data', (part: Buffer) => (said += part.toString()))
      child.stderr.on('data', (part: Buffer) => (said += part.toString()))
      child.on('close', (code) => done({ code, said }))
      child.stdin.end(input)
    })

  const free = () =>
    new Promise<number>((done) => {
      const server = createServer().listen(0, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo
        server.close(() => done(port))
      })
    })

  it('takes the key on its standard input, and answers with it on the ports it is given', async () => {
    const ports = [await free(), await free()]
    const child = spawn(process.execPath, [PROXY], {
      env: {
        PATH: process.env['PATH'],
        MODEL_PROXY_PORTS: ports.join(','),
        MODEL_GATEWAY: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}/v1`,
      },
    })
    let said = ''
    child.stdout.on('data', (part: Buffer) => (said += part.toString()))
    child.stderr.on('data', (part: Buffer) => (said += part.toString()))
    try {
      child.stdin.end(`${KEY}\nand no more is read\n`)
      const url = (n: number) => `http://127.0.0.1:${ports[n]}/v1`
      const up = () =>
        fetch(`${url(1)}/models`).then(
          ({ ok }) => ok,
          () => false,
        )
      for (let n = 0; n < 200 && !(await up()); n += 1) await wait(20)
      const answer = await fetch(`${url(0)}/chat/completions`, {
        method: 'POST',
        body: JSON.stringify(large({ messages: [] })),
      })
      expect(await answer.text()).toContain('Hello')
      expect(asked[0]!.headers.authorization).toBe(`Bearer ${KEY}`)
      await until(() => said.endsWith('\n'))
      expect(JSON.parse(said)).toMatchObject({ model: 'default-chat-large', status: 200 })
    } finally {
      child.kill()
    }
  })

  it('does not start without a key, or with what is not one, and never repeats it', async () => {
    expect(await run('')).toMatchObject({ code: 1 })
    const bad = await run('two words\n')
    expect(bad.code).toBe(1)
    expect(bad.said).not.toContain('two words')
  })
})
