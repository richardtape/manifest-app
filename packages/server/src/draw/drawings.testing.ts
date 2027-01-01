import { join } from 'node:path'
import { pretendRooms } from '../build/testing/rooms.js'
import { cleanups, until } from '../build/testing/fixtures.js'
import { RoomWait, type RoomAsk, type Rooms } from '../builders/rooms.js'
import { createConversationTokens } from '../platform/project.js'
import type { PlatformRooms } from '../platform/rooms.js'
import { conversationTrace } from '../runtime/trace.js'
import { openStore } from '../store/db.js'
import { scratchDir } from '../store/testing.js'
import type { DrawingWaits, DrawingsDeps } from './deps.js'
import type { DrawEvents, Drawer, DrawOrders, Drawn } from './drawer.js'
import { createDrawings } from './drawings.js'
import { DESIGNS, type Ideas } from './ideas.js'
import { pretendSessions, type PretendSessions } from './sessions.testing.js'

/**
 * FOR TESTS ONLY: a drawing over recording fakes of the platform, with a script of the test's in the place of the drawer.
 * Nothing here runs pi: that is drawer.test.ts's.
 */
export const ALICE = { id: 'alice', displayName: 'Alice', email: 'alice@example.test' }
export const TOKEN = 'mft_test_x_the_conversations_token'
export const KEY = 'sk-test-y-the-sessions-key'
const GATEWAY = 'http://127.0.0.1:7106/v1'
export const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  ...{ name: 'Gear', slug: 'gear', blueprint: 'node-ts-mongo@1' },
}
const PLAN = {
  ...{ studentsSee: 'The gear.', youSee: 'Who has it.', itKeeps: 'Loans.' },
  ...{ whoGetsIn: 'Anyone with a CWL.', studentsSignIn: true, ai: 'None.' },
  ...{ assumed: [], onlyYouKnow: [], detail: '', changed: [] },
}

export const IDEAS: Ideas = {
  signsIn: true,
  pages: [
    { key: 'welcome', title: 'Before you sign in', who: 'somebody new' },
    { key: 'front', title: 'The front page', who: 'everyone' },
    { key: 'desk', title: 'What you see', who: 'you' },
  ],
  designs: DESIGNS.map((id) => ({
    ...{
      id,
      name: `The ${id}`,
      say: 'What it is.',
      organised: 'By date.',
      look: 'Blue.',
    },
  })),
  pick: { id: 'two', why: 'It is plain.' },
}
/** A design, whole. A stranger's words in it, for the tests of what is logged. */
export const SECRET_WORD = 'a-word-of-a-strangers-page'
export const designOf = (id: string): Drawn => ({
  id,
  design: { name: `The ${id}`, say: 'What it is.', organised: 'By date.', look: 'Blue.' },
  is: IDEAS.pages,
  pages: IDEAS.pages.flatMap(({ key }) =>
    (['laptop', 'phone'] as const).map((size) => ({
      ...{ key, size },
      html: `<p>${id} ${key} ${size} ${SECRET_WORD}</p>`,
    })),
  ),
  files: [{ path: 'style.css', base64: Buffer.from(SECRET_WORD).toString('base64') }],
})

/** One `draw`, as the script sees it. */
export interface Here {
  n: number
  orders: DrawOrders
  on: DrawEvents
  /** An answer of the model's, paid for. */
  pays(costUsd?: number | null): void
  /** What is asked for and not done: the ideas first, when there are none. */
  draws(...ids: string[]): void
  /** Until somebody stops it. */
  stopped(): Promise<'stopped'>
}
export type Script = (here: Here) => Promise<'done' | 'stopped' | void> | void
/** What a good drawer does. */
export const all: Script = ({ pays, draws }) => {
  pays()
  draws()
}

const ASK: RoomAsk = { image: 'agent', agentModel: 'm', level: null }

export interface Options {
  script?: Script
  /** Opens a room before the script, as the real one does; true by default. */
  opens?: boolean
  /** What each session will have spent, in the order they start; 0 for any other. Null: its key is lost to the gateway. */
  costs?: (number | null)[]
  /** The platform's model sessions: those of the server before, after a restart. */
  platformSessions?: PretendSessions
  budget?: () => { monthlyUsd: number; remainingUsd: number | null; resetsAt: null }
  /** Before a session is started: may throw. */
  start?: (n: number) => void
  gives?: (asked: number, n: number) => number
  models?: string[]
  list?: () => void
  tree?: () => void
  packageJson?: string | null
  rooms?: (real: PlatformRooms) => Partial<PlatformRooms>
  waits?: Partial<DrawingWaits>
  now?: () => Date
  mayDraw?: boolean
  readyMade?: boolean
  /** With no agreed list, it waits for the plan. */
  noList?: boolean
  file?: string
}

const QUICK: DrawingWaits = { lineMs: 5, soonMs: [5], againMs: [5], landsMs: 0 }

export function drawingSetUp(options: Options = {}, dir = scratch()) {
  const file = options.file ?? join(dir, 'app.sqlite')
  const store = openStore(file)
  const tokens = createConversationTokens()
  const its = options.platformSessions ?? pretendSessions()
  const calls: string[] = []
  const starts: { id: string; capUsd: number; durationMinutes: number; token: string }[] =
    []
  const sessions: DrawingsDeps['sessions'] = {
    async budget() {
      calls.push('budget')
      const said = options.budget?.() ?? {
        monthlyUsd: 50,
        remainingUsd: 40,
        resetsAt: null,
      }
      return its.isAway ? { ...said, remainingUsd: null } : said
    },
    async start(token, _projectId, _name, asked) {
      calls.push('start')
      options.start?.(starts.length + 1)
      const id = `${made}-session-${starts.length + 1}`
      its.start(id, token)
      const cost = options.costs?.[starts.length]
      if (cost !== undefined) its.spent[id] = cost
      const { capUsd, durationMinutes } = asked!
      starts.push({ ...{ id, capUsd, durationMinutes, token } })
      return {
        ...{ sessionId: id, key: KEY, baseUrl: GATEWAY, expiresAt: '' },
        models: options.models ?? ['default-chat-large', 'default-embed'],
        capUsd: options.gives?.(capUsd, starts.length) ?? capUsd,
      }
    },
    async list(...given) {
      calls.push('list')
      options.list?.()
      return its.sessions.list(...given)
    },
    async end(token, id) {
      calls.push(`end ${id}`)
      await its.sessions.end(token, id)
    },
  }
  const made = `s${(servers += 1)}`
  const platform = pretendRooms(options.rooms)
  const draws: DrawOrders[] = []
  const script = { now: options.script ?? all }
  const drawer: Drawer = {
    async draw(orders, on) {
      draws.push(orders)
      if (options.opens !== false) await opened(orders.rooms)
      const done = async () => (await script.now(here)) ?? 'done'
      const here: Here = {
        ...{ n: draws.length, orders, on },
        pays: (costUsd = null) =>
          on.heard({
            ...{ model: 'default-chat-large', costUsd, fallback: false },
            ...{ firstWordMs: 1, longestQuietMs: 1, status: 200 },
          }),
        draws(...ids) {
          const { from } = orders
          if (from === undefined && orders.ideas === null) on.ideas(IDEAS)
          const asked =
            ids.length > 0
              ? ids
              : from === undefined
                ? DESIGNS.filter((id) => !orders.done.includes(id))
                : [from.id]
          for (const id of asked) {
            on.session(id, `pi-${id}-${draws.length}`)
            on.drawn(designOf(id))
          }
        },
        async stopped() {
          while (!on.stopped()) await new Promise((next) => setTimeout(next, 1))
          return 'stopped'
        },
      }
      try {
        return await done()
      } finally {
        calls.push(`draw ${draws.length} ended`)
      }
    },
  }
  const heard = { changed: 0, problems: [] as string[], traced: 0, models: 0 }
  const deps: DrawingsDeps = {
    ...{ store, tokens, sessions, drawer, rooms: platform.rooms },
    authoring: {
      async tree() {
        options.tree?.()
        return { commitSha: 'c', paths: [] }
      },
      readPackage: async () =>
        options.packageJson === undefined
          ? '{"dependencies":{"ubc-web-components":"0.5.6"}}'
          : options.packageJson,
    },
    readyMade: options.readyMade ?? false,
    mayDraw: () => options.mayDraw ?? true,
    modelOf: (_person, offered) => offered.find((one) => one === 'default-chat-large'),
    gateway: `${GATEWAY}/`,
    onModel: () => void (heard.models += 1),
    trace(conversationId, entry) {
      heard.traced += 1
      conversationTrace(store)(conversationId, entry)
    },
    problem: (_conversation, code) => `REF-${heard.problems.push(code)}`,
    changed: () => void (heard.changed += 1),
    waits: { ...QUICK, ...options.waits },
    ...(options.now === undefined ? {} : { now: options.now }),
  }
  const drawings = createDrawings(deps)
  cleanups.push(async () => {
    await drawings.close()
    store.close()
  })

  let id = store.listConversationsOn(PROJECT.id, null)[0]?.id ?? ''
  if (id === '') {
    store.rememberPerson(ALICE)
    id = store.createConversation(ALICE.id, 'Somewhere to book film gear.').id
    if (options.noList !== true)
      store.addMessage(id, 'we', {
        ...{ kind: 'stories', version: 1, changed: [], removed: [], cannot: [] },
        stories: [
          {
            ...{ id: 'S1', about: 'students', text: 'Students can book a camera.' },
            ...{ from: null, instead: null },
          },
        ],
        ...{ couldNot: [], agreed: true },
      })
    store.addMessage(id, 'we', { kind: 'project', project: PROJECT })
    store.setState(id, 'making', { projectId: PROJECT.id })
  }
  const conversation = () => store.conversationById(id)!
  const row = () => store.drawing(id)!
  const status = () => store.drawing(id)?.status
  tokens.put(id, TOKEN)
  return {
    ...{ store, file, tokens, calls, starts, draws, script, drawings, heard },
    ...{ id, conversation, row, status, platform, deps },
    ...{ platformSessions: its, spent: its.spent },
    drawn: () => store.mockups(id).map((one) => one.id),
    start: () => drawings.start(conversation(), TOKEN),
    plan: (over = {}) => store.savePlan(id, { ...PLAN, ...over }),
    until: (...states: string[]) =>
      until(
        () => states.includes(status() ?? 'none'),
        () => ({ row: store.drawing(id), calls, rooms: platform.did() }),
      ),
    /** All of it over, its room and its session too. */
    over: () =>
      until(
        () =>
          ['done', 'failed', 'stopped'].includes(status() ?? '') &&
          !row().hasRoom &&
          starts.every((one) => calls.includes(`end ${one.id}`)),
        () => ({ row: store.drawing(id), calls, rooms: platform.did() }),
      ),
  }
}
/** How many were set up: a server after a restart has sessions of its own. */
let servers = 0
function scratch(): string {
  const { dir, remove } = scratchDir()
  cleanups.push(remove)
  return dir
}
const opened = async (rooms: Rooms) => {
  const its = await rooms.open(ASK)
  if (its.state === 'waiting') throw new RoomWait({ kind: 'line', place: its.place })
}
