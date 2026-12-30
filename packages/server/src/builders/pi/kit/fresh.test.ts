import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  type PathLike,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fresh } from './fresh.mjs'
import { TODAY } from './room.env.mjs'

let folder: string
let home: string
/** Beside the home and not in it, as a volume of its own is. */
let its: string
let outside: string
const at = () => ({
  ...{ home, sessions: its, kit: join(folder, 'kit') },
  ...{ workspace: join(folder, 'app'), room: TODAY },
})
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'kit-fresh-'))
  home = join(folder, 'home')
  its = join(folder, 'sessions')
  outside = join(folder, 'outside')
  for (const one of ['home', 'sessions', 'kit', 'app', 'outside'])
    mkdirSync(join(folder, one))
  writeFileSync(join(folder, 'kit/settings.json'), 'ours')
  writeFileSync(join(folder, 'kit/models.json'), MODELS)
  writeFileSync(join(outside, 'kept'), 'as it was')
})
afterEach(() => {
  execFileSync('chmod', ['-R', 'u+rwx', folder])
  rmSync(folder, { recursive: true, force: true })
})
/** As the kit's own: it does not say where the model is. */
const MODELS = '{"providers":{"manifest":{"api":"x","models":[{"id":"one"}]}}}'
const SESSION = '{"type":"session","version":3,"id":"one"}\n{"type":"message"}\n'
const isMade = () => {
  expect(readdirSync(join(home, '.pi/agent'))).toEqual(['models.json', 'settings.json'])
  expect(readFileSync(join(home, '.pi/agent/settings.json'), 'utf8')).toBe('ours')
  expect(lstatSync(join(home, '.pi')).isDirectory()).toBe(true)
  expect(readdirSync(its)).toEqual([])
  expect(readdirSync(outside)).toEqual(['kept'])
  expect(readFileSync(join(outside, 'kept'), 'utf8')).toBe('as it was')
}

describe('pi’s own folder, whatever stands there', () => {
  it.each<[string, () => void]>([
    ['nothing', () => {}],
    ['a plain file', () => writeFileSync(join(home, '.pi'), 'hi')],
    ['a dangling link', () => symlinkSync(join(folder, 'nowhere'), join(home, '.pi'))],
    ['a link to a folder', () => symlinkSync(outside, join(home, '.pi'))],
    [
      'a link one deeper',
      () => {
        mkdirSync(join(home, '.pi'))
        symlinkSync(outside, join(home, '.pi/agent'))
      },
    ],
    [
      'a folder that is shut, with a file in it',
      () => {
        mkdirSync(join(home, '.pi/agent/x'), { recursive: true })
        writeFileSync(join(home, '.pi/agent/x/y'), 'y')
        chmodSync(join(home, '.pi/agent/x'), 0)
      },
    ],
    [
      'a shut .pi, and a shut home',
      () => {
        mkdirSync(join(home, '.pi/agent'), { recursive: true })
        chmodSync(join(home, '.pi'), 0)
        chmodSync(home, 0o500)
      },
    ],
    ['a shut folder of conversations', () => chmodSync(its, 0)],
    ['a link among them', () => symlinkSync(outside, join(its, 'a.jsonl'))],
  ])('%s: it is the kit’s own, and nothing is followed', (_, spoil) => {
    spoil()
    fresh(at())
    isMade()
    expect(readdirSync(home)).toEqual(['.pi'])
    fresh(at())
    isMade()
  })

  it('its model is where the room says, whatever it was before', () => {
    const says = () =>
      JSON.parse(readFileSync(join(home, '.pi/agent/models.json'), 'utf8')) as unknown
    const modelsAt = (baseUrl: string) => ({
      providers: { manifest: { api: 'x', models: [{ id: 'one' }], baseUrl } },
    })
    // As in a room, whose own first command runs before our server has written where things are.
    fresh(at())
    expect(says()).toEqual(modelsAt('http://127.0.0.1:4100/v1'))
    fresh({ ...at(), room: { ...TODAY, agentModels: 'http://door:4100/v1' } })
    expect(says()).toEqual(modelsAt('http://door:4100/v1'))
    expect(readFileSync(join(folder, 'kit/models.json'), 'utf8')).toBe(MODELS)
  })

  it('a workspace pi shut is opened, since no program could be started in it', () => {
    chmodSync(join(folder, 'app'), 0)
    fresh(at())
    expect(lstatSync(join(folder, 'app')).mode & 0o777).toBe(0o755)
  })
})

describe('pi’s conversations', () => {
  it('stay when they are plain files that begin as one does, a shut one too; nothing else does', () => {
    writeFileSync(join(its, 'a.jsonl'), SESSION)
    writeFileSync(join(its, 'cut.jsonl'), `${SESSION}{"type":"mess`)
    writeFileSync(join(its, 'shut.jsonl'), SESSION)
    chmodSync(join(its, 'shut.jsonl'), 0)
    writeFileSync(join(its, 'none.jsonl'), 'hello\n')
    writeFileSync(join(its, 'empty.jsonl'), '')
    writeFileSync(join(outside, 'theirs'), SESSION)
    symlinkSync(join(outside, 'theirs'), join(its, 'link.jsonl'))
    execFileSync('mkfifo', [join(its, 'pipe.jsonl')])
    mkdirSync(join(its, 'folder'))
    chmodSync(its, 0)
    fresh(at())
    expect(readdirSync(its).sort()).toEqual(['a.jsonl', 'cut.jsonl', 'shut.jsonl'])
    expect(readFileSync(join(its, 'cut.jsonl'), 'utf8')).toBe(`${SESSION}{"type":"mess`)
    expect(readFileSync(join(its, 'shut.jsonl'), 'utf8')).toBe(SESSION)
    expect(existsSync(join(outside, 'theirs'))).toBe(true)
  })

  /** As the container dies at the nth move from here. */
  const dies = (at: number) => {
    let moves = 0
    return (from: PathLike, to: PathLike) => {
      moves += 1
      if (moves === at) throw new Error('the container died')
      renameSync(from, to)
    }
  }
  it.each([1, 2, 3, 4])(
    'come back when the container died at move %s of them, and died there again',
    (n) => {
      for (const name of ['a.jsonl', 'b.jsonl']) writeFileSync(join(its, name), SESSION)
      for (let twice = 0; twice < 2; twice += 1)
        expect(() => fresh({ ...at(), rename: dies(n) })).toThrow('died')
      fresh(at())
      expect(readdirSync(its).sort()).toEqual(['a.jsonl', 'b.jsonl'])
      expect(readdirSync(home)).toEqual(['.pi'])
    },
  )

  it('never leave their own folder: the home is lost when a room stops, and they are not', () => {
    for (const name of ['a.jsonl', 'b.jsonl']) writeFileSync(join(its, name), SESSION)
    const seen: string[] = []
    const rename = (from: PathLike, to: PathLike) => {
      seen.push(from.toString(), to.toString())
      renameSync(from, to)
      if (seen.length === 6) throw new Error('the room stopped')
    }
    expect(() => fresh({ ...at(), rename })).toThrow('stopped')
    expect(seen.filter((path) => !path.startsWith(`${its}/`))).toEqual([])
    // The home was memory.
    rmSync(home, { recursive: true })
    mkdirSync(home)
    fresh(at())
    expect(readdirSync(its).sort()).toEqual(['a.jsonl', 'b.jsonl'])
  })

  it('one that pi has gone on with since is not put back as it was before', () => {
    writeFileSync(join(its, 'a.jsonl'), SESSION)
    // Set aside whole, and it died there; then the same name again.
    expect(() => fresh({ ...at(), rename: dies(2) })).toThrow('died')
    writeFileSync(join(its, 'a.jsonl'), `${SESSION}{"type":"more"}\n`)
    fresh(at())
    expect(readFileSync(join(its, 'a.jsonl'), 'utf8')).toContain('more')
  })

  it('are looked for in no folder that a link of ours by name leads to', () => {
    mkdirSync(join(outside, 'it'))
    chmodSync(join(outside, 'it'), 0o750)
    writeFileSync(join(outside, 'it/a.jsonl'), SESSION)
    // By each name of ours, where we look for it: one that a stop left behind, and pi can make them too.
    symlinkSync(outside, join(its, '.mfa-pi-talks-x'))
    symlinkSync(outside, join(its, '.mfa-pi-half'))
    mkdirSync(join(its, '.mfa-pi-talks-y'))
    symlinkSync(join(outside, 'it'), join(its, '.mfa-pi-talks-y/it'))
    symlinkSync(outside, join(home, '.mfa-pi-aside-x'))
    symlinkSync(outside, join(home, '.mfa-pi-half'))
    fresh(at())
    expect(readdirSync(its)).toEqual([])
    expect(readdirSync(home).sort()).toEqual(['.mfa-pi-half', '.pi'])
    expect(readdirSync(outside).sort()).toEqual(['it', 'kept'])
    expect(readFileSync(join(outside, 'it/a.jsonl'), 'utf8')).toBe(SESSION)
    expect(lstatSync(join(outside, 'it')).mode & 0o777).toBe(0o750)
  })

  it('stay, and all else goes, when Docker cannot move one by its name, and it is copied', () => {
    mkdirSync(join(its, 'folder/deep'), { recursive: true })
    writeFileSync(join(its, 'folder/deep/x'), 'x')
    chmodSync(join(its, 'folder/deep'), 0)
    writeFileSync(join(its, 'a.jsonl'), SESSION)
    writeFileSync(join(its, 'none.jsonl'), 'hello\n')
    symlinkSync(outside, join(its, 'link'))
    execFileSync('mkfifo', [join(its, 'pipe')])
    const isAside = (path: PathLike) => path.toString().includes('/.mfa-pi-talks-')
    let crossed = 0
    fresh({
      ...at(),
      rename(from, to) {
        if (isAside(from) !== isAside(to)) {
          crossed += 1
          throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' })
        }
        renameSync(from, to)
      },
    })
    expect(crossed).toBeGreaterThan(1)
    expect(readdirSync(its)).toEqual(['a.jsonl'])
    expect(readFileSync(join(its, 'a.jsonl'), 'utf8')).toBe(SESSION)
    expect(readdirSync(home)).toEqual(['.pi'])
    expect(readdirSync(outside)).toEqual(['kept'])
  })
})
