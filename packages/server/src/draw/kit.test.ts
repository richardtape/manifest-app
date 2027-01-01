import { execFile, spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { inFolders } from '../builders/pi/goes-to.js'
import { PAGE_MOST } from './clean.js'
import { ideasIn, redrawnIn, SAY_MOST } from './ideas.js'
import { drawKit } from './kit.js'

const KIT = fileURLToPath(new URL('./kit/', import.meta.url))
const kit = drawKit()
const flat = (text: string) => text.replace(/\s+/g, ' ')
const PROMPTS = {
  system: kit.system,
  ideas: kit.ideas,
  draw: kit.draw('two'),
  redraw: kit.redraw('two', 'redraw-1'),
}
const each = Object.entries(PROMPTS).map(([name, text]) => [name, flat(text)] as const)

describe('the kit', () => {
  it('puts its programs where the room’s user can only read them', () => {
    expect(kit.files.map(({ path }) => path)).toEqual([
      ...['/job/bash.mjs', '/job/freeze.mjs', '/job/hides.mjs', '/job/in-page.mjs'],
      ...['/job/moves.mjs', '/job/pi.mjs', '/job/read-out.mjs'],
      ...['/job/signs.mjs', '/job/written.mjs'],
    ])
    expect(inFolders(kit.files)).toHaveLength(1)
    for (const { path, bytes } of kit.files)
      expect(bytes).toEqual(readFileSync(KIT + path.slice('/job/'.length)))
  })

  it('uses every file of its folder', () => {
    expect(readdirSync(KIT).sort()).toEqual([
      ...['SYSTEM.md', 'bash.mjs', 'draw.md', 'freeze.mjs', 'hides.mjs', 'ideas.md'],
      ...['in-page.mjs', 'moves.mjs', 'pi.mjs', 'read-out.mjs', 'redraw.md'],
      ...['signs.mjs', 'written.mjs'],
    ])
  })

  it('names one design in each prompt, and leaves no blank', () => {
    for (const [, text] of each) expect(text).not.toMatch(/@[A-Z]+@/)
    expect(PROMPTS.draw).toContain('/workspace/two/')
    expect(PROMPTS.draw).toContain('design "two"')
    expect(PROMPTS.redraw).toContain('/workspace/two')
    expect(PROMPTS.redraw).toContain('/workspace/redraw-1/')
  })

  it('takes no id that is not ours: it is a folder’s name, and stands in a prompt', () => {
    for (const id of ['four', 'redraw-1', '../one', 'one two', '', '$&'])
      expect(() => kit.draw(id), id).toThrow('not a design of ours')
    for (const id of ['one', 'redraw-0', 'redraw-10', 'redraw-1/..', 'redraw-1\n', ''])
      expect(() => kit.redraw('one', id), id).toThrow('not a design of ours')
    expect(() => kit.redraw('four', 'redraw-1')).toThrow('not a design of ours')
    // One drawn again may itself be drawn again, and never over itself.
    expect(kit.redraw('redraw-1', 'redraw-2')).toContain('/workspace/redraw-1')
    expect(() => kit.redraw('redraw-1', 'redraw-1')).toThrow('not a design of ours')
  })
})

describe('what pi is told', () => {
  /** The one place where a look of ours is named, and only for pi to notice in itself. */
  const HABITS =
    /Look too for your own habits, the small things you would put in any design: [^.]*\. Where one does no work for this design, take it out; where the instructor asked for it, it is right\./
  /** What is wanted of a look is the instructor's to say: a colour, a typeface, a layout or a taste of ours. */
  const OURS = new RegExp(
    `\\b(?:${[
      ...['red', 'orange', 'yellow', 'green', 'blue', 'navy', 'teal', 'purple', 'pink'],
      ...['brown', 'cream', 'beige', 'gold', 'black', 'white', 'gr[ae]y', 'pastel'],
      ...['serif', 'sans', 'sans-serif', 'monospace', 'helvetica', 'arial', 'inter'],
      ...['georgia', 'roboto', 'condensed', 'italic', 'uppercase', 'capitals?'],
      ...[
        'cards?',
        'grids?',
        'columns?',
        'sidebars?',
        'dashboards?',
        'heroe?s?',
        'tabs?',
      ],
      ...[
        'cent(?:red|ered)',
        'full-width',
        'timelines?',
        'tables?',
        'maps?',
        'calendars?',
      ],
      ...[
        'modern',
        'minimal(?:ist)?',
        'clean',
        'elegant',
        'sleek',
        'beautiful',
        'playful',
      ],
      ...['rounded', 'shadows?', 'gradients?', 'whitespace', 'white space', 'airy'],
      ...['pills?', 'tags?', 'badges?', 'numbered', 'paper', 'dark mode'],
    ].join('|')})\\b|#[0-9a-f]{3,8}\\b`,
    'i',
  )

  it.each(each)('%s names no colour, typeface or layout as wanted', (_, text) => {
    // An idea must hold without its colours: it is a test of the idea, and no colour.
    const rest = text.replace(HABITS, '').replace('even in grey and', '')
    expect(OURS.exec(rest)?.[0]).toBeUndefined()
  })

  it('its own habits are named only as habits, wherever it looks at what it drew', () => {
    for (const text of [PROMPTS.draw, PROMPTS.redraw]) {
      expect(flat(text)).toMatch(HABITS)
      expect(flat(text)).toMatch(/tiny capital labels[^.]*numbered sections, cream paper/)
    }
    for (const text of [PROMPTS.system, PROMPTS.ideas]) expect(text).not.toMatch(/habit/i)
  })

  it.each([
    [
      'system',
      'their words decide',
      /What the instructor wrote about looks decides, over/,
    ],
    // From the build's own rules (builders/pi/kit/SYSTEM.md): Rich chose the mock-ups that were drawn with them.
    [
      'system',
      'no ordinary page',
      /Never settle for the ordinary page that every app has/,
    ],
    [
      'system',
      'our parts, its own or a package',
      /Use the parts in \/workspace\/ui, write your own, or use packages for the browser, by npm: for type, drawing or a canvas\./,
    ],
    ['system', 'nothing holds it back', /Nothing here holds the design back/],
    ['system', 'it looks again', /as a demanding designer would[^]*at least twice/],
    ['system', 'the brief first, whole', /\/job\/brief\.md[^]*Read it first, whole/],
    ['system', 'we', /We always speak as "we"/],
    ['system', 'both sizes', /1440 by 900[^]*390 by 844/],
    ['system', 'no script', /nothing may need a script to be seen/],
    [
      'system',
      'nothing answers, as a fact',
      /links lead nowhere, nothing answers to a pointer that hovers/,
    ],
    [
      'system',
      'the page scrolls and no box in it does, as a fact',
      /The page itself scrolls, and nothing inside it does/,
    ],
    ['system', 'how to write mathematics', /never with `<math>`/],
    ['system', 'the largest page', /at most 1 MB/],
    [
      'system',
      'the app’s own name',
      /The app is called what \/job\/brief\.md calls it, on every page, and nothing else/,
    ],
    [
      'system',
      'what becomes of a command that never returns, and of one that changes nothing',
      /A command that never returns, as a server or a watcher, holds up the design: run such a one in the background, with its output in a file in \/tmp\. One that changes nothing of the design for 5 minutes is ended, and its result says so\./,
    ],
    [
      'system',
      'a limit for each script, and each browser closed',
      /Give each browser script a time limit of its own, and close each browser that it opens\./,
    ],
    [
      'system',
      'where what is no part of a design goes',
      /Notes and scripts that are not part of a design go in \/tmp\./,
    ],
    [
      'system',
      'how to see below the first screen',
      /take a picture of one screen at a time[^]*require\('playwright-core'\)[^]*executablePath: process\.env\.CHROMIUM, args: \['--no-sandbox', '--disable-dev-shm-usage'\][^]*file:\/\/\/workspace\/<folder>\/<page>\.laptop\.html/,
    ],
    ['system', 'no logo', /No logo or crest of the university/],
    ['system', 'less movement', /still for people who ask for less/],
    [
      'ideas',
      'does anybody sign in',
      /Does anybody sign in to it, the instructor included\?/,
    ],
    [
      'ideas',
      'how many pages',
      /From 3 to 7 pages with `welcome\.html`, and from 2 to 6/,
    ],
    [
      'ideas',
      'what to do when there are more kinds of person than pages',
      /from 2 to 6 without: with no room for another, put what they need on the page that suits it best\./,
    ],
    [
      'ideas',
      'what is not drawn',
      /not drawn: what a page looks like while it is empty, and what somebody sees who opens a page that is not for them/,
    ],
    ['ideas', 'who a page is for', /a plain plural[^]*or "you" for the instructor/],
    [
      'ideas',
      'the first is like UBC',
      /The FIRST design has the university's own look, unless/,
    ],
    [
      'ideas',
      'eight ways to organise it',
      /eight ideas for how this app could be ORGANISED/,
    ],
    [
      'ideas',
      'why is the reason alone',
      /The instructor reads `why` after the words "We'd pick this one: ", so it is the reason alone/,
    ],
    ['ideas', 'no name twice', /and no two designs have the same name\./],
    ['draw', 'only its own folder', /never write in their folders/],
    ['draw', 'the bold page', /the one page of the app with nothing to get done on it/],
    ['draw', 'five ways first', /five ways[^]*Leave out the first one that came to you/],
    [
      'draw',
      'one big thing',
      /one big thing to look at[^]*with real care: it is the page/,
    ],
    ['draw', 'movement in CSS', /It may move, in CSS alone/],
    ['draw', 'the way in', /"Sign in with CWL"/],
    ['redraw', 'their words, as theirs', /\/job\/change\.md[^]*in their own words/],
    [
      'redraw',
      'the brief is right already',
      /Where their words change what the app does, \/job\/brief\.md is already right/,
    ],
    ['redraw', 'the old ones stay', /Write only in \/workspace\/redraw-1/],
    [
      'redraw',
      'where the others are',
      /the first, the second or the third[^]*\/workspace\/one, \/workspace\/two and \/workspace\/three/,
    ],
    [
      'redraw',
      'the same pages, unless the brief needs another',
      /The same pages, by the same file names\. Only \/job\/brief\.md can change that/,
    ],
    [
      'redraw',
      'a page left out leaves nothing behind',
      /leave that page out and delete its files, the frozen ones too;/,
    ],
    ['redraw', 'a name that no other has', /a name that none of the others has/],
  ] as const)('%s says %s', (name, _, words) =>
    expect(flat(PROMPTS[name])).toMatch(words),
  )

  it('the form it answers in is one that we take, with the lengths we hold', () => {
    const form = /^\{"signsIn".*\}$/m.exec(PROMPTS.ideas)![0]
    const its = JSON.parse(form) as {
      pages: object[]
      designs: { id: string }[]
      pick: { id: string }
    }
    its.pages.push({ file: 'desk.html', title: 'The desk', for: 'you' })
    its.designs = ['one', 'two', 'three'].map((id) => ({
      ...its.designs[0]!,
      id,
      name: `Design ${id}`,
    }))
    its.pick.id = 'one'
    expect(ideasIn(JSON.stringify(its))).not.toHaveProperty('refused')
    expect(form.match(/at most 140 characters/g)).toHaveLength(2)
    expect(SAY_MOST).toBe(140)
    expect(PAGE_MOST).toBe(1024 * 1024)
  })
})

it('the form a redraw answers in is one that we take', () => {
  const form = /^\{"name".*\}$/m.exec(PROMPTS.redraw)![0]
  const its = JSON.parse(form) as { pages: object[] }
  its.pages.push({ file: 'desk.html', title: 'The desk', for: 'you' })
  expect(redrawnIn(JSON.stringify(its), ['Another'])).not.toHaveProperty('refused')
  expect(PROMPTS.redraw).toContain('/workspace/redraw-1/design.json')
  expect(form).toContain('at most 140 characters')
})

describe('read-out.mjs', () => {
  let folder: string
  beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'read-out-'))))
  afterEach(() => rmSync(folder, { recursive: true }))
  const put = (path: string, bytes: string | Buffer = path) => {
    mkdirSync(join(folder, path, '..'), { recursive: true })
    writeFileSync(join(folder, path), bytes)
  }
  const out = (which = folder) => {
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      [`${KIT}read-out.mjs`, which],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 20_000 },
    )
    const files = stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { path: string; base64: string })
    return { files, stderr, status }
  }

  it('one line a file, of the kinds a page is made of, those in folders too', () => {
    const kept = [
      ...['front.laptop.html', 'art/a.svg', 'fonts/a.woff2', 'front.html', 'style.css'],
      ...['front.laptop.png', 'x.jpg', 'x.webp'],
    ]
    for (const path of [
      ...kept,
      ...['notes.json', 'a.js', 'docs/look.md', 'a.html.exe', '.hidden.html'],
      ...['node_modules/x/a.css', '.git/a.css', 'html'],
    ])
      put(path)
    const { files, status } = out()
    expect(files.map(({ path }) => path)).toEqual(kept)
    for (const { path, base64 } of files)
      expect(Buffer.from(base64, 'base64').toString()).toBe(path)
    expect(status).toBe(0)
  })

  it('no link, to a file or a folder, and no folder that is one', () => {
    put('front.html')
    symlinkSync('/etc/hosts', join(folder, 'hosts.html'))
    symlinkSync('/etc', join(folder, 'etc'))
    symlinkSync(join(folder, 'front.html'), join(folder, 'again.html'))
    expect(out().files.map(({ path }) => path)).toEqual(['front.html'])
    const link = `${folder}-link`
    symlinkSync(folder, link)
    try {
      expect(out(link)).toMatchObject({ files: [], status: 1 })
    } finally {
      rmSync(link)
    }
  })

  it('what is no file is passed by, and never waited for', async () => {
    put('front.html')
    await new Promise((done) =>
      execFile('mkfifo', [join(folder, 'pipe.html')], () => done(null)),
    )
    mkdirSync(join(folder, 'folder.html'))
    expect(out().files.map(({ path }) => path)).toEqual(['front.html'])
  })

  it('8 MiB in all: the finished pages first, and it says that some were left', () => {
    const MiB = 1024 * 1024
    put('a.png', Buffer.alloc(3 * MiB))
    put('b.png', Buffer.alloc(3 * MiB))
    put('front.html', Buffer.alloc(MiB))
    put('front.laptop.html', Buffer.alloc(2 * MiB))
    put('front.phone.html', Buffer.alloc(2 * MiB))
    const { files, stderr, status } = out()
    expect(files.map(({ path }) => path)).toEqual([
      ...['front.laptop.html', 'front.phone.html', 'front.html', 'a.png'],
    ])
    expect(status).toBe(3)
    expect(stderr).toContain('b.png')
  })

  it('a finished page that there is no room for is said to be there, with its size', () => {
    const MiB = 1024 * 1024
    for (const page of ['a', 'b', 'c']) put(`${page}.laptop.html`, Buffer.alloc(3 * MiB))
    put('a.png', Buffer.alloc(3 * MiB))
    const { files, status } = out()
    expect(files.map(({ path, base64 }) => [path, typeof base64])).toEqual([
      ...[
        ['a.laptop.html', 'string'],
        ['b.laptop.html', 'string'],
      ],
      ['c.laptop.html', 'undefined'],
    ])
    expect(files[2]).toEqual({ path: 'c.laptop.html', size: 3 * MiB })
    expect(status).toBe(3)
  })

  it('what it cannot read is left out and named, and the rest is printed', () => {
    for (const path of ['front.html', 'shut.html', 'style.css', 'shut/a.css']) put(path)
    chmodSync(join(folder, 'shut.html'), 0)
    chmodSync(join(folder, 'shut'), 0)
    try {
      const { files, stderr, status } = out()
      expect(files.map(({ path }) => path)).toEqual(['front.html', 'style.css'])
      expect(stderr.split('\n').sort()).toEqual([
        ...['', 'left out: shut', 'left out: shut.html'],
      ])
      expect(status).toBe(3)
    } finally {
      chmodSync(join(folder, 'shut'), 0o700)
    }
  })

  it('a folder that is not there is said, with nothing printed', () => {
    expect(out(join(folder, 'none'))).toMatchObject({ files: [], status: 1 })
  })
})
