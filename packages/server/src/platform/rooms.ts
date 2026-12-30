import { idempotencyKey, unwrap, type Schemas } from '@manifest/contract'
import { WebSocket } from 'ws'
import { called, PLATFORM_TIMEOUT_MS, PlatformRefusal, tokenClient } from './refusal.js'

/**
 * AN AGENT'S ROOM ON THE PLATFORM (contract 1.11.0), with the conversation's token: a closed place where our agent runs
 * its programs, whose one way out is its door. Which room is whose, and with which session, is the caller's to know.
 *
 * THE MODEL'S KEY goes to `open` and nowhere else. A refusal is its code alone, as ever (refusal.ts), and WHAT COMES OUT
 * OF A ROOM IS A STRANGER'S: nothing here logs a word of it, its standard error included.
 */
export type Level = NonNullable<Schemas['OpenAgentRoomRequest']['level']>

/**
 * The two ends of a program: `Pipe` of builders/pi/rpc.ts, said again, for nothing outside `builders/` imports a builder's
 * own folder. A test holds the two together.
 */
export interface Pipe {
  /** One line, without its line feed. */
  write(line: string): void
  /** Its standard output. Read once. While nobody reads, the program is made to wait. */
  lines: AsyncIterable<string>
  /** Its exit code; null when it was cut off, or never ran. Never rejects. */
  readonly closed: Promise<number | null>
  /**
   * Closes its standard input, and 2 seconds later its socket, which ends it. The 2 seconds run from this call, also while
   * the socket is still opening: so it is not for a program whose output or exit code you still need.
   */
  end(): void
}

export interface PlatformRooms {
  /** The same `work` is the same room. After `waiting`, ask again every few seconds: a place is lost after 30. */
  open(
    token: string,
    projectId: string,
    ask: {
      work: string
      image: string
      sessionId: string
      key: string
      agentModel: string
      level: Level | null
    },
  ): Promise<
    { state: 'new' | 'as-it-was'; roomId: string } | { state: 'waiting'; place: number }
  >
  /**
   * The id of the room with that `work`, running or stopped; null when there is none. The platform lists everybody's
   * rooms of the project, so `work` must be a name that nobody else's has, as a run's id is.
   */
  find(token: string, projectId: string, work: string): Promise<string | null>
  runs(token: string, roomId: string): Promise<boolean>
  set(
    token: string,
    roomId: string,
    to: { level?: Level | null; inDoubt?: boolean },
  ): Promise<void>
  /**
   * Written over what is there, in as many requests as it takes. One that fails leaves those before it written. A file
   * that no request can hold is an error of ours, and then nothing is sent.
   */
  put(
    token: string,
    roomId: string,
    where: 'workspace' | 'job' | 'home',
    files: { path: string; bytes: Buffer }[],
  ): Promise<void>
  /**
   * One program, and its two ends at once: what is written before its socket is open is kept for it. Whatever goes wrong,
   * a refusal too, is an end of its `lines`, and `closed` is null.
   */
  run(token: string, roomId: string, command: string[]): Pipe
  /**
   * Each call at the room's door after the one numbered `after`, until the function it answers is called: a socket that
   * breaks, or is refused, is tried again from the last line it had. With none yet that is from `after` again: so for
   * one who asks only for what comes from now on, by a number that no line has, what was said until then is lost. A line
   * at which `on` throws counts as heard.
   */
  door(
    token: string,
    roomId: string,
    after: number,
    on: (n: number, line: unknown) => void,
  ): () => void
  rest(token: string, roomId: string): Promise<void>
  remove(token: string, roomId: string): Promise<void>
}

/** Containers are started or stopped, or up to 16 MB of files unpacked, which the platform itself gives a minute. */
export const ROOM_TIMEOUT_MS = 120_000

/** Of one request's body, base64 and JSON counted; and of its files. The platform's own limits. */
const MOST_BODY = 16 * 1024 * 1024
const MOST_FILES = 2_000
/** A line may be 16 MB, and JSON may write one character of it in six. */
const MOST_MESSAGE = 100 * 1024 * 1024
/** What we hold of a program's lines before it is made to wait. */
const MOST_HELD = 256 * 1024
const GOES_BY_ITSELF_MS = 2_000
/** Between two tries at the door; the last again and again. */
const AGAIN_MS = [1_000, 2_000, 5_000, 10_000]
/** A socket that was open for so long was a good one, though no line came: the first wait is short again. */
const GOOD_MS = 10_000

export function platformRooms(origin: string): PlatformRooms {
  const client = (token: string, within?: number) => tokenClient(origin, token, within)
  const header = () => ({ 'Idempotency-Key': idempotencyKey() })
  const connect = (token: string, path: string) =>
    new WebSocket(`${new URL(origin).origin.replace(/^http/, 'ws')}${path}`, {
      // Never in the address, which others may log.
      headers: { authorization: `Bearer ${token}` },
      handshakeTimeout: PLATFORM_TIMEOUT_MS,
      maxPayload: MOST_MESSAGE,
      perMessageDeflate: false,
    })
  const at = (roomId: string) => `/v1/agent-rooms/${encodeURIComponent(roomId)}`

  return {
    open: (token, projectId, { work, image, sessionId, key, agentModel, level }) =>
      called(async () => {
        const { state, place, room } = unwrap(
          await client(token, ROOM_TIMEOUT_MS).POST(
            '/v1/projects/{projectId}/agent-rooms',
            {
              // A new key each time: the same one is answered the same place in the line for ever.
              params: { path: { projectId }, header: header() },
              body: { work, image, sessionId, key, agentModel, level },
            },
          ),
          'openAgentRoom',
        )
        if (state === 'waiting') return { state, place: place ?? 1 }
        // Against the contract, and no wait: asking again would never end.
        if (room === null) throw new PlatformRefusal('ROOM_MISSING', null)
        return { state, roomId: room.id }
      }),
    find: (token, projectId, work) =>
      called(async () => {
        const { rooms } = unwrap(
          await client(token).GET('/v1/projects/{projectId}/agent-rooms', {
            params: { path: { projectId } },
          }),
          'listAgentRooms',
        )
        return rooms.find((room) => room.work === work)?.id ?? null
      }),
    runs: (token, roomId) =>
      called(async () => {
        const room = unwrap(
          await client(token).GET('/v1/agent-rooms/{roomId}', {
            params: { path: { roomId } },
          }),
          'getAgentRoom',
        )
        return room.state === 'running'
      }),
    set: (token, roomId, to) =>
      called(async () => {
        unwrap(
          await client(token).PATCH('/v1/agent-rooms/{roomId}', {
            params: { path: { roomId }, header: header() },
            body: to,
          }),
          'setAgentRoom',
        )
      }),
    async put(token, roomId, where, files) {
      // All of them are looked at before the first is sent.
      for (const some of requestsOf(where, files))
        await called(async () => {
          unwrap(
            await client(token, ROOM_TIMEOUT_MS).PUT('/v1/agent-rooms/{roomId}/files', {
              params: { path: { roomId }, header: header() },
              body: {
                where,
                files: some.map(({ path, bytes }) => ({
                  path,
                  base64: bytes.toString('base64'),
                })),
              },
            }),
            'putRoomFiles',
          )
        })
    },
    run: (token, roomId, command) => talk(connect(token, `${at(roomId)}/run`), command),
    door: (token, roomId, after, on) =>
      listen((last) => connect(token, `${at(roomId)}/door?after=${last}`), after, on),
    rest: (token, roomId) =>
      called(async () => {
        unwrap(
          await client(token, ROOM_TIMEOUT_MS).POST('/v1/agent-rooms/{roomId}/rest', {
            params: { path: { roomId }, header: header() },
            body: {},
          }),
          'restAgentRoom',
        )
      }),
    remove: (token, roomId) =>
      called(async () => {
        unwrap(
          await client(token, ROOM_TIMEOUT_MS).DELETE('/v1/agent-rooms/{roomId}', {
            params: { path: { roomId }, header: header() },
          }),
          'removeAgentRoom',
        )
      }),
  }
}

/** The files in their order, cut into what one request may hold each. No file is cut. */
function requestsOf<File extends { path: string; bytes: Buffer }>(
  where: string,
  files: File[],
): File[][] {
  const around = Buffer.byteLength(JSON.stringify({ where, files: [] }))
  const requests: File[][] = []
  let size = Infinity
  for (const file of files) {
    const named = Buffer.byteLength(JSON.stringify({ path: file.path, base64: '' }))
    const own = named + Math.ceil(file.bytes.length / 3) * 4
    if (around + own > MOST_BODY)
      throw new Error('a file is too large to be put in a room')
    // And a comma before each but the first.
    if (size + 1 + own > MOST_BODY || requests.at(-1)?.length === MOST_FILES) {
      requests.push([])
      size = around - 1
    }
    requests.at(-1)!.push(file)
    size += 1 + own
  }
  return requests
}

/** A message as fields. What is none has none: it ends nothing, and throws nothing. */
function fieldsIn(data: unknown): Record<string, unknown> {
  try {
    const said: unknown = JSON.parse(String(data))
    return typeof said === 'object' && said !== null ? { ...said } : {}
  } catch {
    return {}
  }
}

/** `runInRoom`'s talk, as the two ends of a program. */
function talk(socket: WebSocket, command: string[]): Pipe {
  /** What was written before the socket was open. */
  const early: string[] = []
  /** What nobody has read yet, by message, with the size each came in. */
  const unread: { lines: string[]; size: number }[] = []
  let held = 0
  let over = false
  let ending: NodeJS.Timeout | undefined
  /** Its reader has gone: its lines are for nobody, and must not hold up the word of its end. */
  let unheard = false
  let wake = () => {}
  let settle: (code: number | null) => void = () => {}
  const closed = new Promise<number | null>((done) => (settle = done))

  function finish(code: number | null) {
    if (over) return
    over = true
    clearTimeout(ending)
    settle(code)
    wake()
    // The last word was said, or none will come: nothing is left to wait for.
    socket.terminate()
  }
  function send(what: Schemas['RoomTalkIn']) {
    const text = JSON.stringify(what)
    if (socket.readyState === WebSocket.CONNECTING) early.push(text)
    // Told to a callback, a socket that is closing throws nothing: `close` says it.
    else socket.send(text, () => {})
  }

  socket.on('open', () => {
    for (const text of early.splice(0)) socket.send(text, () => {})
  })
  socket.on('message', (data) => {
    if (over) return
    const said = fieldsIn(data)
    if ('failed' in said) return finish(null)
    if ('exit' in said)
      return finish(typeof said['exit'] === 'number' ? said['exit'] : null)
    if (!Array.isArray(said['lines']) || unheard) return
    const lines = said['lines'].filter((line) => typeof line === 'string')
    const size = (data as Buffer).length
    unread.push({ lines, size })
    held += size
    // The platform then stops sending, and the program is made to wait.
    if (held > MOST_HELD) socket.pause()
    wake()
  })
  // `close` follows it, and is what counts. Without this it would end our process.
  socket.on('error', () => {})
  socket.on('close', () => finish(null))
  send({ command })

  async function* read() {
    for (;;) {
      const next = unread.shift()
      if (next !== undefined) {
        yield* next.lines
        held -= next.size
        if (held <= MOST_HELD) socket.resume()
      } else if (over) return
      else await new Promise<void>((resolve) => (wake = resolve))
    }
  }
  const lines = read()
  const leave = lines.return.bind(lines)
  // Not a `finally` in `read`, which is never reached by a reader who leaves before the first line.
  lines.return = (value) => {
    unheard = true
    unread.length = 0
    socket.resume()
    return leave(value)
  }
  return {
    lines,
    closed,
    write(line) {
      if (!over && ending === undefined) send({ line })
    },
    end() {
      if (over || ending !== undefined) return
      send({ end: true })
      ending = setTimeout(() => finish(null), GOES_BY_ITSELF_MS)
    },
  }
}

/** `watchRoomDoor`'s lines, over as many sockets as it takes. */
function listen(
  connect: (after: number) => WebSocket,
  after: number,
  on: (n: number, line: unknown) => void,
): () => void {
  let last = after
  let tries = 0
  let over = false
  let timer: NodeJS.Timeout | undefined
  let socket: WebSocket
  function begin() {
    let opened = Infinity
    socket = connect(last)
    // Not good by opening alone: one that is let in and closed at once would be asked for every second for ever.
    socket.on('open', () => (opened = performance.now()))
    socket.on('message', (data) => {
      const { n, line } = fieldsIn(data)
      if (over || typeof n !== 'number') return
      last = n
      tries = 0
      try {
        on(n, line)
      } catch {
        // Thrown from here, it would end our whole server. What it says may quote the line, so it is not told.
        console.error('A line of a room’s door was not taken in, by a fault of ours.')
      }
    })
    socket.on('error', () => {})
    socket.on('close', () => {
      if (over) return
      if (performance.now() - opened >= GOOD_MS) tries = 0
      timer = setTimeout(begin, AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)])
      tries += 1
    })
  }
  begin()
  return () => {
    over = true
    clearTimeout(timer)
    socket.terminate()
  }
}
