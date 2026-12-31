import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { TREE_PLAN } from '../../build/testing/changes.js'
import {
  ALICE,
  startedRound,
  TOKEN,
  until,
  viewOf,
  type H,
} from '../../build/testing/harness.js'
import { aRun, docker, KEY, pretendGateway, ran, testPlace } from './docker.testing.js'
import { pi } from './index.js'
import { DONE_WORDS, headOf, LINE, made, say, works } from './pi-round.testing.js'
import type { Place } from './place.js'
import type { Step } from './pretend-place.testing.js'
import { talk } from './rpc.js'
import { BEGIN, HAS_THE_BRIEF } from './telling.js'

/**
 * A WHOLE ROUND IN REAL CONTAINERS, with the pretend pi in the place of the real one: no model is asked. The
 * gateway its proxy is given is one of ours, on this laptop alone.
 */
const PI = '/home/agent/.pi/agent'
const SCRIPT = readFileSync(new URL('./pretend-pi.mjs', import.meta.url))
const { place: real, log } = testPlace()
let gateway: Awaited<ReturnType<typeof pretendGateway>>
let run = ''
beforeAll(async () => {
  gateway = await pretendGateway()
})
afterAll(async () => {
  if (run !== '') await real.down(run)
  await gateway.close()
}, 60_000)

/** Each `go` begins with an `up`, which clears pi's folder: so each is given its own prompts then. */
function withPretendPi(goes: Step[][][]): { place: Place; told: () => string[] } {
  const heard: string[] = []
  const place: Place = {
    ...real,
    async up(id, given) {
      const is = await real.up(id, { ...given, baseUrl: gateway.baseUrl })
      if (is === 'stopped') return is
      const turns = goes.shift() ?? []
      await real.put(id, [
        { path: `${PI}/pretend-pi.mjs`, bytes: SCRIPT },
        ...turns.map((steps, n) => ({
          path: `${PI}/turns/${n}.json`,
          bytes: Buffer.from(JSON.stringify(steps)),
        })),
      ])
      return is
    },
    run(id, command) {
      if (command[0] !== 'pi') return real.run(id, command)
      const at = command.indexOf('--session')
      const has = {
        app: '/workspace',
        sessions: '/sessions',
        turns: `${PI}/turns`,
        session: at === -1 ? null : command[at + 1],
      }
      const pipe = real.run(id, [
        'node',
        `${PI}/pretend-pi.mjs`,
        '[]',
        JSON.stringify(has),
      ])
      return {
        ...pipe,
        write(line) {
          const { type, message } = JSON.parse(line) as { type: string; message?: string }
          if (type === 'prompt') heard.push(message!)
          pipe.write(line)
        },
      }
    },
  }
  return { place, told: () => heard }
}
const agentOf = (id: string) =>
  docker('ps', '-a', '--no-trunc', '-q', '--filter', `name=^/?mfa-pi-${id}-agent$`)

it('a whole round: a line, a small change, and it is saved; then Carry on in the same container', async () => {
  const { place, told } = withPretendPi([
    [made()],
    [[say('Adding the word count.'), works]],
    [[{ write: 'public/count.html', text: '<p>Words</p>\n' }, { say: DONE_WORDS }]],
  ])
  const its: { h?: H } = {}
  const begun = await startedRound({
    script: {},
    builder: pi(place),
    files: { 'docs/plan.md': TREE_PLAN },
    tree: () => ({ commitSha: headOf(its.h) }),
  })
  const { h, id, conversation } = begun
  its.h = h
  run = h.store.latestRun(id)!.id
  const seen = () => ({ view: viewOf(h, id), did: h.did, told: told(), log })
  await until(() => h.started.length === 1, seen, 60_000)
  expect(viewOf(h, id)?.line).toBe(LINE)
  expect(h.commits[0]!.changes).toEqual([
    { op: 'write', path: 'public/weeks.html', content: '<h1>Weeks</h1>\n' },
  ])
  const agent = await agentOf(run)
  expect(agent).toMatch(/^[0-9a-f]{64}$/)

  // They write as it builds, so pi goes on; then they stop it, and carry on.
  h.rounds.message(conversation, 'And a word count.')
  h.emit('build.succeeded', { buildId: 'build-1' })
  await until(() => viewOf(h, id)?.line === 'Adding the word count.', seen, 60_000)
  const pressed = Date.now()
  h.rounds.stop(conversation)
  await until(() => !h.hub.busy(id), seen, 10_000)
  expect(Date.now() - pressed).toBeLessThan(5_500)
  h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
  await until(() => h.started.length === 2, seen, 60_000)
  expect(await agentOf(run)).toBe(agent)
  expect(told()).toEqual([
    expect.stringContaining('/job/brief.md'),
    'They have written to us:\n\n> And a word count.',
    expect.stringContaining('Go on from where we were'),
  ])
  expect(h.commits.flatMap(({ changes }) => changes.map(({ path }) => path))).toEqual([
    'public/weeks.html',
    'public/count.html',
    // Their words, by our own commit, which pi's place took as its base.
    'docs/plan.md',
  ])
  h.emit('build.succeeded', { buildId: 'build-2' })
  await until(() => viewOf(h, id)?.status === 'done', seen, 20_000)
  // Done: its containers go.
  let left = agent
  for (let n = 0; n < 60 && left !== ''; n += 1) {
    await new Promise((done) => setTimeout(done, 500))
    left = await agentOf(run)
  }
  expect(left).toBe('')
  expect(gateway.asked).toEqual([])
}, 240_000)

it('the real pi keeps the brief’s prompt in its conversation’s file as we look for it, and begins a new one where the file has gone', async () => {
  const id = aRun()
  const events = { say: () => null, ask: async () => 'wait' as const, busy: () => {} }
  const piOn = (...more: string[]) => {
    const pipe = real.run(id, [
      ...['pi', '--mode', 'rpc', '--no-approve', '-nc'],
      ...['--session-dir', '/sessions', ...more],
    ])
    return { pipe, ...talk(pipe, events) }
  }
  const has = async (session: string) =>
    (await ran(real, id, 'grep', '-qF', `"${HAS_THE_BRIEF}`, session)).code === 0
  try {
    await real.up(id, {
      key: KEY,
      baseUrl: gateway.baseUrl,
      model: 'default-chat-large',
      stopped: () => false,
    })
    const first = piOn()
    const session = await first.session()
    expect(await has(session)).toBe(false)
    await first.prompt(BEGIN)
    first.pipe.end()
    await first.pipe.closed
    expect(await has(session)).toBe(true)

    await ran(real, id, 'rm', session)
    const again = piOn('--session', session)
    // No error, and the same name: only the file tells.
    expect(await again.session()).toBe(session)
    again.pipe.end()
    await again.pipe.closed
    expect(await has(session)).toBe(false)
  } finally {
    await real.down(id)
  }
}, 120_000)

/** The kit's own watch, looking twice a second where it looks once a minute. */
const quickly = (work: number) => {
  const lib = readFileSync(
    new URL('./kit/agent/lib/progress.ts', import.meta.url),
    'utf8',
  )
  const short = lib
    .replace('every: 60_000', 'every: 500')
    .replace('work: 1,', `work: ${work},`)
    .replace('bytes: 128 * 1024,', 'bytes: 2 * 1024,')
  expect(short).toContain(`work: ${work},`)
  expect(short).toContain('bytes: 2 * 1024,')
  expect(short).toContain('every: 500')
  return { path: `${PI}/lib/progress.ts`, bytes: Buffer.from(short) }
}

it('a command of the real pi that gets nowhere is ended, and pi goes on; any other is as it was', async () => {
  const id = aRun()
  const commands = [
    // Quotes, two lines, a pipe, a job left running, another folder, and an ending of its own.
    `cd /tmp && printf 'a "b"\\n' | tr a c\n(sleep 20 &) ; pwd; exit 3`,
    // Silent, and at work for longer than one that does nothing may take.
    `node -e "const t = Date.now(); while (Date.now() - t < 8000);" && echo worked`,
    `echo listening && node server.js`,
    // As it is started without a word: what it took to start is no work.
    `node server.js`,
    // Silent, slow, and next to no work: only the bytes tell. From the mirror, for longer than nothing may take.
    `curl -sf --limit-rate 300k -o /tmp/ts.tgz "$NPM_CONFIG_REGISTRY"typescript/-/typescript-5.9.3.tgz && echo came`,
  ]
  const asks = await pretendGateway((n) => {
    const command = commands[n]
    if (command === undefined)
      return [{ delta: { content: 'Went on.' } }, { delta: {}, finish_reason: 'stop' }]
    const call = {
      index: 0,
      id: `call-${n}`,
      type: 'function',
      function: { name: 'bash', arguments: JSON.stringify({ command }) },
    }
    return [{ delta: { tool_calls: [call] } }, { delta: {}, finish_reason: 'tool_calls' }]
  })
  const ends: string[] = []
  try {
    await real.up(id, {
      key: KEY,
      baseUrl: asks.baseUrl,
      model: 'default-chat-large',
      stopped: () => false,
    })
    // It ticks as a waiting app does, whose database is asked now and then how it is.
    const server = `require('node:http').createServer().listen(3000); setInterval(() => {}, 100)`
    await real.put(id, [quickly(0.1), { path: 'server.js', bytes: Buffer.from(server) }])
    const pipe = real.run(id, [
      ...['pi', '--mode', 'rpc', '--no-approve', '-nc'],
      ...['--session-dir', '/sessions'],
    ])
    const lines = (async function* () {
      for await (const line of pipe.lines) {
        if (line.startsWith('{"type":"tool_execution_end"')) {
          const { result } = JSON.parse(line) as {
            result: { content: { text: string }[] }
          }
          ends.push(result.content[0]!.text)
        }
        yield line
      }
    })()
    const pi = talk(
      { ...pipe, lines },
      { say: () => null, ask: async () => 'wait', busy: () => {} },
    )
    expect(await pi.prompt('Go.')).toMatchObject({ ended: 'settled', last: 'Went on.' })
    expect(ends[0]).toBe('c "b"\n/tmp\n\n\nCommand exited with code 3')
    expect(ends[1]).toBe('worked\n')
    expect(ends[2]).toMatch(
      /^listening\n[^]*printed nothing and did nothing[^]*run-app[^]*exited with code 124$/,
    )
    expect(ends[3]).toMatch(/^\s*\[This command printed nothing and did nothing/)
    expect(ends[4]).toBe('came\n')
    expect((await ran(real, id, 'pgrep', '-f', 'server.js')).lines).toEqual([])
    pipe.end()
    await pipe.closed
  } finally {
    await real.down(id)
    await asks.close()
  }
}, 120_000)
