/**
 * Proof that a Tab works a page as a person would and keeps everything it was served, in a
 * real Chrome: `node packages/bench/src/tab.live.ts [where shots go]`. Not Vitest: it needs
 * Chrome. It talks to servers of its own, on ports the OS picks, and to nothing else.
 */
import { createHash } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { launchChrome, Report } from '../../../scripts/walk/index.ts'
import { Tab } from './tab.ts'
import { Traffic } from './traffic.ts'
import type { Received, Who } from './types.ts'

// ---- the app under test ----

const PAGES: Record<string, string> = {
  '/': `<title>Office hours</title><h1>Office hours</h1>
    <table>
      <tr><td>10:00</td><td><button onclick="book('10:00')">Book</button></td></tr>
      <tr><td>10:15</td><td><button onclick="book('10:15')">Book</button></td></tr>
    </table>
    <label>Week <select id=week onchange="said.textContent = 'Showing ' + this.value">
      <option>Week 3<option>Week 4<option disabled>Week 5</select></label>
    <label>Your name <input id=who oninput="said.textContent = 'Hello ' + this.value"></label>
    <button onclick="if (confirm('Cancel your booking?')) said.textContent = 'Cancelled'">Cancel</button>
    <button disabled onclick="said.textContent = 'Closed was pressed'">Closed</button>
    <button id=goes onclick="this.remove()">Goes</button>
    <a href=/second target=_blank>Second page</a>
    <a href=/results.csv>Results</a>
    <button onclick="mine()">Save mine</button>
    <p id=said role=status></p>
    <script>
      async function book(at) {
        const answer = await fetch('/book', { method: 'POST', body: JSON.stringify({ at }),
          headers: { 'content-type': 'application/json' } })
        said.textContent = (await answer.json()).said
      }
      function mine() {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob(['mine,1'], { type: 'text/csv' }))
        a.download = 'mine.csv'
        a.click()
      }
    </script>`,
  '/second': '<title>Second</title><h1>The second page</h1><p>canary-second</p>',
  '/live': `<h1>Live</h1><ul id=list></ul><button onclick="add('pressed')">Add</button><script>
      const add = (text) => list.append(Object.assign(document.createElement('li'), { textContent: text }))
      new EventSource('/events').onmessage = (e) => add(e.data)
      new WebSocket(location.origin.replace('http', 'ws') + '/socket').onmessage = (e) => add(e.data)
      fetch('/stream').then(async (answer) => {
        const body = answer.body.getReader()
        for (;;) { const { value, done } = await body.read(); if (done) break
          add(new TextDecoder().decode(value)) }
      })
    </script>`,
  '/leaving': `<h1>One</h1><script>
      fetch('/quick').then((answer) => answer.text()).then(() => { location = '/second' })
    </script>`,
  '/fields': `<form method=post action=/saved id=form>
      <label>Day <input type=date name=day required></label>
      <label>From <input type=time name=from></label>
      <label>Opens <input type=datetime-local name=opens></label>
      <label>Seats <input type=number name=seats value=3></label>
      <label>Note <textarea name=note>old words</textarea></label>
      <div contenteditable=true id=rich>old rich</div>
      <label>Late <input type=checkbox name=late></label>
      <label>Fixed <input readonly value=stays></label>
      <button>Save</button>
    </form><p id=state></p><script>
      const state0 = {}
      // As React does: a change is known only by a native input event.
      form.addEventListener('input', (e) => {
        state0[e.target.name || e.target.id] = e.target.value ?? e.target.textContent
        state.textContent = JSON.stringify(state0)
      })
      // And it puts a setter of its own on the field: a value set through that is no news.
      const real = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
      let known = ''
      Object.defineProperty(form.day, 'value', {
        get() { return real.get.call(this) },
        set(value) { known = value; real.set.call(this, value) },
      })
      form.day.addEventListener('input', (e) => {
        if (form.day.value === known) e.stopPropagation()
        known = form.day.value
      })
    </script>`,
  '/files': `<form method=post action=/uploaded enctype=multipart/form-data id=form>
      <label>Draft <input type=file name=draft onchange="read(this)"></label>
      <button type=button onclick="other.click()">Upload a file</button>
      <input type=file id=other style="display:none" onchange="read(this)">
    </form><p id=got></p><script>
      async function read(field) { got.textContent = 'Got: ' + (await field.files[0].text()) }
    </script>`,
  '/cards': `<style>.card{cursor:pointer;display:block}</style><h1>Quizzes</h1>
      <div class=card onclick="out.textContent = 'opened one'"><b>Quiz one</b> <span>3 questions</span></div>
      <div class=card onpointerdown="out.textContent = 'opened two'"><b>Quiz two</b></div>
      <iframe srcdoc="<button onclick=&quot;parent.out.textContent='framed'&quot;>In a frame</button>"></iframe>
      <button onclick="const w = window.open(''); w.location = '/second'">Report</button>
      <p id=out></p>`,
  '/loop': `<h1>Loop</h1><button onclick="for (;;) alert('again and again')">Alerts</button>`,
  '/spin': `<h1>Spin</h1><button onclick="for (;;) {}">Spin</button>`,
  '/long': `<h1>Long</h1>${'<p>many words here</p>'.repeat(2000)}`,
  '/enter': `<form onsubmit="event.preventDefault(); out.textContent = 'sent ' + q.value">
    <input id=q aria-label=Find></form><p id=out></p>
    <button onclick="out.textContent = 'got ' + prompt('Which week?', 'Week 3')">Ask</button>`,
  '/leave': `<button>Here</button>
    <button onclick="location = 'http://localhost:' + location.port + '/crowd'">Leave</button>`,
  '/crowd': `<p id=out></p>${`<button aria-label=Other onclick="out.textContent = 'pressed'"></button>`.repeat(200)}`,
  '/busy': `<h1>Busy</h1><script>setInterval(() => fetch('/quick?' + Math.random()), 100)</script>`,
  '/hold': `<h1>Hold</h1><script>fetch('/never')</script>`,
  '/kinds': `<h1>Kinds</h1><img src=/pic.png><script>
      for (const path of ['/gz', '/latin', '/file.pdf', '/empty', '/unlabelled']) fetch(path)
      new Worker('/worker.js')
    </script>`,
}

const app = http.createServer((request, response) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => chunks.push(chunk))
  request.on('end', () => answer(request, response, Buffer.concat(chunks)))
})
const idp = http.createServer((request, response) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => chunks.push(chunk))
  request.on('end', () => atIdp(request, response, Buffer.concat(chunks).toString()))
})
/** What a server saw, for the checks that ask what was really sent. */
const seen: {
  method: string
  url: string
  body: string
  headers: http.IncomingHttpHeaders
}[] = []

const cookie = (request: http.IncomingMessage, name: string) =>
  new RegExp(`${name}=([^;]+)`).exec(request.headers.cookie ?? '')?.[1]

function answer(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  sent: Buffer,
) {
  const url = request.url ?? '/'
  const path = url.split('?')[0] ?? '/'
  const body = sent.toString()
  seen.push({ method: request.method ?? '', url, body, headers: request.headers })
  const say = (
    type: string,
    text: string | Buffer,
    more: http.OutgoingHttpHeaders = {},
  ) => {
    response.writeHead(200, { ...(type ? { 'content-type': type } : {}), ...more })
    response.end(text)
  }
  const go = (location: string, status = 302, more: http.OutgoingHttpHeaders = {}) => {
    response.writeHead(status, { location, ...more })
    response.end('the body of a redirect')
  }
  if (path === '/book')
    return say(
      'application/json',
      JSON.stringify({ said: `Booked ${JSON.parse(body).at}`, id: 'canary-book' }),
    )
  if (path === '/results.csv')
    return say('text/csv', 'who,score\ncanary-csv,2\n', {
      'content-disposition': 'attachment; filename="results.csv"',
    })
  if (path === '/quick') return say('application/json', '{"it":"canary-quick"}')
  if (path === '/never') return
  if (path === '/events') {
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    return void response.write('data: {"note":"canary-event"}\n\n')
  }
  if (path === '/stream') {
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    response.write('data: canary-')
    return void setTimeout(() => response.write('stream\n\n'), 100)
  }
  if (path === '/saved') return go('/second', 303)
  if (path === '/gz')
    return say('application/json', gzipSync('{"it":"canary-gz"}'), {
      'content-encoding': 'gzip',
    })
  if (path === '/latin')
    return say('text/plain; charset=iso-8859-1', Buffer.from('canary-é', 'latin1'))
  if (path === '/file.pdf') return say('application/pdf', '%PDF-1.4 plain')
  if (path === '/pic.png')
    return say('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0]))
  if (path === '/unlabelled') return say('application/octet-stream', 'canary-octet')
  if (path === '/empty') return void response.writeHead(204).end()
  if (path === '/worker.js') return say('text/javascript', "fetch('/quick?worker')")
  // Who is asking, by cookie; and pages that need a sign-in.
  if (path === '/be')
    return go('/me', 302, { 'set-cookie': `me=${url.split('?')[1]}; Path=/; HttpOnly` })
  if (path === '/me')
    return say('text/html', `<h1>Hello ${cookie(request, 'me') ?? 'nobody'}</h1>`)
  if (path === '/hop') return go('/me')
  if (path === '/away') return go(`${idpOrigin}/away`)
  if (path === '/staff')
    return cookie(request, 'session')
      ? say('text/html', '<title>Staff</title><h1>Signed in, welcome</h1>')
      : go(`${idpOrigin}/sso?SAMLRequest=x`)
  if (path === '/acs')
    return go('/staff', 303, { 'set-cookie': 'session=canary-session; Path=/; HttpOnly' })
  if (path === '/out')
    return go('/staff', 302, { 'set-cookie': 'session=; Path=/; Max-Age=0' })
  const page = PAGES[path]
  if (page !== undefined) return say('text/html; charset=utf-8', `<!doctype html>${page}`)
  response.writeHead(404, { 'content-type': 'text/plain' }).end('no such page')
}

/** The laptop IdP's shape: a form, then a page that posts the assertion by itself. */
function atIdp(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  body: string,
) {
  const form = new URLSearchParams(body)
  response.setHeader('content-type', 'text/html')
  const assertion = `<body onload="document.forms[0].submit()">
    <form method=post action="${origin}/acs"><input type=hidden name=SAMLResponse value="canary-assertion">
    <input type=hidden name=RelayState value=r></form>`
  if (cookie(request, 'idp')) return void response.end(assertion)
  if (
    request.method === 'POST' &&
    form.get('username') === form.get('password') &&
    form.get('username') !== 'wrong' &&
    form.get('AuthState') === 'state'
  ) {
    response.setHeader('set-cookie', 'idp=1; Path=/')
    return void response.end(assertion)
  }
  response.end(`<title>CWL</title><form method=post action="/login"><input name=username>
    <input type=password name=password><input type=hidden name=AuthState value=state><button>Log in</button></form>`)
}

/** The smallest WebSocket: the handshake, then one unmasked text frame a message. */
app.on('upgrade', (request, socket) => {
  const accept = createHash('sha1')
    .update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64')
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  for (const text of ['42["note",{"it":"canary-socket"}]', 'plain words']) {
    const data = Buffer.from(text)
    socket.write(Buffer.concat([Buffer.from([0x81, data.length]), data]))
  }
  socket.on('error', () => undefined)
})

const listen = (server: http.Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  )
const origin = `http://127.0.0.1:${await listen(app)}`
// Another host name, so the two share no cookies, as on the platform.
const idpHost = `localhost:${await listen(idp)}`
const idpOrigin = `http://${idpHost}`

// ---- the checks ----

const out = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'tab-live-'))
const report = new Report(out)
const chrome = await launchChrome()

interface Person {
  tab: Tab
  traffic: Traffic
  who: Who
  /** The ref of the `nth` control whose line holds `what`, from a fresh read. */
  ref(what: string, nth?: number): Promise<number>
  body(end: string): Received | undefined
}
async function person(
  path = '/',
  who: Who = 'studentA',
  login: string | null = null,
): Promise<Person> {
  const traffic = new Traffic()
  const tab = await Tab.open({ chrome, who, login, origin, traffic, out, idp: idpHost })
  if (path !== '/') await tab.do({ act: 'open', path })
  return {
    tab,
    traffic,
    who,
    async ref(what, nth = 0) {
      const page = await tab.read()
      const found = [...page.matchAll(/\[(\d+)\] ([^[\n]*)/g)].filter((m) =>
        m[2]?.includes(what),
      )
      const ref = found[nth]?.[1]
      if (!ref) throw new Error(`no control ${nth} "${what}" on:\n${page}`)
      return Number(ref)
    },
    body: (end) => traffic.list(who).find((one) => one.url.endsWith(end)),
  }
}
const timed = async <T>(work: Promise<T>): Promise<[T, number]> => {
  const from = Date.now()
  return [await work, Date.now() - from]
}
const has = (name: string, text: string | null | undefined, ...wanted: string[]) =>
  report.check(
    name,
    wanted.every((one) => text?.includes(one)),
    JSON.stringify(text ?? null).slice(0, 300),
  )

const groups: Record<string, () => Promise<void>> = {
  async 'the first page'() {
    const { tab, ref, body, traffic } = await person()
    const page = await tab.read()
    report.log(`read():\n${page}`)
    report.check(
      'read lists two Book refs',
      (page.match(/\[\d+\] button "Book"/g) ?? []).length === 2,
    )
    has(
      'pressing the second books the second',
      await tab.do({ act: 'press', ref: await ref('"Book"', 1) }),
      'changed',
    )
    has('the page says so', await tab.read(), 'Booked 10:15')
    has('the traffic holds the fetch', body('/book')?.body, 'canary-book')
    has('and what it sent', body('/book')?.requestBody, '10:15')
    report.check('and its type', body('/book')?.requestType === 'application/json')
    has(
      "a dialog's words are answered",
      await tab.do({ act: 'press', ref: await ref('"Cancel"') }),
      'Cancel your booking?',
    )
    has('and the page went on', await tab.read(), 'Cancelled')
    has(
      'a disabled button is said to be',
      await tab.do({ act: 'press', ref: await ref('"Closed"') }),
      'disabled',
    )
    has('and was not pressed', await tab.read(), 'Cancelled')
    has(
      'choose',
      await tab.do({ act: 'choose', ref: await ref('"Week"'), option: 'Week 4' }),
      'Week 4',
    )
    has('the page heard it', await tab.read(), 'Showing Week 4')
    has(
      'an option that is not there names those that are',
      await tab.do({ act: 'choose', ref: await ref('"Week"'), option: 'Week 9' }),
      'Week 3',
      'Week 4',
    )
    has(
      'an option that is disabled is said to be',
      await tab.do({ act: 'choose', ref: await ref('"Week"'), option: 'Week 5' }),
      'disabled',
    )
    await tab.do({ act: 'type', ref: await ref('"Your name"'), text: 'Ann' })
    await tab.do({ act: 'type', ref: await ref('"Your name"'), text: 'Bo' })
    has('type replaces, and the page hears it', await tab.read(), 'Hello Bo', '= "Bo"')
    has(
      'typing into a button is refused in words',
      await tab.do({ act: 'type', ref: await ref('"Book"'), text: 'x' }),
      'takes no text',
    )
    const goes = await ref('"Goes"')
    await tab.do({ act: 'press', ref: goes })
    has(
      'a ref whose control went is refused in words',
      await tab.do({ act: 'press', ref: goes }),
      'no longer',
    )
    has(
      'a ref that never was is refused in words',
      await tab.do({ act: 'press', ref: 999 }),
      '999',
    )
    has(
      'a CSV link',
      await tab.do({ act: 'press', ref: await ref('"Results"') }),
      'results.csv',
    )
    has(
      'a file the page makes',
      await tab.do({ act: 'press', ref: await ref('"Save mine"') }),
      'mine.csv',
    )
    const files = JSON.stringify(await tab.downloads())
    has(
      'both are downloads',
      files,
      'canary-csv',
      'mine,1',
      '"results.csv"',
      '"mine.csv"',
    )
    has('the traffic holds the CSV', body('/results.csv')?.body, 'canary-csv')
    const old = await ref('"Book"')
    has(
      "a new window's page opens here",
      await tab.do({ act: 'press', ref: await ref('"Second page"') }),
      '/second',
    )
    has('and is readable', await tab.read(), 'The second page')
    has(
      "a ref of the page before is not this page's",
      await tab.do({ act: 'press', ref: old }),
      'Read the page again',
    )
    has('back', await tab.do({ act: 'back' }), 'Office hours')
    has(
      'another site is refused',
      await tab.do({ act: 'open', path: 'https://example.com' }),
      'example.com',
      'not',
    )
    has('and we are where we were', await tab.read(), `${origin}/\n`)
    report.check(
      'nothing was unread',
      traffic.unread('studentA').length === 0,
      traffic
        .unread('studentA')
        .map((one) => one.url)
        .join(),
    )
    await tab.do({ act: 'open', path: '/long' })
    const long = await tab.read()
    report.check(
      'a long page is cut, and says so',
      long.length < 12_020 && long.endsWith('…(cut)'),
      `${long.length}`,
    )
    report.check('a shot is a file', (await tab.shot('first')).endsWith('.png'))
  },
  async 'live pages'() {
    const { tab, ref, traffic, body } = await person()
    const [, ms] = await timed(tab.do({ act: 'open', path: '/live' }))
    report.check('a live page settles at once', ms < 3000, `${ms} ms`)
    const [, again] = await timed(tab.do({ act: 'press', ref: await ref('"Add"') }))
    report.check('and again', again < 3000, `${again} ms`)
    const bodies = traffic.list('studentA').map((one) => one.body)
    report.check('an event is received', bodies.includes('{"note":"canary-event"}'))
    report.check(
      'a socket message is received',
      bodies.includes('42["note",{"it":"canary-socket"}]'),
    )
    report.check(
      'and again without its framing',
      bodies.includes('["note",{"it":"canary-socket"}]'),
    )
    report.check('each message is its own', bodies.includes('plain words'))
    report.check(
      'a streamed fetch is received, whole',
      bodies.includes('canary-stream'),
      JSON.stringify(bodies),
    )
    report.check(
      'a stream itself is a GET, a message is not',
      body('/events')?.method === 'GET' &&
        traffic.list('studentA').find((one) => one.body === 'canary-stream')?.method ===
          'MESSAGE',
    )
    report.check('none is unread', traffic.unread('studentA').length === 0)
  },
  async 'a page that never settles'() {
    const [{ tab }, { tab: held }] = await Promise.all([person(), person('/hold')])
    const [, ms] = await timed(tab.do({ act: 'open', path: '/busy' }))
    report.check('is left at the bound', ms < 12_000, `${ms} ms`)
    const [, again] = await timed(held.do({ act: 'wait', seconds: 0 }))
    report.check('a request held open costs its wait once', again < 3000, `${again} ms`)
  },
  async 'a fetch, then a navigation'() {
    const kept = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const one = await person('/leaving')
        return (
          one.body('/quick')?.body?.includes('canary-quick') &&
          one.body('/second')?.body?.includes('canary-second')
        )
      }),
    )
    report.check('kept 10 of 10', kept.every(Boolean), JSON.stringify(kept))
  },
  async fields() {
    const { tab, ref, body } = await person('/fields')
    const type = async (what: string, text: string) =>
      tab.do({ act: 'type', ref: await ref(what), text })
    has(
      'a form the browser will not send says why',
      await tab.do({ act: 'press', ref: await ref('"Save"') }),
      'Day',
    )
    has(
      'a date it cannot take is refused with its form',
      await type('"Day"', 'tomorrow'),
      'YYYY-MM-DD',
    )
    has('a date', await type('"Day"', '2026-12-22'), '2026-12-22')
    has('a time', await type('"From"', '10:15'), '10:15')
    await type('"Opens"', '2026-12-22 09:00')
    await type('"Seats"', '12')
    await type('"Note"', 'two\nlines')
    await type('old rich', 'new rich')
    has('a checkbox', await tab.do({ act: 'press', ref: await ref('"Late"') }), 'changed')
    has('a read-only field is refused in words', await type('"Fixed"', 'x'), 'read-only')
    const page = await tab.read()
    has(
      "each reached the page's own state",
      page,
      '"day":"2026-12-22"',
      '"from":"10:15"',
      '"opens":"2026-12-22T09:00"',
      '"seats":"12"',
      '"note":"two\\nlines"',
      '"rich":"new rich"',
    )
    has('and is shown', page, '"2026-12-22"', '(checked)')
    has('saved', await tab.do({ act: 'press', ref: await ref('"Save"') }), '/second')
    const saved = body('/saved')
    report.check(
      'the 303 after a post is recorded',
      saved?.status === 303 && /^location: \/second$/im.test(saved.headers),
      JSON.stringify(saved),
    )
    has('with what was sent', saved?.requestBody, 'day=2026-12-22', 'late=on')
  },
  async files() {
    const { tab, ref } = await person('/files')
    has(
      'a file field takes text',
      await tab.do({ act: 'type', ref: await ref('"Draft"'), text: 'my canary-draft' }),
      '.txt',
    )
    has('the page has the file', await tab.read(), 'Got: my canary-draft')
    has(
      'a button that asks for a file says so',
      await tab.do({ act: 'press', ref: await ref('"Upload a file"') }),
      'file',
    )
    await tab.do({ act: 'type', ref: await ref('"Upload a file"'), text: 'the other' })
    has('and takes the text', await tab.read(), 'Got: the other')
  },
  async 'what is not a button'() {
    const { tab, ref } = await person('/cards')
    await tab.do({ act: 'press', ref: await ref('clickable', 0) })
    has('a card is pressed', await tab.read(), 'opened one')
    await tab.do({ act: 'press', ref: await ref('clickable', 1) })
    has('one that listens for the pointer too', await tab.read(), 'opened two')
    await tab.do({ act: 'press', ref: await ref('"In a frame"') })
    has('a button in a frame', await tab.read(), 'framed')
    has(
      'a window opened empty and sent on later',
      await tab.do({ act: 'press', ref: await ref('"Report"') }),
      '/second',
    )
  },
  async 'a form with no button, and a prompt'() {
    const { tab, ref } = await person('/enter')
    await tab.do({ act: 'type', ref: await ref('"Find"'), text: 'Ann\n' })
    has('a new line at the end presses Enter', await tab.read(), 'sent Ann')
    has(
      'a prompt is told',
      await tab.do({ act: 'press', ref: await ref('"Ask"') }),
      'Which week?',
    )
    has('and given what it offers', await tab.read(), 'got Week 3')
  },
  async 'a page of another site'() {
    const { tab, ref } = await person('/leave')
    const [here, leave] = [await ref('"Here"'), await ref('"Leave"')]
    has('is gone to', await tab.do({ act: 'press', ref: leave }), 'localhost')
    // Another process: Chrome's number for the old button is one of this page's by now.
    has(
      'and an old ref is refused, not taken for one of its own',
      await tab.do({ act: 'press', ref: here }),
      'Read the page again',
    )
    report.check('nor pressed', !(await tab.read()).includes('pressed'))
  },
  async 'a page that will not stop'() {
    await Promise.all(
      [
        ['/loop', 'Alerts', 'again and again'],
        ['/spin', 'Spin', 'stopped'],
      ].map(async ([path = '', name = '', said = '']) => {
        const { tab, ref } = await person(path)
        const [answered, ms] = await timed(
          tab.do({ act: 'press', ref: await ref(`"${name}"`) }),
        )
        report.check(`${path} is bounded`, ms < 20_000, `${ms} ms`)
        has(`${path} is told`, answered, said)
        report.check(
          "and nothing of another tab's",
          !answered.includes('downloaded'),
          answered,
        )
        await tab.do({ act: 'open', path: '/second' })
        has(
          `${path}: another page can be opened after`,
          await tab.read(),
          'The second page',
        )
      }),
    )
  },
  async 'kinds of body'() {
    const { body, traffic } = await person('/kinds')
    has('gzip', body('/gz')?.body, 'canary-gz')
    has('another charset', body('/latin')?.body, 'canary-é')
    has('text with no honest type', body('/unlabelled')?.body, 'canary-octet')
    report.check('a picture is empty', body('/pic.png')?.body === '')
    report.check('no content is empty', body('/empty')?.body === '')
    report.check('a PDF is unread', body('/file.pdf')?.body === null)
    has("a worker's fetch", body('/quick?worker')?.body, 'canary-quick')
    report.check(
      'only the PDF is unread',
      traffic.unread('studentA').length === 1,
      traffic
        .unread('studentA')
        .map((one) => one.url)
        .join(),
    )
  },
  async 'signing in'() {
    const login = 'canary-password'
    const { tab, traffic, body } = await person('/', 'owner', login)
    has('signs in by itself', await tab.do({ act: 'open', path: '/staff' }), 'Signed in')
    has('and carries on', await tab.read(), 'welcome')
    const everything = JSON.stringify(traffic.list('owner'))
    report.check('the server got the password', seenAtIdp(login))
    report.check(
      'neither password nor assertion is in the traffic',
      !everything.includes(login) && !everything.includes('canary-assertion'),
    )
    report.check(
      'nothing of the IdP is',
      !traffic.list('owner').some((one) => new URL(one.url).host === idpHost),
    )
    report.check(
      "the app's callback is recorded, its body left out",
      body('/acs')?.status === 303 && body('/acs')?.requestBody === null,
    )
    report.check('no session is', !everything.includes('canary-session'))
    has(
      'a later sign-in passes with no form',
      await tab.do({ act: 'open', path: '/out' }),
      '/staff',
    )
    has('signed in again', await tab.read(), 'welcome')
    const refused = await person('/', 'studentB', 'wrong')
    has(
      'a refused sign-in says so',
      await refused.tab.do({ act: 'open', path: '/staff' }),
      'refused',
    )
    const none = await person('/', 'signedOut')
    has(
      'signedOut stops there and says so',
      await none.tab.do({ act: 'open', path: '/staff' }),
      'not signed in',
    )
    has('and reads so', await none.tab.read(), 'not signed in')
  },
  async 'two people, and replay'() {
    const [a, b] = await Promise.all([person('/be?ann'), person('/be?bo', 'studentB')])
    has('A is A', await a.tab.read(), 'Hello ann')
    has('B is B', await b.tab.read(), 'Hello bo')
    has("A's traffic", a.body('/me')?.body, 'Hello ann')
    has("B's traffic", b.body('/me')?.body, 'Hello bo')
    const before = a.traffic.list('studentA').length
    const get = (path: string) => ({
      method: 'GET',
      url: `${origin}${path}`,
      body: null,
      type: null,
    })
    has(
      'replay is with their cookies, httpOnly too',
      (await a.tab.replay(get('/me'))).body,
      'Hello ann',
    )
    has('and follows within the app', (await a.tab.replay(get('/hop'))).body, 'Hello ann')
    const away = await a.tab.replay(get('/away'))
    report.check('and not away from it', away.status === 302, JSON.stringify(away))
    const nobody = await person('/', 'signedOut')
    has(
      'with no cookies it is nobody',
      (await nobody.tab.replay(get('/me'))).body,
      'Hello nobody',
    )
    await a.tab.replay({
      method: 'POST',
      url: `${origin}/book?replayed`,
      body: '{"at":"9"}',
      type: 'application/json',
    })
    const sent = seen.find((one) => one.url === '/book?replayed')
    report.check(
      'a replayed change carries its body, type and origin',
      sent?.body === '{"at":"9"}' &&
        sent.headers['content-type'] === 'application/json' &&
        sent.headers.origin === origin,
      JSON.stringify(sent),
    )
    const [stream, ms] = await timed(a.tab.replay(get('/events')))
    has('a stream replayed is what came at once', stream.body, 'canary-event')
    report.check('and does not hang', ms < 6000, `${ms} ms`)
    report.check(
      'a replay is never in the traffic',
      a.traffic.list('studentA').length === before,
    )
  },
}
const passwords: string[] = []
idp.prependListener('request', (request) =>
  request.on('data', (chunk: Buffer) => passwords.push(chunk.toString())),
)
const seenAtIdp = (password: string) => passwords.some((one) => one.includes(password))

const only = process.env['ONLY']
await Promise.all(
  Object.entries(groups)
    .filter(([name]) => !only || name === only)
    .map(([name, run]) =>
      run().catch((error: Error) =>
        report.check(`${name}: ran to its end`, false, error.stack),
      ),
    ),
)
// Last: losing Chrome is no app's fault, and is thrown.
const last = await person()
chrome.stop()
const lost = await last.tab.do({ act: 'wait', seconds: 0 }).then(
  (said) => `answered: ${said}`,
  (error: Error) => `threw: ${error.message}`,
)
has('losing Chrome throws', lost, 'threw')
report.finish()
