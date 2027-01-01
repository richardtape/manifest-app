import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { kitHere } from '../builders/pi/kit-hash.mjs'
import { cleanPage } from './clean.js'
import { drawKit } from './kit.js'

/**
 * FREEZING, IN pi's OWN IMAGE (`pnpm --filter @manifest-app/server test:docker`): with its browser and its fonts, and
 * with no network at all, as a page has none. The components are the ones a new app has.
 */
const COMPONENTS = {
  tarball: '/ubc-web-components/-/ubc-web-components-0.5.6.tgz',
  integrity:
    '/LBMxcPinvrxRUwWpNszDK+zqiJV9rFUJn3S/qm9TMx/EGbeRsrIuzoesTTg2OayW/3SJvX6/8/PCFZCzp4BJg==',
}
const FROM = ['http://127.0.0.1:7108', 'https://registry.npmjs.org']

const name = `mfa-draw-test-${process.pid}`
function docker(args: string[], input?: string | Buffer) {
  const { status, stdout, stderr } = spawnSync('docker', args, {
    input,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 90_000,
  })
  return { status, out: stdout, why: stderr.toString() }
}
function inRoom(command: string[], input?: string | Buffer, user = 'agent') {
  return docker(
    ['exec', '-i', '--user', user, '-w', '/workspace', name, ...command],
    input,
  )
}
function must(it: ReturnType<typeof docker>) {
  if (it.status !== 0) throw new Error(it.why.slice(-500))
  return it.out
}
const put = (path: string, bytes: string | Buffer) => {
  const script = 'mkdir -p "$(dirname "$1")" && cat > "$1"'
  const user = path.startsWith('/job/') ? 'root' : 'agent'
  must(inRoom(['sh', '-c', script, 'put', path], bytes, user))
}
const get = (path: string) => must(inRoom(['cat', path]))

interface Frozen {
  page: string
  size: 'laptop' | 'phone'
  said: string[]
}
/** What freezing says of each page, by size; and how it ended. */
const freeze = (folder: string, ...pages: string[]) => freezeWithin({}, folder, ...pages)
/** The same, with its limits of time made short. One that never ended would be ended here, after 40 s. */
function freezeWithin(
  limits: { FREEZE_PAGE_MS?: number; FREEZE_ALL_MS?: number },
  folder: string,
  ...pages: string[]
) {
  const env = Object.entries(limits).map(([key, ms]) => `${key}=${ms}`)
  const { status, out, why } = inRoom([
    ...['env', ...env, 'timeout', '40', 'node', '/job/freeze.mjs', folder, ...pages],
  ])
  expect(why).toBe('')
  expect(status, 'it ended by itself').toBeLessThan(2)
  const lines = out.toString().split('\n').filter(Boolean)
  return { status, its: lines.map((line) => JSON.parse(line) as Frozen) }
}

/** A picture of an address as a reader of it sees it: the live page's, and a cleaned one's. */
const SEEN = `
import { createRequire } from 'node:module'
import http from 'node:http'
import fs from 'node:fs'
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright-core')
const [page, width, height, to] = process.argv.slice(2)
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' }
const server = http.createServer((q, a) => {
  const at = '/workspace' + new URL(q.url, 'http://x').pathname
  if (!fs.existsSync(at)) return a.writeHead(404).end()
  a.writeHead(200, { 'content-type': TYPES[at.split('.').at(-1)] }).end(fs.readFileSync(at))
}).listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const tab = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } })
await tab.goto('http://127.0.0.1:' + server.address().port + page, { waitUntil: 'networkidle' })
await tab.evaluate(() => document.fonts.ready.then(() => {}))
await tab.waitForTimeout(600)
// Painted once more, whole: what a script changed as the page came is painted in pieces, and a round corner where two
// of them meet is a shade off, live and not frozen.
for (const seen of ['hidden', ''])
  await tab.evaluate((seen) => {
    document.body.style.visibility = seen
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  }, seen)
await tab.screenshot({ path: to })
await browser.close()
server.close()
`
function seen(page: string, size: 'laptop' | 'phone') {
  const [width, height] = size === 'laptop' ? ['1440', '900'] : ['390', '844']
  must(inRoom(['node', '/tmp/seen.mjs', page, width!, height!, '/tmp/seen.png']))
  return get('/tmp/seen.png')
}

beforeAll(async () => {
  let tarball: Buffer | null = null
  for (const from of FROM) {
    const answer = await fetch(from + COMPONENTS.tarball).catch(() => null)
    if (answer?.ok && tarball === null) tarball = Buffer.from(await answer.arrayBuffer())
  }
  const its = createHash('sha512')
    .update(tarball ?? '')
    .digest('base64')
  expect(its).toBe(COMPONENTS.integrity)
  must(
    docker([
      ...['run', '-d', '--init', '--pull', 'never', '--name', name, '--network', 'none'],
      ...['--memory', '2g', '--memory-swap', '2g', '--cpus', '2', '--cap-drop', 'ALL'],
      ...[kitHere().image, 'sleep', 'infinity'],
    ]),
  )
  const unpack =
    'mkdir -p /tmp/c ui && tar xz -C /tmp/c && cp -R /tmp/c/package/dist/. ui/'
  must(inRoom(['sh', '-c', unpack], tarball!))
  for (const { path, bytes } of drawKit().files) put(path, bytes)
  put('/tmp/seen.mjs', SEEN)
}, 120_000)
afterAll(() => void docker(['rm', '-f', '-v', name]), 60_000)

const HEAD = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>A page</title>`

describe('a page made with our components', () => {
  const PAGE = `${HEAD}
<link rel="stylesheet" href="../ui/theme.css"><link rel="stylesheet" href="style.css">
<script type="module" src="../ui/ubc.js"></script></head><body>
<ubc-app name="Class poll" person="Rae Lin">
  <a slot="nav" href="front.html">Answer</a><a slot="nav" href="results.html">Results</a>
  <h1>What helps you learn?</h1>
  <ubc-choice name="help" required><fieldset><legend>Pick one</legend>
    <label><input type="radio" name="help" value="talk"> Discussion</label>
    <label><input type="radio" name="help" value="practice" checked> Practice</label>
  </fieldset></ubc-choice>
  <ubc-chart></ubc-chart>
  <img src="mark.svg" alt="A mark" width="60" height="60">
  <form action="/answers"><button onclick="go()">Send answer</button></form>
</ubc-app>
<p class="note"><b class="in">Styles of every kind</b></p>
<script>
const made = new CSSStyleSheet()
made.replaceSync('.note { border: dashed var(--edge); border-width: 0 0 5px }')
document.adoptedStyleSheets.push(made)
document.head.append(document.createElement('style'))
document.styleSheets[document.styleSheets.length - 1].insertRule('.note { padding: 12px }')
document.querySelector('ubc-chart').rows = [{ label: 'Discussion', count: 7 }, { label: 'Practice', count: 12 }]</script>
</body></html>`

  beforeAll(() => {
    put('/workspace/one/front.html', PAGE)
    put(
      '/workspace/one/style.css',
      `@import "parts/wide.css" (min-width: 700px);
/* A comment with url(nowhere.png) in it, and @import "nowhere.css"; */
:root { --edge: #0055b7 }
h1 { border: dotted var(--edge); border-width: 0 0 3px; letter-spacing: .02em; background: url( 'mark.svg' ) right / 30px no-repeat }
.note/* between */.note { border-color: currentColor; &:has(.in) { font-size: 22px } }`,
    )
    put(
      '/workspace/one/parts/wide.css',
      '.in { background: url(../mark.svg) left / 20px no-repeat; padding-left: 40px }',
    )
    put(
      '/workspace/one/mark.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
    )
  })

  it('is seen frozen as it is seen live, and as our server sends it, byte for byte, at both sizes', () => {
    const { status, its } = freeze('one', 'front.html')
    expect(its).toMatchObject([
      { page: 'front.html', size: 'laptop', said: [] },
      { page: 'front.html', size: 'phone', said: [] },
    ])
    expect(status).toBe(0)
    for (const size of ['laptop', 'phone'] as const) {
      const live = seen('/one/front.html', size)
      const frozen = get(`one/front.${size}.html`).toString()
      expect(get(`one/front.${size}.png`).equals(live), size).toBe(true)
      expect(frozen).toMatch(/<ubc-chart[^>]*><template shadowrootmode="open">/)
      expect(frozen).not.toMatch(/<script|onclick|http:|answers"/)

      const cleaned = cleanPage(Buffer.from(frozen))
      if ('refused' in cleaned) throw new Error(cleaned.refused)
      put('/workspace/cleaned.html', cleaned.html)
      expect(seen('/cleaned.html', size).equals(live), `${size}, cleaned`).toBe(true)
    }
  }, 90_000)

  it('says what did not load, what nobody will see, and what is too large; and goes on to the next', () => {
    put(
      '/workspace/one/bad.html',
      `${HEAD}</head><body><p>Hi</p><img src="none.png" alt=""><math><mi>x</mi></math>
      <script>document.body.append('a'.repeat(1100 * 1024))</script></body></html>`,
    )
    const { status, its } = freeze('one', 'bad.html', 'nowhere.html', 'front.html')
    expect(status).toBe(1)
    const said = its[0]!.said.join('\n')
    expect(said).toMatch(/404: \S+none\.png/)
    expect(said).toContain('never shown to anybody: math')
    expect(said).toMatch(/too large: \d+ KB, and the most is 1000/)
    expect(its[2]!.said.join()).toMatch(/404/)
    expect(its.at(-1)).toMatchObject({ page: 'front.html', size: 'phone', said: [] })
  }, 90_000)
})

describe('a page that would stop the others', () => {
  const PLAIN = `${HEAD}</head><body><p>Plain</p></body></html>`
  const isPlain = (size: 'laptop' | 'phone') => ({ page: 'plain.html', size, said: [] })
  const BOTH = [isPlain('laptop'), isPlain('phone')]
  const busy = (after: number) =>
    `${HEAD}</head><body><p>Busy</p><script>setTimeout(() => { for (;;); }, ${after})</script></body></html>`
  beforeAll(() => {
    put('/workspace/odd/plain.html', PLAIN)
    put('/workspace/odd/busy.html', busy(900))
    put('/workspace/odd/busy-later.html', busy(1500))
  })
  /** Frozen before, as a folder that was copied from another design has them. */
  const OLDER = ['laptop.html', 'laptop.png', 'phone.html', 'phone.png']
  const older = (page: string) => {
    for (const one of OLDER) put(`/workspace/odd/${page}.${one}`, 'older')
  }
  const left = (page: string) =>
    must(inRoom(['sh', '-c', `cd odd && ls | grep '^${page}[.]' || true`]))
      .toString()
      .split('\n')
      .filter(Boolean)
  const browsers = () => inRoom(['pgrep', '-f', 'chromium']).out.toString().trim()
  afterEach(() => void inRoom(['pkill', '-9', '-f', 'chromium']))

  it('because it never settles: it is named, with no older one left, and the next is frozen', () => {
    for (const page of ['busy', 'plain']) older(page)
    const { status, its } = freezeWithin(
      { FREEZE_PAGE_MS: 6000 },
      ...(['odd', 'busy.html', 'busy-later.html', 'plain.html'] as const),
    )
    const said = ['not frozen: it never settles']
    expect(its.slice(0, 2)).toEqual([
      { page: 'busy.html', size: 'laptop', said },
      { page: 'busy.html', size: 'phone', said },
    ])
    expect(its.slice(4)).toMatchObject(BOTH)
    expect(left('busy')).toEqual(['busy.html'])
    expect(left('plain')).toEqual(['plain.html', ...OLDER.map((one) => `plain.${one}`)])
    expect(get('odd/plain.phone.html').toString()).toContain('Plain')
    expect(status).toBe(1)
    expect(browsers()).toBe('')
  }, 60_000)

  it('because there is no time left: each that is not done has its line, and no older one is left', () => {
    put('/workspace/odd/last.html', PLAIN)
    for (const page of ['busy', 'last']) older(page)
    const { status, its } = freezeWithin(
      { FREEZE_ALL_MS: 9000 },
      ...(['odd', 'plain.html', 'busy.html', 'last.html'] as const),
    )
    const said = ['not frozen: there was no time left for it']
    expect(its).toMatchObject([
      ...BOTH,
      { page: 'busy.html', size: 'laptop', said },
      { page: 'busy.html', size: 'phone', said },
      { page: 'last.html', size: 'laptop', said },
      { page: 'last.html', size: 'phone', said },
    ])
    for (const page of ['busy', 'last']) expect(left(page)).toEqual([`${page}.html`])
    expect(status).toBe(1)
    expect(browsers()).toBe('')
  }, 60_000)

  it.each([
    ['an address that cannot be read', '100%.png', null, /^400: \S+100%\.png$/],
    ['a picture of 3 GB', 'vast.png', 'truncate -s 3G vast.png', /^413: \S+vast\.png$/],
    ['a link out', 'out.png', 'ln -s /etc/hosts out.png', /^404: \S+out\.png$/],
    ['a file it may not read', 'shut.png', '>shut.png; chmod 0 shut.png', /^404: /],
  ])(
    'because it asks for %s',
    (_, url, make, answer) => {
      if (make !== null) must(inRoom(['sh', '-c', `cd odd && ${make}`]))
      const page = PLAIN.replace('<body>', `<body style="background:url(${url})">`)
      put('/workspace/odd/asks.html', page)
      const { its } = freeze('odd', 'asks.html', 'plain.html')
      expect(its[0]!.said).toEqual([expect.stringMatching(answer)])
      expect(its.slice(2)).toMatchObject(BOTH)
    },
    60_000,
  )

  it('because it is not there: nothing is frozen of it, and the next is', () => {
    older('gone')
    const { status, its } = freeze('odd', 'gone.html', 'plain.html')
    for (const one of its.slice(0, 2))
      expect(one.said[0]).toBe('not frozen: the page itself answers 404')
    expect(its.slice(2)).toMatchObject(BOTH)
    expect(left('gone')).toEqual([])
    expect(status).toBe(1)
  }, 60_000)

  it('because its name is no name of a file: nothing is touched by it', () => {
    put('/workspace/other/plain.html', PLAIN)
    put('/workspace/other/plain.phone.html', 'theirs')
    const names = ['../other/plain.html', '/workspace/other/plain.html', '..', 'plain']
    const { status, its } = freeze('odd', ...names, 'plain.html')
    const said = ['not frozen: name a page by its file alone, such as front.html']
    expect(its.slice(0, 8)).toEqual(
      names.flatMap((page) => ['laptop', 'phone'].map((size) => ({ page, size, said }))),
    )
    expect(its.slice(8)).toMatchObject(BOTH)
    expect(get('other/plain.phone.html').toString()).toBe('theirs')
    expect(status).toBe(1)
  }, 60_000)

  it('because one of its styles is in no language of styles', () => {
    const odd = '<style type="text/x">p { color: red }</style>'
    put('/workspace/odd/style.html', PLAIN.replace('<body>', `<body>${odd}`))
    expect(freeze('odd', 'style.html').its).toMatchObject([{ said: [] }, { said: [] }])
  }, 60_000)

  it('says a thing once, and about ten things of a page', () => {
    const script = (what: string) =>
      `<script>let n = 0; setInterval(() => { throw new Error(${what}) }, 1)</script>`
    put('/workspace/odd/same.html', PLAIN.replace('<body>', `<body>${script(`'same'`)}`))
    put('/workspace/odd/many.html', PLAIN.replace('<body>', `<body>${script('n++')}`))
    const { its } = freeze('odd', 'same.html', 'many.html')
    for (const { said } of its.slice(0, 2)) expect(said).toEqual(['Error: same'])
    for (const { said } of its.slice(2)) {
      expect(said[0]).toBe('Error: 0')
      expect(said.length).toBeLessThanOrEqual(11)
      expect(said.at(-1)).toBe('and more like these')
    }
  }, 60_000)
})

describe('a style that is not as it was written', () => {
  const same = (body: string) => {
    put('/workspace/odd/changed.html', `${HEAD}${body}</body></html>`)
    const { its } = freeze('odd', 'changed.html')
    expect(its).toMatchObject([{ said: [] }, { said: [] }])
    for (const size of ['laptop', 'phone'] as const)
      expect(
        get(`odd/changed.${size}.png`).equals(seen('/odd/changed.html', size)),
        size,
      ).toBe(true)
  }
  const BOXES = '<p class="a">One</p><p class="b">Two</p><p class="c">Three</p>'

  it('since a script changed a rule in place, in the page or in a file', () => {
    put('/workspace/odd/linked.css', '@media all { .b { background: red } }')
    same(`<link rel="stylesheet" href="linked.css"><style>.a { background: red }</style></head><body>${BOXES}<script>
      const [linked, own] = document.styleSheets
      own.cssRules[0].style.background = 'blue'
      addEventListener('load', () => { linked.cssRules[0].cssRules[0].style.background = 'lime' })</script>`)
  }, 60_000)

  const OPEN = '.a { --e: red; border: solid var(--e); border-width: 0 0 9px'
  it.each([
    ['without its last }', OPEN],
    ['without its last }, and brought in with no condition', OPEN, ''],
    ['with a comment that does not end', '.a { background: lime } /* and'],
    ['with a } too many', '.a { background: lime } } .d { color: red }'],
  ])(
    'in a file %s: the styles after it are their own',
    (_, css, when = '(min-width: 300px)') => {
      put('/workspace/odd/open.css', css)
      same(`<style>@import "open.css" ${when}; .b { background: blue }</style>
      <style>.c { background: orange }</style></head><body>${BOXES}`)
    },
    60_000,
  )
})

describe('a folder of odd things', () => {
  it('at the top of the workspace freezes as any other', () => {
    put('/workspace/top.html', `${HEAD}</head><body><p>Top</p></body></html>`)
    expect(freeze('.', 'top.html').its).toMatchObject([{ said: [] }, { said: [] }])
  }, 60_000)

  it('is read out but for a file whose name cannot be read', () => {
    must(
      inRoom([
        'sh',
        '-c',
        `mkdir names && cd names && >a.html && >"$(printf 'b\\377').html"`,
      ]),
    )
    const { status, out, why } = inRoom(['node', '/job/read-out.mjs', 'names'])
    expect(out.toString()).toBe('{"path":"a.html","base64":""}\n')
    expect(why).toMatch(/^left out: b.*\.html\n$/)
    expect(status).toBe(3)
  })
})

describe('what nobody can scroll to', () => {
  const LONG =
    'Camera one, camera two, camera three, camera four, camera five, camera six'
  const said = (body: string, style = '') => {
    put(
      '/workspace/two/hides.html',
      `${HEAD}<style>*{margin:0;box-sizing:border-box}body{font:16px/1.5 sans-serif}${style}</style></head><body>${body}</body></html>`,
    )
    const { its } = freeze('two', 'hides.html')
    return its.find(({ size }) => size === 'phone')!.said
  }
  const LINE = 'white-space:nowrap'

  it('names each box that scrolls or cuts off words, with how much of it is not seen', () => {
    const its = said(`
      <div id="row" style="overflow-x:auto;${LINE};width:300px">${LONG}</div>
      <div class="list long" style="overflow-y:scroll;height:60px"><p>One</p><p>Two</p><p>Three</p><p>Four</p></div>
      <div id="cut" style="overflow:hidden;height:30px"><p>Seen</p><p>Not seen</p></div>
      <div id="clipped" style="overflow:clip;width:120px;${LINE}"><span>${LONG}</span></div>
      <textarea style="height:40px;width:90px">${LONG}</textarea>
      <my-list><template shadowrootmode="open"><div id="in" style="overflow:hidden;height:24px"><slot></slot></div></template><p>First</p><p>Second</p></my-list>
      <my-note><template shadowrootmode="open"><div style="overflow:hidden;height:24px">Its own<br>Its end</div></template></my-note>
      <select size="2"><option>One</option><option>Two</option><option>Three</option><option>Four</option></select>`)
    expect(its).toEqual([
      expect.stringMatching(/^div#row scrolls, .*: \d+px to the side is never seen$/),
      expect.stringMatching(/^div\.list\.long scrolls, .*: 36px below is never seen$/),
      expect.stringMatching(/^textarea scrolls, /),
      expect.stringMatching(/^select scrolls, /),
      expect.stringMatching(/^div#cut cuts off words: up to 1\dpx of it, as "Not seen"$/),
      expect.stringMatching(/^div#clipped cuts off words: .*"Camera one/),
      expect.stringMatching(/^my-list > div#in cuts off words: .*"Second"$/),
      expect.stringMatching(/^my-note > div cuts off words: .*"Its end"$/),
    ])
  }, 60_000)

  it('names a page that does not scroll, a page within a box, and a fixed panel longer than the screen', () => {
    const tall = '<p>Top</p><div style="height:1200px"></div><p>The end</p>'
    expect(said(tall, 'body{overflow:hidden}')).toEqual([
      expect.stringMatching(/^body does not let the page scroll, .*"The end"$/),
    ])
    expect(said(`<main style="height:100vh;overflow:auto">${tall}</main>`)).toEqual([
      expect.stringMatching(/^main scrolls, /),
    ])
    expect(
      said(`<p>Page</p><aside style="position:fixed;top:0;right:0">${tall}</aside>`),
    ).toEqual([expect.stringMatching(/^aside is fixed, and goes on below .*"The end"$/)])
  }, 90_000)

  it('names a page wider than its screen, and words that one cuts at the side: no decoration there', () => {
    const wide = `<p style="${LINE}">${LONG}</p>`
    expect(said(wide)).toEqual([
      expect.stringMatching(/^the page is wider than the screen: \d{3}px$/),
    ])
    expect(said(wide, 'body{overflow-x:hidden}')).toEqual([
      expect.stringMatching(/^body cuts off words at the side: .*"Camera one/),
    ])
    const beside = `<p>Hello</p><i style="position:absolute;left:300px;width:400px;height:90px;background:red"></i>
      <nav style="position:absolute;left:100%;${LINE}">A drawer, shut</nav>`
    expect(said(beside, 'html{overflow-x:clip}')).toEqual([])
    expect(said(beside, 'body{overflow-x:hidden}')).toEqual([])
  }, 90_000)

  it('names only the first eight, and says how many more', () => {
    const its = said(
      `<div style="overflow:hidden;height:20px"><p>Seen</p><p>Not</p></div>`.repeat(11),
    )
    expect(its).toHaveLength(9)
    expect(its.at(-1)).toBe('and 3 more boxes like these')
  }, 30_000)

  it('says nothing of a page that scrolls as a whole, or of what is hidden on purpose', () => {
    expect(
      said(
        `
      <a href="#x" style="position:absolute;left:-999px">Skip to the list</a>
      <div style="overflow:hidden;height:60px;position:relative"><i style="position:absolute;top:40px;left:20px;width:400px;height:400px;background:red"></i>Hello</div>
      <div style="overflow:hidden;height:80px"><svg width="300" height="300"><circle r="200"/></svg></div>
      <div aria-hidden="true" style="overflow:hidden;height:40px;font-size:90px">2026</div>
      <p style="overflow:hidden;text-overflow:ellipsis;${LINE};width:120px">${LONG}</p>
      <p style="overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;width:200px">${LONG}</p>
      <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);${LINE}">For a screen reader</span>
      <span style="position:absolute;clip-path:inset(50%);overflow:hidden;width:20px;height:9px;${LINE}">For a screen reader</span>
      <div style="overflow:hidden;height:0"><p>Shut</p></div>
      <div style="overflow:hidden;height:20px"><p>Seen</p><p style="visibility:hidden">Not there</p><p style="opacity:0">Nor this</p></div>
      <h1 style="overflow:hidden;line-height:.85;font-size:60px">Tight</h1>
      <div style="overflow:hidden;${LINE}"><b class="on" style="display:inline-block">${LONG}</b></div>
      <div style="overflow:hidden;height:30px"><p class="in">Comes in</p></div>
      <div style="overflow:hidden;height:30px"><div style="position:absolute;top:900px">Not cut: placed by the page</div></div>
      <div style="overflow:auto;height:30px">Fits</div>
      <div style="position:fixed;top:100%;left:0"><p>A sheet, shut</p><p>Its end</p></div>
      <select><option>One</option><option>Two</option></select>
      <p style="margin-top:1500px">The end of the page</p>`,
        `@keyframes on{to{transform:translateX(-50%)}}.on{animation:on 20s linear infinite}
         @keyframes in{from{transform:translateY(80px)}}.in{animation:in 60s}`,
      ),
    ).toEqual([])
  }, 30_000)
})
