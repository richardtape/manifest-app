import { fixtures, type MockOptions, type RoomIo } from '@manifest/mock'
import { until, type Options } from '../../build/testing/harness.js'
import type { PlatformRooms } from '../../platform/rooms.js'
import { piRound } from './pi-round.testing.js'
import type { Pretended, Step } from './pretend-place.testing.js'
import { doorLine, mockRooms, stepOf } from './pretend-room.testing.js'
import { roomPlace } from './room-place.js'
import type { Pipe } from './rpc.js'
import type { Timing } from './work.js'

/** What the mock takes, whoever asks: a round's own token and session are its harness's. */
const TOKEN = fixtures.MINTED_TOKEN.secret
const SESSION = { sessionId: fixtures.AGENT_SESSION_ID, key: fixtures.MOCK_MODEL_KEY }
const FOLDERS = {
  workspace: '/workspace/',
  job: '/job/',
  home: '/home/agent/',
} as const

/**
 * EVERY RUN'S ROOM ON THE PLATFORM'S OWN MOCK, with the pretend pi at work in it: the rooms, their files and their talk are
 * the mock's, and what runs in one runs in the pretend place's folder of that run. `did`: what the platform was asked, in
 * order.
 */
function roomsOver(its: Pretended, mock: MockOptions) {
  const did: string[] = []
  const opens: Parameters<PlatformRooms['open']>[2][] = []
  const sets: Parameters<PlatformRooms['set']>[2][] = []
  /** Each room's run, by the room's id. */
  const runs = new Map<string, string>()
  const has: { run: string; io: RoomIo | null } = { run: '', io: null }
  const inside = new Map<string, Pipe>()
  /** What ended.mjs finds when it is to end one program: false, and it cannot see it go. */
  const ends = { sure: true }
  /** Those whose answers come to the door already: each run has one door, however many rooms it has had. */
  const heard = new Set<string>()
  let put = new Map<string, Buffer>()

  const end = (mark: string) =>
    Promise.all(
      [...inside].map(([its, pipe]) => {
        if (!its.startsWith(mark)) return
        pipe.end()
        return pipe.closed
      }),
    )
  /** What was put in the room since the last program, in the folder where its programs run. */
  async function filesOf(io: RoomIo) {
    const fresh: { path: string; bytes: Buffer }[] = []
    for (const [where, folder] of Object.entries(FOLDERS))
      for (const [path, bytes] of io.files[where as keyof typeof FOLDERS])
        if (put.get(folder + path) !== bytes) {
          put.set(folder + path, bytes)
          fresh.push({ path: folder + path, bytes })
        }
    await its.place.put(has.run, fresh)
  }
  async function program(command: string[], io: RoomIo) {
    has.io = io
    await filesOf(io)
    const step = stepOf(command)
    if (step === 'before') await end('')
    if (step !== null) return io.exit(0)
    if (command[1]!.endsWith('/ended.mjs')) {
      if (!ends.sure) return io.exit(1)
      await end(command[2]!)
      return io.exit(0)
    }
    const mark = command[1]!.split('=')[1]!
    if (command[2] === 'sh') await end('pi.')
    const its_ = command.slice(command.findIndex((one) => one.endsWith('/in-room')) + 1)
    const pipe = its.place.run(has.run, its_)
    inside.set(mark, pipe)
    void (async () => {
      for await (const line of io.heard) pipe.write(line)
      pipe.end()
    })()
    for await (const line of pipe.lines) io.say(line)
    const code = await pipe.closed
    inside.delete(mark)
    io.exit(code ?? 137)
  }

  const made = mockRooms(program, mock)
  const rooms: PlatformRooms = {
    async open(_token, _project, ask) {
      did.push('open')
      opens.push(ask)
      const is = await (
        await made
      ).open(TOKEN, fixtures.PROJECT_ID, { ...ask, ...SESSION })
      if (is.state === 'waiting') return is
      has.run = ask.work
      if (is.state === 'new') {
        put = new Map()
        await its.place.down(ask.work)
      }
      if (!heard.has(ask.work)) {
        heard.add(ask.work)
        its.place.heard(ask.work, ({ model, costUsd, fallback, ...heard }) => {
          const cost = costUsd === null ? undefined : String(costUsd)
          has.io?.ask(doorLine({ model, heard, cost, fallbacks: fallback ? '1' : '0' }))
        })
      }
      runs.set(is.roomId, ask.work)
      await its.place.up(ask.work, {
        key: ask.key,
        baseUrl: '',
        model: 'default-chat-large',
        stopped: () => false,
      })
      return is
    },
    find: async (_token, _project, work) =>
      (await made).find(TOKEN, fixtures.PROJECT_ID, work),
    runs: async (_token, id) => (await made).runs(TOKEN, id),
    async set(_token, id, to) {
      did.push(`set ${JSON.stringify(to)}`)
      sets.push(to)
      await (await made).set(TOKEN, id, to)
    },
    put: async (_token, id, where, files) => (await made).put(TOKEN, id, where, files),
    // Only ever for a room that was opened: so the mock is there.
    run: (_token, id, command) => now().run(TOKEN, id, command),
    door: (_token, id, after, on) => now().door(TOKEN, id, after, on),
    async rest(_token, id) {
      did.push('rest')
      await (await made).rest(TOKEN, id)
      await its.place.rest(runs.get(id)!)
    },
    async remove(_token, id) {
      did.push('remove')
      await (await made).remove(TOKEN, id)
      await its.place.down(runs.get(id)!)
    },
  }
  let client: PlatformRooms | null = null
  void made.then((one) => (client = one))
  const now = () => client!
  /** By the platform itself, in the middle: nobody of ours asked for it. */
  const byItself = (what: 'rest' | 'remove') => async () => {
    const [id, run] = [...runs].at(-1)!
    await (await made)[what](TOKEN, id)
    await its.place.rest(run)
  }
  return {
    ...{ rooms, did, opens, sets, ends },
    stops: byItself('rest'),
    goes: byItself('remove'),
    isThere: async (run: string) =>
      (await (await made).find(TOKEN, fixtures.PROJECT_ID, run)) !== null,
  }
}
export type PretendRooms = ReturnType<typeof roomsOver>

/** A round of pi's in a room. `over`: something of a test's in place of what the platform answers. */
export async function roomRound(
  turns: Step[][],
  options: Partial<Options> = {},
  {
    mock = {},
    over = () => ({}),
    ...timing
  }: Partial<Timing> & {
    mock?: MockOptions
    over?: (real: PlatformRooms) => Partial<PlatformRooms>
  } = {},
) {
  const has: { rooms?: PretendRooms } = {}
  const log: string[] = []
  // One for the server, as ours has it: each run's turns are kept by it (build/desk-rooms.ts).
  const platform = {} as PlatformRooms
  const round = await piRound(
    turns,
    { rooms: platform, ...options },
    {
      ...timing,
      placeFor(its) {
        has.rooms = roomsOver(its, mock)
        Object.assign(platform, has.rooms.rooms, over(has.rooms.rooms))
        return roomPlace({
          log: (line) => void log.push(line),
          timing: { lookMs: 10, stepMs: 5_000, byItselfMs: 300, letGoMs: 300 },
        })
      },
    },
  )
  const kept = () => round.h.store.latestRun(round.id)?.place ?? null
  /** Its room has been taken away, or is left to the platform. */
  const forgotten = () =>
    until(
      () => kept() === null,
      () => has.rooms!.did,
      30_000,
    )
  return { ...round, room: has.rooms!, platform, log, kept, forgotten }
}
