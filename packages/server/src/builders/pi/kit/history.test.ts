import { execFileSync, spawn } from 'node:child_process'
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
import { base, begin } from './history.mjs'
import { apply, aside, plan, take, unfinished } from './merge.mjs'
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
/** As our server brings one in (workspace.ts): recorded first, then done. */
function bring() {
  const { record, bytes } = plan(OLD, NEW, at())
  for (const one of bytes) writeFileSync(join(job, 'files', one.hash), one.bytes)
  writeFileSync(join(job, 'merge.json'), JSON.stringify(record))
  apply(OLD, NEW, at())
  return { overlaps: record.overlaps }
}
/** pi began on `before`; what it wrote is `mine`; the app is now `after`. */
function meet(before: Files, mine: (() => void) | Files, after: Files) {
  commit(OLD, before)
  begin(OLD, at())
  if (typeof mine === 'function') mine()
  else for (const [path, text] of Object.entries(mine)) write(path, text)
  commit(NEW, after)
  return bring()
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

describe('git of our own', () => {
  /** The real one, telling a file of each command it starts by itself. */
  function traced() {
    const [log, git] = [join(folder, 'trace'), join(folder, 'traced-git')]
    writeFileSync(log, '')
    writeFileSync(git, `#!/bin/sh\nGIT_TRACE='${log}' exec git "$@"\n`, { mode: 0o755 })
    return { where: { ...at(), git }, log: () => readFileSync(log, 'utf8') }
  }

  it('starts no work in the background after a commit: it would take its lock as we copy what it made', () => {
    const { where, log } = traced()
    commit(OLD, { 'a.js': 'a\n' })
    begin(OLD, where)
    commit(NEW, { 'a.js': 'b\n' })
    base(OLD, NEW, where)
    expect(log()).toMatch(/built-in: git commit/)
    expect(log()).not.toMatch(/maintenance|\bgc\b/)
  })

  it('and pi’s own, still at it in the workspace, does not keep us from putting ours there', async () => {
    commit(OLD, { 'a.js': 'a\n' })
    begin(OLD, at())
    // It takes and lets go of its lock, in a folder it makes again when that has gone.
    const busy = spawn(
      'sh',
      [
        '-c',
        'while [ ! -e ../stop ]; do mkdir -p .git/objects/x; : > .git/objects/x/maintenance.lock; rm -f .git/objects/x/maintenance.lock; done',
      ],
      { cwd: app, stdio: 'ignore' },
    )
    try {
      await new Promise((done) => setTimeout(done, 100))
      for (let n = 0; n < 15; n += 1) begin(OLD, at())
    } finally {
      // Told to stop, and not killed: what it had begun itself would go on.
      writeFileSync(join(folder, 'stop'), '')
      await new Promise((done) => busy.on('close', done))
    }
    expect(read('a.js')).toBe('a\n')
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
      `{\n  "packages": {\n "a": {\n  "resolved": "${from}a.tgz"\n}}}\n${more}`
    const npm = 'https://registry.npmjs.org/'
    const said = meet(
      { 'package-lock.json': lock(npm) },
      { 'package-lock.json': lock(MIRROR) },
      { 'package-lock.json': lock(npm, '\n') },
    )
    expect(said).toEqual({ overlaps: [] })
    expect(read('package-lock.json')).toBe(lock(npm, '\n'))
  })

  it('the mirror may be another, when the image installs from another', () => {
    const another = 'http://mirror.example:4873/'
    const lock = (from: string) => `{"packages":{"a":{"resolved":"${from}a.tgz"}}}`
    commit(OLD, { 'package-lock.json': lock('https://registry.npmjs.org/') })
    begin(OLD, at())
    write('package-lock.json', lock(another))
    commit(NEW, { 'package-lock.json': `${lock('https://registry.npmjs.org/')}\n` })
    expect(plan(OLD, NEW, { ...at(), mirror: another }).record.overlaps).toEqual([])
    expect(plan(OLD, NEW, at()).record.overlaps).toEqual(['package-lock.json'])
  })

  it('twice is as once: what a stop in the middle left is finished by the next', () => {
    const before = { 'a.js': lines() }
    const after = { 'a.js': lines([18, 'theirs']), 'n.js': 'n\n' }
    meet(before, { 'a.js': lines([1, 'ours']) }, after)
    expect(bring()).toEqual({ overlaps: [] })
    expect(read('a.js')).toBe(lines([1, 'ours'], [18, 'theirs']))
  })

  it('asked again when our server died before it heard: the same answer, and the same files', () => {
    const said = meet(
      { 'a.js': 'x\n', 'gone.js': 'g\n', 'left.js': 'l\n' },
      () => {
        write('a.js', 'ours\n')
        rmSync(join(app, 'gone.js'))
        write('left.js', 'ours\n')
      },
      { 'a.js': 'theirs\n', 'gone.js': 'theirs\n' },
    )
    expect(said).toEqual({ overlaps: ['a.js', 'gone.js', 'left.js'] })
    const once = files().map((path) => [path, read(path)])
    expect(bring()).toEqual(said)
    expect(files().map((path) => [path, read(path)])).toEqual(once)
    expect(read('a.js').match(/<<<<<<</g)).toHaveLength(1)
  })

  it('stopped half-way through its files, it is finished, with the same answer', () => {
    const said = meet(
      { 'a.js': 'x\n', 'b.js': 'b\n', 'old.js': 'o\n' },
      { 'a.js': 'ours\n' },
      { 'a.js': 'theirs\n', 'b.js': 'theirs\n', 'n.js': 'n\n' },
    )
    // As if it had only come to the first.
    write('b.js', 'b\n')
    write('old.js', 'o\n')
    rmSync(join(app, 'n.js'))
    expect(bring()).toEqual(said)
    expect(files()).toEqual(['a.js', 'b.js', 'n.js'])
    expect(read('b.js')).toBe('theirs\n')
    expect(read('a.js').match(/<<<<<<</g)).toHaveLength(1)
  })

  it('a merge that stopped, and then another commit: the first is finished, so its marks are not nested', () => {
    const THIRD = 'c'.repeat(40)
    const theirs = lines([1, 'theirs'])
    const { overlaps } = meet(
      { 'a.js': lines() },
      { 'a.js': lines([1, 'ours']) },
      { 'a.js': theirs },
    )
    expect(overlaps).toEqual(['a.js'])
    expect(unfinished(OLD, NEW, at())).toBeNull()
    commit(THIRD, { 'a.js': lines([1, 'theirs'], [18, 'later']) })
    expect(unfinished(OLD, THIRD, at())).toMatchObject({ commit: NEW })
    // Finished, our server is on it, and only then is the other brought in.
    expect(bring()).toEqual({ overlaps })
    writeFileSync(join(job, 'merge.json'), 'null')
    expect(unfinished(NEW, THIRD, at())).toBeNull()
    const { record, bytes } = plan(NEW, THIRD, at())
    for (const one of bytes) writeFileSync(join(job, 'files', one.hash), one.bytes)
    writeFileSync(join(job, 'merge.json'), JSON.stringify(record))
    apply(NEW, THIRD, at())
    expect(record.overlaps).toEqual([])
    expect(read('a.js').match(/<<<<<<</g)).toHaveLength(1)
    expect(read('a.js')).toContain('later')
  })

  it('what pi wrote since is never written over by an older answer', () => {
    meet(
      { 'a.js': lines() },
      { 'a.js': lines([1, 'ours']) },
      { 'a.js': lines([18, 'theirs']) },
    )
    write('a.js', lines([1, 'ours'], [10, 'since'], [18, 'theirs']))
    expect(bring()).toEqual({ overlaps: [] })
    expect(read('a.js')).toBe(lines([1, 'ours'], [10, 'since'], [18, 'theirs']))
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

describe('our own commit', () => {
  const start = () => {
    commit(OLD, { 'a.js': 'a\n', 'docs/plan.md': 'old\n' })
    begin(OLD, at())
    commit(NEW, { 'a.js': 'saved\n', 'docs/plan.md': 'new\n' })
  }

  it('its history is brought up to it, and no file of the workspace is touched', () => {
    start()
    write('a.js', 'later\n')
    base(OLD, NEW, at())
    expect(read('a.js')).toBe('later\n')
    expect(read('docs/plan.md')).toBe('old\n')
    expect(git('show', 'HEAD:a.js')).toBe('saved')
  })

  it.each<[string, boolean, () => void]>([
    ['as it was', false, () => {}],
    ['as ours already', false, () => write('docs/plan.md', 'new\n')],
    ['changed', true, () => write('docs/plan.md', 'pi’s\n')],
    ['deleted', true, () => rmSync(join(app, 'docs/plan.md'))],
    [
      'a link',
      true,
      () => {
        rmSync(join(app, 'docs/plan.md'))
        symlinkSync(join(folder, 'outside'), join(app, 'docs/plan.md'))
      },
    ],
    [
      'a folder',
      true,
      () => {
        rmSync(join(app, 'docs/plan.md'))
        write('docs/plan.md/in', 'x')
      },
    ],
    [
      'in a folder that is a link',
      true,
      () => {
        rmSync(join(app, 'docs'), { recursive: true })
        symlinkSync(folder, join(app, 'docs'))
      },
    ],
  ])('the plan is taken whole; pi’s, %s, was set aside: %s', (_, setAside, spoil) => {
    start()
    writeFileSync(join(folder, 'outside'), 'not ours')
    spoil()
    expect(take(OLD, NEW, 'docs/plan.md', at())).toEqual({ setAside })
    expect(read('docs/plan.md')).toBe('new\n')
    expect(read('a.js')).toBe('a\n')
    expect(readFileSync(join(folder, 'outside'), 'utf8')).toBe('not ours')
    expect(existsSync(join(folder, 'plan.md'))).toBe(false)
  })

  it('asked again when our server died before it heard, it answers what it answered first', () => {
    start()
    write('docs/plan.md', 'pi’s\n')
    const setAside = aside(OLD, NEW, 'docs/plan.md', at())
    expect(setAside).toBe(true)
    writeFileSync(
      join(job, 'taken.json'),
      JSON.stringify({ from: OLD, to: NEW, setAside }),
    )
    take(OLD, NEW, 'docs/plan.md', at())
    expect(aside(OLD, NEW, 'docs/plan.md', at())).toBe(true)
    expect(take(OLD, NEW, 'docs/plan.md', at())).toEqual({ setAside: true })
  })
})
