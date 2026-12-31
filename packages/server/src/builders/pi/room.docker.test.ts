import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { dockerCommand } from './docker.js'
import { aRun, docker } from './docker.testing.js'
import { kitHere } from './kit-hash.mjs'

/**
 * THE IMAGE AS ONE OF THE PLATFORM'S CLOSED ROOMS RUNS IT, with no platform: its own command, a root that is
 * read-only, a home and a /tmp in memory, three volumes, no capability, and here no network at all. The platform's
 * side is manifest's runtime/rooms/docker (specs.ts and files.ts), whose arguments these are.
 */
const id = aRun()
const agent = `mfa-pi-${id}-room`
const volumeOf = (kept: string) => `mfa-pi-${id}-${kept}`
const KEPT = ['work', 'sessions', 'job']
const LABELS = ['--label', 'manifest-app.builder=pi', '--label', `manifest-app.run=${id}`]
const MEMORY = 'rw,nosuid,nodev,size=1024m,exec,uid=1001,gid=1001,mode=0700'
const MODELS = '/home/agent/.pi/agent/models.json'
const ROOM = {
  agentModels: 'http://door:4100/v1',
  appModels: 'http://door:4101/v1',
  mirror: 'http://door:4102/',
  database: 'mongodb://mongo:27017',
  models: ['room-chat'],
}

/** A program of the room's, as pi's user: what it printed, or what it said as it failed, thrown. */
const inside = (...command: string[]) =>
  docker('exec', '--user', '1001:1001', '-w', '/workspace', agent, ...command)
const sh = (script: string) => inside('sh', '-c', script)
const isMarked = () =>
  vi.waitFor(() => inside('test', '-e', '/tmp/.fresh'), {
    timeout: 20_000,
    interval: 100,
  })

const BLOCK = 512
/** A file of a tar as the platform writes it, a name of over 100 bytes in GNU's way. */
function entry(path: string, text: string, type = '0'): string {
  if (type === '0' && path.length > 100)
    return entry('././@LongLink', `${path}\0`, 'L') + entry(path.slice(0, 100), text)
  const octal = (value: number, length: number) =>
    `${value.toString(8).padStart(length - 1, '0')}\0`
  const [mode, nobody] = [octal(0o644, 8), octal(0, 8)]
  const before = path.padEnd(100, '\0') + mode + nobody + nobody
  const its = `${before}${octal(text.length, 12)}${octal(0, 12)}`
  const after = `${type}${'\0'.repeat(100)}ustar  \0`.padEnd(BLOCK - 156, '\0')
  const sum = Buffer.from(`${its}        ${after}`).reduce((all, byte) => all + byte, 0)
  const body = text.padEnd(Math.ceil(text.length / BLOCK) * BLOCK, '\0')
  return `${its}${octal(sum, 7)} ${after}${body}`
}
/** By the platform's own command: /job as root, which has no capability, and the rest as pi's user. */
async function put(folder: string, files: Record<string, string>) {
  const tar = Object.entries(files).map(([path, text]) => entry(path, text))
  const user = folder === '/job' ? '0' : '1001'
  const unpack = 'umask 022; exec tar -x -o -f - -C "$1"'
  const said = await dockerCommand().ask(
    ['exec', '-i', '--user', user, agent, '/bin/sh', '-c', unpack, 'sh', folder],
    { input: `${tar.join('')}${'\0'.repeat(BLOCK * 2)}` },
  )
  expect(said).toEqual({ code: 0, out: '', why: '' })
}
const modelsAt = async () =>
  (JSON.parse(await inside('cat', MODELS)) as { providers: { manifest: object } })
    .providers.manifest

beforeAll(async () => {
  for (const kept of KEPT) await docker('volume', 'create', ...LABELS, volumeOf(kept))
  await docker(
    ...['run', '-d', '--init', '--pull', 'never', '--name', agent, ...LABELS],
    ...['--read-only', '--tmpfs', `/tmp:${MEMORY}`, '--tmpfs', `/home/agent:${MEMORY}`],
    ...['--cap-drop', 'ALL', '--security-opt', 'no-new-privileges'],
    ...['--user', '1001:1001', '--network', 'none'],
    ...['--memory', '4g', '--pids-limit', '1024'],
    ...['--mount', `type=volume,source=${volumeOf('work')},target=/workspace`],
    ...['--mount', `type=volume,source=${volumeOf('sessions')},target=/sessions`],
    ...['--mount', `type=volume,source=${volumeOf('job')},target=/job,volume-nocopy`],
    kitHere().image,
  )
  await isMarked()
}, 60_000)
afterAll(async () => {
  await docker('rm', '-f', agent)
  await docker('volume', 'rm', ...KEPT.map(volumeOf))
}, 60_000)

it('its own command makes pi’s folder before anything is written in /job, and stays up', async () => {
  expect(await modelsAt()).toMatchObject({ baseUrl: 'http://127.0.0.1:4100/v1' })
  expect(await sh('ls /home/agent/.pi/agent')).toBe(
    'APPEND_SYSTEM.md\nextensions\nlib\nmodels.json\nsettings.json',
  )
  expect(await docker('inspect', '--format', '{{.State.Status}}', agent)).toBe('running')
  expect(await docker('logs', agent)).toBe('')
  expect(
    await docker('image', 'inspect', '--format', '{{.Config.Volumes}}', kitHere().image),
  ).toBe('map[]')
})

it('pi writes in its app and its conversations, and never in /job or the image', async () => {
  expect(
    await sh(
      'id -u; for d in /workspace /sessions /home/agent /tmp /job /opt/manifest-pi /; do if (echo x > $d/try) 2>/dev/null; then echo "$d"; rm $d/try; fi; done',
    ),
  ).toBe('1001\n/workspace\n/sessions\n/home/agent\n/tmp')
})

it('takes files by the platform’s own tar, one of a long name among them', async () => {
  const long = `${'a-folder-of-the-app/'.repeat(7)}${'x'.repeat(60)}.js`
  expect(long.length).toBeGreaterThan(200)
  await put('/workspace', { 'server.js': 'old', [long]: 'long' })
  await put('/workspace', { 'server.js': 'new' })
  expect(await inside('cat', 'server.js', long)).toBe('newlong')
  expect(await inside('stat', '-c', '%u %a', long)).toBe('1001 644')
  await put('/job', { 'room.json': JSON.stringify(ROOM) })
  expect(await inside('stat', '-c', '%u %a', '/job/room.json')).toBe('0 644')
})

it('told where things are, pi’s folder, npm and the app under trial go there', async () => {
  await put('/job', { 'room.json': JSON.stringify(ROOM) })
  await inside('node', '/opt/manifest-pi/fresh.mjs')
  expect(await modelsAt()).toMatchObject({
    baseUrl: ROOM.agentModels,
    api: 'openai-completions',
  })
  const inRoom = (...command: string[]) => inside('/opt/manifest-pi/in-room', ...command)
  expect(await inRoom('npm', 'config', 'get', 'registry')).toBe(ROOM.mirror)
  expect(await inRoom('pi', '--version')).toBe('1.10.0')

  const shows = [
    'LLM_ENDPOINT',
    'LLM_DEFAULT_MODEL',
    'MONGODB_URI',
    'NPM_CONFIG_REGISTRY',
  ]
  await put('/workspace', {
    'manifest.yaml':
      'name: an-app\nservices:\n  - { type: mongo, version: "7", name: db }\nai:\n  models: [default-chat]\n',
    'node_modules/x/index.js': '',
    'server.js': `console.log(${JSON.stringify(shows)}.map((one) => String(process.env[one])).join(' '))
require('node:http').createServer((_, res) => res.end('ok')).listen(process.env.PORT)`,
  })
  expect(await inRoom('run-app')).toContain('answers 200')
  expect(await inRoom('run-app', 'logs')).toBe(
    'http://door:4101/v1 room-chat mongodb://mongo:27017 undefined',
  )
  expect(await inRoom('run-app', 'start', '--no-ai')).toContain('answers 200')
  expect(await inRoom('run-app', 'logs')).toBe(
    'http://127.0.0.1:9/v1 room-chat mongodb://mongo:27017 undefined',
  )
  await inRoom('run-app', 'stop')
}, 60_000)

it('a stop and a start: the home is new, and pi’s conversations and its app are there', async () => {
  await put('/job', { 'room.json': JSON.stringify(ROOM) })
  await sh(
    `echo '{"type":"session","id":"one"}' > /sessions/kept.jsonl; echo no > /sessions/none.jsonl; echo x > /home/agent/lost; echo work > work.js`,
  )
  await docker('stop', '-t', '5', agent)
  await docker('start', agent)
  await isMarked()
  expect(await sh('ls -A /sessions; ls /home/agent; cat work.js')).toBe(
    'kept.jsonl\nwork',
  )
  // Written before this start, so its own command has it.
  expect(await modelsAt()).toMatchObject({ baseUrl: ROOM.agentModels })
}, 60_000)

it('a room.json that is not right: no mark, and our log says why, until a right one is written', async () => {
  await put('/job', { 'room.json': JSON.stringify(ROOM).slice(0, 40) })
  await expect(inside('/opt/manifest-pi/in-room', 'echo', 'begun')).rejects.toThrow(
    '/job/room.json is no JSON',
  )
  await docker('restart', '-t', '5', agent)
  await vi.waitFor(
    async () => {
      const said = await dockerCommand().ask(['logs', agent])
      // It says so at each try: in one line, and nothing beside it.
      expect([...new Set(said.why.trimEnd().split('\n'))]).toEqual([
        'fresh.mjs: /job/room.json is no JSON',
      ])
    },
    { timeout: 20_000, interval: 200 },
  )
  await expect(inside('test', '-e', '/tmp/.fresh')).rejects.toThrow()
  await put('/job', { 'room.json': JSON.stringify(ROOM) })
  await isMarked()
  expect(await modelsAt()).toMatchObject({ baseUrl: ROOM.agentModels })
}, 60_000)

it('a page that draws with WebGL is drawn there, so pi sees what it makes', async () => {
  // As SYSTEM.md has pi start the browser. The middle of the picture is what the page drew: red.
  const script = `
    const { chromium } = require('playwright-core')
    chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox', '--disable-dev-shm-usage'], timeout: 20000 })
      .then(async (browser) => {
        const page = await browser.newPage()
        const drawn = await page.evaluate(() => {
          const gl = document.createElement('canvas').getContext('webgl2')
          if (gl === null) return 'nothing'
          gl.clearColor(1, 0, 0, 1)
          gl.clear(gl.COLOR_BUFFER_BIT)
          const pixel = new Uint8Array(4)
          gl.readPixels(10, 10, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
          return [...pixel].join()
        })
        await browser.close()
        console.log(drawn)
      })`
  expect(await inside('node', '-e', script)).toBe('255,0,0,255')
}, 60_000)
