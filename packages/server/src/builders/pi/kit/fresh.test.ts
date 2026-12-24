import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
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
})
