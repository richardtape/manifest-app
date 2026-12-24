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

let folder: string
let home: string
let outside: string
const at = () => ({ home, kit: join(folder, 'kit'), workspace: join(folder, 'app') })
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'kit-fresh-'))
  home = join(folder, 'home')
  outside = join(folder, 'outside')
  for (const one of ['home', 'kit', 'app', 'outside']) mkdirSync(join(folder, one))
  writeFileSync(join(folder, 'kit/settings.json'), 'ours')
  writeFileSync(join(outside, 'kept'), 'as it was')
})
afterEach(() => {
  execFileSync('chmod', ['-R', 'u+rwx', folder])
  rmSync(folder, { recursive: true, force: true })
})
const SESSION = '{"type":"session","version":3,"id":"one"}\n{"type":"message"}\n'
const isMade = () => {
  expect(readdirSync(join(home, '.pi/agent'))).toEqual(['settings.json'])
  expect(readFileSync(join(home, '.pi/agent/settings.json'), 'utf8')).toBe('ours')
  expect(lstatSync(join(home, '.pi')).isDirectory()).toBe(true)
  expect(lstatSync(join(home, 'sessions')).isDirectory()).toBe(true)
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
    ['sessions that are a file', () => writeFileSync(join(home, 'sessions'), 'hi')],
    ['sessions that are a link', () => symlinkSync(outside, join(home, 'sessions'))],
  ])('%s: it is the kit’s own, and nothing is followed', (_, spoil) => {
    spoil()
    fresh(at())
    isMade()
    expect(readdirSync(home).sort()).toEqual(['.pi', 'sessions'])
    fresh(at())
    isMade()
  })

  it('a workspace pi shut is opened, since no program could be started in it', () => {
    chmodSync(join(folder, 'app'), 0)
    fresh(at())
    expect(lstatSync(join(folder, 'app')).mode & 0o777).toBe(0o755)
  })
})

describe('pi’s conversations', () => {
  it('stay when they are plain files that begin as one does, a shut one too; nothing else does', () => {
    const its = join(home, 'sessions')
    mkdirSync(its)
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
      const its = join(home, 'sessions')
      mkdirSync(its)
      for (const name of ['a.jsonl', 'b.jsonl']) writeFileSync(join(its, name), SESSION)
      for (let twice = 0; twice < 2; twice += 1)
        expect(() => fresh({ ...at(), rename: dies(n) })).toThrow('died')
      fresh(at())
      expect(readdirSync(its).sort()).toEqual(['a.jsonl', 'b.jsonl'])
      expect(readdirSync(home).sort()).toEqual(['.pi', 'sessions'])
    },
  )

  it('one that pi has gone on with since is not put back as it was before', () => {
    const its = join(home, 'sessions')
    mkdirSync(its)
    writeFileSync(join(its, 'a.jsonl'), SESSION)
    // Set aside whole, and it died there; then the same name again.
    expect(() => fresh({ ...at(), rename: dies(2) })).toThrow('died')
    mkdirSync(its, { recursive: true })
    writeFileSync(join(its, 'a.jsonl'), `${SESSION}{"type":"more"}\n`)
    fresh(at())
    expect(readFileSync(join(its, 'a.jsonl'), 'utf8')).toContain('more')
  })

  it('stay, and all else goes, when they are kept on another file system', () => {
    const its = join(home, 'sessions')
    mkdirSync(join(its, 'folder/deep'), { recursive: true })
    writeFileSync(join(its, 'folder/deep/x'), 'x')
    chmodSync(join(its, 'folder/deep'), 0)
    writeFileSync(join(its, 'a.jsonl'), SESSION)
    writeFileSync(join(its, 'none.jsonl'), 'hello\n')
    symlinkSync(outside, join(its, 'link'))
    execFileSync('mkfifo', [join(its, 'pipe')])
    const inIts = (path: PathLike) => path.toString().startsWith(`${its}/`)
    let crossed = 0
    fresh({
      ...at(),
      rename(from, to) {
        if (inIts(from) !== inIts(to)) {
          crossed += 1
          throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' })
        }
        renameSync(from, to)
      },
    })
    expect(crossed).toBeGreaterThan(1)
    expect(readdirSync(its)).toEqual(['a.jsonl'])
    expect(readFileSync(join(its, 'a.jsonl'), 'utf8')).toBe(SESSION)
    expect(readdirSync(home).sort()).toEqual(['.pi', 'sessions'])
    expect(readdirSync(outside)).toEqual(['kept'])
  })
})
