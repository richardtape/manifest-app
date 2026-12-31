import { createHash, randomBytes } from 'node:crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { roomsWithNoDesk } from '../../build/desk-rooms.js'
import { packagesRefused, pinnedIn } from '../../build/checks/packages.js'
import { ROOM_TOKEN_REFUSED } from '../../build/round/endings.js'
import { viewOf } from '../../build/testing/harness.js'
import { platformAgentSessions } from '../../platform/agent-sessions.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { platformRooms } from '../../platform/rooms.js'
import type { Change } from '../../platform/source.js'
import { dumpAll } from '../../store/testing.js'
import { wholeApp } from './app-files.js'
import { ran, sh } from './docker.testing.js'
import type { Place } from './place.js'
import {
  allRooms,
  aSession,
  isInDoubt,
  leftInDocker,
  LIVE,
  measured,
  memoryOf,
  ONE,
  ONE_AT_ONCE,
  pause,
  placeUp,
  realRound,
  report,
  roomFor,
  roomsOf,
  served,
  theApp,
  timedAs,
  toItsEnd,
  TWO,
  withoutItsPages,
} from './room.live.testing.js'
import { workspace } from './workspace.js'

/**
 * pi IN THE PLATFORM'S REAL ROOMS: the real API, real rooms and doors, the real image and the real pi, with a pretend model.
 * What is real and what is not is said in room.live.testing.ts, and how the server is started. Skipped without it.
 *
 *   MANIFEST_APP_TEST_DOCKER=1 MANIFEST_APP_TEST_ROOMS=<its file> pnpm exec vitest run room.live
 *
 * ONE AFTER ANOTHER, and nobody else on that server: a person has one room open at a time. Each begins with none there.
 */
// Hoisted: the harness's own `afterEach` stops real rooms, and takes its time as it is made.
vi.hoisted(() => vi.setConfig({ testTimeout: 240_000, hookTimeout: 120_000 }))

/** As the round asks for a room. */
const ASK = { image: 'agent', agentModel: 'default-chat-large', level: 'medium' } as const
const PAGE_ONE = '<h1>One</h1>\n'
const PAGE_TWO = '<h1>Two</h1>\n'
const SENTENCE = 'Students can open the first page.'
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

describe.skipIf(LIVE === '')('in a real room', () => {
  /** What our server said, of anything: read for what must never be in it. */
  const said: string[] = []
  beforeAll(() => {
    for (const how of ['log', 'warn', 'error'] as const)
      vi.spyOn(console, how).mockImplementation((...words: unknown[]) => {
        said.push(words.map(String).join(' '))
      })
  })
  beforeEach(async () => {
    // The harness has taken the last test's away: nothing of any may be left.
    expect(await allRooms()).toEqual([])
    await withoutItsPages()
  })
  afterEach(() => {
    for (const token of Object.values(served().tokens))
      expect(said.some((line) => line.includes(token))).toBe(false)
  })
  afterAll(async () => {
    vi.restoreAllMocks()
    console.log(report())
    expect(await allRooms()).toEqual([])
  })

  describe('a whole piece of work', () => {
    it('is written by pi, saved with the platform, and its room rests and is taken away', async () => {
      let marks: Promise<boolean>[] = []
      let memory: ReturnType<typeof memoryOf> | null = null
      const round = realRound('one', {
        over: (real) => ({
          // The platform's own word for it, straight after ours; and pi has just ended, so its most is known.
          async set(token, id, to) {
            await real.set(token, id, to)
            if (to.inDoubt === undefined) return
            marks = [...marks, isInDoubt(id)]
            memory ??= memoryOf(id)
            await Promise.all([marks.at(-1), memory])
          },
        }),
      })
      const id = await round.midway()
      expect(await leftInDocker(id)).not.toEqual([])
      await round.reaches('done')
      await round.isOver()

      const app = await theApp()
      expect(await app.textOf(ONE)).toBe(PAGE_ONE)
      expect(app.commitSha).toBe(round.h.started[0]!.commitSha)
      // What pi said last is what its person reads under *What changed*.
      expect(viewOf(round.h, round.id)?.steps[0]?.changed).toBe(SENTENCE)
      // A save is in doubt before it is sent, and no more once it has landed.
      expect(await Promise.all(marks)).toEqual([true, false])
      const calls = round.did.map(({ call }) => call)
      expect(calls.filter((call) => /open|rest|remove/.test(call))).toEqual([
        ...['open', 'rest', 'remove'],
      ])
      expect(await roomFor(round.work)).toBeUndefined()
      expect(await leftInDocker(id)).toEqual([])
      expect(round.log).toEqual([])

      // What the door said of pi's model came to us: two answers, streamed, and each whole.
      const heard = round.h.store
        .listTrace(round.work)
        .map(({ entry }) => entry as { kind: string })
        .filter(({ kind }) => kind === 'model')
      expect(heard).toEqual(
        Array.from({ length: 2 }, () =>
          expect.objectContaining({ answered: ASK.agentModel, fallback: false }),
        ),
      )
      const { key, token } = round.started[0]!
      const kept = JSON.stringify(dumpAll(round.h.file))
      for (const secret of [key, token]) expect(kept.includes(secret)).toBe(false)
      expect(said.some((line) => line.includes(key))).toBe(false)

      const { peak, own, inMemory } = await memory!
      measured('a piece of work: the room’s memory at its most, MB', peak)
      measured('… its programs alone, as pi has ended, MB', own)
      measured('… its two folders in memory, MB', inMemory)
      measured('a piece of work: open, ms', round.of('open')[0]!.ms!)
      measured('a piece of work: rest, ms', round.of('rest')[0]!.ms!)
      measured('a piece of work: remove, ms', round.of('remove')[0]!.ms!)
    })

    it('pi killed in the middle of a command: another goes on in the same conversation, and what it ran is gone', async () => {
      const round = realRound()
      const id = await round.midway()
      const watcher = platformRooms(served().url)
      // By the name that pi gives itself.
      const kill = ['pkill', '-KILL', '-x', 'pi']
      expect((await toItsEnd(watcher.run(served().tokens.one, id, kill))).code).toBe(0)
      await round.reaches('done')
      const [first, second, ...more] = round.conversations()
      expect(first).toBeNull()
      expect(second).toMatch(/^\/sessions\/.*\.jsonl$/)
      expect(more).toEqual([])
      // Its command was still asleep, and would have written the first page.
      const app = await theApp()
      expect(await app.textOf(TWO)).toBe(PAGE_TWO)
      expect(app.paths).not.toContain(ONE)
      // The room did not stop for it.
      expect(round.of('open')).toHaveLength(1)
      await round.isOver()
    })

    it('the room stopped in the middle: it is opened again, and pi goes on in the same conversation', async () => {
      const round = realRound()
      const id = await round.midway()
      const other = roomsWithNoDesk(platformRooms(served().url), {
        ...{ token: served().tokens.one, projectId: served().projectId, run: round.work },
      })
      await other.rest()
      const stopped = performance.now()
      await round.waits(() => round.piStarts().length === 2)
      measured(
        'a room stopped under pi: until pi works again, ms',
        performance.now() - stopped,
      )
      await round.reaches('done')
      expect(round.conversations()).toEqual([
        null,
        expect.stringMatching(/^\/sessions\/.*\.jsonl$/),
      ])
      const app = await theApp()
      expect(await app.textOf(TWO)).toBe(PAGE_TWO)
      expect(app.paths).not.toContain(ONE)
      await round.isOver()
      expect(await leftInDocker(id)).toEqual([])
    })
  })

  describe('in line', () => {
    /** The first is stopped by its person half-way, which gives its room back; the second then has one, to its end. */
    async function waitsFor(second: 'again' | 'two') {
      const first = realRound('one')
      const id = await first.midway()
      const next = realRound(second)
      await next.reaches('needs-you', 'line')
      expect(viewOf(next.h, next.id)?.needs).toEqual({ kind: 'line', place: 1 })
      expect(await roomFor(next.work)).toBeUndefined()
      // It asks by itself, and its place is kept.
      await next.waits(() => next.of('open').length >= 3)
      expect(next.needs()).toBe('line')
      expect(next.log).toEqual([])

      const pressed = performance.now()
      first.stop()
      await first.waits(() => !first.h.hub.busy(first.id))
      measured('Stop, until the round is over, ms', performance.now() - pressed)
      await next.waits(() => next.piStarts().length > 0)
      measured(
        'the first is stopped, until pi works for the second, ms',
        performance.now() - pressed,
      )
      await next.reaches('done')
      await next.isOver()
      expect(await (await theApp()).textOf(ONE)).toBe(PAGE_ONE)
      return { first, id }
    }

    it.skipIf(ONE_AT_ONCE)(
      'a second piece of the same person’s waits for the first',
      async () => {
        const { first, id } = await waitsFor('again')
        // And the first, carried on, has its own room as it left it, with somebody else's commit brought in.
        expect((await roomFor(first.work))?.id).toBe(id)
        first.carryOn()
        await first.reaches('done')
        expect(first.conversations()).toEqual([
          null,
          expect.stringContaining('/sessions/'),
        ])
        expect(await (await theApp()).textOf(TWO)).toBe(PAGE_TWO)
        await first.isOver()
      },
    )

    it.skipIf(ONE_AT_ONCE)(
      'two people work at once, each in a room of their own',
      async () => {
        const first = realRound('one')
        await first.midway()
        const second = realRound('two')
        await second.midway()
        expect((await allRooms()).map(({ state }) => state)).toEqual([
          'running',
          'running',
        ])
        await first.reaches('done')
        second.stop()
        await second.reaches('stopped')
        await first.isOver()
        expect((await allRooms()).map(({ work }) => work)).toEqual([second.work])
      },
    )

    // The server is started with ROOMS_AT_ONCE=1 for this one: MANIFEST_APP_TEST_ROOMS_AT_ONCE=1 says that it is.
    it.runIf(ONE_AT_ONCE)(
      'with one room for all, another person’s waits, and has it when the first is rested',
      async () => {
        await waitsFor('two')
      },
    )
  })

  describe('whose token', () => {
    it('one that may open no room: our own code for it, and nothing is opened', async () => {
      const { rooms } = await roomsOf('withoutRooms')
      await expect(rooms.open(ASK)).rejects.toMatchObject({
        ...{ code: ROOM_TOKEN_REFUSED, status: 403 },
      })
      expect(await allRooms()).toEqual([])
    })

    it('a session that another token of the same person started is no use, and only that token ends it', async () => {
      const session = await aSession('one')
      const { rooms } = await roomsOf('again', { session })
      await expect(rooms.open(ASK)).rejects.toMatchObject({
        code: 'ROOM_SESSION_INVALID',
      })
      expect(await allRooms()).toEqual([])

      const { url, projectId, tokens } = served()
      const sessions = platformAgentSessions(url)
      const isListed = async () =>
        (await sessions.list(tokens.one, projectId)).find(({ id }) => id === session.id)
      await expect(sessions.end(tokens.again, session.id)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
      // It is as good as before.
      const its = await roomsOf('one', { session })
      expect(await its.rooms.open(ASK)).toEqual({ state: 'new' })
      await its.rooms.remove()
      await sessions.end(tokens.one, session.id)
      expect(await isListed()).toMatchObject({ endReason: expect.any(String) })
    })

    it('a round with such a token asks for another, once; with it, the work is done, and the old session has ended', async () => {
      const round = realRound('withoutRooms')
      await round.reaches('needs-you', 'token')
      expect(await allRooms()).toEqual([])
      round.carryOn('one')
      await round.reaches('done')
      expect(round.started.map(({ token }) => token === served().tokens.one)).toEqual([
        ...[false, true],
      ])
      await round.isOver()
      const { url, projectId, tokens } = served()
      const listed = await platformAgentSessions(url).list(tokens.one, projectId)
      for (const { id } of round.started)
        expect(listed.find((one) => one.id === id)?.endReason).not.toBeNull()
    })

    it('a new token in the middle of the work: the same room and conversation, on a session of its own', async () => {
      const round = realRound('one')
      const id = await round.midway()
      round.stop()
      await round.reaches('stopped')
      round.carryOn('again')
      await round.waits(() => round.piStarts().length === 2)
      expect((await roomFor(round.work))?.id).toBe(id)
      await round.reaches('done')
      expect(round.conversations()[1]).toMatch(/^\/sessions\//)
      expect(round.started).toHaveLength(2)
      expect(await (await theApp()).textOf(TWO)).toBe(PAGE_TWO)
      await round.isOver()
    })
  })

  describe('a save whose answer is lost', () => {
    it('marks the room, which is kept; carried on, the work is saved from where it was, and the mark goes', async () => {
      let isLost = false
      const round = realRound('one', {
        source: (real) => ({
          ...real,
          async commit(...its) {
            const made = await real.commit(...its)
            if (isLost) return made
            isLost = true
            throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
          },
        }),
      })
      await round.reaches('needs-you', 'unreachable')
      const room = await roomFor(round.work)
      expect(room).toMatchObject({ inDoubt: true })
      // By another token of theirs, as after a while: the session that the first began still goes on, and is ended by it.
      round.carryOn('again')
      await round.reaches('done')
      const { url, projectId, tokens } = served()
      const [old, next] = round.started
      const listed = await platformAgentSessions(url).list(tokens.again, projectId)
      expect(listed.find(({ id }) => id === old!.id)?.endReason).not.toBeNull()
      expect(next!.token).toBe(tokens.again)
      expect(next!.capUsd).toBeLessThanOrEqual(old!.capUsd)
      expect(round.of('open')).toHaveLength(2)
      // The pretend pi, told to go on, writes another page: so there was a second save, and it landed.
      expect(round.of('set').map(({ what }) => what)).toEqual([
        ...['{"inDoubt":true}', '{"inDoubt":true}', '{"inDoubt":false}'],
      ])
      const app = await theApp()
      expect(await app.textOf(ONE)).toBe(PAGE_ONE)
      expect(await app.textOf(TWO)).toBe(PAGE_TWO)
      await round.isOver()
      expect(await roomFor(round.work)).toBeUndefined()
    })
  })

  describe('the app, tried in its room', () => {
    /** What the project is made with asks for neither a database nor sign-in, and the blueprint's app needs the first. */
    const MANIFEST = `manifest: 1
name: rooms-client
blueprint: node-ts-mongo@1
runtime: { port: 3000, health: /healthz }
services: [{ type: mongo, version: "7", name: db }]
auth: { provider: cwl, attributes: [ubcEduCwlPuid, mail], callback: /auth/ubcshib/callback, logout: /auth/logout }
`
    const CODE = `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000`
    /** As SYSTEM.md tells pi to do it. What a page prints stays in there: here are only what it is and how large. */
    const LOOKS = `
const { chromium } = require('playwright-core')
const cookie = process.argv[2].replace(/^Cookie: /, '')
;(async () => {
  const from = Date.now()
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  const began = Date.now() - from
  const page = await (await browser.newContext({ extraHTTPHeaders: { cookie } })).newPage()
  const errors = []
  page.on('pageerror', () => errors.push('error'))
  const answer = await page.goto('http://127.0.0.1:3000/')
  const title = await page.title()
  const picture = (await page.screenshot()).length
  const me = await page.evaluate(async () => (await fetch('/me')).status)
  await browser.close()
  console.log(JSON.stringify({ status: answer.status(), titled: title !== '', picture, me, errors: errors.length, began, whole: Date.now() - from }))
})()`

    it('npm ci, run-app, somebody signed in, and Chromium on its page', async () => {
      const { place, work, session, up } = await placeUp()
      const app = await theApp()
      const all = await wholeApp({ paths: () => app.paths, bytes: app.bytes }, () => {})
      const ours: Record<string, string> = {
        'config/staff.json': '{ "puids": ["STAFF0000001"], "emails": [] }\n',
        'manifest.yaml': MANIFEST,
      }
      const files = all.files.map(({ path, bytes }) => ({
        path,
        bytes: path in ours ? Buffer.from(ours[path]!) : bytes,
      }))
      await workspace(place, work).begin(files, app.commitSha)
      const does = async (script: string) => {
        const its = await sh(place, work, script)
        expect(its.code, 'how a command ended').toBe(0)
        return its.lines
      }
      await timedAs('npm ci of the blueprint’s app, ms', () => does('npm ci'))
      const started = await timedAs('run-app, until its health address answers, ms', () =>
        does('run-app'),
      )
      expect(started.join('\n')).toContain('/healthz answers 200')
      // It asks the room's own database before it says so.
      expect(await does('curl -s http://127.0.0.1:3000/healthz')).toEqual([
        '{"status":"ok","mongo":true}',
      ])
      expect(await does(`${CODE}/me`)).toEqual(['401'])
      for (const who of ['staff', 'student'])
        expect(await does(`${CODE}/me -H "$(sign-in-as ${who})"`)).toEqual(['200'])

      await place.put(work, [{ path: '/job/looks.cjs', bytes: Buffer.from(LOOKS) }])
      const looks = () => does('node /job/looks.cjs "$(sign-in-as student)"')
      const seen = JSON.parse((await looks()).at(-1)!) as Record<string, number | boolean>
      expect(seen).toMatchObject({ status: 200, titled: true, me: 200, errors: 0 })
      expect(seen['picture']).toBeGreaterThan(1_000)
      measured('Chromium, until it runs, ms', Number(seen['began']))
      measured('Chromium, a page and a picture and gone, ms', Number(seen['whole']))
      const { peak, own, inMemory } = await memoryOf((await roomFor(work))!.id)
      measured('the app tried: the room’s memory at its most, MB', peak)
      measured('… its programs alone, after, MB', own)
      measured('… its two folders in memory, after, MB', inMemory)

      // The next leg ends the app that this one left, and has all that was in the workspace.
      expect(await up()).toBe('as-it-was')
      expect(await does('run-app status')).toEqual([
        expect.stringMatching(/^not running/),
      ])
      expect(session.key).not.toBe('')
      expect(await workspace(place, work).base()).toBe(app.commitSha)
    })

    it('npm ci and an install come through the door, and the lockfile has npm’s own addresses alone', async () => {
      const { place, work, log } = await placeUp()
      const app = await theApp()
      const { files } = await wholeApp(
        { paths: () => app.paths, bytes: app.bytes },
        () => {},
      )
      const its = workspace(place, work)
      await its.begin(files, app.commitSha)
      const does = async (script: string) => {
        const { lines, code } = await sh(place, work, script)
        expect(code, 'how a command ended').toBe(0)
        return lines
      }
      await does('npm ci')
      await timedAs('npm ci again, with its cache, ms', () =>
        does('rm -rf node_modules && npm ci'),
      )
      await timedAs('npm install of one package, ms', () =>
        does('npm install qrcode@1.5.4'),
      )
      const changes = await its.changes()
      expect(changes.map(({ path }) => path)).toEqual([
        'package-lock.json',
        'package.json',
      ])
      const written = (path: string) =>
        (changes.find((one) => one.path === path) as Extract<Change, { op: 'write' }>)
          .content
      const lock = written('package-lock.json')
      const from = [...lock.matchAll(/"resolved": "([^"]*)"/g)].map(
        ([, one]) => new URL(one!).origin,
      )
      expect(from.length).toBeGreaterThan(50)
      expect([...new Set(from)]).toEqual(['https://registry.npmjs.org'])
      const was = JSON.parse((await app.textOf('package.json'))!) as unknown
      expect(
        packagesRefused(
          { packageJson: was },
          { packageJson: written('package.json'), lockfile: lock },
          pinnedIn(was),
        ),
      ).toBeNull()

      const [home, cache, modules] = (
        await does(
          'for d in ~ ~/.npm-cache /workspace/node_modules; do du -sk $d | cut -f1; done',
        )
      ).map((kb) => Number(kb) / 1024)
      measured('pi’s home, after two npm ci and an install, MB of 1024', home!)
      measured('… of which npm’s cache, MB', cache!)
      measured('node_modules, MB', modules!)
      expect(home).toBeLessThan(512)

      // The one way out is the door: npm's own address is not to be had.
      const out = await sh(
        place,
        work,
        'curl -s -m 5 -o /dev/null https://registry.npmjs.org/qrcode',
      )
      expect(out.code).not.toBe(0)
      expect(log).toEqual([])
    })

    it('asks only the models that its data level allows, and a new level is heeded at once', async () => {
      const { place, work } = await placeUp('one', null)
      const asked = async () => {
        const body = JSON.stringify({
          model: 'default-chat',
          messages: [{ role: 'user', content: 'hi' }],
        })
        const { lines } = await ran(
          place,
          work,
          ...[
            ...['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}\n'],
            ...['-H', 'content-type: application/json', '-d', body],
            'http://door:4101/v1/chat/completions',
          ],
        )
        return lines.at(-1)
      }
      expect(await asked()).toBe('403')
      await place.level!(work, 'low')
      expect(await asked()).toBe('200')
      await place.level!(work, 'very-high')
      expect(await asked()).toBe('403')
    })
  })

  describe('files', () => {
    /** Out as our own programs send theirs: lines of base64, which are checked here and never printed. */
    async function readBack(place: Place, work: string, path: string) {
      const { lines, code } = await ran(place, work, 'base64', '-w', '1000000', path)
      expect(code).toBe(0)
      return Buffer.from(lines.join(''), 'base64')
    }
    const same = (one: Buffer, other: Buffer) => sha(one) === sha(other)

    it('one of 12 MB is put over HTTP, and read back whole; so is the largest that we send', async () => {
      const { place, work, desk } = await placeUp()
      const large = randomBytes(12_000_000)
      await timedAs('a file of 12 MB put, ms', () =>
        place.put(work, [{ path: 'large.bin', bytes: large }]),
      )
      const back = await timedAs('… and read back, ms', () =>
        readBack(place, work, 'large.bin'),
      )
      expect(same(back, large)).toBe(true)

      // One request of exactly 16 MiB; and with 3 bytes more nothing is sent.
      const around = JSON.stringify({
        where: 'workspace',
        files: [{ path: 'most.bin', base64: '' }],
      })
      const most = Math.floor((16 * 1024 * 1024 - around.length) / 4) * 3
      const all = randomBytes(most)
      await desk.put('workspace', [{ path: 'most.bin', bytes: all }])
      expect(same(await readBack(place, work, 'most.bin'), all)).toBe(true)
      await expect(
        desk.put('workspace', [{ path: 'more.bin', bytes: randomBytes(most + 3) }]),
      ).rejects.toThrow('too large')
    })

    it('many at once go in as many requests as it takes, and an app of 6 MB comes out as it went in', async () => {
      const { place, work, of } = await placeUp()
      const app = await theApp()
      const made = Array.from({ length: 300 }, (_, n) => ({
        path: `docs/made/${n}.md`,
        // Text, since no commit takes other bytes with such a name.
        bytes: Buffer.from(randomBytes(10_000).toString('hex')),
      }))
      const its = workspace(place, work)
      await timedAs('an app of 300 files and 6 MB, in, ms', () =>
        its.begin(made, app.commitSha),
      )
      const puts = of('put').length
      expect(await its.changes()).toEqual([])
      await sh(place, work, 'for f in docs/made/*.md; do echo more >> $f; done')
      const changes = await timedAs('… all of it changed, out, ms', () => its.changes())
      expect(changes).toHaveLength(300)
      const first = changes.find(({ path }) => path === 'docs/made/0.md')
      expect(first).toMatchObject({ content: `${made[0]!.bytes.toString()}more\n` })

      const three = [1, 2, 3].map((n) => ({
        path: `${n}.bin`,
        bytes: randomBytes(8_000_000),
      }))
      await place.put(work, three)
      expect(of('put').length - puts).toBe(1)
      for (const { path, bytes } of three)
        expect(same(await readBack(place, work, path), bytes)).toBe(true)
    })
  })

  describe('how long each takes, five times', () => {
    const TIMES = 5
    it('a room opened new, opened while it runs, rested, woken and taken away', async () => {
      const session = await aSession()
      for (let n = 0; n < TIMES; n += 1) {
        const { rooms } = await roomsOf('one', { session })
        await timedAs('open a new room, ms', () => rooms.open(ASK))
        await timedAs('open one that runs, ms', () => rooms.open(ASK))
        await timedAs('rest, ms', () => rooms.rest())
        await timedAs('open one that is stopped, ms', () => rooms.open(ASK))
        await timedAs('remove, ms', () => rooms.remove())
      }
    })

    it('an `up` of ours, and the end of a program and of pi, each within its limit', async () => {
      const { place, work, up, of, log } = await placeUp()
      const app = await theApp()
      const { files } = await wholeApp(
        { paths: () => app.paths, bytes: app.bytes },
        () => {},
      )
      const its = workspace(place, work)
      await timedAs('the blueprint’s app, in, ms', () => its.begin(files, app.commitSha))
      for (let n = 0; n < TIMES; n += 1) {
        await timedAs('… and what changed, out, ms', () => its.changes())
        const before = of('run', 'ended.mjs other.').length
        const pipe = place.run(work, ['sh', '-c', 'sleep 777 & echo here; sleep 777'])
        for await (const line of pipe.lines) if (line === 'here') break
        const from = performance.now()
        pipe.end()
        expect(await pipe.closed).toBe(137)
        measured(
          'a program that does not go, until it is gone, ms',
          performance.now() - from,
        )
        measured(
          '… of which ended.mjs, ms of 1900',
          of('run', 'ended.mjs other.')[before]!.ms!,
        )

        const pi = place.run(work, [
          ...['pi', '--mode', 'rpc', '--no-approve', '-nc', '--session-dir', '/sessions'],
        ])
        const began = performance.now()
        pi.write('{"id":"1","type":"get_state"}')
        for await (const line of pi.lines) if (line.includes('"sessionFile"')) break
        measured('pi, until it answers, ms', performance.now() - began)
        const asked = performance.now()
        pi.end()
        expect(await pi.closed).not.toBeNull()
        measured('pi, until it is gone, ms', performance.now() - asked)

        await timedAs('`up` in a room that runs, ms', up)
        await place.rest(work)
        await timedAs('`up` in one that is stopped, ms', up)
      }
      // With every processor of the room at work, as when an app or a build runs away.
      for (let n = 0; n < TIMES; n += 1) {
        const before = of('run', 'ended.mjs other.').length
        const busy =
          'for n in 1 2 3 4 5 6 7 8; do yes > /dev/null & done; echo here; wait'
        const pipe = place.run(work, ['sh', '-c', busy])
        for await (const line of pipe.lines) if (line === 'here') break
        await pause(1_000)
        const from = performance.now()
        pipe.end()
        expect(await pipe.closed).toBe(137)
        measured(
          'a program with 8 at full work, until all are gone, ms',
          performance.now() - from,
        )
        measured(
          '… of which ended.mjs, ms of 1900 ',
          of('run', 'ended.mjs other.')[before]!.ms!,
        )
      }
      for (const { ms } of of('run', '--all')) measured('ended.mjs --all, ms', ms!)
      // No program had to be ended with its room.
      expect(of('rest')).toHaveLength(TIMES)
      expect(log).toEqual([])
    })
  })
})
