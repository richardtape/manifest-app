import type { AddressInfo } from 'node:net'
import {
  createMockServer,
  fixtures,
  type MockOptions,
  type RoomIo,
  type RoomProgram,
} from '@manifest/mock'
import { vi } from 'vitest'
import { deskRooms } from '../../build/desk-rooms.js'
import type { Live } from '../../build/round/live.js'
import { cleanups } from '../../build/testing/fixtures.js'
import { platformRooms, type PlatformRooms } from '../../platform/rooms.js'
import type { Rooms } from '../rooms.js'
import { roomPlace, type RoomTiming } from './room-place.js'

/** What a step of our `up` does in there, by a word of its command, unless a test says otherwise: it works. */
type Step = 'mark' | 'before' | 'fresh'
export const stepOf = (command: string[]): Step | null => {
  const all = command.join(' ')
  if (all.includes('/tmp/.fresh')) return 'mark'
  if (all.endsWith('ended.mjs --all')) return 'before'
  return all.endsWith('fresh.mjs') ? 'fresh' : null
}

/** What each step prints: never ours to repeat. */
export const A_STRANGERS = 'a word of a stranger’s'

/** One program of ours that was started in there with a mark. */
export interface Inside {
  mark: string
  command: string[]
  written: string[]
  /** Its input was closed. */
  shut: boolean
  gone: boolean
  say(line: string): void
  /** It ends by itself. */
  go(code: number): void
}

/** The mock's validator says, of every schema with bytes in it, that it knows no such format. */
function hushed() {
  if (vi.isMockFunction(console.warn)) return
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  cleanups.push(() => warned.mockRestore())
}

/** The platform's own mock, until the test ends, by the client that our server has. */
export async function mockRooms(
  roomProgram: RoomProgram,
  mock: MockOptions = {},
): Promise<PlatformRooms> {
  hushed()
  const server = createMockServer({ level: 'high', roomProgram, ...mock })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return platformRooms(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
}

/**
 * ONE RUN'S ROOM ON THE PLATFORM'S OWN MOCK, by the client and the binding that our server has: `rooms` is what a desk
 * lends, and `over` puts something of a test's in its place. What runs in it is here: programs that stay until they
 * are ended, by their marks, as the kit's ended.mjs does it. No program of the kit runs: `room.docker.test.ts` has them.
 */
export async function pretendRoom({
  over = () => ({}),
  platformOver = () => ({}),
  timing = {},
  mock = {},
}: {
  over?: (real: Rooms) => Partial<Rooms>
  /** The same for what our server asks the platform, after each run's calls have had their turns. */
  platformOver?: (real: PlatformRooms) => Partial<PlatformRooms>
  timing?: Partial<RoomTiming>
  mock?: MockOptions
} = {}) {
  /** Every command that was started in there, in order, with our calls between them. */
  const did: string[] = []
  const programs: Inside[] = []
  const files: { now: RoomIo['files'] | null } = { now: null }
  const doors: RoomIo['ask'][] = []
  /** How each step ends: its code, or null for one that never comes back. */
  const steps: Partial<Record<Step, () => number | null>> = {}
  /** Whether ended.mjs finds what it is to end, what it answers, and how long it takes to. */
  const inside = { ends: true, code: 0, ms: 0 }

  const end = (which: (mark: string) => boolean) => {
    for (const one of programs)
      if (!one.gone && inside.ends && which(one.mark)) one.go(137)
  }
  async function program(command: string[], io: RoomIo) {
    did.push(command.join(' '))
    files.now = io.files
    doors.push(io.ask)
    const never = () => new Promise<void>(() => undefined)
    const step = stepOf(command)
    if (step !== null) {
      const code = steps[step]?.() ?? (steps[step] === undefined ? 0 : null)
      if (code === null) return never()
      if (step === 'before') end(() => true)
      io.say(A_STRANGERS)
      return io.exit(code)
    }
    if (command[1]?.endsWith('/ended.mjs')) {
      if (inside.ms > 0) await new Promise((done) => setTimeout(done, inside.ms))
      end((mark) => mark.startsWith(command[2]!))
      return io.exit(inside.code)
    }
    const mark = /^MFA_PI_PROGRAM=(.+)$/.exec(command[1] ?? '')?.[1]
    if (command[0] !== 'env' || mark === undefined) return io.exit(127)
    // As the shell in its command does before it becomes pi.
    if (command[2] === 'sh') end((other) => other.startsWith('pi.'))
    const one: Inside = {
      mark,
      command,
      written: [],
      shut: false,
      // A room that stops takes it along.
      get gone() {
        return ended || io.over()
      },
      say: io.say,
      go(code) {
        ended = true
        io.exit(code)
      },
    }
    let ended = false
    programs.push(one)
    for await (const line of io.heard) one.written.push(line)
    one.shut = true
    return never()
  }

  const client = await mockRooms(program, mock)
  const live = () => ({
    token: fixtures.MINTED_TOKEN.secret,
    projectId: fixtures.PROJECT_ID,
    run: { id: 'r1' },
    stopped: false,
    session: { id: fixtures.AGENT_SESSION_ID, key: fixtures.MOCK_MODEL_KEY },
  })
  /** What the platform is asked of the room as a whole, in the order that it is. */
  const platformDid: string[] = []
  const its = { ...client, ...platformOver(client) }
  const platformNoted = (name: 'open' | 'rest' | 'remove') =>
    ((...all: unknown[]) => {
      platformDid.push(name)
      return (its[name] as (...all: unknown[]) => unknown)(...all)
    }) as never
  // One for the server: each run's turns are kept by it (build/desk-rooms.ts).
  const platform: PlatformRooms = {
    ...its,
    open: platformNoted('open'),
    rest: platformNoted('rest'),
    remove: platformNoted('remove'),
  }
  const first = live()
  const real = deskRooms(platform, first as unknown as Live, {
    shut: null,
    opening: null,
  })
  /** How many listen at its door. */
  let listening = 0
  const door: Rooms['door'] = (after, on) => {
    const stop = real.door(after, on)
    let over = false
    listening += 1
    did.push(`door after ${after}`)
    return () => {
      if (!over) listening -= 1
      over = true
      stop()
    }
  }
  const does: Rooms = { ...real, door, ...over({ ...real, door }) }
  const calls: unknown[][] = []
  const noted = (name: 'open' | 'put' | 'set' | 'rest' | 'remove') =>
    ((...all: unknown[]) => {
      calls.push([name, ...all])
      did.push(name)
      return (does[name] as (...all: unknown[]) => unknown)(...all)
    }) as never
  const rooms: Rooms = {
    ...does,
    open: noted('open'),
    put: noted('put'),
    set: noted('set'),
    rest: noted('rest'),
    remove: noted('remove'),
  }
  const log = vi.fn<(line: string) => void>()
  const placeOver = roomPlace({
    log,
    // No test waits as long as our server does.
    timing: { lookMs: 10, stepMs: 2_000, byItselfMs: 100, letGoMs: 200, ...timing },
  })
  const place = placeOver(rooms)
  /** By the platform itself, in the middle: nobody of ours asked for it. */
  const stops = async () => {
    const id = await listed()
    if (id !== null) await client.rest(first.token, id)
  }
  const listed = () => client.find(first.token, first.projectId, 'r1')
  return {
    ...{ place, log, rooms, calls, did, programs, steps, inside, stops },
    ...{ live: first, platformDid },
    /** The next leg of the same run: a desk of its own, and so a place of its own. */
    nextLeg: () =>
      placeOver(
        deskRooms(platform, live() as unknown as Live, { shut: null, opening: null }),
      ),
    /** Whether the room runs, by the platform's own word. */
    async runs() {
      const id = await listed()
      return id !== null && client.runs(first.token, id)
    },
    isThere: async () => (await listed()) !== null,
    listening: () => listening,
    /** A line of its door. */
    says: (line: Record<string, unknown>) => doors.at(-1)!(line),
    /** A file as the room has it, by its whole path there. */
    read(path: string) {
      const [, folder, within] = /^\/(workspace|job|home\/agent)\/(.+)$/.exec(path)!
      const where = folder === 'home/agent' ? 'home' : (folder as 'workspace' | 'job')
      return files.now?.[where].get(within!)?.toString('utf8')
    },
  }
}

/** A line as a real door prints it of one answer (manifest's packages/door/src/passing.mjs). */
export const doorLine = (over: Record<string, unknown> = {}) => ({
  t: '2026-12-30T20:00:00.000Z',
  port: 'agent',
  method: 'POST',
  path: '/v1/chat/completions',
  model: 'default-chat-large',
  status: 200,
  cost: '0.0125',
  fallbacks: '0',
  heard: { firstWordMs: 900, longestQuietMs: 20, status: 200 },
  tokens: { in: 10, out: 5, cached: 0 },
  ms: 1200,
  ...over,
})
