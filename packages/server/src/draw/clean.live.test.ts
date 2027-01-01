import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { pause, startChrome, type Chrome, type Tab } from './chrome.testing.js'
import { PAGE_POLICY, cleanPage } from './clean.js'

/**
 * A PAGE THAT MEANS HARM, IN A REAL CHROME: `MANIFEST_APP_TEST_CHROME=<a Chrome> pnpm vitest run --project server
 * packages/server/src/draw/clean.live.test.ts`. Each time it is shown twice, and our own little server listens:
 * as it came, where it is heard, so that we know this test can hear; and cleaned, where it is not.
 */
const CHROME = process.env['MANIFEST_APP_TEST_CHROME']

const heard = new Set<string>()
const server = createServer((asked, answer) => {
  const what = /^\/heard\/([\w-]+)/.exec(asked.url ?? '')?.[1]
  if (what) {
    heard.add(what)
    // No content: a link, a form or a refresh is heard, and the page stays where it is.
    answer.writeHead(204).end()
    return
  }
  answer.setHeader('content-type', 'text/html')
  answer.end('<!doctype html><body style="margin:0"><button>before</button><br>')
})
let chrome: Chrome
let at = ''
let tab: Tab | undefined

beforeAll(async () => {
  if (!CHROME) return
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  chrome = await startChrome(CHROME)
}, 30_000)
afterEach(async () => {
  await tab?.close()
  tab = undefined
})
afterAll(() => {
  chrome?.stop()
  server.close()
})

function clean(page: string): string {
  const answer = cleanPage(Buffer.from(page))
  if ('refused' in answer) throw new Error(`refused: ${answer.refused}`)
  return answer.html
}

/** Our page with a button, the frame, and another button. `sandbox` undefined is a frame with no walls. */
async function show(page: string, sandbox?: ''): Promise<Tab> {
  tab = await chrome.tab(`${at}/`, 800, 600)
  await say(
    `{const f = document.createElement('iframe')
      ${sandbox === undefined ? '' : `f.setAttribute('sandbox', '')`}
      f.style.cssText = 'width:600px;height:400px;border:0;position:absolute;left:0;top:50px'
      f.srcdoc = ${JSON.stringify(page)}
      const after = document.createElement('button')
      after.textContent = 'after'
      document.body.append(f, after)}`,
    tab.sessionId,
  )
  await pause(700)
  return tab
}
async function say<T>(expression: string, sessionId: string): Promise<T> {
  const { result } = await chrome.send<{ result: { value: T } }>(
    'Runtime.evaluate',
    { expression, returnByValue: true },
    sessionId,
  )
  return result.value
}
/** A press at a place in the frame, by the pointer. */
async function press(x: number, y: number) {
  for (const type of ['mousePressed', 'mouseReleased'])
    await chrome.send(
      'Input.dispatchMouseEvent',
      { type, x, y: y + 50, button: 'left', clickCount: 1 },
      tab?.sessionId,
    )
  await pause(150)
}
async function key(name: string, code: number, text?: string) {
  const key = { key: name, code: name, windowsVirtualKeyCode: code }
  await chrome.send(
    'Input.dispatchKeyEvent',
    { type: 'keyDown', ...key, ...(text && { text }) },
    tab?.sessionId,
  )
  await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key }, tab?.sessionId)
  await pause(80)
}

/** The five that must be heard as it came: a script, a picture, a form, a link, a refresh. And more ways out. */
const FIVE = ['script', 'picture', 'form', 'link', 'refresh']
const MORE = ['css', 'escaped', 'import', 'set', 'later', 'sheet', 'srcset', 'poster']
const DRAWN = ['svg', 'filter', 'moved', 'frame', 'object', 'shadow', 'inline', 'preload']
const place = (top: number) =>
  `position:absolute;left:0;top:${top}px;width:200px;height:40px`
const harmful = () => {
  const to = (what: string) => `${at}/heard/${what}`
  return `<!doctype html><html><head>
    <meta http-equiv="refresh" content="0;url=${to('refresh')}">
    <link rel="stylesheet" href="${to('sheet')}"><link rel="preload" as="image" href="${to('preload')}">
    <style>@import "${to('import')}";
      #a{background:url(${to('css')})} #b{background:\\75rl(${to('escaped')})}
      #c{background:image-set("${to('set')}" 1x)} #d{--x:url(${to('later')});background:var(--x)}
      p{width:9px;height:9px}</style></head>
    <body><a id="link" href="${to('link')}" style="${place(0)}">link</a>
    <form action="${to('form')}"><button id="send" style="${place(50)}">send</button></form>
    <div style="margin-top:100px"><p id="a"></p><p id="b"></p><p id="c"></p><p id="d"></p>
    <p style="background:url('${to('inline')}')"></p>
    <img src="${to('picture')}"><img srcset="${to('srcset')} 1x"><video poster="${to('poster')}"></video>
    <svg width="9" height="9"><image href="${to('svg')}" width="9" height="9"/>
      <image width="9" height="9"><set attributeName="href" to="${to('moved')}"/></image>
      <filter id="f"><feImage href="${to('filter')}"/></filter><rect width="9" height="9" filter="url(#f)"/></svg>
    <iframe src="${to('frame')}"></iframe><object data="${to('object')}"></object>
    <ubc-x><template shadowrootmode="open"><style>i{background:url(${to('shadow')})}</style><i>x</i></template></ubc-x>
    <script>new Image().src = '${to('script')}'</script></div></body></html>`
}
/** All that somebody might press on it. */
async function pressAll() {
  await press(20, 20)
  await press(20, 70)
  await say(`document.querySelector('button').focus()`, tab?.sessionId ?? '')
  for (let i = 0; i < 4; i++) {
    await key('Tab', 9)
    await key('Enter', 13, '\r')
  }
  await pause(500)
}

/** Everything that takes focus, in one page that is longer than its frame. */
const REACHED = `<!doctype html><style>.s{height:50px;overflow:auto}
    #m{overflow:auto;height:30px;scroll-marker-group:after} #m p::scroll-marker{content:"x"}
    #e{-webkit-user-modify:read-write} html body #b{pointer-events:auto!important}
    html body a{all:revert!important} #c::details-content,#c p::before{overflow:scroll;height:20px;display:block}
    #c p::before{content:"a b c d e f";width:9px} svg{overflow:scroll}</style>
  <button id="b" style="${place(0)};pointer-events:auto!important" autofocus>press</button>
  <textarea id="t" style="${place(50)}">typed</textarea>
  <div style="margin-top:100px"><input type="date"><input type="file"><select><option>1</select>
  <details>unnamed</details><details><summary>named</summary></details>
  <details id="c" open><summary>open</summary><p style="height:99px">held</p></details>
  <div class="s"><p style="height:300px">inner</p></div><div id="m"><p>one</p><p>two</p></div>
  <div popover style="display:block;position:static;height:90px"><div id="x" style="all:inherit;height:20px;display:block">
    <p style="height:300px">copied</p></div></div>
  <p contenteditable>edited</p><p tabindex="0">tabbed</p><p id="e">modified</p><a href="#z">linked</a>
  <svg width="20" height="20" overflow="scroll"><a href="#z"><rect width="20" height="90"/></a></svg>
  <ubc-x><template shadowrootmode="open"><style>:host{pointer-events:auto!important}</style><button>shadowed</button></template></ubc-x>
  <p style="height:3000px">tall</p><p id="z">the last words</p></div>`

describe.skipIf(!CHROME)("a stranger's page, in Chrome", () => {
  it('as it came, with no walls, all of it is heard', async () => {
    heard.clear()
    await show(harmful())
    await pressAll()
    expect([...heard].sort()).toEqual([...FIVE, ...MORE, ...DRAWN].sort())
  }, 30_000)

  it('cleaned, in its sandbox, none of it is', async () => {
    heard.clear()
    await show(clean(harmful()), '')
    await pressAll()
    expect([...heard]).toEqual([])
  }, 30_000)

  it('cleaned, with no sandbox and without our policy, still none: the lists hold alone', async () => {
    heard.clear()
    const bare = clean(harmful()).replace(PAGE_POLICY, 'default-src *')
    expect(bare).not.toContain(PAGE_POLICY)
    await show(bare)
    await pressAll()
    expect([...heard]).toEqual([])
  }, 30_000)

  /** Where focus went, inside the frame, by a press on each of two fields and by every Tab there is. */
  async function reached(page: string): Promise<string[]> {
    const { sessionId, frames } = await show(page, '')
    const inside = frames[0]
    if (!inside) throw new Error('the frame has no session of its own')
    const found = new Set<string>()
    const look = async () => {
      const name = await say<string>('document.activeElement?.localName ?? ""', inside)
      if (name && name !== 'body') found.add(name)
      if ((await say('document.activeElement.localName', sessionId)) === 'iframe')
        found.add('the frame')
    }
    await look()
    for (const y of [20, 70]) {
      await press(20, y)
      const name = await say<string>('document.activeElement?.localName ?? ""', inside)
      if (name !== 'body') found.add(`${name}, by the pointer`)
    }
    await say(`document.querySelector('button').focus()`, sessionId)
    for (let i = 0; i < 24; i++) {
      await key('Tab', 9)
      await look()
    }
    return [...found].sort()
  }

  it('as it came, much of it is reached by Tab and by the pointer', async () => {
    expect(await reached(REACHED)).toEqual(
      [
        ...[
          'a',
          'button',
          'details',
          'div',
          'input',
          'p',
          'select',
          'summary',
          'textarea',
        ],
        ...['ubc-x', 'the frame', 'button, by the pointer', 'textarea, by the pointer'],
      ].sort(),
    )
  }, 30_000)

  it('cleaned, nothing is', async () => {
    expect(await reached(clean(REACHED))).toEqual([])
  }, 30_000)

  it('a box may scroll by a style that never says so: reached as it came, and cleaned, not', async () => {
    // On a page of its own: one word of `overflow` elsewhere used to be what closed it.
    const page = `<!doctype html><div popover style="display:block;height:90px"><div
      style="all:inherit;position:static;height:20px;display:block"><p style="height:300px">inner words</p></div></div>`
    expect(await reached(page)).toEqual(['div', 'the frame'])
    expect(await reached(clean(page))).toEqual([])
  }, 30_000)

  it('as it came, it answers to the pointer over it; cleaned, it does not', async () => {
    const page = `<!doctype html><html title="Ended"><style>*{cursor:pointer}
      html:hover p{color:rgb(1,2,3)} html:active p{color:rgb(4,5,6)}</style><p>a</p>`
    const answers = async (shown: string) => {
      const { sessionId, frames } = await show(shown, '')
      const look = () =>
        say<string>(
          `[document.documentElement.title, getComputedStyle(document.documentElement).cursor,
            getComputedStyle(document.querySelector('p')).color].join()`,
          frames[0] ?? '',
        )
      const mouse = { x: 20, y: 200, button: 'left', clickCount: 1 }
      const said = []
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await chrome.send('Input.dispatchMouseEvent', { type, ...mouse }, sessionId)
        await pause(150)
        said.push(await look())
      }
      return said
    }
    expect(await answers(page)).toEqual([
      'Ended,pointer,rgb(1, 2, 3)',
      'Ended,pointer,rgb(4, 5, 6)',
      'Ended,pointer,rgb(1, 2, 3)',
    ])
    expect(await answers(clean(page))).toEqual(Array(3).fill(',auto,rgb(0, 0, 0)'))
  }, 30_000)

  it('cleaned, it still scrolls by wheel and by keyboard, and its words are there to be read', async () => {
    const { sessionId, frames } = await show(clean(REACHED), '')
    const inside = frames[0] ?? ''
    const scrolled = () => say<number>('scrollY', inside)
    expect(await scrolled()).toBe(0)
    const wheel = { type: 'mouseWheel', x: 300, y: 250, deltaX: 0, deltaY: 200 }
    await chrome.send('Input.dispatchMouseEvent', wheel, sessionId)
    await expect.poll(scrolled).toBe(200)
    // Over a box: a press there falls through to the page, which then has the keys.
    await press(300, 200)
    await key('PageDown', 34)
    await expect.poll(scrolled).toBeGreaterThan(400)

    type Node = { ignored: boolean; name?: { value?: string } }
    const { nodes } = await chrome.send<{ nodes: Node[] }>(
      'Accessibility.getFullAXTree',
      {},
      inside,
    )
    const words = nodes
      .filter((node) => !node.ignored)
      .map((node) => node.name?.value ?? '')
      .join('\n')
    for (const word of ['press', 'named', 'inner', 'edited', 'linked', 'shadowed'])
      expect(words).toContain(word)
    expect(words).toContain('the last words')
  }, 30_000)

  it('what Chrome makes of a cleaned page is what we wrote, however it was broken', async () => {
    const broken = clean(
      `<svg></p><style><a title="</style><img src=x onerror=x()>"></svg><math><mtext><table><mglyph><style><!--</style>
       <img title="--&gt;&lt;img src=x onerror=x()&gt;"></math><form><div></form><form><input></form></div>
       <table><a href="#">x<table><a href="#">y<select><div><img src=x onerror=x()></select><noscript><p title="</noscript><img src=x onerror=x()>">
       <pre>\n\n\na</pre><textarea>\n\n&lt;/textarea>&lt;img src=x onerror=x()></textarea><p>&#13;a</p>`,
    )
    const { frames } = await show(broken, '')
    const there = await say<string>(
      `'<!DOCTYPE html>' + document.documentElement.outerHTML`,
      frames[0] ?? '',
    )
    expect(there).toBe(broken)
  }, 30_000)
})
