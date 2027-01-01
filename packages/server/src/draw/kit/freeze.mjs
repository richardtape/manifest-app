// freeze.mjs <folder> <page.html>... : each page as a browser ends up with it, as one file with no script.
// Writes <page>.laptop.html (1440x900) and <page>.phone.html (390x844) beside it, each with a picture taken from it
// with scripts off, and prints a line for each: `said` is what is wrong with it, for pi to mend. Ends with 1 when
// anything was said. It runs in the room, so nothing it makes is trusted for having come from here (draw/clean.ts).
// It always ends, and one page never stops the others: each has its time, and so has the whole. A page that is not frozen
// has no frozen files, for an older one would be taken for it.
import { createRequire } from 'node:module'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { hides } from './hides.mjs'
import { frozen, remember } from './in-page.mjs'

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright-core')

const SIZES = [
  ['laptop', 1440, 900],
  ['phone', 390, 844],
]
/** Our server takes a page of 1024 KB, and adds a little of its own to it. */
const MOST_KB = 1000
/** The longest for one page at one size, and for all of them: 7 pages at both sizes take a minute or two. */
const PAGE_MS = Number(process.env.FREEZE_PAGE_MS) || 45_000
const ALL_MS = Number(process.env.FREEZE_ALL_MS) || 300_000
const CLOSE_MS = 5000
/** The largest file that a page is given. */
const MOST_BYTES = 8 * 1024 * 1024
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

/** What came wrong while a page was read: each thing once, and the first few. A page may throw without end. */
function troubles() {
  const MOST = 5
  const its = new Set()
  return {
    its,
    add(what) {
      if (its.size < MOST) its.add(what)
      else if (!its.has(what)) its.add(MORE)
    },
  }
}
const MORE = 'and more like these'
const SAID_MOST = 10
const short = (said) =>
  said.length > SAID_MOST ? [...said.slice(0, SAID_MOST), MORE] : said

const LATE = Symbol('late')
/** What comes of it, or LATE. What is left behind may still fail, and nobody is told. */
async function within(ms, work) {
  let timer
  const late = new Promise((done) => (timer = setTimeout(done, ms, LATE)))
  work.catch(() => {})
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

/** The browser, started when it is first wanted. As a server, for only that can be killed when it hears nothing. */
let running = null
async function start() {
  const server = await chromium.launchServer({
    host: '127.0.0.1',
    executablePath: process.env.CHROMIUM,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
  return { server, browser: await chromium.connect(server.wsEndpoint()) }
}
async function kill() {
  const was = running
  running = null
  if (was)
    await within(
      CLOSE_MS,
      was.then(({ server }) => server.kill()),
    ).catch(() => {})
}

/** Where a page at one size goes, without its ending. */
const frozenAs = (page, as) => path.join(root, `${page.replace(/\.html$/, '')}.${as}`)
function remove(page, as) {
  for (const ending of ['html', 'png'])
    try {
      fs.rmSync(`${frozenAs(page, as)}.${ending}`, { recursive: true, force: true })
    } catch {
      // Then it cannot be written either, and that is said.
    }
}

/** One page at one size: what it makes, and what there is to say of it. */
async function freeze(page, [as, width, height], trouble) {
  const { browser } = await (running ??= start())
  const tab = await browser.newPage({ viewport: { width, height } })
  tab.on('pageerror', (e) => trouble.add(String(e).slice(0, 200)))
  tab.on('requestfailed', (r) => trouble.add('not loaded: ' + r.url().slice(0, 150)))
  let answered = 0
  tab.on('response', (r) => {
    if (r.request().isNavigationRequest() && r.frame() === tab.mainFrame())
      answered = r.status()
    if (r.status() >= 400 && !r.url().endsWith('favicon.ico'))
      trouble.add(`${r.status()}: ${r.url().slice(0, 150)}`)
  })
  const still = await browser.newPage({
    viewport: { width, height },
    javaScriptEnabled: false,
  })
  await tab.addInitScript(remember)
  const going = tab.goto(from + page, { waitUntil: 'networkidle' })
  await going.catch((e) => {
    if (answered < 400) throw e
  })
  // What a browser shows in the place of a page that is not there is no page of theirs.
  if (answered >= 400) throw `the page itself answers ${answered}`
  await tab.evaluate(() => document.fonts.ready.then(() => {}))
  await tab.waitForTimeout(600)
  const { page: html, lost } = await tab.evaluate(frozen, CSP)
  const said = lost.length > 0 ? [`never shown to anybody: ${lost.join(', ')}`] : []

  const file = frozenAs(page, as)
  fs.writeFileSync(`${file}.html`, html)
  await still.goto('file://' + `${file}.html`)
  await still.waitForTimeout(300)
  await still.screenshot({ path: `${file}.png` })
  const kb = Math.ceil(Buffer.byteLength(html) / 1024)
  if (kb > MOST_KB) said.push(`too large: ${kb} KB, and the most is ${MOST_KB}`)
  // Measured on the frozen page, which is what they will see, and once its picture is taken.
  return { kb, said: [...said, ...trouble.its, ...(await still.evaluate(hides))] }
}

/** The same, in the time there is. What does not end is left, and its browser with it: a tab that hangs cannot close. */
async function inTime(page, size) {
  const its = { page, size: size[0] }
  const left = until - performance.now()
  const noTime = 'not frozen: there was no time left for it'
  if (left <= 0) return { ...its, said: [noTime] }
  const trouble = troubles()
  const not = async (why) => {
    await kill()
    remove(page, its.size)
    return { ...its, said: short([why, ...trouble.its]) }
  }
  try {
    const made = await within(Math.min(left, PAGE_MS), freeze(page, size, trouble))
    if (made === LATE)
      return await not(left < PAGE_MS ? noTime : 'not frozen: it never settles')
    const { browser } = await running
    const tabs = Promise.all(browser.contexts().map((one) => one.close()))
    if ((await within(CLOSE_MS, tabs)) === LATE) await kill()
    return { ...its, kb: made.kb, said: short(made.said) }
  } catch (e) {
    return await not(`not frozen: ${String(e).slice(0, 200)}`)
  }
}

/** A page by its file alone: another path would be frozen, and its older files removed, in somebody else's folder. */
const isName = (page) => /^\w[\w.-]*\.html$/.test(page)
const NO_NAME = 'not frozen: name a page by its file alone, such as front.html'

const until = performance.now() + ALL_MS
const [dir, ...pages] = process.argv.slice(2)
const asked = path.resolve(dir)
// What is beside the folder is served too, for the components are there; and the folder alone at the top of the disk.
const beside = path.dirname(asked) === '/' ? asked : path.dirname(asked)
const above = fs.realpathSync(beside)
const root = path.join(above, path.relative(beside, asked))

/** A file of theirs, or the number that says why not. Whatever is asked for, it never throws. */
function found(url) {
  let name
  try {
    name = decodeURIComponent(new URL('http://x' + url).pathname)
  } catch {
    return 400
  }
  try {
    const at = fs.realpathSync(path.join(above, name))
    if (!at.startsWith(above + path.sep)) return 404
    const its = fs.statSync(at)
    if (!its.isFile()) return 404
    return its.size > MOST_BYTES ? 413 : fs.readFileSync(at)
  } catch {
    return 404
  }
}
const server = http
  .createServer((q, a) => {
    const its = found(q.url)
    if (typeof its === 'number') return a.writeHead(its).end()
    const type = TYPES[path.extname(q.url.split(/[?#]/)[0])] ?? 'application/octet-stream'
    a.writeHead(200, { 'content-type': type }).end(its)
  })
  .listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))
const from = `http://127.0.0.1:${server.address().port}/${path.relative(above, root)}/`
// All of them first, whatever then becomes of this.
for (const page of pages.filter(isName)) for (const [as] of SIZES) remove(page, as)
for (const page of pages)
  for (const size of SIZES) {
    const its = isName(page)
      ? await inTime(page, size)
      : { page, size: size[0], said: [NO_NAME] }
    console.log(JSON.stringify(its))
    if (its.said.length > 0) process.exitCode = 1
  }
await kill()
// Whatever still hangs ends here.
process.exit()
