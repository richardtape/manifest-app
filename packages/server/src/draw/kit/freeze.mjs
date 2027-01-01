// freeze.mjs <folder> <page.html>... : each page as a browser ends up with it, as one file with no script.
// Writes <page>.laptop.html (1440x900) and <page>.phone.html (390x844) beside it, each with a picture taken from it
// with scripts off, and prints a line for each: `said` is what is wrong with it, for pi to mend. Ends with 1 when
// anything was said. It runs in the room, so nothing it makes is trusted for having come from here (draw/clean.ts).
import { createRequire } from 'node:module'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { hides } from './hides.mjs'

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright-core')

const SIZES = [
  ['laptop', 1440, 900],
  ['phone', 390, 844],
]
/** Our server takes a page of 1024 KB, and adds a little of its own to it. */
const MOST_KB = 1000
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json',
}

/** The page as it stands, with all it uses inside it. It runs within the page. */
async function frozen(csp) {
  // What our server would take out, or the freezing does: said, for the picture may not show that it is gone.
  const LOST = 'math, foreignObject, iframe, object, embed, video, audio'
  const lost = new Set()
  const data = async (url) => {
    const r = await fetch(url).catch(() => null)
    if (!r?.ok) return 'data:,'
    const b = await r.blob()
    return new Promise((done) => {
      const reader = new FileReader()
      reader.onload = () => done(reader.result)
      reader.readAsDataURL(b)
    })
  }
  const kept = new Map()
  const keep = (url, base = document.baseURI) => {
    if (!URL.canParse(url, base)) return 'data:,'
    const { href } = new URL(url, base)
    return kept.get(href) ?? kept.set(href, data(href)).get(href)
  }
  /** A component's own states, which only its script can say: asked for in the styles, by name. */
  const STATE = /:state\(\s*([\w-]+)\s*\)/g
  const states = new Set()
  /** The elements that may have one, each with its copy. */
  const owners = []
  const URLS = /url\(\s*(["']?)(.*?)\1\s*\)/g
  /** Everything the CSS names, within it. */
  async function within(text, base) {
    let out = text
    for (const [all, , url] of [...text.matchAll(URLS)])
      if (!/^(?:data:|#)/.test(url))
        out = out.replaceAll(all, `url("${await keep(url, base)}")`)
    return out
  }

  /**
   * A style as it was written, where that is known. Never `cssText` if it can be helped: Chromium writes nothing at all
   * for `border: solid var(--a)` once a `border-width` follows it, and the border is gone.
   */
  async function source(sheet) {
    if (sheet.changedByScript) return null
    if (sheet.ownerNode?.localName === 'style') return sheet.ownerNode.textContent
    if (!sheet.href) return sheet.writtenAs ?? null
    const r = await fetch(sheet.href).catch(() => null)
    return r?.ok ? r.text() : null
  }
  const STRING_OR_COMMENT = /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|\/\*[^]*?\*\//g
  const IMPORT = /@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/gi
  /** What an `@import` brings in, under the conditions it was brought in with. */
  async function imported({ styleSheet, media, layerName, supportsText }, base) {
    if (!styleSheet) return ''
    let its = await rules(styleSheet, styleSheet.href ?? base)
    if (layerName !== null) its = `@layer ${layerName} {${its}}\n`
    if (supportsText) its = `@supports (${supportsText}) {${its}}\n`
    return media.mediaText ? `@media ${media.mediaText} {${its}}\n` : its
  }
  async function rules(sheet, base) {
    const all = [...sheet.cssRules]
    let before = ''
    for (const rule of all)
      if (rule instanceof CSSImportRule) before += await imported(rule, base)
    const written = await source(sheet)
    const rest =
      written === null
        ? all
            .map((rule) => (rule instanceof CSSImportRule ? '' : rule.cssText + '\n'))
            .join('')
        : written
            // An empty comment stands for each: `.a/* */.b` is not `.a .b`.
            .replace(STRING_OR_COMMENT, (one) => (one.startsWith('/*') ? '/**/' : one))
            .replace(IMPORT, '')
    return before + (await within(rest, base))
  }
  async function css(sheet, base) {
    const out = await rules(sheet, base)
    for (const [, state] of out.matchAll(STATE)) states.add(state)
    // Every element had its script here, and has none in the frozen page.
    return out
      .replaceAll(':not(:defined)', ':not(*)')
      .replaceAll(':defined', ':is(*)')
      .replaceAll(STATE, '[data-state-$1]')
      .replaceAll('</', '<\\/')
  }

  const styled = async (sheet, base) => {
    const one = document.createElement('style')
    one.textContent = await css(sheet, base)
    return one
  }

  async function attributes(one, tag) {
    for (const { name, value } of [...one.attributes]) {
      if (
        /^on/i.test(name) ||
        ['action', 'formaction', 'target', 'ping', 'srcset'].includes(name)
      )
        one.removeAttribute(name)
      else if (/href$/i.test(name) && !value.startsWith('#')) {
        if (tag === 'a' || tag === 'area') one.setAttribute(name, '#')
        else one.removeAttribute(name)
      } else if (name === 'src')
        one.setAttribute('src', value.startsWith('data:') ? value : await keep(value))
      else if (name === 'style' && /url\(/.test(value))
        one.setAttribute('style', await within(value, document.baseURI))
    }
  }

  async function copy(node) {
    if (node.nodeType !== 1) return node.nodeType === 3 ? node.cloneNode() : null
    const tag = node.localName
    if (node.matches(LOST)) lost.add(tag)
    if (
      [
        'script',
        'noscript',
        'iframe',
        'object',
        'embed',
        'base',
        'link',
        'template',
      ].includes(tag)
    )
      return null
    if (tag === 'meta' && !node.hasAttribute('charset') && node.name !== 'viewport')
      return null
    if (tag === 'canvas') {
      const picture = document.createElement('img')
      picture.src = node.toDataURL()
      picture.className = node.className
      picture.style.cssText = node.style.cssText
      picture.id = node.id
      return picture
    }
    if (tag === 'style') {
      const one = await styled(node.sheet, document.baseURI)
      for (const { name, value } of node.attributes) one.setAttribute(name, value)
      return one
    }
    const one = node.cloneNode(false)
    await attributes(one, tag)
    if (tag.includes('-')) owners.push([node, one])
    if (tag === 'input') {
      one.toggleAttribute('checked', node.checked)
      if (!['checkbox', 'radio'].includes(node.type))
        one.setAttribute('value', node.value)
    }
    if (tag === 'option') one.toggleAttribute('selected', node.selected)
    if (node.shadowRoot) {
      const inside = document.createElement('template')
      inside.setAttribute('shadowrootmode', 'open')
      for (const sheet of node.shadowRoot.adoptedStyleSheets)
        inside.content.append(await styled(sheet, document.baseURI))
      await children(node.shadowRoot, inside.content)
      one.append(inside)
    }
    if (tag === 'textarea') one.textContent = node.value
    else await children(node, one)
    return one
  }
  async function children(from, to) {
    for (const child of from.childNodes) {
      const its = await copy(child)
      if (its) to.append(its)
    }
  }

  const html = document.documentElement.cloneNode(false)
  const head = document.createElement('head')
  head.innerHTML = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width, initial-scale=1"><title></title>`
  head.querySelector('title').textContent = document.title
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
    if (sheet.ownerNode && document.body.contains(sheet.ownerNode)) continue
    const one = await styled(sheet, sheet.href ?? document.baseURI)
    if (sheet.media?.mediaText) one.media = sheet.media.mediaText
    head.append(one)
  }
  html.append(head, await copy(document.body))
  // Last, when every style has been read. An attribute weighs what a state does.
  for (const [node, one] of owners)
    for (const state of states)
      if (node.matches(`:state(${state})`)) one.setAttribute(`data-state-${state}`, '')
  return { page: '<!doctype html>\n' + html.outerHTML, lost: [...lost] }
}

/** Before any script of the page: a style that a script makes is written down as it was given. */
function remember() {
  const { prototype: sheet } = CSSStyleSheet
  for (const name of ['replace', 'replaceSync']) {
    const as = sheet[name]
    sheet[name] = function (text) {
      this.writtenAs = String(text)
      this.changedByScript = false
      return as.call(this, text)
    }
  }
  for (const name of ['insertRule', 'deleteRule']) {
    const as = sheet[name]
    sheet[name] = function (...given) {
      this.changedByScript = true
      return as.apply(this, given)
    }
  }
}

/** One page at one size: what it makes, and what there is to say of it. */
async function freeze(browser, from, root, page, [as, width, height]) {
  const said = []
  const tab = await browser.newPage({ viewport: { width, height } })
  tab.on('pageerror', (e) => said.push(String(e).slice(0, 200)))
  tab.on('requestfailed', (r) => said.push('not loaded: ' + r.url().slice(0, 150)))
  tab.on('response', (r) => {
    if (r.status() >= 400 && !r.url().endsWith('favicon.ico'))
      said.push(`${r.status()}: ${r.url().slice(0, 150)}`)
  })
  const still = await browser.newPage({
    viewport: { width, height },
    javaScriptEnabled: false,
  })
  try {
    await tab.addInitScript(remember)
    await tab.goto(from + page, { waitUntil: 'networkidle' })
    await tab.evaluate(() => document.fonts.ready.then(() => {}))
    await tab.waitForTimeout(600)
    const { page: html, lost } = await tab.evaluate(frozen, CSP)
    if (lost.length > 0) said.push(`never shown to anybody: ${lost.join(', ')}`)

    const file = path.join(root, `${page.replace(/\.html$/, '')}.${as}`)
    fs.writeFileSync(`${file}.html`, html)
    await still.goto('file://' + `${file}.html`)
    await still.waitForTimeout(300)
    await still.screenshot({ path: `${file}.png` })
    // Measured on the frozen page, which is what they will see, and once its picture is taken.
    said.push(...(await still.evaluate(hides)))

    const kb = Math.ceil(Buffer.byteLength(html) / 1024)
    if (kb > MOST_KB) said.push(`too large: ${kb} KB, and the most is ${MOST_KB}`)
    return { page, size: as, kb, said }
  } catch (e) {
    return { page, size: as, said: [...said, `not frozen: ${String(e).slice(0, 200)}`] }
  } finally {
    await tab.close()
    await still.close()
  }
}

const [dir, ...pages] = process.argv.slice(2)
const root = path.resolve(dir)
const above = path.dirname(root)
const server = http
  .createServer((q, a) => {
    const at = path.join(above, decodeURIComponent(new URL(q.url, 'http://x').pathname))
    if (!at.startsWith(above) || !fs.existsSync(at) || !fs.statSync(at).isFile())
      return a.writeHead(404).end()
    const type = TYPES[path.extname(at)] ?? 'application/octet-stream'
    a.writeHead(200, { 'content-type': type }).end(fs.readFileSync(at))
  })
  .listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))
const from = `http://127.0.0.1:${server.address().port}/${path.basename(root)}/`
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
for (const page of pages)
  for (const size of SIZES) {
    const its = await freeze(browser, from, root, page, size)
    console.log(JSON.stringify(its))
    if (its.said.length > 0) process.exitCode = 1
  }
await browser.close()
server.close()
