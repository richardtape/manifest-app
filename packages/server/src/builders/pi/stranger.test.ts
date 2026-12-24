import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { filesRefused } from '../../build/checks/files.js'
import { MIRROR } from './kit/mirror.mjs'
import { changesIn, Unsendable } from './stranger.js'

const hash = (text: string | Buffer) => createHash('sha256').update(text).digest('hex')
const file = (path: string, text: string | Buffer) => ({
  path,
  bytes: Buffer.from(text).toString('base64'),
})
/** What the container says: records, or raw lines, and by default the end it owes us. */
async function* said(...records: (object | string)[]) {
  for (const one of records) yield typeof one === 'string' ? one : JSON.stringify(one)
}
const whole = (...records: object[]) => said(...records, { end: records.length })
const base = (files: Record<string, string | Buffer> = {}) =>
  Object.fromEntries(Object.entries(files).map(([path, text]) => [path, hash(text)]))
const why = async (...records: object[]) => {
  try {
    await changesIn(whole(...records), base({ 'a.js': 'a' }))
  } catch (error) {
    expect(error).toBeInstanceOf(Unsendable)
    return (error as Error).message
  }
  return null
}

describe('what changed', () => {
  it('a new file, an edited one and a deleted one, by path; one as it was is none', async () => {
    const was = base({ 'same.js': 's', 'edited.js': 'old', 'gone.js': 'g' })
    const changes = await changesIn(
      whole(file('same.js', 's'), file('new/one.js', 'n'), file('edited.js', 'new é')),
      was,
    )
    expect(changes).toEqual([
      { op: 'write', path: 'edited.js', content: 'new é' },
      { op: 'delete', path: 'gone.js' },
      { op: 'write', path: 'new/one.js', content: 'n' },
    ])
  })

  it('text is text, its first mark too; what is not goes as bytes, and our check takes a font', async () => {
    const font = Buffer.concat([Buffer.from('wOF2'), Buffer.from([0, 1, 0, 255, 254])])
    const changes = await changesIn(
      whole(
        file('a.txt', '\ufeffhello'),
        file('f.woff2', font),
        file('late.txt', `${'x'.repeat(8000)}\0`),
      ),
      {},
    )
    expect(changes).toEqual([
      { op: 'write', path: 'a.txt', content: '\ufeffhello' },
      {
        op: 'write',
        path: 'f.woff2',
        content: font.toString('base64'),
        encoding: 'base64',
      },
      // The platform's own rule: text by its beginning. Our check then says why it may not go.
      { op: 'write', path: 'late.txt', content: `${'x'.repeat(8000)}\0` },
    ])
    expect(filesRefused(changes.slice(0, 2), { paths: [] }, {})).toBeNull()
    expect(filesRefused(changes, { paths: [] }, {})).toContain('NUL')
  })

  it('never node_modules or .git, though the container says so, and none is deleted for it', async () => {
    const changes = await changesIn(
      whole(file('node_modules/a.js', 'x'), file('sub/.GIT/config', 'x')),
      base({ 'node_modules/b.js': 'b' }),
    )
    expect(changes).toEqual([])
  })

  it('nor a file of ours that a stop left half written', async () => {
    expect(await changesIn(whole(file('a/.mfa-pi-123', 'x')), {})).toEqual([])
  })

  const lock = (from: string) =>
    `{"packages":{"a":{"resolved": "${from}a/-/a-1.0.0.tgz"}}}`
  const NPM = 'https://registry.npmjs.org/'

  it('the lockfile with npm’s own addresses, and package.json beside it though it did not change', async () => {
    const changes = await changesIn(
      whole(file('package-lock.json', lock(MIRROR)), file('package.json', '{}')),
      base({ 'package.json': '{}', 'package-lock.json': '{}' }),
    )
    expect(changes).toEqual([
      { op: 'write', path: 'package-lock.json', content: lock(NPM) },
      { op: 'write', path: 'package.json', content: '{}' },
    ])
  })

  it('a lockfile that differs only by the mirror’s address did not change', async () => {
    const was = base({ 'package.json': '{}', 'package-lock.json': lock(NPM) })
    const now = [file('package-lock.json', lock(MIRROR)), file('package.json', '{}')]
    expect(await changesIn(whole(...now), was)).toEqual([])
  })

  it('of another mirror, when it is told which', async () => {
    const another = 'http://mirror.example:4873/'
    const lines = whole(file('package-lock.json', lock(another)))
    expect(await changesIn(lines, {}, another)).toMatchObject([{ content: lock(NPM) }])
  })

  it('another host in the lockfile stays, to be refused', async () => {
    const elsewhere = lock('http://host.docker.internal:7109/')
    const [change] = await changesIn(whole(file('package-lock.json', elsewhere)), {})
    expect(change).toMatchObject({ content: elsewhere })
  })
})

describe('what cannot be sent is told to pi, with its name', () => {
  it.each([
    ['a link', { path: 'l', kind: 'link' }, /"l" is a link/],
    [
      'one it may not read',
      { path: 'shut', kind: 'unreadable' },
      /"shut" cannot be read/,
    ],
    ['a name that is no text', { path: 'a\ufffd', kind: 'name' }, /"a\ufffd" has a name/],
    [
      'a line feed in a name',
      file('two\nlines.txt', 'x'),
      /"two\\nlines\.txt" has a name/,
    ],
    ['a control character', file('a\u007fb', 'x'), /has a name/],
    ['an absolute path', file('/etc/passwd', 'x'), /"\/etc\/passwd" has a name/],
    ['a path that leads out', file('a/../../b', 'x'), /has a name/],
    ['a backslash', file('a\\b', 'x'), /has a name/],
    [
      'a very large one',
      { path: 'film.mp4', size: 3 * 1024 ** 3 },
      /"film\.mp4" is 3221225472 bytes[^]*2097152/,
    ],
    [
      'a name that differs only in case',
      file('A.js', 'x'),
      /"A\.js" and "a\.js" differ only in/,
    ],
    [
      'a .gitignore that is no file',
      { path: 'a/.gitignore', kind: 'ignore' },
      /"a\/\.gitignore" must be a plain file/,
    ],
    ['folders without end', { path: 'a/a', kind: 'deep' }, /"a\/a"/],
  ])('%s', async (_, record, words) => {
    expect(await why(file('a.js', 'a'), record)).toMatch(words)
  })

  it('too many files', async () => {
    expect(await why({ kind: 'many' })).toMatch(/too many files/)
  })

  it('a .gitignore that takes for ever', async () => {
    expect(await why({ kind: 'slow' })).toMatch(/\.gitignore takes too long/)
  })

  it('a pipe or a socket is no file of the app’s, and is left out', async () => {
    expect(await why(file('a.js', 'a'), { path: 'mongo.sock', kind: 'other' })).toBeNull()
  })

  it('but one in the place of a file the app has is told, not taken for its end', async () => {
    expect(await why({ path: 'a.js', kind: 'other' })).toMatch(/"a\.js" is no plain file/)
  })

  it('several at once, and no more than a few', async () => {
    const links = Array.from({ length: 50 }, (_, n) => ({ path: `l${n}`, kind: 'link' }))
    const words = (await why(file('a.js', 'a'), ...links))!
    expect(words).toMatch(/"l0"[^]*"l1"/)
    expect(words.length).toBeLessThan(2000)
  })

  it('more than we would hold', async () => {
    const big = Buffer.alloc(2 * 1024 * 1024, 1)
    const many = Array.from({ length: 40 }, (_, n) => file(`p${n}.png`, big))
    expect(await why(file('a.js', 'a'), ...many)).toMatch(/together/)
  })

  it('folders that differ only in case, and a folder and a file: a laptop would make one of them', async () => {
    expect(await why(file('Routes/a.js', 'x'), file('routes/b.js', 'x'))).toMatch(
      /"routes" and "Routes" differ only in/,
    )
    expect(await why(file('x/Deep/a.js', 'x'), file('x/deep', 'x'))).toMatch(
      /"x\/deep" and "x\/Deep" differ only in/,
    )
    // Once for the two, however many files are in them.
    const many = ['a', 'b', 'c'].flatMap((n) => [
      file(`Routes/${n}.js`, 'x'),
      file(`routes/${n}.js`, 'x'),
    ])
    expect((await why(...many))!.split('\n')).toHaveLength(1)
    expect(
      await why(file('a.js', 'a'), file('b/a.js', 'x'), file('c/a.js', 'x')),
    ).toBeNull()
  })

  it('two such folders the app already has are not pi’s to answer for; a third is', async () => {
    const was = base({ 'Lib/a.js': 'a', 'lib/b.js': 'b' })
    const now = [file('Lib/a.js', 'a'), file('lib/b.js', 'new')]
    expect(await changesIn(whole(...now), was)).toHaveLength(1)
    await expect(changesIn(whole(...now, file('LIB/c.js', 'x')), was)).rejects.toThrow(
      'differ only in',
    )
  })

  it('names the app already has are not pi’s to answer for', async () => {
    const was = base({ 'a.js': 'a', 'A.js': 'b' })
    expect(
      await changesIn(whole(file('a.js', 'a'), file('A.js', 'c')), was),
    ).toHaveLength(1)
  })
})

describe('a list that is not whole is never read as an app with fewer files', () => {
  it.each([
    ['it stops', said(file('b.js', 'b'))],
    ['it is short', said(file('b.js', 'b'), { end: 2 })],
    ['a line is no JSON', said('no', { end: 1 })],
    ['a line is another thing', said('null', { end: 1 })],
    ['bytes that are none', said({ path: 'b', bytes: '***' }, { end: 1 })],
    ['nothing of what we know', said({ path: 'b' }, { end: 1 })],
    ['one path twice', said(file('b', 'x'), file('b', 'y'), { end: 2 })],
    ['more after the end', said({ end: 0 }, file('b', 'x'))],
    [
      'more bytes than the most',
      said(file('b', Buffer.alloc(2 * 1024 * 1024 + 1)), { end: 1 }),
    ],
  ])('%s', async (_, lines) => {
    const reading = changesIn(lines, base({ 'a.js': 'a' }))
    await expect(reading).rejects.toThrow('could not be read')
    await expect(reading).rejects.not.toBeInstanceOf(Unsendable)
  })
})
