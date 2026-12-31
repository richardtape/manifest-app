import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MIRROR } from './mirror.mjs'
import { PORTS } from './proxy.mjs'
import { roomHere, TODAY } from './room.env.mjs'

/** As one of the platform's closed rooms has it. */
const ROOM = {
  agentModels: 'http://door:4100/v1',
  appModels: 'http://door:4101/v1',
  mirror: 'http://door:4102/',
  database: 'mongodb://mongo:27017',
  models: ['a-model', 'default-embed'],
}
let folder: string
let file: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'kit-room-'))
  file = join(folder, 'room.json')
})
afterEach(() => rmSync(folder, { recursive: true }))

describe('where things are', () => {
  it('is what the file says', () => {
    writeFileSync(file, JSON.stringify({ ...ROOM, more: 'of a later server' }))
    expect(roomHere(file)).toEqual(ROOM)
    writeFileSync(file, JSON.stringify({ ...ROOM, models: null }))
    expect(roomHere(file).models).toBeNull()
  })

  it('with no file it is as beside our own proxy and database', () => {
    expect(roomHere(file)).toEqual({
      agentModels: `http://127.0.0.1:${PORTS.pi}/v1`,
      appModels: `http://127.0.0.1:${PORTS.app}/v1`,
      mirror: MIRROR,
      database: 'mongodb://127.0.0.1:27017',
      models: null,
    })
    expect(roomHere(file)).toEqual(TODAY)
  })

  it.each<[string, string]>([
    ['cut off', JSON.stringify(ROOM).slice(0, 60)],
    ['empty', ''],
    ['no object', 'null'],
    ['a list', '[]'],
    ...Object.keys(ROOM).map((name): [string, string] => [
      `without ${name}`,
      JSON.stringify({ ...ROOM, [name]: undefined }),
    ]),
    ['an address that is none', JSON.stringify({ ...ROOM, agentModels: 'door:4100' })],
    ['a mirror without its last /', JSON.stringify({ ...ROOM, mirror: 'http://door' })],
    ['a database that is none', JSON.stringify({ ...ROOM, database: 'http://mongo' })],
    ['models that are no list', JSON.stringify({ ...ROOM, models: 'a-model' })],
    ['a model without a name', JSON.stringify({ ...ROOM, models: [''] })],
  ])('a file that is %s is a fault, and never today’s addresses', (_, text) => {
    writeFileSync(file, text)
    expect(() => roomHere(file)).toThrow(file)
  })

  it('one that cannot be read is a fault too', () => {
    mkdirSync(file)
    expect(() => roomHere(file)).toThrow(file)
  })
})

describe('in-room, which starts a program in one of the platform’s rooms', () => {
  const IN_ROOM = fileURLToPath(new URL('./in-room', import.meta.url))
  /** With a `node` that is not one: what it says is npm's address, or how it fails. */
  const start = (node: string, ...command: string[]) => {
    writeFileSync(join(folder, 'node'), `#!/bin/sh\n${node}\n`, { mode: 0o755 })
    return spawnSync('sh', [IN_ROOM, ...command], {
      encoding: 'utf8',
      env: { PATH: `${folder}:${process.env['PATH']}`, KEPT: 'as it was' },
    })
  }
  const SAYS = 'echo "$*" >&2; echo http://door:4102/'
  const SHOWS = 'echo "$NPM_CONFIG_REGISTRY $KEPT"; printf "<%s>" "$@"; exit 7'

  it('has npm install from where the room says, and is then the program itself', () => {
    const done = start(SAYS, 'sh', '-c', SHOWS, 'sh', 'a  b', '')
    expect(done.stderr).toBe('/opt/manifest-pi/room.env.mjs mirror\n')
    expect(done.stdout).toBe('http://door:4102/ as it was\n<a  b><>')
    expect(done.status).toBe(7)
  })

  it('starts nothing when the room cannot say, or it was given nothing', () => {
    expect(start('echo no >&2; exit 1', 'echo', 'begun')).toMatchObject({
      status: 1,
      stdout: '',
      stderr: 'no\n',
    })
    expect(start(SAYS)).toMatchObject({ status: 2, stdout: '' })
  })

  it('is told by the kit’s own program, one address by its name', () => {
    const program = fileURLToPath(new URL('./room.env.mjs', import.meta.url))
    // There is no /job here: so these are today's.
    const says = (name: string) =>
      spawnSync(process.execPath, [program, name], { encoding: 'utf8' })
    expect(says('mirror')).toMatchObject({ status: 0, stdout: `${TODAY.mirror}\n` })
    expect(says('nothing')).toMatchObject({ status: 2, stdout: '' })
  })
})
