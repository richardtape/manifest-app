import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listing, put } from './files.mjs'
import { MIRROR, npmsOwn } from './mirror.mjs'

let folder: string
let app: string
beforeEach(() => {
  folder = realpathSync(mkdtempSync(join(tmpdir(), 'kit-files-')))
  app = join(folder, 'app')
  mkdirSync(app)
  execFileSync('git', ['init', '-q', '--template=', join(folder, 'none')])
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

const write = (path: string, text: string | Buffer = 'x') => {
  mkdirSync(dirname(join(app, path)), { recursive: true })
  writeFileSync(join(app, path), text)
}
type Listed = { path?: string; bytes?: string; size?: number; kind?: string }
const list = (known: Record<string, string> = {}, more = {}) =>
  [
    ...listing(app, known, { git: 'git', none: join(folder, 'none/.git'), ...more }),
  ] as Listed[]
const paths = (known?: Record<string, string>) => list(known).map(({ path }) => path)

describe('what is in the workspace', () => {
  it('each file with its bytes, however deep', () => {
    write('server.js', 'hello')
    write('a/b/c.bin', Buffer.from([0, 255]))
    expect(list()).toEqual([
      { path: 'server.js', bytes: Buffer.from('hello').toString('base64') },
      { path: 'a/b/c.bin', bytes: 'AP8=' },
    ])
  })

  it('leaves out what .gitignore says, in any folder, as git reads it', () => {
    write('.gitignore', 'dist/\n*.log\n!keep.log\n')
    write('dist/page.js')
    write('one.log')
    write('keep.log')
    write('sub/.gitignore', '/only-here\n')
    write('sub/only-here')
    write('only-here')
    write(':(top)odd')
    expect(paths().sort()).toEqual(
      ['.gitignore', ':(top)odd', 'keep.log', 'only-here', 'sub/.gitignore'].sort(),
    )
  })

  it('keeps a file the app already had, though .gitignore names it', () => {
    write('.gitignore', 'dist/\n')
    write('dist/kept.js')
    write('dist/deep/kept.js')
    write('dist/new.js')
    expect(paths({ 'dist/kept.js': '', 'dist/deep/kept.js': '' }).sort()).toEqual([
      '.gitignore',
      'dist/deep/kept.js',
      'dist/kept.js',
    ])
  })

  it('never node_modules or .git, in any folder and whatever .gitignore says', () => {
    write('.gitignore', '!node_modules\n!.git\n')
    write('node_modules/a/index.js')
    write('sub/node_modules/a/index.js')
    write('.git/config')
    write('sub/.git/config')
    write('sub/page.js')
    expect(paths({ 'node_modules/a/index.js': '' }).sort()).toEqual([
      '.gitignore',
      'sub/page.js',
    ])
  })

  it('is not misled by pi’s own git: its excludes, its settings, or a folder made a repository', () => {
    execFileSync('git', ['init', '-q', app])
    writeFileSync(join(app, '.git/info/exclude'), 'hidden.js\n')
    write('all', '*\n')
    const ran = join(folder, 'ran')
    execFileSync('git', ['-C', app, 'config', 'core.excludesFile', join(app, 'all')])
    execFileSync('git', ['-C', app, 'config', 'core.fsmonitor', `touch ${ran}`])
    write('hidden.js')
    expect(paths().sort()).toEqual(['all', 'hidden.js'])
    expect(existsSync(ran)).toBe(false)
  })

  it('names a link and never follows it, to a file or a folder', () => {
    symlinkSync('/etc/hosts', join(app, 'hosts'))
    symlinkSync('/etc', join(app, 'etc'))
    expect(list().sort((a, b) => (a.path! < b.path! ? -1 : 1))).toEqual([
      { path: 'etc', kind: 'link' },
      { path: 'hosts', kind: 'link' },
    ])
  })

  it('does not wait at a pipe, and says what it is', () => {
    execFileSync('mkfifo', [join(app, 'pipe')])
    expect(list()).toEqual([{ path: 'pipe', kind: 'other' }])
  })

  it('a very large file by its size alone', () => {
    write('film.mp4')
    truncateSync(join(app, 'film.mp4'), 3 * 1024 ** 3)
    expect(list()).toEqual([{ path: 'film.mp4', size: 3 * 1024 ** 3 }])
  })

  it('a file or folder it may not read is named', () => {
    write('shut.js')
    write('closed/in.js')
    chmodSync(join(app, 'shut.js'), 0)
    chmodSync(join(app, 'closed'), 0)
    try {
      expect(list().sort((a, b) => (a.path! < b.path! ? -1 : 1))).toEqual([
        { path: 'closed', kind: 'unreadable' },
        { path: 'shut.js', kind: 'unreadable' },
      ])
    } finally {
      chmodSync(join(app, 'closed'), 0o755)
    }
  })

  it.each([
    ['a pipe', () => execFileSync('mkfifo', [join(app, 'sub/.gitignore')])],
    ['a link', () => symlinkSync('/dev/zero', join(app, 'sub/.gitignore'))],
    ['a folder', () => mkdirSync(join(app, 'sub/.gitignore'))],
  ])('a .gitignore that is %s is named, and git is never asked there', (_, make) => {
    write('sub/deep/one.js')
    make()
    write('other.js')
    const from = Date.now()
    expect(list().sort((a, b) => (a.path! < b.path! ? -1 : 1))).toEqual([
      { path: 'other.js', bytes: 'eA==' },
      { path: 'sub/.gitignore', kind: 'ignore' },
    ])
    expect(Date.now() - from).toBeLessThan(3_000)
  })

  it('a very large .gitignore is told by its size, and git is not asked', () => {
    write('.gitignore')
    truncateSync(join(app, '.gitignore'), 3 * 1024 ** 3)
    expect(list()).toEqual([{ path: '.gitignore', size: 3 * 1024 ** 3 }])
  })

  it('git that does not come back is not waited for, and it is said', () => {
    const slow = join(folder, 'slow-git')
    writeFileSync(slow, '#!/bin/sh\nexec sleep 20\n', { mode: 0o755 })
    write('one.js')
    const from = Date.now()
    expect(list({}, { git: slow, patience: 200 })).toEqual([{ kind: 'slow' }])
    expect(Date.now() - from).toBeLessThan(3_000)
  })

  it('stops at too many files, and says so last; ignored ones do not count', () => {
    write('.gitignore', 'many/\n')
    for (let n = 0; n < 30; n += 1) write(`many/${n}`)
    expect(list({}, { most: 10 })).toHaveLength(1)
    for (let n = 0; n < 30; n += 1) write(`more/${n}`)
    expect(list({}, { most: 10 }).at(-1)).toEqual({ kind: 'many' })
  })
})

describe('putting files in', () => {
  const line = (path: string, text: string) =>
    `${JSON.stringify({ path, bytes: Buffer.from(text).toString('base64') })}\n`
  async function* from(...parts: (string | Buffer)[]) {
    for (const part of parts) yield Buffer.from(part)
  }

  it('writes each, making its folders, over what was there', async () => {
    write('a/one.txt', 'old')
    const all = Buffer.from(
      `${line(`${app}/a/one.txt`, 'new')}${line(`${app}/b/a\u2028b`, 'two')}{"end":2}\n`,
    )
    // Cut in the middle of a character, as a pipe may.
    const at = all.indexOf(0xe2) + 1
    expect(await put(from(all.subarray(0, at), all.subarray(at)), app)).toBe(2)
    expect(readFileSync(join(app, 'a/one.txt'), 'utf8')).toBe('new')
    expect(readFileSync(join(app, 'b/a\u2028b'), 'utf8')).toBe('two')
  })

  it('refuses a path outside its folder, itself or by a link pi made', async () => {
    symlinkSync(folder, join(app, 'out'))
    for (const path of [
      `${folder}/x`,
      `${app}/../x`,
      `${app}/out/x`,
      `${app}/out/new/x`,
      app,
    ])
      await expect(put(from(line(path, 'x'), '{"end":1}\n'), app)).rejects.toThrow()
    expect(existsSync(join(folder, 'x'))).toBe(false)
    expect(existsSync(join(folder, 'new'))).toBe(false)
  })

  it('takes the place of a link, and never writes through it', async () => {
    writeFileSync(join(folder, 'theirs'), 'as it was')
    symlinkSync(join(folder, 'theirs'), join(app, 'one'))
    await put(from(line(`${app}/one`, 'new'), '{"end":1}\n'), app)
    expect(readFileSync(join(folder, 'theirs'), 'utf8')).toBe('as it was')
    expect(readFileSync(join(app, 'one'), 'utf8')).toBe('new')
  })

  it('says so when the end did not come, or not all of it', async () => {
    await expect(put(from(line(`${app}/one`, 'x')), app)).rejects.toThrow()
    await expect(put(from(line(`${app}/one`, 'x'), '{"end":2}\n'), app)).rejects.toThrow()
  })
})

describe('the mirror’s address', () => {
  const NPM = 'https://registry.npmjs.org/'
  const entry = (resolved: string) =>
    `{ "resolved" : ${JSON.stringify(resolved)}, "x": 1 }`
  const packages = (its: string, key = 'node_modules/a') =>
    `{\n  "lockfileVersion": 3,\n  "packages": { "": {}, ${JSON.stringify(key)}: ${its} }\n}\n`

  it('becomes npm’s own at the start of an entry’s "resolved", and all else stays as npm wrote it', () => {
    expect(npmsOwn(packages(entry(`${MIRROR}is-odd/-/is-odd-3.0.1.tgz`)))).toBe(
      packages(entry(`${NPM}is-odd/-/is-odd-3.0.1.tgz`)),
    )
    // An entry whose place is itself called so.
    expect(npmsOwn(packages(entry(`${MIRROR}a`), 'resolved'))).toBe(
      packages(entry(`${NPM}a`), 'resolved'),
    )
  })

  it('in the older half of a lockfile of version 2 too, however deep', () => {
    const older = (from: string) =>
      `{"dependencies":{"resolved":{"resolved":"${from}a","dependencies":{"b":{"resolved":"${from}b"}}}}}`
    expect(npmsOwn(older(MIRROR))).toBe(older(NPM))
  })

  it.each([
    ['another port', packages(entry('http://host.docker.internal:7109/a'))],
    ['further on in it', packages(entry(`http://elsewhere.example/?${MIRROR}a`))],
    ['a longer host', packages(entry('http://host.docker.internal:71080/a'))],
    ['another field', packages(`{"homepage": "${MIRROR}a"}`)],
    [
      'a dependency of that name',
      packages(`{"dependencies": {"resolved": "${MIRROR}a"}}`),
    ],
    [
      'one the older half requires',
      `{"dependencies":{"a":{"requires":{"resolved":"${MIRROR}a"}}}}`,
    ],
    ['a field deeper than an entry', packages(`{"w": {"resolved": "${MIRROR}a"}}`)],
    ['at the top', `{"resolved": "${MIRROR}a"}`],
    ['said in a text', packages(`{"w": ${JSON.stringify(`"resolved": "${MIRROR}a"`)}}`)],
    ['in a list', packages(`[{"resolved": "${MIRROR}a"}]`)],
    ['no JSON', `{"packages": {"a": {"resolved": "${MIRROR}a"`],
  ])('no other address is touched: %s', (_, text) => expect(npmsOwn(text)).toBe(text))
})
