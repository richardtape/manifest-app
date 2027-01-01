import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { unwrap } from '@manifest/contract'
import { deskRooms, roomsWithNoDesk } from '../../build/desk-rooms.js'
import type { Live } from '../../build/round/live.js'
import { cleanups } from '../../build/testing/fixtures.js'
import {
  agreed,
  harness,
  until,
  viewOf,
  type Options,
} from '../../build/testing/harness.js'
import { platformAgentSessions } from '../../platform/agent-sessions.js'
import { tokenClient } from '../../platform/refusal.js'
import { platformRooms, type PlatformRooms } from '../../platform/rooms.js'
import { platformSource, type Source } from '../../platform/source.js'
import type { Store } from '../../store/db.js'
import { pi } from './index.js'
import { roomPlace } from './room-place.js'

/**
 * A REAL SERVER OF THE PLATFORM'S, FOR TESTS IN REAL ROOMS: manifest's scripts/rooms-test-server.sh, which says where it is
 * in a JSON file, named by MANIFEST_APP_TEST_ROOMS. Rooms, their doors, sessions and the app's source are the platform's own;
 * the gateway that knows the keys is pretend, and so is the model (a container the server was given). Nothing is spent.
 *
 * NO TOKEN, NO KEY AND NO WORD OF A ROOM'S IS PRINTED HERE: only names of ours, counts and times.
 */
export const LIVE = process.env['MANIFEST_APP_TEST_ROOMS'] ?? ''
/** One room at once, as the server was started with ROOMS_AT_ONCE=1: said by whoever runs this, since it does not say. */
export const ONE_AT_ONCE = process.env['MANIFEST_APP_TEST_ROOMS_AT_ONCE'] === '1'

/** `one`, `again` and `withoutRooms` are one person's three tokens; `two` is another person's. */
export type Who = 'one' | 'again' | 'two' | 'withoutRooms'
interface Served {
  url: string
  projectId: string
  tokens: Record<Who, string>
}
let read: Served | null = null
export const served = () => (read ??= JSON.parse(readFileSync(LIVE, 'utf8')) as Served)

const run = promisify(execFile)
export const docker = async (...args: string[]) =>
  (await run('docker', args, { maxBuffer: 16 * 1024 * 1024 })).stdout.trim()

export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** Whatever our client has no call for, asked as it asks. */
const asks = (who: Who = 'one') => tokenClient(served().url, served().tokens[who])
/** Every room of the project there is, whosever. Nobody else uses this server. */
export async function allRooms() {
  const { projectId } = served()
  return unwrap(
    await asks().GET('/v1/projects/{projectId}/agent-rooms', {
      params: { path: { projectId } },
    }),
    'listAgentRooms',
  ).rooms
}
export const roomFor = async (work: string) =>
  (await allRooms()).find((room) => room.work === work)
export const isInDoubt = async (roomId: string) =>
  unwrap(
    await asks().GET('/v1/agent-rooms/{roomId}', { params: { path: { roomId } } }),
    'getAgentRoom',
  ).inDoubt
/** Whatever Docker still has of a room, by its label. */
export async function leftInDocker(roomId: string) {
  const its = ['--filter', `label=manifest.room=${roomId}`]
  const all = await Promise.all([
    docker('ps', '-a', ...its, '--format', '{{.Names}}'),
    docker('volume', 'ls', '-q', ...its),
    docker('network', 'ls', ...its, '--format', '{{.Name}}'),
  ])
  return all.flatMap((some) => some.split('\n').filter(Boolean))
}

/** One call of the platform's rooms, in the order they were asked. `ms` null: it is not over. */
export interface Did {
  call: string
  /** Of a program, its command; of `set`, what was set. Never printed: a command may hold a stranger's words. */
  what: string
  at: number
  ms: number | null
}
/** The real client, and what was asked of it. `over`: something of a test's before or after a call. */
export function recorded(
  over: (real: PlatformRooms) => Partial<PlatformRooms> = () => ({}),
) {
  const did: Did[] = []
  const plain = platformRooms(served().url)
  const real = { ...plain, ...over(plain) }
  const begun = (call: string, what = '') => {
    const one: Did = { call, what, at: performance.now(), ms: null }
    did.push(one)
    return () => void (one.ms = performance.now() - one.at)
  }
  const timed = <T>(call: string, asked: Promise<T>, what?: string) =>
    asked.finally(begun(call, what))
  const rooms: PlatformRooms = {
    ...real,
    open: (...its) => timed('open', real.open(...its)),
    set: (token, id, to) => timed('set', real.set(token, id, to), JSON.stringify(to)),
    put: (...its) => timed('put', real.put(...its)),
    rest: (...its) => timed('rest', real.rest(...its)),
    remove: (...its) => timed('remove', real.remove(...its)),
    run(token, id, command) {
      const over = begun('run', command.join(' '))
      const pipe = real.run(token, id, command)
      void pipe.closed.then(over)
      return pipe
    },
  }
  const of = (call: string, words = '') =>
    did.filter((one) => one.call === call && one.what.includes(words))
  return { rooms, did, of }
}

/** A session as our own client starts it, ended with the test. */
export async function aSession(who: Who = 'one') {
  const { url, projectId, tokens } = served()
  const sessions = platformAgentSessions(url)
  const token = tokens[who]
  const its = await sessions.start(token, projectId, 'a test in a real room', {
    capUsd: 1,
    durationMinutes: 60,
  })
  cleanups.push(() => sessions.end(token, its.sessionId).catch(() => undefined))
  return { id: its.sessionId, key: its.key }
}

/** A name for a piece of work that no other test or session has. */
export const aWork = () => `live-${process.pid}-${randomUUID().slice(0, 8)}`

/** Taken away with the test, however it ends. */
function goesWithTheTest(platform: PlatformRooms, who: Who, work: string) {
  const { projectId, tokens } = served()
  cleanups.push(() =>
    roomsWithNoDesk(platform, { token: tokens[who], projectId, run: work }).remove(),
  )
}

/**
 * `Rooms` for one piece of work, by the round's own binding, with no round: its token and its session are given. For what
 * is tried of a place alone.
 */
export async function roomsOf(
  who: Who = 'one',
  {
    work = aWork(),
    session,
    clients = recorded(),
  }: {
    work?: string
    session?: { id: string; key: string }
    clients?: ReturnType<typeof recorded>
  } = {},
) {
  const { projectId, tokens } = served()
  const its = session ?? (await aSession(who))
  goesWithTheTest(clients.rooms, who, work)
  // All that the binding reads of a round.
  const live = {
    token: tokens[who],
    projectId,
    run: { id: work },
    session: its,
    stopped: false,
  }
  const lent = { shut: null, opening: null }
  return {
    ...clients,
    work,
    session: its,
    rooms: deskRooms(clients.rooms, live as unknown as Live, lent),
  }
}

/** pi's place in a real room, up. */
export async function placeUp(
  who: Who = 'one',
  level: 'low' | 'medium' | null = 'medium',
) {
  const its = await roomsOf(who)
  const log: string[] = []
  const place = roomPlace({ log: (line) => void log.push(line) })(its.rooms)
  const given = {
    key: '',
    baseUrl: '',
    model: 'default-chat-large',
    stopped: () => false,
    level,
  }
  const up = () => place.up(its.work, given)
  const state = await up()
  return { ...its, desk: its.rooms, place, log, up, state }
}

/** The app as the platform has it, by our own client. */
export async function theApp() {
  const { url, projectId, tokens } = served()
  const source = platformSource(url)
  const { commitSha, paths } = await source.tree(tokens.one, projectId)
  return {
    source,
    commitSha,
    paths: paths.map(({ path }) => path),
    async textOf(path: string) {
      const its = await source.file(tokens.one, projectId, path, commitSha)
      return 'content' in its ? its.content : null
    },
    async bytes(path: string) {
      const its = await source.file(tokens.one, projectId, path, commitSha, 'base64')
      return 'content' in its ? { bytes: Buffer.from(its.content, 'base64') } : its
    },
  }
}
/** What the pretend model has pi write, away again: else the next piece of work would change nothing. */
export async function withoutItsPages() {
  const { source, commitSha, paths } = await theApp()
  const there = PAGES.filter((path) => paths.includes(path))
  if (there.length === 0) return
  const { projectId, tokens } = served()
  await source.commit(tokens.one, projectId, {
    baseCommit: commitSha,
    message: 'As the tests begin',
    changes: there.map((path) => ({ op: 'delete', path })),
  })
}
export const [ONE, TWO] = ['public/one.html', 'public/two.html'] as const
const PAGES: string[] = [ONE, TWO]

/**
 * A WHOLE PIECE OF WORK: the round itself, with pi in a real room. REAL: the session, the room, pi, the app's files and the
 * commits. THE HARNESS'S: the build, the release, the draft, the platform's events, the people and the packages' guides.
 */
export function realRound(
  who: Who = 'one',
  {
    over,
    source = (real) => real,
    given = () => undefined,
    ...options
  }: Partial<Omit<Options, 'source'>> & {
    over?: Parameters<typeof recorded>[0]
    source?: (real: Source) => Source
    /** What its conversation has besides the plan, before the round begins: a mock-up that was chosen. */
    given?: (store: Store, conversationId: string) => void
  } = {},
) {
  const { url, projectId, tokens } = served()
  const clients = recorded(over)
  const { rooms, did, of } = clients
  const sessions = platformAgentSessions(url)
  const started: { token: string; id: string; key: string; capUsd: number }[] = []
  const log: string[] = []
  const h = harness({
    script: {},
    builder: pi(roomPlace({ log: (line) => void log.push(line) })),
    autoBuild: true,
    rooms,
    source: source(platformSource(url)),
    sessions: {
      ...sessions,
      async start(token, ...its) {
        const made = await sessions.start(token, ...its)
        const { sessionId: id, key, capUsd } = made
        started.push({ token, id, key, capUsd })
        return made
      },
    },
    ...options,
  })
  const { id } = agreed(h)
  const conversation = h.store.setState(id, 'agreed', { projectId })
  given(h.store, id)
  h.tokens.put(id, tokens[who])
  h.rounds.start(conversation, tokens[who])
  const work = h.store.latestRun(id)!.id
  const seen = () => ({
    view: viewOf(h, id),
    log,
    did: did.map(({ call, ms }) => `${call} ${ms === null ? '…' : Math.round(ms)}`),
  })
  const waits = (check: () => boolean, ms = 90_000) => until(check, seen, ms)
  const kept = () => h.store.latestRun(id)?.place ?? null
  const status = () => viewOf(h, id)?.status
  const needs = () => viewOf(h, id)?.needs?.kind
  const piStarts = () => of('run', '--mode rpc')
  /** pi's slow command runs: it is in the middle of its work. Answers its room's id. */
  async function midway() {
    await waits(() => piStarts().length > 0)
    const watcher = platformRooms(url)
    for (let n = 0; n < 120; n += 1) {
      const room = await roomFor(work)
      if (room !== undefined) {
        const slow = watcher.run(tokens[who], room.id, ['pgrep', '-f', 'sleep 1[5]'])
        if ((await toItsEnd(slow)).code === 0) return room.id
      }
      await pause(250)
    }
    throw new Error('pi never came to its slow command')
  }
  // The round first, then its room, its sessions, and last its store, which the harness closes.
  cleanups.push(async () => {
    for (const { token, id } of started)
      await sessions.end(token, id).catch(() => undefined)
  })
  goesWithTheTest(rooms, who, work)
  cleanups.push(async () => {
    h.rounds.stop(h.store.conversationById(id)!)
    await waits(() => !h.hub.busy(id), 30_000)
  })
  return {
    ...{ h, id, work, did, of, log, started, waits, seen, kept, status, needs },
    ...{ piStarts, midway },
    reaches: (wanted: string, wants?: string) =>
      waits(
        () =>
          status() === wanted &&
          (wants === undefined || needs() === wants) &&
          !h.hub.busy(id),
      ),
    /** The conversation each pi was started on: null for a new one. */
    conversations: () =>
      piStarts().map(({ what }) => /--session (\S+)/.exec(what)?.[1] ?? null),
    stop: () => h.rounds.stop(conversation),
    carryOn(as: Who = who) {
      h.tokens.put(id, tokens[as])
      h.rounds.carryOn(h.store.conversationById(id)!, tokens[as])
    },
    /** Its room has been taken away by the round itself. */
    isOver: () => waits(() => kept() === null, 30_000),
  }
}

/** A program of a room to its end. */
export async function toItsEnd(pipe: ReturnType<PlatformRooms['run']>) {
  const lines: string[] = []
  for await (const line of pipe.lines) lines.push(line)
  return { lines, code: await pipe.closed }
}
/** What a room's container has used of memory, in MB: `peak` counts what files it has open too, `own` its programs alone. */
export async function memoryOf(roomId: string, who: Who = 'one') {
  const read =
    'cat /sys/fs/cgroup/memory.peak; grep -E "^(anon|file|shmem) " /sys/fs/cgroup/memory.stat'
  const { lines } = await toItsEnd(
    platformRooms(served().url).run(served().tokens[who], roomId, ['sh', '-c', read]),
  )
  const mb = (text = '0') => Math.round(Number(text) / 1024 / 1024)
  const of = (name: string) =>
    mb(lines.find((line) => line.startsWith(`${name} `))?.split(' ')[1])
  return { peak: mb(lines[0]), own: of('anon'), inMemory: of('shmem') }
}

const times = new Map<string, number[]>()
/** Kept for the end, when all are said together. In milliseconds, unless its name says another. */
export function measured(what: string, value: number) {
  times.set(what, [...(times.get(what) ?? []), Math.round(value)])
}
export async function timedAs<T>(what: string, work: () => Promise<T>): Promise<T> {
  const from = performance.now()
  const its = await work()
  measured(what, performance.now() - from)
  return its
}
/** Names of ours and numbers, and nothing else. */
export const report = () =>
  [...times]
    .map(([what, all]) => {
      const inOrder = [...all].sort((a, b) => a - b)
      const middle = inOrder[Math.floor(inOrder.length / 2)]
      return `${what}: ${middle} (${all.join(', ')})`
    })
    .join('\n')
