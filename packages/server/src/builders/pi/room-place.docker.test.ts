import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Rooms } from '../rooms.js'
import { dockerCommand } from './docker.js'
import { aRun, docker, ran, sh } from './docker.testing.js'
import { kitHere } from './kit-hash.mjs'
import { linesOf } from './lines.js'
import { SESSIONS } from './paths.js'
import { given } from './place.testing.js'
import { roomPlace } from './room-place.js'

/**
 * `roomPlace` WITH THE REAL IMAGE AND ITS KIT, and no platform: a container as the platform runs one
 * (room.docker.test.ts), and `Rooms` over it by `docker exec`, as the platform does it. So the commands that an `up`
 * and an end are made of are run here; what the platform answers is for the tests on its mock.
 */
const id = aRun()
const agent = `mfa-pi-${id}-room`
const LABELS = ['--label', 'manifest-app.builder=pi', '--label', `manifest-app.run=${id}`]
const MEMORY = 'rw,nosuid,nodev,size=1024m,exec,uid=1001,gid=1001,mode=0700'
const KEPT = { work: '/workspace', sessions: SESSIONS, job: '/job' }
const FOLDERS = { workspace: '/workspace', job: '/job', home: '/home/agent' }

const isRunning = async () =>
  (await docker('inspect', '--format', '{{.State.Running}}', agent)) === 'true'
const rooms: Rooms = {
  async open() {
    await docker('start', agent)
    return { state: 'as-it-was' }
  },
  runs: isRunning,
  set: async () => undefined,
  async put(where, files) {
    for (const { path, bytes } of files) {
      const to = `${FOLDERS[where]}/${path}`
      const user = where === 'job' ? '0' : '1001'
      const said = await dockerCommand().ask(
        [
          ...['exec', '-i', '--user', user, agent, 'sh', '-c'],
          ...['mkdir -p "$(dirname "$1")" && cat > "$1"', 'sh', to],
        ],
        { input: bytes.toString('utf8') },
      )
      // As the platform says what Docker could not do.
      if (said.code !== 0) throw new PlatformRefusal('ROOM_ENGINE', 500)
    }
  },
  run(command) {
    const child = dockerCommand().open([
      ...['exec', '-i', '--user', '1001:1001', '-w', '/workspace', agent, ...command],
    ])
    return {
      write: (line) => child.write(`${line}\n`),
      lines: linesOf(child.out),
      closed: child.gone,
      end() {
        child.end()
        // The platform drops the talk of one that does not go.
        setTimeout(() => child.kill(), 2_000).unref()
      },
    }
  },
  door: () => () => undefined,
  rest: async () => void (await docker('stop', '-t', '5', agent)),
  remove: async () => void (await docker('rm', '-f', agent)),
}
const log = vi.fn<(line: string) => void>()
const place = roomPlace({ log })(rooms)
/** The programs in there that have these words in their command. */
const at = async (words: string) =>
  (await docker('exec', agent, 'ps', '-o', 'args'))
    .split('\n')
    .filter((line) => line.includes(words))

beforeAll(async () => {
  await docker(
    ...['create', '--init', '--pull', 'never', '--name', agent, ...LABELS],
    ...['--read-only', '--tmpfs', `/tmp:${MEMORY}`, '--tmpfs', `/home/agent:${MEMORY}`],
    ...['--cap-drop', 'ALL', '--security-opt', 'no-new-privileges'],
    ...['--user', '1001:1001', '--network', 'none'],
    ...['--memory', '4g', '--pids-limit', '1024'],
    // Unnamed: they go with their container.
    ...Object.entries(KEPT).flatMap(([kept, target]) => [
      '--mount',
      `type=volume,target=${target}${kept === 'job' ? ',volume-nocopy' : ''}`,
    ]),
    kitHere().image,
  )
}, 60_000)
afterAll(async () => {
  await docker('rm', '-f', '-v', agent)
}, 60_000)

it('up: pi’s folder is made for the room, and a program has npm’s mirror and our mark', async () => {
  expect(await place.up(id, given())).toBe('as-it-was')
  const said = await sh(
    place,
    id,
    'grep -o "http://door[^\\"]*" ~/.pi/agent/models.json; echo "$NPM_CONFIG_REGISTRY"; echo "${MFA_PI_PROGRAM%%.*}"; pwd',
  )
  expect(said).toEqual({
    lines: ['http://door:4100/v1', 'http://door:4102/', 'other', '/workspace'],
    code: 0,
  })
  expect(log).not.toHaveBeenCalled()
}, 60_000)

it('an end takes what the program started along, and the room goes on', async () => {
  const pipe = place.run(id, ['sh', '-c', 'sleep 1111 & echo here; sleep 1111'])
  for await (const line of pipe.lines) if (line === 'here') break
  expect(await at('sleep 1111')).not.toEqual([])
  const from = Date.now()
  pipe.end()
  expect(await pipe.closed).toBe(137)
  expect(Date.now() - from).toBeLessThan(5_000)
  expect(await at('sleep 1111')).toEqual([])
  expect(await isRunning()).toBe(true)
}, 60_000)

/** pi itself, until it answers. */
async function pi() {
  const pipe = place.run(id, [
    ...['pi', '--mode', 'rpc', '--no-approve', '-nc', '--session-dir', SESSIONS],
  ])
  pipe.write('{"id":"1","type":"get_state"}')
  for await (const line of pipe.lines) if (line.includes('"sessionFile"')) break
  return pipe
}

/** The app under trial, as pi starts it. */
async function startApp() {
  await place.put(id, [
    { path: 'manifest.yaml', bytes: Buffer.from('name: an-app\n') },
    { path: 'node_modules/x/index.js', bytes: Buffer.from('') },
    {
      path: 'server.js',
      bytes: Buffer.from(
        `require('node:http').createServer((_, res) => res.end('ok')).listen(process.env.PORT)`,
      ),
    },
  ])
  expect((await ran(place, id, 'run-app')).lines.join()).toContain('answers 200')
}

it('a second pi begins once the first has gone; and an up ends all of ours, and the app, in a room that runs', async () => {
  const first = await pi()
  const second = await pi()
  expect(await first.closed).toBe(137)
  // `--mode rpc` is in the shell's own words too, until it has become pi.
  expect(await at('sh -c node')).toEqual([])
  expect(await at('ended.mjs')).toEqual([])

  await startApp()
  const other = place.run(id, ['sleep', '2222'])
  await expect.poll(() => at('sleep 2222')).not.toEqual([])
  expect(await at('server.js')).not.toEqual([])

  expect(await place.up(id, given())).toBe('as-it-was')
  expect(await second.closed).toBe(137)
  expect(await other.closed).toBe(137)
  for (const one of ['server.js', 'sleep 2222', 'rpc']) expect(await at(one)).toEqual([])
  expect(log).not.toHaveBeenCalled()
}, 90_000)

it('a rest, and an up again: what was in the workspace is there', async () => {
  await place.rest(id)
  expect(await isRunning()).toBe(false)
  expect(await place.up(id, given())).toBe('as-it-was')
  expect((await sh(place, id, 'ls')).lines).toEqual([
    'manifest.yaml',
    'node_modules',
    'server.js',
  ])
}, 60_000)

/** All that runs in there, by its command; without the `ps` that looks. */
const all = async () =>
  (await docker('exec', agent, 'ps', '-o', 'args'))
    .split('\n')
    .slice(1)
    .filter((line) => !line.startsWith('ps '))
const KEEPS_IT_UP = [expect.stringMatching(/docker-init/), 'sleep infinity']
/** With no mark of ours, in a session of its own, and its own parent gone. */
const hidden = (script: string) =>
  `setsid env -u MFA_PI_PROGRAM sh -c '${script}' >/dev/null 2>&1 </dev/null &`

it.each([
  ['the app, with its number taken away', 'rm /tmp/run-app.pid', 'server.js'],
  [
    'the app, with a folder where its number was',
    'rm /tmp/run-app.pid; mkdir -p /tmp/run-app.pid/x',
    'server.js',
  ],
  ['a program that hid', hidden('sleep 3333'), 'sleep 3333'],
  [
    'one that has the name of what keeps the room up',
    hidden('exec sleep infinity'),
    'sleep infinity',
  ],
  [
    'one that starts others as fast as it can',
    hidden('while :; do sleep 0.0444 & done'),
    'sleep 0.0444',
  ],
  [
    'one that starts another and goes, again and again',
    `echo 'sh /tmp/runs-away & sh /tmp/runs-away &' > /tmp/runs-away-2; echo 'sh /tmp/runs-away &' > /tmp/runs-away; ${hidden('sh /tmp/runs-away')}`,
    'runs-away',
  ],
])(
  'an up ends %s, in a room that runs, which goes on',
  async (_what, script, words) => {
    // Whatever the one before this left goes with the room.
    await place.rest(id)
    await place.up(id, given())
    await startApp()
    await ran(place, id, 'bash', '-c', script)
    await expect.poll(() => at(words)).not.toEqual([])
    const began = await docker('inspect', '--format', '{{.State.StartedAt}}', agent)

    expect(await place.up(id, given())).toBe('as-it-was')
    expect(await all()).toEqual(KEEPS_IT_UP)
    expect(await docker('inspect', '--format', '{{.State.StartedAt}}', agent)).toBe(began)
    // What it left behind is in nobody's way, and the room can be stopped in order.
    await startApp()
    expect(log).not.toHaveBeenCalled()
  },
  90_000,
)

it('and it is stopped in order after that: what keeps it up was let go on', async () => {
  await place.up(id, given())
  const from = Date.now()
  await place.rest(id)
  expect(Date.now() - from).toBeLessThan(4_000)
}, 60_000)

it('a room so full that nothing more can be started in it is stopped, and is well at the next try', async () => {
  await place.up(id, given())
  await ran(place, id, 'bash', '-c', hidden('while :; do sleep 4444 & done'))
  await expect
    .poll(async () => (await dockerCommand().ask(['exec', agent, 'true'])).code, {
      timeout: 20_000,
    })
    .not.toBe(0)
  await expect(place.up(id, given())).rejects.toMatchObject({
    needs: { kind: 'rooms' },
  })
  expect(await isRunning()).toBe(false)
  expect(log).toHaveBeenCalledTimes(1)
  log.mockClear()
  expect(await place.up(id, given())).toBe('as-it-was')
  expect(await all()).toEqual(KEEPS_IT_UP)
}, 90_000)

it('with no init, where the command is process 1 itself, nothing passes for it', async () => {
  const bare = `${agent}-bare`
  const inBare = (...command: string[]) => docker('exec', bare, ...command)
  await docker(
    ...['run', '-d', '--pull', 'never', '--name', bare, ...LABELS, '--network', 'none'],
    ...[kitHere().image, 'sleep', 'infinity'],
  )
  try {
    await inBare('sh', '-c', hidden('sleep 5555'))
    await inBare('node', '/opt/manifest-pi/ended.mjs', '--all')
    const left = (await inBare('ps', '-o', 'stat,args')).split('\n').slice(1)
    // Nobody is there to notice that one has ended.
    expect(left.filter((line) => !/^Z|ps -o/.test(line))).toEqual([
      expect.stringMatching(/^S\S* +sleep infinity$/),
    ])
  } finally {
    await docker('rm', '-f', bare)
  }
}, 60_000)
