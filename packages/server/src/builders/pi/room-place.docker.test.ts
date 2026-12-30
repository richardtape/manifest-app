import { afterAll, beforeAll, expect, it, vi } from 'vitest'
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
      expect(said).toMatchObject({ code: 0, why: '' })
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

it('a second pi begins once the first has gone; and an up ends all of ours, and the app, in a room that runs', async () => {
  const first = await pi()
  const second = await pi()
  expect(await first.closed).toBe(137)
  // `--mode rpc` is in the shell's own words too, until it has become pi.
  expect(await at('sh -c node')).toEqual([])
  expect(await at('ended.mjs')).toEqual([])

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
