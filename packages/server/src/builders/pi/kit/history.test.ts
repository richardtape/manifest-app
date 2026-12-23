import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { begin, merge } from './history.mjs'
import { MIRROR } from './mirror.mjs'

const [OLD, NEW] = ['a'.repeat(40), 'b'.repeat(40)]
type Files = Record<string, string | Buffer>
let folder: string
let app: string
let job: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'kit-history-'))
  app = join(folder, 'app')
  job = join(folder, 'job')
  for (const one of ['app', 'job/files', 'job/apps', 'tmp'])
    mkdirSync(join(folder, one), { recursive: true })
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

const at = () => ({ app, job, git: 'git', scratch: join(folder, 'tmp') })
/** The app at one commit, as our server puts it in /job. */
function commit(name: string, files: Files) {
  const list = Object.entries(files).map(([path, text]) => {
    const hash = createHash('sha256').update(text).digest('hex')
    writeFileSync(join(job, 'files', hash), text)
    return [path, hash]
  })
  writeFileSync(
    join(job, 'apps', `${name}.json`),
    JSON.stringify(Object.fromEntries(list)),
  )
}
const write = (path: string, text: string | Buffer) => {
  mkdirSync(dirname(join(app, path)), { recursive: true })
  writeFileSync(join(app, path), text)
}
const read = (path: string) => readFileSync(join(app, path), 'utf8')
const files = () =>
  readdirSync(app, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name).slice(app.length + 1))
    .filter((path) => !path.startsWith('.git/'))
    .sort()
const git = (...args: string[]) =>
  execFileSync('git', ['-C', app, ...args], { encoding: 'utf8' }).trim()
/** pi began on `before`; what it wrote is `mine`; the app is now `after`. */
function meet(before: Files, mine: (() => void) | Files, after: Files) {
  commit(OLD, before)
  begin(OLD, at())
  if (typeof mine === 'function') mine()
  else for (const [path, text] of Object.entries(mine)) write(path, text)
  commit(NEW, after)
  return merge(OLD, NEW, at())
}

describe('begin', () => {
  it('leaves the app’s files and nothing else, as the first commit', () => {
    write('left/over.js', 'from a time we did not finish')
    commit(OLD, { 'server.js': 'one\n', '.gitignore': 'dist/\n', 'dist/kept.js': 'k\n' })
    begin(OLD, at())
    expect(files()).toEqual(['.gitignore', 'dist/kept.js', 'server.js'])
    expect(git('log', '--format=%an %s')).toBe('Manifest The app as it was given to us')
    expect(git('status', '--porcelain')).toBe('')
    expect(git('ls-files').split('\n')).toContain('dist/kept.js')
    write('server.js', 'two\n')
    expect(git('diff', '--stat')).toContain('server.js')
    expect(readdirSync(join(folder, 'tmp'))).toEqual([])
  })
})

describe('somebody else’s commit, brought in', () => {
  it('keeps both sides’ edits to different files, new and deleted ones too', () => {
    const said = meet(
      { 'a.js': 'a\n', 'b.js': 'b\n', 'gone.js': 'g\n', 'ours-gone.js': 'o\n' },
      () => {
        write('a.js', 'a, ours\n')
        write('new-ours.js', 'n\n')
        rmSync(join(app, 'ours-gone.js'))
      },
      { 'a.js': 'a\n', 'b.js': 'b, theirs\n', 'ours-gone.js': 'o\n', 'x/new.js': 't\n' },
    )
    expect(said).toEqual({ overlaps: [] })
    expect(files()).toEqual(['a.js', 'b.js', 'new-ours.js', 'x/new.js'])
    expect(read('a.js')).toBe('a, ours\n')
    expect(read('b.js')).toBe('b, theirs\n')
  })

  const lines = (...changed: [number, string][]) =>
    Array.from({ length: 20 }, (_, n) => new Map(changed).get(n) ?? `line ${n}`).join(
      '\n',
    ) + '\n'

  it('both sides in one file, apart: merged, and no overlap', () => {
    const said = meet(
      { 'a.js': lines() },
      { 'a.js': lines([1, 'ours']) },
      { 'a.js': lines([18, 'theirs']) },
    )
    expect(said).toEqual({ overlaps: [] })
    expect(read('a.js')).toBe(lines([1, 'ours'], [18, 'theirs']))
  })

  it('both sides in the same lines: named, with both between markers', () => {
    const said = meet({ 'a.js': 'x\n' }, { 'a.js': 'ours\n' }, { 'a.js': 'theirs\n' })
    expect(said).toEqual({ overlaps: ['a.js'] })
    expect(read('a.js')).toMatch(/^<<<<<<<[^]*\nours\n=+\ntheirs\n>>>>>>>/)
  })

  it('a new file of the same name on both sides: named, with both', () => {
    expect(meet({}, { 'a.js': 'ours\n' }, { 'a.js': 'theirs\n' }).overlaps).toEqual([
      'a.js',
    ])
    expect(read('a.js')).toMatch(/ours[^]*theirs/)
  })

  it('deleted on one side and edited on the other: the edited one stays, and is named', () => {
    const said = meet(
      { 'a.js': 'a\n', 'b.js': 'b\n' },
      () => {
        rmSync(join(app, 'a.js'))
        write('b.js', 'ours\n')
      },
      { 'a.js': 'theirs\n' },
    )
    expect(said.overlaps).toEqual(['a.js', 'b.js'])
    expect(read('a.js')).toBe('theirs\n')
    expect(read('b.js')).toBe('ours\n')
  })

  it('a picture both changed: ours stays, it is named, and theirs is in the history', () => {
    const picture = (n: number) => Buffer.from([0x89, 0x50, 0, n])
    const said = meet(
      { 'p.png': picture(1) },
      { 'p.png': picture(2) },
      { 'p.png': picture(3) },
    )
    expect(said.overlaps).toEqual(['p.png'])
    expect(readFileSync(join(app, 'p.png'))).toEqual(picture(2))
    expect(execFileSync('git', ['-C', app, 'show', 'HEAD:p.png'])).toEqual(picture(3))
  })

  it('a link, or a folder, where theirs has a file: left as it is, never followed, and named', () => {
    const outside = join(folder, 'outside')
    writeFileSync(outside, 'not the app’s')
    const said = meet(
      { 'a.js': 'a\n', 'b.js': 'b\n', 'c/d.js': 'd\n' },
      () => {
        rmSync(join(app, 'a.js'))
        symlinkSync(outside, join(app, 'a.js'))
        rmSync(join(app, 'b.js'))
        write('b.js/in.js', 'ours\n')
        rmSync(join(app, 'c'), { recursive: true })
        symlinkSync(folder, join(app, 'c'))
      },
      { 'a.js': 'theirs\n', 'b.js': 'theirs\n', 'c/d.js': 'theirs\n' },
    )
    expect(said.overlaps).toEqual(['a.js', 'b.js', 'c/d.js'])
    expect(readFileSync(outside, 'utf8')).toBe('not the app’s')
    expect(existsSync(join(folder, 'd.js'))).toBe(false)
    expect(read('b.js/in.js')).toBe('ours\n')
  })

  it('a file of theirs that became a folder, and the other way', () => {
    const said = meet({ a: 'a\n', 'b/c': 'c\n' }, {}, { 'a/in.js': 'i\n', b: 'b\n' })
    expect(said).toEqual({ overlaps: [] })
    expect(files()).toEqual(['a/in.js', 'b'])
  })

  it('the lockfile is met with npm’s own addresses, so the mirror’s are no overlap', () => {
    const lock = (from: string, more = '') =>
      `{\n  "a": 1,\n  "resolved": "${from}a.tgz"\n}\n${more}`
    const npm = 'https://registry.npmjs.org/'
    const said = meet(
      { 'package-lock.json': lock(npm) },
      { 'package-lock.json': lock(MIRROR) },
      { 'package-lock.json': lock(npm, '\n') },
    )
    expect(said).toEqual({ overlaps: [] })
    expect(read('package-lock.json')).toBe(lock(npm, '\n'))
  })

  it('twice is as once: what a stop in the middle left is finished by the next', () => {
    const before = { 'a.js': lines() }
    const after = { 'a.js': lines([18, 'theirs']), 'n.js': 'n\n' }
    meet(before, { 'a.js': lines([1, 'ours']) }, after)
    expect(merge(OLD, NEW, at())).toEqual({ overlaps: [] })
    expect(read('a.js')).toBe(lines([1, 'ours'], [18, 'theirs']))
  })

  it('the history shows theirs, and what is ours is still to be saved', () => {
    meet(
      { 'a.js': 'a\n', 'b.js': 'b\n' },
      { 'a.js': 'ours\n' },
      { 'a.js': 'a\n', 'b.js': 't\n' },
    )
    expect(git('log', '--format=%s').split('\n')).toEqual([
      'The app as it is now',
      'The app as it was given to us',
    ])
    expect(git('show', '--stat', '--format=', 'HEAD')).toContain('b.js')
    expect(git('status', '--porcelain')).toBe('M a.js')
  })

  it('nothing pi set in its own git runs', () => {
    const ran = join(folder, 'ran')
    meet(
      { 'a.js': 'x\n', '.gitattributes': '*.js filter=f merge=m\n' },
      () => {
        write('a.js', 'ours\n')
        write('.git/hooks/pre-commit', `#!/bin/sh\ntouch ${ran}\n`)
        write('.git/hooks/post-commit', `#!/bin/sh\ntouch ${ran}\n`)
        for (const hook of ['pre-commit', 'post-commit'])
          chmodSync(join(app, '.git/hooks', hook), 0o755)
        git('config', 'filter.f.clean', `touch ${ran}; cat`)
        git('config', 'merge.m.driver', `touch ${ran}`)
        git('config', 'core.fsmonitor', `touch ${ran}`)
      },
      { 'a.js': 'theirs\n', '.gitattributes': '*.js filter=f merge=m\n' },
    )
    expect(existsSync(ran)).toBe(false)
    expect(existsSync(join(app, '.git/hooks/pre-commit'))).toBe(false)
  })

  it('that cannot be done leaves every file as it was, and says so', () => {
    const before = { 'a.js': 'a\n', 'shut/b.js': 'b\n', 'z.js': 'z\n' }
    const after = { 'a.js': 'theirs\n', 'shut/b.js': 'theirs\n', 'shut/new.js': 'n\n' }
    try {
      expect(() =>
        meet(before, () => chmodSync(join(app, 'shut'), 0o555), after),
      ).toThrow()
      expect(read('a.js')).toBe('a\n')
      expect(read('shut/b.js')).toBe('b\n')
      expect(files()).toEqual(['a.js', 'shut/b.js', 'z.js'])
      expect(readdirSync(join(folder, 'tmp'))).toEqual([])
    } finally {
      chmodSync(join(app, 'shut'), 0o755)
    }
  })
})
