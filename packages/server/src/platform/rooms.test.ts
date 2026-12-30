import { createHash } from 'node:crypto'
import type { IncomingMessage, Server } from 'node:http'
import { inspect } from 'node:util'
import { createMockServer, fixtures, type MockOptions } from '@manifest/mock'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocketServer, type WebSocket } from 'ws'
import type { Pipe } from '../builders/pi/rpc.js'
import { PLATFORM_TIMEOUT_MS, PlatformRefusal } from './refusal.js'
import { platformRooms, ROOM_TIMEOUT_MS, type PlatformRooms } from './rooms.js'

/**
 * THE PLATFORM'S ROOMS, against its own mock, whose rooms remember what they are given and run a function of the
 * test's. What a mock cannot be made to do (break a socket, speak nonsense) a small server here does.
 */
const TOKEN = fixtures.MINTED_TOKEN.secret
const PROJECT = fixtures.PROJECT_ID
const KEY = fixtures.MOCK_MODEL_KEY
const MB16 = 16 * 1024 * 1024
const ASK = {
  work: 'run-1',
  image: 'agent',
  sessionId: fixtures.AGENT_SESSION_ID,
  key: KEY,
  agentModel: 'default-chat',
  level: null,
}

const closers: (() => Promise<unknown> | void)[] = []
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const close of closers.splice(0).reverse()) await close()
})
const portOf = (server: { address(): unknown }) =>
  (server.address() as { port: number }).port

async function mock(options: MockOptions = {}) {
  // Its validator says, of every schema with bytes in it, that it knows no such format.
  if (!vi.isMockFunction(console.warn))
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const server: Server = createMockServer(options)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return platformRooms(`http://127.0.0.1:${portOf(server)}`)
}
/** A mock with a room that is open. */
async function open(options: MockOptions = {}) {
  const rooms = await mock(options)
  const opened = await rooms.open(TOKEN, PROJECT, ASK)
  if (opened.state === 'waiting') throw new Error('the room was not opened')
  return { rooms, id: opened.roomId }
}

/** The platform's end of the two sockets, in a test's hand: each connection, and what asked for it. */
async function sockets(
  each: (socket: WebSocket, request: IncomingMessage, count: number) => void,
) {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise((resolve) => server.once('listening', resolve))
  const asked: IncomingMessage[] = []
  server.on('connection', (socket, request) => {
    asked.push(request)
    each(socket, request, asked.length)
  })
  closers.push(() => {
    for (const one of server.clients) one.terminate()
    server.close()
  })
  return { rooms: platformRooms(`http://127.0.0.1:${portOf(server)}`), asked }
}

/** Broken off once it was open for the other end too. No orderly close, whose own timer of 30 seconds would be counted. */
const breaks = (socket: WebSocket) => socket.send('no line', () => socket.terminate())

/**
 * Every request that is sent from now on, with its body as it was sent. `answer`: in the platform's place, for a file
 * over 3 MB, at which the mock's own check of base64 runs out of stack.
 */
function sent(answer?: object) {
  const all: { method: string; key: string | null; size: number; body: string }[] = []
  const real = globalThis.fetch
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input as Request
    const body = Buffer.from(await request.clone().arrayBuffer())
    all.push({
      method: request.method,
      key: request.headers.get('idempotency-key'),
      size: body.length,
      body: body.toString('utf8'),
    })
    return answer === undefined ? real(input, init) : Response.json(answer)
  })
  return all
}
async function every(lines: AsyncIterable<string>): Promise<string[]> {
  const all: string[] = []
  for await (const line of lines) all.push(line)
  return all
}
const failure = (call: Promise<unknown>) =>
  call.then(
    () => {
      throw new Error('it was not refused')
    },
    (error: unknown) => error,
  )
const realTimeout = setTimeout
const soon = (ms: number) => new Promise((resolve) => realTimeout(resolve, ms))

describe('a room', () => {
  it('is opened, waited for, and opened again as it was', async () => {
    const rooms = await mock()
    const first = await rooms.open(TOKEN, PROJECT, ASK)
    expect(first).toEqual({ state: 'new', roomId: expect.any(String) })
    const second = { ...ASK, work: 'run-2' }
    const waiting = { state: 'waiting', place: 1 }
    expect(await rooms.open(TOKEN, PROJECT, second)).toEqual(waiting)
    const { roomId } = first as { roomId: string }
    await rooms.rest(TOKEN, roomId)
    // The same Idempotency-Key would be answered `waiting` for ever.
    expect(await rooms.open(TOKEN, PROJECT, second)).toMatchObject({ state: 'new' })
    await rooms.rest(TOKEN, (await rooms.find(TOKEN, PROJECT, 'run-2'))!)
    const again = await rooms.open(TOKEN, PROJECT, ASK)
    expect(again).toEqual({ state: 'as-it-was', roomId })
  })
  it('that is said to be open, and is not named, is not taken for a wait', async () => {
    const rooms = await mock()
    for (const state of ['new', 'as-it-was']) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        Response.json({ state, place: null, room: null }),
      )
      const error = await failure(rooms.open(TOKEN, PROJECT, ASK))
      expect(error).toBeInstanceOf(PlatformRefusal)
      expect(error).toMatchObject({ code: 'ROOM_MISSING', status: null })
    }
  })
  it('is found by its work, and is null when there is none', async () => {
    const { rooms, id } = await open()
    expect(await rooms.find(TOKEN, PROJECT, 'run-1')).toBe(id)
    expect(await rooms.find(TOKEN, PROJECT, 'run')).toBeNull()
  })
  it('says whether it runs, is stopped, and is removed', async () => {
    const { rooms, id } = await open()
    expect(await rooms.runs(TOKEN, id)).toBe(true)
    await rooms.rest(TOKEN, id)
    expect(await rooms.runs(TOKEN, id)).toBe(false)
    await rooms.remove(TOKEN, id)
    expect(await rooms.find(TOKEN, PROJECT, 'run-1')).toBeNull()
  })
  it('is told only what has changed', async () => {
    const { rooms, id } = await open()
    const requests = sent()
    await rooms.set(TOKEN, id, { level: 'high' })
    await rooms.set(TOKEN, id, { level: null, inDoubt: true })
    await rooms.set(TOKEN, id, { inDoubt: false })
    expect(requests.map(({ method, body }) => [method, JSON.parse(body)])).toEqual([
      ['PATCH', { level: 'high' }],
      ['PATCH', { level: null, inDoubt: true }],
      ['PATCH', { inDoubt: false }],
    ])
  })
  it('has a new Idempotency-Key for each change, and longer where containers or files are moved', async () => {
    const rooms = await mock()
    const requests = sent()
    const deadlines = vi.spyOn(AbortSignal, 'timeout')
    const opened = await rooms.open(TOKEN, PROJECT, ASK)
    const { roomId } = opened as { roomId: string }
    await rooms.open(TOKEN, PROJECT, ASK)
    await rooms.runs(TOKEN, roomId)
    await rooms.set(TOKEN, roomId, { inDoubt: true })
    await rooms.put(TOKEN, roomId, 'job', [{ path: 'a', bytes: Buffer.from('a') }])
    await rooms.rest(TOKEN, roomId)
    await rooms.remove(TOKEN, roomId)
    await rooms.find(TOKEN, PROJECT, 'run-1')
    const keys = requests.filter(({ method }) => method !== 'GET').map(({ key }) => key)
    expect(keys).not.toContain(null)
    expect(new Set(keys).size).toBe(6)
    const [usual, longer] = [PLATFORM_TIMEOUT_MS, ROOM_TIMEOUT_MS]
    expect(ROOM_TIMEOUT_MS).toBe(120_000)
    expect(deadlines.mock.calls.map(([ms]) => ms)).toEqual([
      ...[longer, longer, usual, usual, longer, longer, longer, usual],
    ])
  })
  it('refuses by the platform’s codes', async () => {
    const { rooms, id } = await open()
    const code = async (call: Promise<unknown>) => {
      const error = await failure(call)
      expect(error).toBeInstanceOf(PlatformRefusal)
      return (error as PlatformRefusal).code
    }
    const wrong = (more: object) => code(rooms.open(TOKEN, PROJECT, { ...ASK, ...more }))
    expect(await wrong({ image: 'x' })).toBe('ROOM_IMAGE_NOT_ALLOWED')
    expect(await wrong({ key: 'sk-another-one' })).toBe('ROOM_KEY_MISMATCH')
    expect(await wrong({ agentModel: 'x' })).toBe('ROOM_MODEL_NOT_HELD')
    const out = [{ path: '../b', bytes: Buffer.from('b') }]
    expect(await code(rooms.put(TOKEN, id, 'job', out))).toBe('ROOM_PATH_REFUSED')
    await rooms.rest(TOKEN, id)
    expect(await code(rooms.set(TOKEN, id, { level: 'low' }))).toBe('ROOM_NOT_RUNNING')
    await rooms.remove(TOKEN, id)
    for (const gone of [rooms.runs, rooms.rest, rooms.remove])
      expect(await code(gone(TOKEN, id))).toBe('NOT_FOUND')
    const off = await mock({ rooms: 'off' })
    expect(await code(off.open(TOKEN, PROJECT, ASK))).toBe('ROOMS_NOT_OFFERED')
    expect(await code(off.find(TOKEN, PROJECT, 'run-1'))).toBe('ROOMS_NOT_OFFERED')
  })
})

describe('files put in a room', () => {
  /** What the room holds, by a program that says the size and the sum of each file. */
  const summed: MockOptions = {
    roomProgram: (_command, io) => {
      for (const [folder, files] of Object.entries(io.files))
        for (const [path, bytes] of files) io.say(`${folder}/${path} ${sum(bytes)}`)
    },
  }
  const sum = (bytes: Buffer) =>
    `${bytes.length} ${createHash('sha256').update(bytes).digest('hex')}`
  const inside = async (rooms: PlatformRooms, id: string) =>
    every(rooms.run(TOKEN, id, ['sum']).lines)

  it('are in the folder that was named, byte for byte', async () => {
    const { rooms, id } = await open(summed)
    const bytes = Buffer.from([0, 255, 10, 13, 128])
    await rooms.put(TOKEN, id, 'home', [{ path: '.pi/agent/x', bytes }])
    await rooms.put(TOKEN, id, 'job', [{ path: 'é/empty', bytes: Buffer.alloc(0) }])
    expect(await inside(rooms, id)).toEqual([
      `job/é/empty ${sum(Buffer.alloc(0))}`,
      `home/.pi/agent/x ${sum(bytes)}`,
    ])
  })
  it('go in as many requests as 16 MB of body each asks for, and none is cut', async () => {
    const { rooms, id } = await open(summed)
    const requests = sent()
    // By their bytes alone six would seem to fit in one; as base64, four do.
    const files = Array.from({ length: 8 }, (_, i) => ({
      path: `f${i}`,
      bytes: Buffer.alloc(2.5 * 1024 * 1024, i + 1),
    }))
    await rooms.put(TOKEN, id, 'workspace', files)
    expect(requests.map(({ body }) => JSON.parse(body).files.length)).toEqual([4, 4])
    for (const { size } of requests) expect(size).toBeLessThanOrEqual(MB16)
    expect(await inside(rooms, id)).toEqual(
      files.map(({ path, bytes }) => `workspace/${path} ${sum(bytes)}`),
    )
  })
  it('may fill a request to its last byte; one that cannot fit is refused before any is sent', async () => {
    const { rooms, id } = await open()
    const requests = sent({ written: 1 })
    const around = '{"where":"job","files":[{"path":"","base64":""}]}'.length
    // A path that makes up what base64, in fours, leaves over.
    const path = 'p'.repeat(4 + ((MB16 - around) % 4))
    const most = ((MB16 - around - path.length) / 4) * 3
    await rooms.put(TOKEN, id, 'job', [{ path, bytes: Buffer.alloc(most) }])
    expect(requests.map(({ size }) => size)).toEqual([MB16])
    const small = { path: 'small', bytes: Buffer.from('x') }
    const large = { path, bytes: Buffer.alloc(most + 1) }
    const error = await failure(rooms.put(TOKEN, id, 'job', [small, large]))
    expect(error).not.toBeInstanceOf(PlatformRefusal)
    expect((error as Error).message).toBe('a file is too large to be put in a room')
    expect(requests).toHaveLength(1)
  })
  it('are 2,000 to a request at most, and none is no request', async () => {
    const { rooms, id } = await open()
    const requests = sent()
    const files = Array.from({ length: 2_001 }, (_, i) => ({
      path: `f${i}`,
      bytes: Buffer.from('x'),
    }))
    await rooms.put(TOKEN, id, 'job', files)
    expect(requests.map(({ body }) => JSON.parse(body).files.length)).toEqual([2_000, 1])
    await rooms.put(TOKEN, id, 'job', [])
    expect(requests).toHaveLength(2)
  })
  it('stay when a later request is refused, which is said by its code', async () => {
    const { rooms, id } = await open()
    const files = Array.from({ length: 2_000 }, (_, i) => ({
      path: `f${i}`,
      bytes: Buffer.from(`file ${i}`),
    }))
    const wrong = { path: '../out', bytes: Buffer.from('x') }
    const error = await failure(rooms.put(TOKEN, id, 'job', [...files, wrong]))
    expect(error).toBeInstanceOf(PlatformRefusal)
    expect(error).toMatchObject({ code: 'ROOM_PATH_REFUSED', status: 400 })
    for (const n of [0, 1_999]) {
      const cat = rooms.run(TOKEN, id, ['cat', `/job/f${n}`])
      expect(await every(cat.lines)).toEqual([`file ${n}`])
    }
  })
})

describe('a program in a room', () => {
  it('has what was written before its socket was open, in order, and says how it ended', async () => {
    const { rooms, id } = await open({
      roomProgram: async (command, io) => {
        io.say(command.join(' '))
        for await (const line of io.heard) io.say(`got ${line}`)
        io.exit(3, 'a word aside')
      },
    })
    // What pi is talked with through: the typecheck fails here when the two are no longer one shape.
    const pipe: Pipe = rooms.run(TOKEN, id, ['pi', '--mode', 'rpc'])
    pipe.write('one')
    pipe.write('two\u2028still two')
    pipe.end()
    pipe.write('after its end')
    expect(await every(pipe.lines)).toEqual([
      ...['pi --mode rpc', 'got one', 'got two\u2028still two'],
    ])
    expect(await pipe.closed).toBe(3)
  })
  it('is talked with as it runs', async () => {
    const { rooms, id } = await open()
    const pipe = rooms.run(TOKEN, id, ['echo'])
    const lines = pipe.lines[Symbol.asyncIterator]()
    for (const line of ['one', 'two']) {
      pipe.write(line)
      expect(await lines.next()).toEqual({ done: false, value: line })
    }
    pipe.end()
    expect(await lines.next()).toEqual({ done: true, value: undefined })
    expect(await pipe.closed).toBe(0)
  })
  it('that does not go when its input is closed has its socket closed 2 seconds later', async () => {
    let over = () => false
    const { rooms, id } = await open({
      roomProgram: async (_command, io) => {
        over = io.over
        io.say('here')
        await new Promise(() => undefined)
      },
    })
    const pipe = rooms.run(TOKEN, id, ['stays'])
    const lines = pipe.lines[Symbol.asyncIterator]()
    await lines.next()
    let code: number | null | undefined
    void pipe.closed.then((it) => (code = it))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    pipe.end()
    await vi.advanceTimersByTimeAsync(1_999)
    expect([code, over()]).toEqual([undefined, false])
    await vi.advanceTimersByTimeAsync(1)
    expect(code).toBeNull()
    expect((await lines.next()).done).toBe(true)
    vi.useRealTimers()
    await expect.poll(() => over()).toBe(true)
  })
  it('ends with null when its room stops, or does not run', async () => {
    const { rooms, id } = await open()
    const running = rooms.run(TOKEN, id, ['echo'])
    running.write('one')
    const lines = running.lines[Symbol.asyncIterator]()
    await lines.next()
    await rooms.rest(TOKEN, id)
    expect((await lines.next()).done).toBe(true)
    expect(await running.closed).toBeNull()
    // It has gone: neither of these is an error.
    running.write('late')
    running.end()
    const refused = rooms.run(TOKEN, id, ['echo'])
    refused.write('never heard')
    expect(await every(refused.lines)).toEqual([])
    expect(await refused.closed).toBeNull()
  })
  it('ends with null when nobody answers', async () => {
    const rooms = platformRooms('http://127.0.0.1:1')
    const pipe = rooms.run(TOKEN, 'x', ['echo'])
    expect(await every(pipe.lines)).toEqual([])
    expect(await pipe.closed).toBeNull()
  })
  it.each([
    ['its socket drops', (socket: WebSocket) => socket.terminate()],
    [
      'the talk broke off',
      (socket: WebSocket) =>
        socket.send(JSON.stringify({ failed: { code: 'ROOM_ENGINE', message: 'x' } })),
    ],
  ])('gives the lines it had, and ends with null, when %s', async (_why, finish) => {
    const { rooms } = await sockets((socket) => {
      socket.send(JSON.stringify({ lines: ['one', 'two'] }), () => finish(socket))
    })
    const pipe = rooms.run(TOKEN, 'x', ['pi'])
    expect(await every(pipe.lines)).toEqual(['one', 'two'])
    expect(await pipe.closed).toBeNull()
  })
  it('is not ended by a message that is none', async () => {
    const { rooms } = await sockets((socket) => {
      for (const one of ['{', 'null', '7', '{"lines":"x"}', '{"lines":[1,"one"]}', '{}'])
        socket.send(one)
      socket.send('{"exit":0,"aside":""}')
    })
    const pipe = rooms.run(TOKEN, 'x', ['pi'])
    expect(await every(pipe.lines)).toEqual(['one'])
    expect(await pipe.closed).toBe(0)
  })
  it('waits while nobody reads what it says, and loses nothing', async () => {
    const line = 'x'.repeat(64 * 1024)
    let unsent = () => 0
    const { rooms } = await sockets((socket) => {
      for (let i = 0; i < 800; i += 1)
        socket.send(JSON.stringify({ lines: [`${i} ${line}`] }))
      socket.send('{"exit":0,"aside":""}')
      unsent = () => socket.bufferedAmount
    })
    const pipe = rooms.run(TOKEN, 'x', ['pi'])
    let gone = false
    void pipe.closed.then(() => (gone = true))
    // Until it stands still: what the system's own buffers take is not ours to say.
    let before = -1
    await expect
      .poll(
        () => {
          const now = unsent()
          const still = now > 0 && now === before
          before = now
          return still
        },
        { interval: 100, timeout: 5_000 },
      )
      .toBe(true)
    expect(gone).toBe(false)
    expect(unsent()).toBeGreaterThan(25 * 1024 * 1024)
    const all = await every(pipe.lines)
    expect(all.map((one) => one.split(' ')[0])).toEqual(
      Array.from({ length: 800 }, (_, i) => String(i)),
    )
    expect(await pipe.closed).toBe(0)
  })
  it.each([
    [
      'stops reading its lines',
      async ({ lines }: Pipe) => {
        for await (const line of lines) if (line !== '') break
      },
    ],
    [
      'never begins to',
      async ({ lines }: Pipe) => {
        // Its socket is paused by then.
        await soon(200)
        await lines[Symbol.asyncIterator]().return!()
      },
    ],
  ])('is heard to its end by one who %s', async (_how, leave) => {
    const { rooms, id } = await open({
      roomProgram: (_command, io) => {
        for (let i = 0; i < 100; i += 1) io.say('x'.repeat(64 * 1024))
        io.exit(4)
      },
    })
    const pipe = rooms.run(TOKEN, id, ['prints'])
    await leave(pipe)
    expect(await pipe.closed).toBe(4)
  })
  it('has the token in a header, and never in its address', async () => {
    const { rooms, asked } = await sockets((socket) => socket.close())
    await rooms.run(TOKEN, 'x', ['pi']).closed
    const stop = rooms.door(TOKEN, 'x', 7, () => undefined)
    await expect.poll(() => asked.length).toBe(2)
    stop()
    expect(asked.map(({ url }) => url)).toEqual([
      '/v1/agent-rooms/x/run',
      '/v1/agent-rooms/x/door?after=7',
    ])
    for (const { headers } of asked) {
      expect(headers.authorization).toBe(`Bearer ${TOKEN}`)
      expect(headers).not.toHaveProperty('origin')
      expect(headers).not.toHaveProperty('cookie')
    }
  })
})

describe('a room’s door', () => {
  it('tells what was missed, and then each call as it comes', async () => {
    const { rooms, id } = await open({
      roomProgram: async (_command, io) => {
        for await (const model of io.heard) {
          io.ask({ model })
          io.say(model)
        }
      },
    })
    const pipe = rooms.run(TOKEN, id, ['asks'])
    const lines = pipe.lines[Symbol.asyncIterator]()
    const ask = async (model: string) => {
      pipe.write(model)
      await lines.next()
    }
    await ask('a')
    await ask('b')
    const heard: [number, unknown][] = []
    const stop = rooms.door(TOKEN, id, 0, (n, line) => heard.push([n, line]))
    await expect.poll(() => heard.length).toBe(2)
    await ask('c')
    await expect.poll(() => heard.length).toBe(3)
    stop()
    const models = [{ model: 'a' }, { model: 'b' }, { model: 'c' }]
    expect(heard.map(([, line]) => line)).toEqual(models)
    const later: unknown[] = []
    const stopLater = rooms.door(TOKEN, id, heard[0]![0], (_n, line) => later.push(line))
    await expect.poll(() => later).toEqual(models.slice(1))
    stopLater()
  })
  it('is heard again from the last line there was, when its socket breaks', async () => {
    const { rooms, asked } = await sockets((socket, _request, count) => {
      socket.send('no line')
      if (count === 1)
        for (const n of [5, 8]) socket.send(JSON.stringify({ n, line: { n } }))
      socket.send('{"n":"x"}', () => count === 1 && socket.terminate())
    })
    const heard: number[] = []
    const clock = timers()
    const stop = rooms.door(TOKEN, 'x', 2, (n) => heard.push(n))
    await clock.passes(1_000)
    await expect.poll(() => asked.length).toBe(2)
    stop()
    expect(heard).toEqual([5, 8])
    expect(asked.map(({ url }) => url!.split('?')[1])).toEqual(['after=2', 'after=8'])
  })
  it('is tried after 1, 2 and 5 seconds, and then every 10', async () => {
    const clock = timers()
    // Nobody there: each try is refused at once.
    const stop = platformRooms('http://127.0.0.1:1').door(TOKEN, 'x', 0, () => undefined)
    for (const wait of [1_000, 2_000, 5_000, 10_000, 10_000]) await clock.passes(wait)
    stop()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('is tried after 1 second again once it told a line, or was open for 10; not for opening alone', async () => {
    let last: WebSocket | undefined
    const { rooms, asked } = await sockets((socket, _request, count) => {
      last = socket
      if (count === 4) socket.send('{"n":1,"line":{}}')
      // The sixth stays open until the test closes it.
      if (count !== 6) breaks(socket)
    })
    const clock = timers()
    const stop = rooms.door(TOKEN, 'x', 0, () => undefined)
    // Opened and closed three times; a line, and 1 again.
    for (const wait of [1_000, 2_000, 5_000, 1_000, 2_000]) await clock.passes(wait)
    await expect.poll(() => asked.length).toBe(6)
    // Our end has to have opened too, before its time is counted.
    await soon(50)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(10_000)
    last!.terminate()
    await clock.passes(1_000)
    stop()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('goes on when our own hearing of a line fails, and says so without a word of it', async () => {
    const { rooms, asked } = await sockets((socket, _request, count) => {
      if (count > 1) return
      for (const n of [1, 2])
        socket.send(JSON.stringify({ n, line: { said: 'a stranger’s' } }))
      breaks(socket)
    })
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const clock = timers()
    const heard: number[] = []
    const stop = rooms.door(TOKEN, 'x', 0, (n, line) => {
      heard.push(n)
      throw new Error(`of ours, about ${JSON.stringify(line)}`)
    })
    await clock.passes(1_000)
    await expect.poll(() => asked.length).toBe(2)
    stop()
    expect(heard).toEqual([1, 2])
    expect(asked[1]!.url).toContain('?after=2')
    const said = 'A line of a room’s door was not taken in, by a fault of ours.'
    expect(logged.mock.calls).toEqual([[said], [said]])
  })
  it('says nothing more once it is stopped, whether it is open, opening or waiting', async () => {
    // All at once, so that the others have come when it is stopped at the first.
    const { rooms, asked } = await sockets((socket) => {
      for (const n of [1, 2, 3]) socket.send(JSON.stringify({ n, line: {} }))
    })
    const heard: number[] = []
    timers()
    const stop = rooms.door(TOKEN, 'x', 0, (n) => {
      heard.push(n)
      stop()
    })
    await expect.poll(() => heard).toEqual([1])
    rooms.door(TOKEN, 'x', 0, (n) => heard.push(n))()
    await soon(50)
    expect(heard).toEqual([1])
    expect(vi.getTimerCount()).toBe(0)
    // Waiting for its next try.
    const nobody = platformRooms('http://127.0.0.1:1')
    const stopWaiting = nobody.door(TOKEN, 'x', 0, (n) => heard.push(n))
    await expect.poll(() => vi.getTimerCount()).toBe(1)
    stopWaiting()
    expect(vi.getTimerCount()).toBe(0)
    // The one that was stopped as it opened may have come as far as this, and no further.
    expect(asked.length).toBeLessThanOrEqual(2)
  })

  /** Our own waits by hand; the network keeps its own time. */
  function timers() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    return {
      /** One wait has been begun, and it is just so long. */
      async passes(ms: number) {
        await expect.poll(() => vi.getTimerCount()).toBe(1)
        vi.advanceTimersByTime(ms - 1)
        expect(vi.getTimerCount()).toBe(1)
        vi.advanceTimersByTime(1)
        expect(vi.getTimerCount()).toBe(0)
      },
    }
  }
})

describe('the model’s key', () => {
  it('is in no error, and in nothing that is logged', async () => {
    const logged: unknown[] = []
    for (const how of ['log', 'info', 'warn', 'error', 'debug'] as const)
      vi.spyOn(console, how).mockImplementation((...all) => void logged.push(all))
    for (const out of [process.stdout, process.stderr])
      vi.spyOn(out, 'write').mockImplementation((text) => logged.push(text) > 0)

    const errors: unknown[] = []
    const { rooms, id } = await open()
    const wrongs = [
      ...[{ image: KEY }, { sessionId: KEY }, { agentModel: KEY }],
      { level: KEY as 'low' },
    ]
    for (const wrong of wrongs)
      errors.push(await failure(rooms.open(TOKEN, PROJECT, { ...ASK, ...wrong })))
    errors.push(await failure(rooms.open(TOKEN, 'no-project', ASK)))
    const off = await mock({ rooms: 'off' })
    errors.push(await failure(off.open(TOKEN, PROJECT, ASK)))
    const nobody = platformRooms('http://127.0.0.1:1')
    errors.push(await failure(nobody.open(TOKEN, PROJECT, ASK)))
    // The platform's own words, were they ever to repeat what it was sent.
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json(
        { error: { code: 'INTERNAL', message: KEY, hint: KEY } },
        { status: 500 },
      ),
    )
    errors.push(await failure(rooms.open(TOKEN, PROJECT, ASK)))
    vi.mocked(globalThis.fetch).mockRestore()
    const pipe = rooms.run(TOKEN, id, ['echo', KEY])
    pipe.write(KEY)
    pipe.end()
    expect(await every(pipe.lines)).toEqual([KEY])

    expect(errors).toHaveLength(8)
    for (const error of errors) {
      expect(error).toBeInstanceOf(PlatformRefusal)
      const all = inspect(error, { depth: null, showHidden: true })
      expect(all + (error as Error).stack + JSON.stringify(error)).not.toContain(KEY)
    }
    expect(inspect(logged, { depth: null, maxStringLength: null })).not.toContain(KEY)
  })
})
