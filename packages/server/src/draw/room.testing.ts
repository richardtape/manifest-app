import { spawn } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fixtures, type MockOptions, type RoomIo } from '@manifest/mock'
import { roomsFor } from '../build/desk-rooms.js'
import { cleanups } from '../build/testing/fixtures.js'
import { doorLine, mockRooms, stepOf } from '../builders/pi/pretend-room.testing.js'
import { roomPlace, type RoomTiming } from '../builders/pi/room-place.js'
import type { Rooms } from '../builders/rooms.js'
import {
  roomDrawer,
  type DrawEvents,
  type DrawOrders,
  type Drawn,
  type DrawTiming,
} from './drawer.js'
import { ideasIn, type Ideas } from './ideas.js'

/** What pi writes of its ideas, and as our server has them. Three pages, so six frozen ones a design. */
export const SAID = {
  signsIn: true,
  pages: [
    { file: 'welcome.html', title: 'Before you sign in', for: 'people new to it' },
    { file: 'front.html', title: 'The front page', for: 'students' },
    { file: 'staff.html', title: 'The desk', for: 'staff' },
  ],
  considered: ['eight'],
  designs: ['one', 'two', 'three'].map((id, n) => ({
    id,
    name: ['A wall of gear', 'A calendar', 'A stack of slips'][n],
    say: `What it is like, number ${n + 1}.`,
    organised: 'By date.',
    look: 'Blue.',
  })),
  pick: { id: 'two', why: 'It shows what is free, and when.' },
}
export const IDEAS = ideasIn(JSON.stringify(SAID)) as Ideas
/** One of them, without its id. */
export function designOf(n: number): Drawn['design'] {
  const { name, say, organised, look } = IDEAS.designs[n]!
  return { name, say, organised, look }
}
export const PAGES = IDEAS.pages.map(({ key }) => key)

/** One pi, as a test's script sees it. What it writes is in the room's own folders. */
export interface PiHere {
  prompt: string
  /** Which conversation it was asked to go on with, to begin, or to copy. */
  into: string[]
  session: string
  /** The design its prompt is about; `ideas` for none. */
  design: string
  /** How many times the same design, or the ideas, was asked for before. */
  again: number
  write(path: string, text: string): void
  read(path: string): string
  say(event: object): void
  /** An answer of its model's, at the door. */
  door(heard?: Record<string, unknown>): void
  /** All that is frozen of a design, and its sources. */
  draws(id?: string, pages?: string[]): void
  /** Resolves once it is ended by somebody else, and never otherwise. */
  ended: Promise<void>
  /** Starts a program that stays when pi has gone, and that takes so long to go once it is ended. */
  leaves(ms: number): void
}
/** pi's argument before those that say which conversation it is. */
const SYSTEM_ENDS = '--append-system-prompt'
/** How its last answer ended: `stop` when nothing is said. */
type Ends = { stop?: string; error?: string; code?: number } | void
export type PiScript = (pi: PiHere) => Ends | Promise<Ends>

export const page = (words: string) =>
  `<!doctype html><html lang="en"><head><title>A page</title></head><body><p>${words}</p></body></html>`
/** What a good pi does. */
export const draws: PiScript = (pi) => {
  if (pi.design === 'ideas') pi.write('/workspace/ideas.json', JSON.stringify(SAID))
  else pi.draws()
}

/** The mirror's `npm install`, which puts the package where npm does. `$NPM_FAILS`: what it says as it fails. */
const NPM = `#!/bin/sh
echo "$@" >> "$NPM_LOG"
[ -e "$NPM_FAILS" ] && { cat "$NPM_FAILS" >&2; exit 1; }
while [ $# -gt 0 ]; do [ "$1" = --prefix ] && at="$2"; what="$1"; shift; done
its="$at/node_modules/ubc-web-components"
mkdir -p "$its/dist/chat" && cd "$its"
for one in SKILL.md GUIDE.md EXTRAS.md README.md dist/theme.css dist/ubc.js dist/chat/a.js; do echo "$what" > "$one"; done
`

/**
 * A DRAWING'S ROOM ON THE PLATFORM'S OWN MOCK, with our own small programs really run, in a folder of the test's, and a
 * script of the test's in the place of pi. Nothing of the kit's runs but `read-out.mjs`.
 */
export async function drawingRoom(
  script: PiScript,
  {
    mock = {},
    place = {},
    ...timing
  }: Partial<DrawTiming> & { mock?: MockOptions; place?: Partial<RoomTiming> } = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'pretend-drawing-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  const FOLDERS = ['/workspace', '/job', '/sessions', '/home/agent']
  const real = (text: string) =>
    text.replace(/(?<![\w.])\/(workspace|job|sessions|home\/agent)\b/g, `${root}$&`)
  const npm = { log: join(root, 'npm.log'), fails: join(root, 'npm.fails') }
  mkdirSync(join(root, 'bin'))
  writeFileSync(join(root, 'bin/npm'), NPM)
  chmodSync(join(root, 'bin/npm'), 0o755)
  /** `bytes` null: it is taken away. */
  const write = (path: string, bytes: string | Buffer | null) => {
    if (bytes === null) return rmSync(real(path))
    mkdirSync(dirname(real(path)), { recursive: true })
    writeFileSync(real(path), bytes)
  }
  const empty = () => {
    for (const folder of FOLDERS) {
      rmSync(real(folder), { recursive: true, force: true })
      mkdirSync(real(folder), { recursive: true })
    }
  }

  /** Every program that runs, by its mark. */
  const inside = new Map<string, () => void>()
  /** What a pi left running, by the same marks: each answers once it has gone. */
  const left = new Map<string, () => Promise<void>>()
  /** What happened in there, in order, each in a few words. */
  const did: string[] = []
  const ends = { code: 0 }
  /** What never answers, nor ends by itself. `is`: a look at how far the designs are. `others`: by a word of it, so often. */
  const silent = { is: false, asked: 0, others: new Map<string, number>() }
  function isSilent(own: string) {
    const [word, left] = [...silent.others].find(([one]) => own.includes(one)) ?? ['', 0]
    if (left > 0) silent.others.set(word, left - 1)
    return left > 0 || (silent.is && own.includes('/written.mjs'))
  }
  const commands: string[][] = []
  const pis: PiHere[] = []
  const alive: PiHere[] = []
  /** Each time that two were at work in one conversation, and the most at once. */
  const seen = { together: [] as string[], most: 0 }
  let put = new Map<string, Buffer>()
  let files: RoomIo['files'] | null = null
  let io: RoomIo | null = null

  const end = (which: string) => {
    for (const [mark, kill] of inside) if (mark.startsWith(which)) kill()
  }
  function bring(its: RoomIo) {
    if (files !== its.files) {
      files = its.files
      put = new Map()
      empty()
    }
    for (const [where, folder] of [
      ['workspace', '/workspace/'],
      ['job', '/job/'],
      ['home', '/home/agent/'],
    ] as const)
      for (const [path, bytes] of its.files[where])
        if (put.get(folder + path) !== bytes) {
          put.set(folder + path, bytes)
          write(folder + path, bytes)
        }
  }

  /** As pi 1.10.0 finds, makes and copies its conversations. */
  function conversation(command: string[]): { id: string; isNew: boolean } | null {
    const given = (name: string) =>
      command.includes(name) ? command[command.indexOf(name) + 1]! : null
    const has = (id: string) => existsSync(real(`/sessions/t_${id}.jsonl`))
    const begin = (id: string, from = '') => {
      write(
        `/sessions/t_${id}.jsonl`,
        `${JSON.stringify({ type: 'session', version: 3, id, cwd: '/workspace' })}\n${from}`,
      )
      return { id, isNew: true }
    }
    const fork = given('--fork')
    const made = `made-${pis.length + 1}`
    if (fork !== null)
      return has(fork)
        ? begin(made, readFileSync(real(`/sessions/t_${fork}.jsonl`), 'utf8'))
        : null
    const known = given('--session')
    if (known !== null) return has(known) ? { id: known, isNew: false } : null
    const named = given('--session-id')
    if (named !== null) return has(named) ? { id: named, isNew: false } : begin(named)
    return begin(made)
  }

  async function pi(command: string[], mark: string, its: RoomIo) {
    const prompt = command.at(-1)!
    const where = conversation(command)
    if (where === null) return its.exit(1)
    const design = /design "([\w-]+)"/.exec(prompt)?.[1]
    const into = command.slice(command.indexOf(SYSTEM_ENDS) + 2, -2)
    const redraw = /new design in \/workspace\/([\w-]+)\//.exec(prompt)?.[1]
    const id = redraw ?? design ?? 'ideas'
    let over = false
    let kill = () => {}
    const ended = new Promise<void>((done) => (kill = done))
    const say = (event: object) => {
      if (!over) its.say(JSON.stringify(event))
    }
    const one: PiHere = {
      ...{ prompt, into, design: id, session: where.id, ended, say },
      again: pis.filter(({ design }) => design === id).length,
      write: (path, text) => {
        if (!over) write(path, text)
      },
      read: (path) => readFileSync(real(path), 'utf8'),
      door: (heard = {}) => its.ask(doorLine(heard)),
      leaves: (ms) =>
        void left.set(mark, async () => {
          left.delete(mark)
          await new Promise((done) => setTimeout(done, ms))
          did.push(`gone: what ${id} left`)
        }),
      draws(at = id, pages = PAGES) {
        for (const key of pages) {
          one.write(`/workspace/${at}/${key}.html`, `<p>the source of ${key}</p>`)
          for (const size of ['laptop', 'phone']) {
            one.write(
              `/workspace/${at}/${key}.${size}.html`,
              page(`${at} ${key} ${size}`),
            )
            one.write(`/workspace/${at}/${key}.${size}.png`, 'a picture')
          }
        }
        one.write(`/workspace/${at}/style.css`, 'p { color: red }')
      },
    }
    if (alive.some(({ session }) => session === one.session))
      seen.together.push(one.session)
    did.push(`pi: ${id}`)
    pis.push(one)
    alive.push(one)
    seen.most = Math.max(seen.most, alive.length)
    const leave = (code: number) => {
      if (over) return
      over = true
      inside.delete(mark)
      alive.splice(alive.indexOf(one), 1)
      its.exit(code)
    }
    inside.set(mark, () => {
      leave(137)
      kill()
    })
    say({ type: 'session', version: 3, id: where.id, cwd: '/workspace' })
    say({ type: 'message_end', message: { role: 'user', content: [] } })
    const how = (await Promise.race([script(one), ended.then(() => null)])) ?? {}
    if (how.stop !== 'none')
      say({
        type: 'message_end',
        message: {
          ...{ role: 'assistant', content: [] },
          stopReason: how.error === undefined ? (how.stop ?? 'stop') : 'error',
          errorMessage: how.error,
        },
      })
    leave(how.code ?? 0)
  }

  async function program(command: string[], its: RoomIo) {
    io = its
    bring(its)
    const step = stepOf(command)
    if (step === 'before') end('')
    if (step !== null) return its.exit(0)
    if (command[1]!.endsWith('/ended.mjs')) {
      if (ends.code === 0) end(command[2]!)
      await Promise.all([...left].map(([its, go]) => its.startsWith(command[2]!) && go()))
      return its.exit(ends.code)
    }
    const mark = command[1]!.split('=')[1]!
    // A `pi` of a round's ends the others first. None of ours may.
    if (command[2] === 'sh') end('pi.')
    const own = command.slice(command.findIndex((one) => one.endsWith('/in-room')) + 1)
    commands.push(own)
    if (own.includes('--session-dir')) return pi(own, mark, its)
    if (own[1]?.endsWith('/read-out.mjs'))
      did.push(`read out: ${own[2]!.split('/').at(-1)}`)
    if (isSilent(own.join(' '))) {
      silent.asked += 1
      await new Promise<void>((done) => inside.set(mark, done))
      return its.exit(137)
    }
    const child = spawn(own[0]!, own.slice(1).map(real), {
      cwd: real('/workspace'),
      env: {
        PATH: `${join(root, 'bin')}:${process.env['PATH']}`,
        NPM_LOG: npm.log,
        NPM_FAILS: npm.fails,
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    inside.set(mark, () => void child.kill('SIGKILL'))
    for await (const line of createInterface({ input: child.stdout })) its.say(line)
    const code = await new Promise<number | null>((done) => {
      if (child.exitCode !== null || child.signalCode !== null) done(child.exitCode)
      else child.on('close', done)
    })
    inside.delete(mark)
    its.exit(code ?? 137)
  }

  const platform = await mockRooms(program, mock)
  const token = fixtures.MINTED_TOKEN.secret
  const session = { id: fixtures.AGENT_SESSION_ID, key: fixtures.MOCK_MODEL_KEY }
  const WORK = 'drawing-1'
  const find = () => platform.find(token, fixtures.PROJECT_ID, WORK)
  const roomsOf = (): Rooms =>
    roomsFor(platform, {
      token: () => token,
      projectId: fixtures.PROJECT_ID,
      work: WORK,
      session: () => session,
    })
  const log: string[] = []
  const drawer = roomDrawer(
    roomPlace({
      log: (line) => void log.push(line),
      timing: { lookMs: 10, stepMs: 5_000, byItselfMs: 300, letGoMs: 300, ...place },
    }),
    { lookMs: 10, againMs: 10, ...timing },
  )

  /** What we were told, in order, each in a few words; and the designs that came. */
  const told: string[] = []
  const drawn: Drawn[] = []
  /** What was said of each design's files, in order. */
  const signs: Record<string, (string | null)[]> = {}
  const wants = { stop: false }
  const on: DrawEvents = {
    ideas: () => void told.push('ideas'),
    session: (id, its) => void told.push(`session ${id} ${its}`),
    written: (pages) =>
      told.push(...pages.map(({ id, ready, of }) => `written ${id} ${ready}/${of}`)),
    sign: (id, sign) => void (signs[id] ??= []).push(sign),
    stuck: (many) => void told.push(`stuck ${many}`),
    drawn(design) {
      drawn.push(design)
      told.push(`drawn ${design.id}`)
    },
    lost: (id, why) => void told.push(`lost ${id}: ${why}`),
    heard: ({ model, status }) => void told.push(`heard ${model} ${status}`),
    stopped: () => wants.stop,
  }
  const orders = (over: Partial<DrawOrders> = {}): DrawOrders => ({
    ...{ work: WORK, model: 'default-chat-large', key: session.key, baseUrl: '' },
    ...{ rooms: roomsOf(), brief: '# The brief\n', components: '0.5.6' },
    ...{ ideas: null, sessions: {}, done: [] },
    ...over,
  })
  return {
    ...{ did, root, pis, alive, seen, ends, silent },
    ...{ commands, told, drawn, signs, wants, on, orders, log },
    drawer,
    draw: (over: Partial<DrawOrders> = {}, events: Partial<DrawEvents> = {}) =>
      drawer.draw(orders(over), { ...on, ...events }),
    /** The pis asked for one design, or for the ideas. */
    of: (id: string) => pis.filter(({ design }) => design === id),
    read: (path: string) => readFileSync(real(path), 'utf8'),
    has: (path: string) => existsSync(real(path)),
    list: (path: string) => readdirSync(real(path)).sort(),
    write,
    npm: {
      fails: (code: string) =>
        writeFileSync(
          npm.fails,
          `npm error code ${code}\nnpm error a word of a stranger's\n`,
        ),
      asked: () => (existsSync(npm.log) ? readFileSync(npm.log, 'utf8') : ''),
    },
    says: (heard: Record<string, unknown>) => io!.ask(doorLine(heard)),
    isThere: async () => (await find()) !== null,
    async runs() {
      const id = await find()
      return id !== null && platform.runs(token, id)
    },
    /** By the platform itself, in the middle. */
    stops: async () => platform.rest(token, (await find())!),
    remove: () => roomsOf().remove(),
  }
}
