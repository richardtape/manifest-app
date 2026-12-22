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
import { Together } from './together.ts'
import { Traffic } from './traffic.ts'
import type { Received, Who } from './types.ts'

// ---- the app under test ----

/** Slots of which a press chooses one, `more` done with it. */
const slots = (more = '', inside = '') =>
  `<div>${['10:00', '10:15', '10:30'].map((at) => `<div class=s onclick="for (const x of document.querySelectorAll('.s')) x.classList.remove('sel'); this.classList.add('sel'); ${more.replace('AT', at)}">${at}${inside}</div>`).join('')}</div>`
const CHOICES =
  '<style>.s{cursor:pointer;display:block} .sel,.on{background:gold}</style>'

/** Everything a page may hold that would be listed, its words told by `where`. */
const listable = (where: string) =>
  `${['date', 'time', 'datetime-local', 'text', 'file', 'checkbox', 'radio'].map((type) => `<label>${where} ${type} <input type=${type} name=${where}></label><input type=${type} id=${where}-${type} style="display:none"><label for=${where}-${type}>${where} for ${type}</label>`).join('')}
    <div style="cursor:pointer" onclick="0">${where} card</div><button>${where} button</button>`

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
  '/slowform': `<h1>Ask</h1>${[7000, 12000].map((ms) => `<form method=post action="/after?${ms}"><button>Ask ${ms}</button></form>`).join('')}
    <form method=post action=/never><button>Ask for ever</button></form><a href=/never>Read for ever</a>`,
  '/spin': `<h1>Spin</h1><button onclick="for (;;) {}">Spin</button>`,
  '/long': `<h1>Long</h1>${'<p>many words here</p>'.repeat(2000)}`,
  '/enter': `<form onsubmit="event.preventDefault(); out.textContent = 'sent ' + q.value">
    <input id=q aria-label=Find></form><p id=out></p>
    <button onclick="out.textContent = 'got ' + prompt('Which week?', 'Week 3')">Ask</button>`,
  '/chosen': `<style>input{display:none} label{cursor:pointer} input:checked+label{background:gold}
      .slot{cursor:pointer;border:1px solid} .slot:hover{background:pink} .sel{background:green}</style>
    <p>Capital</p><input type=radio name=q id=qp value=p><label for=qp>Paris</label>
    <input type=radio name=q id=qr value=r><label for=qr>Rome</label>
    <input type=radio name=q id=qo value=o disabled><label for=qo>Oslo</label>
    <p>Stars</p>${[1, 2, 3].map((n) => `<input type=radio name=s id=s${n} value=${n}><label for=s${n}>★</label>`).join('')}
    <section>${['10:00', '10:15', '10:30'].map((at) => `<div class=slot onclick="this.classList.toggle('sel')">${at}</div>`).join('')}</section>
    <div><div class=slot onclick="this.style.background='red'">Alone</div></div>
    <button>Idle</button>`,
  '/keys': `<input id=f aria-label=Search onkeyup="for (const one of document.querySelectorAll('li')) one.hidden = !one.textContent.includes(f.value)">
    <ul><li>Ann<li>Bob</ul><textarea aria-label=Text onkeyup="c.textContent = this.value.length + ' of 100'"></textarea><p id=c>0 of 100</p>
    <label>Answer <textarea onchange="fetch('/autosave', { method: 'POST', body: this.value })"></textarea></label>`,
  '/toast': `<h1>T</h1><button onclick="t.innerHTML = '<div role=alert>Slot is already taken</div>'; setTimeout(() => t.innerHTML = '', 3000)">Book</button>
    <button onclick="t.innerHTML = '<p>words</p><div role=alert>Gone soon</div>'; setTimeout(() => t.innerHTML = '', 600); setTimeout(() => fetch('/quick'), 400)">Blink</button><div id=t></div>`,
  '/slow': `<h1>Slow</h1><script>fetch('/half')</script>`,
  '/abort': `<h1>Abort</h1><script>const c = new AbortController()
    fetch('/half', { signal: c.signal }).catch(() => {}); setTimeout(() => c.abort(), 200)</script>`,
  '/finite': `<h1>Finite</h1><script>for (let i = 0; i < 20; i++)
    for (const kind of ['nd', 'sse', 'ndlate']) fetch('/' + kind + '?' + i, { method: 'POST' }).then((r) => r.text())</script>`,
  '/roster': `<h1>Assign</h1><table>${Array.from({ length: 200 }, (_, n) => `<tr><td>Student Number ${n} of the whole long class list<td><select aria-label="Reviewer for ${n}">${Array.from({ length: 30 }, (_, m) => `<option>Reviewer Number ${m}`).join('')}</select>`).join('')}</table>
    <button onclick="out.textContent = 'saved it'">Save assignments</button><p id=out></p>`,
  '/modal': `<style>nav ul{display:none} nav:hover ul{display:block}</style>
    <button onclick="out.textContent = 'behind'">Behind</button><p id=out></p>
    <label><input type=checkbox style="opacity:0;position:absolute"><span style="position:relative;display:inline-block;width:40px;height:20px;background:#ccc"></span> Agree</label>
    <div id=over style="position:fixed;inset:0;background:#000c;display:none"><h2>Confirm</h2><button onclick="over.remove()">OK</button></div>
    <div style="position:fixed;left:45%;top:0;width:10%;height:100%;pointer-events:auto" id=bar></div>
    <button style="display:block;width:100%" onclick="over.style.display = 'block'">Wide</button>
    <nav><a href="#">Menu</a><ul><li><a href=/second>Sub</a></ul></nav>`,
  '/many': `<select multiple aria-label=Many onchange="out.textContent = 'now ' + [...this.selectedOptions].map((o) => o.value)"><option>A<option>B</select><p id=out></p>`,
  '/hover': `<style>nav{position:relative;width:300px} nav ul{display:none;position:absolute;top:100%;left:0;margin:0;background:#eee;width:300px;height:200px;z-index:9} nav:hover ul{display:block}
      .t{position:relative;display:inline-block} .t span{display:none;position:absolute;top:0;left:0;width:200px;height:100px;background:#ff0} .t:hover span{display:block}</style>
    <nav><button>Weeks</button><ul><li><button onclick="out.textContent = 'week 4'">Week 4</button></ul></nav>
    <button onclick="out.textContent = 'saved'">Save</button><p id=out></p><div style="height:300px"></div>
    <div class=t><button onclick="n.textContent = +n.textContent + 1">Info</button><span>Tip words</span></div><p id=n>0</p>`,
  '/chat': `<textarea aria-label=Msg onkeydown="if (event.key === 'Enter') { event.preventDefault(); out.textContent += '[sent:' + this.value + ']'; this.value = '' }"></textarea>
    <form onsubmit="event.preventDefault(); out.textContent += '[form:' + q.value + ']'"><input id=q aria-label=Q value=kept></form><p id=out></p>
    <input aria-label=Person oninput="setTimeout(() => { people.innerHTML = '<button>Ann Lee</button>' }, 100)" onblur="people.innerHTML = ''"><div id=people></div>`,
  '/stripes': `<style>tr,.c{cursor:pointer} tr:nth-child(even){background:#eee} .c:hover{background:#ffd} .primary{background:blue}
      @keyframes p{from{background:#fff}to{background:#f00}} .pulse{animation:p 1s infinite alternate}</style>
    <table>${[1, 2, 3, 4, 5].map((n) => `<tr onclick="0"><td>Row ${n}`).join('')}</table>
    <div><button class=primary>Save</button><button>Copy</button><button>Close</button></div>
    <div>${[1, 2, 3].map((n) => `<div class=c onclick="0">Card ${n} <button onclick="event.stopPropagation()">Like ${n}</button></div>`).join('')}</div>
    <div><button class=pulse>Pulse</button></div>
    <div id=times></div><script>
      let chosen = 'nine'
      const draw = () => { times.innerHTML = ['nine', 'ten', 'noon'].map((at) => '<button class="' + (at === chosen ? 'slot on' : 'slot') + '" onclick="chosen=this.textContent;draw()">' + at + '</button>').join('') }
      draw()</script>`,
  '/windows': `<svg width=100 height=20><a href="/second?svg" target=_blank><text y=15>Drawn link</text></a></svg>
    <button onclick="const a = document.createElement('a'); a.href = '/second?loose'; a.target = '_blank'; a.dispatchEvent(new MouseEvent('click'))">Loose</button>`,
  '/shared': `<h1>Shared</h1><script>new SharedWorker('/shared.js')</script>`,
  '/count': `${CHOICES}${slots("this.querySelector('i').textContent = '1 left'", ' <i>2 left</i>')}`,
  '/words': `${CHOICES}${slots("this.querySelector('i').textContent = 'yours'", ' <i>free</i>')}`,
  '/address': `${CHOICES}${slots("history.replaceState(0, '', '?slot=AT')")}`,
  '/grows': `${CHOICES}<div id=box></div><button onclick="all4.push('10:45'); draw()">More times</button><script>
      const all4 = ['10:00', '10:15', '10:30']; let chosen = ''
      function draw() { box.innerHTML = all4.map((at) => '<div class="s' + (at === chosen ? ' sel' : '') + '" onclick="chosen = this.textContent; draw()">' + at + '</div>').join('') }
      draw()</script>`,
  '/stars': `${CHOICES}<div id=box>${[1, 2, 3, 4, 5].map((n) => `<span class=s onclick="[...box.children].forEach((x, at) => x.classList.toggle('on', at < ${n}))">★</span>`).join('')}</div>`,
  '/days': `${CHOICES}<div>${['Mon', 'Tue'].map((day) => `<div class=s onclick="this.classList.toggle('sel')">${day}</div>`).join('')}</div>`,
  '/lone': `${CHOICES}<div><div class=s onclick="this.classList.toggle('sel')">Only slot</div></div>`,
  '/picks': `${CHOICES}<table>${['10:00', '10:15', '10:30'].map((at) => `<tr><td>${at}<td><button onclick="for (const x of document.querySelectorAll('button')) x.className = ''; this.className = 'sel'">Pick</button>`).join('')}</table>`,
  // A quiz that shows at once what was right, with cards and with buttons.
  '/feedback': `${CHOICES}<h1>Capital of France</h1><div>${['Rome', 'Paris', 'Oslo'].map((city) => `<div class=o style="cursor:pointer" onclick="this.classList.add('wrong'); document.querySelectorAll('.o')[1].classList.add('correct')">${city}</div>`).join('')}</div>`,
  '/feedback-buttons': `<h1>Capital of France</h1><div>${['Rome', 'Paris', 'Oslo'].map((city) => `<button class=o onclick="for (const [i, x] of document.querySelectorAll('.o').entries()) if (i === 1 || x === this) x.classList.add(i === 1 ? 'correct' : 'wrong')">${city}</button>`).join('')}</div>`,
  // Someone else takes 10:30, a while after a press.
  '/taken': `${CHOICES}${slots("setTimeout(() => document.querySelectorAll('.s')[2].classList.add('taken'), 4000)")}`,
  // One of two is chosen from the start, and a choice swaps two classes.
  '/swap': `<div id=two><button class="px-2 bg-blue">Mon</button><button class="px-2 bg-white">Tue</button></div><script>
      for (const one of two.children) one.onclick = () => {
        for (const x of two.children) x.className = 'px-2 ' + (x === one ? 'bg-blue' : 'bg-white')
      }
    </script>`,
  // A script that takes its own inline style off again leaves an empty one.
  '/unseen': `<style>.off{display:none} .clear{opacity:0;position:absolute}</style><h1>Seen</h1>
      <section hidden>${listable('attribute')}</section>
      <div class=off><section>${listable('ancestor')}</section></div>
      <section style="visibility:hidden">${listable('visibility')}</section>
      <details><summary>Closed</summary>${listable('details')}</details>
      <iframe hidden srcdoc="<p>frame words</p><button>frame button</button>"></iframe>
      <iframe style="visibility:hidden" srcdoc="<p>frame words</p><button>frame button</button>"></iframe>
      <label><input type=checkbox hidden> Wrapped</label>
      <input type=radio name=r id=r1 class=off><label for=r1>Beside</label>
      <label><input type=checkbox class=clear> Clear</label>
      <label style="display:contents"><input type=radio hidden> <b>Boxless</b></label>
      <label for=day hidden>Hidden words</label><input type=checkbox id=day hidden><label for=day>Second label</label>
      <section style="visibility:hidden"><label style="visibility:visible"><input type=checkbox hidden> Shown again</label></section>`,
  '/styled': `<div id=box>${['A', 'B'].map((one) => `<button onclick="for (const x of box.children) x.style.background = ''; this.style.background = 'gold'">Card ${one}</button>`).join('')}</div>`,
  '/order': `<button onclick="list.append(...[...list.children].reverse())">Sort</button><button onclick="0">Idle</button>
      <ul id=list><li>Ann 10<li>Bob 20<li>Cy 30</ul>`,
  '/fades': `${CHOICES}<div>${['Ann', 'Bo', 'Cy'].map((who) => `<div class=s onclick="this.classList.add('sel')">${who}</div>`).join('')}</div>
    <script>setTimeout(() => { for (const x of document.querySelectorAll('.s')) x.classList.add('shown') }, 1500)</script>`,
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

let postedAgain = false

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
  if (path === '/after')
    return void setTimeout(
      () => say('text/html', '<title>Told</title><h1>The answer</h1>'),
      Number(url.split('?')[1]),
    )
  if (path === '/half') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.write('{"it":"canary-half"')
    return void setTimeout(() => response.end('}'), 10_000)
  }
  if (path === '/nd' || path === '/ndlate') {
    response.writeHead(200, { 'content-type': 'application/x-ndjson' })
    response.write('{"a":1}\n')
    return void setTimeout(
      () => response.end('{"b":"canary-last"}'),
      path === '/nd' ? 0 : 50,
    )
  }
  if (path === '/sse') {
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    return void response.end('data: one\n\ndata: canary-last\n\n')
  }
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
  // A form posted and sent back to where it was: the same address, another document.
  if (path === '/again/post') {
    postedAgain = true
    return go('/again', 303)
  }
  if (path === '/again')
    return say(
      'text/html',
      `<title>Again</title><h1>Again</h1>${
        postedAgain
          ? '<p>Your reflection is saved.</p>'
          : '<form method=post action=/again/post><label>Text <input name=text></label><button>Post</button></form><p>Post yours first.</p>'
      }`,
    )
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
  if (path === '/shared.js') return say('text/javascript', "fetch('/quick?shared')")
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
  at = origin,
): Promise<Person> {
  const traffic = new Traffic()
  const tab = await Tab.open({
    chrome,
    who,
    login,
    origin: at,
    traffic,
    out,
    idp: idpHost,
  })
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

// ---- a booking app, for races ----

/** Ways a page may ask for the one slot, 10:15. Each says `Yours` or `Taken` when it is answered. */
const RACES: Record<string, string> = {
  'one press': `<button onclick="book()">Book 10:15</button>`,
  'a two-step confirm': `<button onclick="ask('/api/hold').then(() => { sure.hidden = false })">Book 10:15</button>
    <p id=sure hidden>Sure? <button onclick="book()">Confirm</button></p>`,
  'a form post': `<form method=post action=/book><input type=hidden name=at value=10:15><button>Book 10:15</button></form>`,
  'a page that redraws itself': `<div id=list></div><script>
      const draw = async () => { await fetch('/api/slots'); list.innerHTML = '<button onclick="book()">Book 10:15</button>' }
      draw(); setInterval(draw, 700)</script>`,
}

/** One slot. Whether it is free is looked up, and written a moment later; `unique` settles it. */
async function slotServer(shape: string, unique: boolean) {
  const booked: string[] = []
  const arrived: number[] = []
  let polls = 0
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const server = http.createServer((request, response) => {
    const who = cookie(request, 'who') ?? 'nobody'
    const html = (body: string) =>
      response.setHeader('content-type', 'text/html').end(
        `<title>Slots</title><h1>Slots</h1>${body}<p id=said></p><script>
          const ask = (path) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"at":"10:15"}' }).then((one) => one.text())
          const book = async () => { said.textContent = await ask('/api/book') }</script>`,
      )
    const take = async () => {
      arrived.push(performance.now())
      const free = booked.length === 0
      await pause(30)
      if (!free || (unique && booked.length)) return 'Taken'
      booked.push(who)
      return 'Yours'
    }
    if (request.url === '/api/slots') {
      polls++
      return void response.end('[]')
    }
    if (request.url === '/api/hold') return void response.end('ok')
    if (request.url === '/api/book') return void take().then((said) => response.end(said))
    if (request.method === 'POST') return void take().then((said) => html(said))
    if (who === 'nobody') response.setHeader('set-cookie', `who=${Math.random()}; Path=/`)
    html(RACES[shape]!)
  })
  const at = `http://127.0.0.1:${await listen(server)}`
  return { server, at, booked, arrived, polls: () => polls }
}

/** Drawn anew between the look and the press, the button is another: looked at again. */
async function pressed(tab: Tab, what: string): Promise<string> {
  for (;;) {
    const button = new RegExp(`\\[(\\d+)\\] button "${what}`).exec(await tab.read())
    const answer = await tab.do({ act: 'press', ref: Number(button![1]) })
    if (!answer.includes('no longer on the page')) return answer
  }
}

/** Two people press until the page answers them, the second a good while after the first. */
async function raceOf(shape: string, unique: boolean, times: number) {
  const slot = await slotServer(shape, unique)
  const open = (who: Who) =>
    Tab.open({
      chrome,
      who,
      login: null,
      origin: slot.at,
      traffic: new Traffic(),
      out,
    })
  const tabs = [await open('studentA'), await open('studentB')] as const
  const twice: boolean[] = []
  const said: string[] = []
  const words: string[] = []
  const gaps: { ours: number[]; theirs: number }[] = []
  for (let turn = 0; turn < times; turn++) {
    slot.booked.length = slot.arrived.length = 0
    await Promise.all(tabs.map((tab) => tab.first()))
    const together = new Together(['studentA', 'studentB'])
    const side = async (at: 0 | 1) => {
      const tab = tabs[at]
      await tab.holdChanges(together.hold(at))
      if (at) await new Promise((resolve) => setTimeout(resolve, 1500 + 300 * (turn % 3)))
      for (const what of shape.includes('two-step') ? ['Book', 'Confirm'] : ['Book']) {
        said.push(await pressed(tab, what))
        words.push(await tab.read())
      }
      together.done(at)
    }
    await Promise.all([side(0), side(1)])
    together.over()
    await Promise.all(tabs.map((tab) => tab.holdChanges(null)))
    const { ran, said: how, apartMs } = together.outcome()
    if (!ran) said.push(`NOT RUN: ${how}`)
    twice.push(slot.booked.length === 2)
    gaps.push({ ours: apartMs, theirs: Math.abs(slot.arrived[0]! - slot.arrived[1]!) })
  }
  slot.server.close()
  return { twice, said, words, gaps }
}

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
      'Booked 10:15',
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
      long.length <= 12_000 && long.endsWith('…(cut)'),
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
    has(
      'a checkbox',
      await tab.do({ act: 'press', ref: await ref('"Late"') }),
      '(checked)',
    )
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
  async 'what is chosen by its looks'() {
    const { tab, ref } = await person('/chosen')
    const page = await tab.read()
    has(
      'a hidden field is listed by its label',
      page,
      'radio "Paris" (not checked)',
      'radio "Oslo" (disabled, not checked)',
    )
    has('alike labels are told apart', page, 'radio "★" value="1"', 'radio "★" value="3"')
    has(
      'choosing one is told',
      await tab.do({ act: 'press', ref: await ref('"Rome"') }),
      'radio "Rome" (checked)',
    )
    has(
      'and read',
      await tab.read(),
      'radio "Rome" (checked)',
      'radio "Paris" (not checked)',
    )
    has(
      'a hidden disabled one is not pressed',
      await tab.do({ act: 'press', ref: await ref('"Oslo"') }),
      'is disabled',
    )
    report.check('slots alike are not marked', !page.includes('looks different'), page)
    has(
      'a card that only changes its look',
      await tab.do({ act: 'press', ref: await ref('10:15') }),
      'look changed',
    )
    has(
      'is marked among its siblings',
      await tab.read(),
      'clickable (looks different: sel): 10:15',
    )
    report.check(
      'and they are not',
      (await tab.read()).split('looks different').length === 2,
      await tab.read(),
    )
    has(
      'one with no siblings',
      await tab.do({ act: 'press', ref: await ref('Alone') }),
      'look changed',
    )
    const idle = await tab.do({ act: 'press', ref: await ref('"Idle"') })
    report.check(
      'nothing: only the words are denied',
      idle.includes('No words on the page changed') && !idle.includes('look changed'),
      idle,
    )
  },
  async 'keys, and leaving a field'() {
    const { tab, ref } = await person('/keys')
    await tab.do({ act: 'type', ref: await ref('"Search"'), text: 'Ann' })
    report.check('a filter on keyup ran', !(await tab.read()).includes('Bob'))
    has(
      'a counter on keyup is told',
      await tab.do({ act: 'type', ref: await ref('"Text"'), text: 'hello' }),
      '5 of 100',
    )
    await tab.do({ act: 'type', ref: await ref('"Answer"'), text: 'mine' })
    await tab.do({ act: 'open', path: '/' })
    report.check(
      'a last field is saved before the page is left',
      seen.some((one) => one.url === '/autosave' && one.body === 'mine'),
    )
    report.check(
      'its text is typed once',
      !seen.some((one) => one.url === '/autosave' && one.body !== 'mine'),
    )
  },
  async 'what came and went'() {
    const { tab, ref } = await person('/toast')
    has(
      'an alert is told',
      await tab.do({ act: 'press', ref: await ref('"Book"') }),
      'alert: Slot is already taken',
    )
    has(
      'one that goes while settling too',
      await tab.do({ act: 'press', ref: await ref('"Blink"') }),
      'alert: Gone soon',
    )
  },
  async 'a body on its way'() {
    const slow = await person('/slow')
    report.check(
      'is on record, unread',
      slow.body('/half')?.body === null,
      JSON.stringify(slow.body('/half')),
    )
    const at = slow.body('/half')?.at
    const left = await person()
    const [, ms] = await timed(left.tab.do({ act: 'open', path: '/abort' }))
    report.check('one given up is not waited for', ms < 3000, `${ms} ms`)
    report.check('and stays unread', left.body('/half')?.body === null)
    await slow.tab.do({ act: 'wait', seconds: 4 })
    const now = slow.traffic.list('studentA').filter((one) => one.url.endsWith('/half'))
    report.check(
      'is filled in, one record, the same time',
      now.length === 1 && !!now[0]?.body?.includes('canary-half') && now[0].at === at,
      JSON.stringify(now),
    )
  },
  async 'streams that end'() {
    const { traffic } = await person('/finite')
    for (const kind of ['nd', 'sse', 'ndlate']) {
      const of = (n: number) =>
        traffic.list('studentA').filter((one) => one.url.endsWith(`/${kind}?${n}`))
      const kept = Array.from({ length: 20 }, (_, n) => of(n)).filter(
        (all) =>
          all.some((one) => one.body?.includes('canary-last')) &&
          all.every((one) => one.body !== null),
      )
      report.check(
        `${kind}: kept whole 20 of 20`,
        kept.length === 20,
        `${kept.length}; ${JSON.stringify(of(0))}`,
      )
    }
  },
  async 'a page in parts'() {
    const { tab } = await person('/roster')
    const first = await tab.read()
    report.check(
      'is cut at the end of a line',
      first.length <= 12_000 && /"\n…\(cut\)$|\[\d+\]\n…\(cut\)$/.test(first),
      first.slice(-80),
    )
    has('a list of options is printed once', first, 'options as in [1]')
    report.check('and only once', first.split('"Reviewer Number 29"').length === 2)
    let part = first
    for (let n = 0; n < 9 && !part.includes('Save assignments'); n++) {
      await tab.do({ act: 'more' })
      part = await tab.read()
    }
    has('more reaches the end', part, 'button "Save assignments"')
    has('and then says there is none', await tab.do({ act: 'more' }), 'no more')
    has(
      'a ref of an earlier part is good',
      await tab.do({ act: 'choose', ref: 2, option: 'Reviewer Number 7' }),
      'Chose',
    )
    has(
      'another act goes back to the top',
      await tab.read(),
      '# Assign',
      'Reviewer for 1" = "Reviewer Number 7"',
    )
    await tab.do({ act: 'more' })
    has('a ref of the last part', await tab.do({ act: 'press', ref: 201 }), 'saved it')
  },
  async 'covered, hovered, unchosen'() {
    const { tab, ref } = await person('/modal')
    has(
      'a box over its middle does not block a wide button',
      await tab.do({ act: 'press', ref: await ref('"Wide"') }),
      'Confirm',
    )
    has(
      'one behind a modal is said to be covered',
      await tab.do({ act: 'press', ref: await ref('"Behind"') }),
      'covered',
    )
    report.check('and not pressed', !(await tab.read()).includes('behind'))
    await tab.do({ act: 'press', ref: await ref('"OK"') })
    has(
      "a label's own child covers nothing",
      await tab.do({ act: 'press', ref: await ref('"Agree"') }),
      '(checked)',
    )
    await tab.do({ act: 'press', ref: await ref('"Menu"') })
    has(
      'a menu opens under the mouse',
      await tab.do({ act: 'press', ref: await ref('"Sub"') }),
      '/second',
    )
    await tab.do({ act: 'open', path: '/many' })
    for (const option of ['A', 'B'])
      await tab.do({ act: 'choose', ref: await ref('"Many"'), option })
    has('two are chosen', await tab.read(), 'now A,B')
    has(
      'one is unchosen',
      await tab.do({ act: 'choose', ref: await ref('"Many"'), option: 'A' }),
      'Unchose "A"',
      'now B',
    )
    const nowhere = await Tab.open({
      chrome,
      who: 'studentA',
      login: null,
      origin: 'http://127.0.0.1:1',
      traffic: new Traffic(),
      out,
    }).then(
      () => 'opened',
      (error: Error) => error.message,
    )
    has('an app that is not there is thrown', nowhere, 'could not be opened')
  },
  async 'the first page anew'() {
    // A server of its own: what it says, how late, and whether it is there at all.
    let [says, late] = ['before', 0]
    const server = http.createServer((request, response) => {
      const page = `<title>T</title><h1>${says}</h1><p>${request.url}</p>
        <button onclick="history.pushState(0, '', '/in'); document.querySelector('h1').textContent += ' and pressed'">Go</button>
        <button onclick="location.hash = 'part'">Part</button>`
      setTimeout(() => response.setHeader('content-type', 'text/html').end(page), late)
    })
    const own = `http://127.0.0.1:${await listen(server)}`
    const tab = await Tab.open({
      chrome,
      who: 'studentA',
      login: null,
      origin: own,
      traffic: new Traffic(),
      out,
    })
    const press = async (what: string) => {
      const ref = Number(
        new RegExp(`\\[(\\d+)\\] button "${what}"`).exec(await tab.read())![1],
      )
      return tab.do({ act: 'press', ref })
    }
    for (const what of ['Go', 'Part']) {
      says = 'before'
      await tab.first()
      await press(what)
      says = 'after'
      const why = await tab.first()
      const page = await tab.read()
      report.check(
        `the first page is loaded again after "${what}"`,
        why === null &&
          page.startsWith(`${own}/\n`) &&
          /after/.test(page) &&
          !/before|pressed/.test(page),
        page,
      )
    }
    has(
      'and the page from before cannot be gone back to',
      await tab.do({ act: 'back' }),
      'no page to go back to',
    )
    says = 'slow'
    late = 10_000
    report.check('one that is slow is waited for', (await tab.first()) === null)
    has('and shown', await tab.read(), 'slow')
    late = 60_000
    has('one that never answers is told of', await tab.first(), 'did not answer')
    const nothing = await tab.read()
    report.check('and what was there before is gone', !/slow|Go/.test(nothing), nothing)
    late = 0
    says = 'back again'
    report.check('it comes when it answers again', (await tab.first()) === null)
    has('and is shown', await tab.read(), 'back again')
    server.closeAllConnections()
    server.close()
    has('an app that is gone is told of', await tab.first(), 'could not be opened')
    report.check('and shows nothing', !(await tab.read()).includes('back again'))
  },
  async races() {
    const all = Object.keys(RACES).flatMap((shape) =>
      [false, true].map((unique) => ({ shape, unique })),
    )
    await Promise.all(
      all.map(async ({ shape, unique }) => {
        const { twice, said, words, gaps } = await raceOf(shape, unique, 10)
        const most = (all: number[]) => Math.max(...all).toFixed(1)
        const both = twice.filter(Boolean).length
        report.check(
          `${shape}, ${unique ? 'a rule that settles it' : 'read, then written'}: booked twice ${both} of 10`,
          both === (unique ? 0 : 10) &&
            said.every((one) => one.startsWith('Pressed ')) &&
            words.filter((one) => /Yours/.test(one)).length === (unique ? 10 : 20),
          `left at most ${most(gaps.flatMap((one) => one.ours))} ms apart, arrived ${most(gaps.map((one) => one.theirs))} ms; ${said.find((one) => !one.startsWith('Pressed ')) ?? words.find((one) => !/Yours|Taken/.test(one)) ?? said.at(-1)}`,
        )
      }),
    )
  },
  async 'a change that waits'() {
    const slot = await slotServer('a page that redraws itself', true)
    const { tab } = await person('/', 'studentA', null, slot.at)
    const together = new Together(['studentA', 'studentB'])
    await tab.holdChanges(together.hold(0))
    const book = () => pressed(tab, 'Book')
    const from = Date.now()
    const before = slot.polls()
    setTimeout(() => together.done(1), 11_000)
    has('one who waits is answered when it has gone', await book(), 'Yours')
    report.check(
      'and not before, though a page settles in 8 s',
      Date.now() - from > 11_000,
    )
    report.check(
      "the page's own reads go on meanwhile",
      slot.polls() - before > 8,
      `${slot.polls() - before} reads`,
    )
    const { ran, said } = together.outcome()
    report.check('one alone is no race', !ran && said.includes('alone'), said)
    // While a form is on its way, Chrome tells nothing of the page it is sent from.
    const form = await slotServer('a form post', true)
    const sender = await person('/', 'studentB', null, form.at)
    const third = new Together(['studentB', 'studentA'])
    await sender.tab.holdChanges(third.hold(0))
    setTimeout(() => third.done(1), 12_000)
    await pressed(sender.tab, 'Book')
    has('a form that waits long is sent all the same', await sender.tab.read(), 'Yours')
    form.server.close()
    // It gives up after a second, as a page may; nobody else has come yet.
    slot.booked.length = 0
    const second = new Together(['studentA', 'studentB'])
    await tab.holdChanges(second.hold(0))
    await tab.evaluate(`{ const real = fetch
      window.fetch = (path, o) => real(path, o?.method ? { ...o, signal: AbortSignal.timeout(1000) } : o)
      addEventListener('unhandledrejection', () => { said.textContent = 'It took too long' }) }`)
    has('a change the page gave up is waited for no longer', await book(), 'too long')
    second.over()
    report.check(
      'and is not sent, nor counted',
      slot.booked.length === 0 && second.outcome().said.startsWith('neither'),
      second.outcome().said,
    )
    await tab.holdChanges(null)
    has('with nothing held it goes at once', await book(), 'Yours')
    slot.server.close()
  },
  async 'a sign-in while changes are held'() {
    const { tab } = await person('/', 'studentA', 'student')
    const held: string[] = []
    await tab.holdChanges(async ({ url }) => {
      held.push(url)
      return () => undefined
    })
    has('goes through', await tab.do({ act: 'open', path: '/staff' }), 'Signed in')
    report.check('and is not held', held.length === 0, held.join(', '))
  },
  async 'what hovering opened'() {
    const { tab, ref } = await person('/hover')
    await tab.do({ act: 'press', ref: await ref('"Weeks"') })
    has(
      'a menu under the mouse is used',
      await tab.do({ act: 'press', ref: await ref('"Week 4"') }),
      'week 4',
    )
    has(
      'and closes for what is under it',
      await tab.do({ act: 'press', ref: await ref('"Save"') }),
      'saved',
    )
    await tab.do({ act: 'press', ref: await ref('"Info"') })
    await tab.do({ act: 'press', ref: await ref('"Info"') })
    has("a button's own tip does not block it", await tab.read(), '\n2')
  },
  async 'a last new line'() {
    const { tab, ref } = await person('/chat')
    await tab.do({ act: 'type', ref: await ref('"Msg"'), text: 'hello\n' })
    const page = await tab.read()
    report.check(
      'is text in a text area, and no Enter',
      page.includes('text area "Msg" = "hello\\n"') && !page.includes('sent:'),
      page,
    )
    await tab.do({ act: 'type', ref: await ref('"Q"'), text: '\n' })
    has('alone sends a field as it stands', await tab.read(), '[form:kept]')
    await tab.do({ act: 'type', ref: await ref('"Q"'), text: 'new\n' })
    has('is Enter after the text', await tab.read(), '[form:new]')
    await tab.do({ act: 'type', ref: await ref('"Person"'), text: 'An' })
    await tab.do({ act: 'wait', seconds: 1 })
    has('waiting does not leave the field', await tab.read(), 'button "Ann Lee"')
  },
  async 'looks that no one chose'() {
    const { tab, ref } = await person('/stripes')
    const like = await tab.do({ act: 'press', ref: await ref('"Like 2"') })
    const page = await tab.read()
    report.check(
      'stripes, a hovered card and a primary button are not marked',
      !page.includes('looks different') && !like.includes('looks different'),
      page,
    )
    const pulse = await tab.do({ act: 'press', ref: await ref('"Pulse"') })
    report.check('an animation is no change', !pulse.includes('look changed'), pulse)
    await tab.do({ act: 'press', ref: await ref('"noon"') })
    const chosen = await tab.read()
    report.check(
      'a chosen button is, though the page drew it anew',
      chosen.includes('button "noon" (looks different: on)') &&
        chosen.split('looks different').length === 2,
      chosen,
    )
  },
  async 'a choice, for as long as it shows'() {
    /** Presses, and holds the answer and the two reads after it to the marks they should show. */
    const chooses = async (
      name: string,
      { tab, ref }: Person,
      press: [what: string, nth?: number],
      told: string[],
      marked: string[],
      not: string[] = [],
    ) =>
      shows(
        name,
        tab,
        await tab.do({ act: 'press', ref: await ref(...press) }),
        told,
        marked,
        not,
      )
    const shows = async (
      name: string,
      tab: Tab,
      said: string,
      told: string[],
      marked: string[],
      not: string[] = [],
    ) => {
      report.check(
        `${name}: told`,
        told.every((one) => said.includes(one)) && !not.some((one) => said.includes(one)),
        said,
      )
      for (const read of ['first', 'second']) {
        const page = await tab.read()
        const marks = page
          .split('\n')
          .filter((line) => line.includes('looks different'))
          .map((line) => line.replace(/\[\d+\] /g, ''))
        report.check(
          `${name}: ${read} read`,
          JSON.stringify(marks) === JSON.stringify(marked),
          page,
        )
      }
    }
    const slot = (words: string) => `clickable (looks different: sel): ${words}`
    const now = (words: string, mark = 'sel') =>
      `clickable "${words}" now looks different: ${mark}`
    const gone = (words: string, mark = 'sel') =>
      `clickable "${words}" no longer: ${mark}`
    await Promise.all([
      (async () => {
        const one = await person('/count')
        await chooses(
          'words that change with it',
          one,
          ['10:15'],
          [now('10:15 1 left')],
          [slot('10:15 1 left')],
        )
        await chooses(
          'and another',
          one,
          ['10:30'],
          [now('10:30 1 left'), gone('10:15 1 left')],
          [slot('10:30 1 left')],
        )
      })(),
      (async () => {
        const one = await person('/words')
        await chooses(
          'other words with it',
          one,
          ['10:15'],
          [now('10:15 yours')],
          [slot('10:15 yours')],
        )
      })(),
      (async () => {
        const one = await person('/address')
        await chooses(
          'written in the address',
          one,
          ['10:15'],
          [now('10:15'), '?slot=10:15'],
          [slot('10:15')],
        )
        await chooses(
          'and another in the address',
          one,
          ['10:30'],
          [now('10:30'), gone('10:15')],
          [slot('10:30')],
        )
      })(),
      (async () => {
        const one = await person('/grows')
        await chooses('drawn again', one, ['10:15'], [now('10:15')], [slot('10:15')])
        await chooses(
          'drawn again with one more',
          one,
          ['More times'],
          ['New on the page: clickable: 10:45'],
          [slot('10:15')],
          ['looks different', 'no longer'],
        )
      })(),
      (async () => {
        const one = await person('/stars')
        const star = 'clickable (looks different: on): ★'
        const on = (n: number) => Array.from({ length: n }, () => star)
        await chooses(
          'five of five',
          one,
          ['clickable', 4],
          [now('★', 'on'), '5 times'],
          on(5),
        )
        await chooses(
          'three of five',
          one,
          ['clickable', 2],
          [gone('★', 'on'), '2 times'],
          on(3),
          ['now looks'],
        )
      })(),
      (async () => {
        const one = await person('/days')
        await chooses('Mon', one, ['Mon'], [now('Mon')], [slot('Mon')])
        await chooses(
          'then Tue as well',
          one,
          ['Tue'],
          [now('Tue')],
          [slot('Mon'), slot('Tue')],
          ['Mon'],
        )
        await chooses(
          'Mon unchosen',
          one,
          ['Mon'],
          [gone('Mon')],
          [slot('Tue')],
          ['Tue', 'New on the page'],
        )
      })(),
      (async () => {
        await chooses(
          'a lone card',
          await person('/lone'),
          ['Only slot'],
          [now('Only slot')],
          [slot('Only slot')],
        )
      })(),
      (async () => {
        const one = await person('/picks')
        const row = (at: string) => `${at} | button "Pick" (looks different: sel)`
        await chooses(
          'a button in each row',
          one,
          ['Pick', 1],
          ['button "Pick" now looks different: sel'],
          [row('10:15')],
        )
        await chooses(
          'and another row',
          one,
          ['Pick', 2],
          ['button "Pick" now looks different: sel', 'button "Pick" no longer: sel'],
          [row('10:30')],
        )
      })(),
      (async () => {
        const one = await person('/fades')
        await one.tab.do({ act: 'wait', seconds: 2 })
        const page = await one.tab.read()
        report.check(
          'all of a group, with no press, is no choice',
          !page.includes('looks different'),
          page,
        )
        await chooses('and one of them then is', one, ['Bo'], [now('Bo')], [slot('Bo')])
      })(),
      ...['clickable', 'button'].map(async (kind) => {
        const card = kind === 'clickable'
        const marked = (words: string, mark: string) =>
          card
            ? `clickable (looks different: ${mark}): ${words}`
            : `button "${words}" (looks different: ${mark})`
        await chooses(
          `the right answer beside a wrong one, ${kind}`,
          await person(card ? '/feedback' : '/feedback-buttons'),
          ['Rome'],
          [
            `${kind} "Rome" now looks different: wrong`,
            `${kind} "Paris" now looks different: correct`,
          ],
          [marked('Rome', 'wrong'), marked('Paris', 'correct')],
          ['Oslo'],
        )
      }),
      (async () => {
        const one = await person('/taken')
        await chooses(
          'before one is taken',
          one,
          ['10:00'],
          [now('10:00')],
          [slot('10:00')],
        )
        await shows(
          'one taken with no press',
          one.tab,
          await one.tab.do({ act: 'wait', seconds: 5 }),
          [now('10:30', 'taken')],
          [slot('10:00'), 'clickable (looks different: taken): 10:30'],
          ['10:00'],
        )
      })(),
      (async () => {
        const one = await person('/styled')
        const gold = (words: string) =>
          `button "${words}" (looks different: style="background: gold;")`
        await chooses(
          'an inline style',
          one,
          ['Card A'],
          ['"Card A" now'],
          [gold('Card A')],
        )
        await chooses(
          'and taken off again',
          one,
          ['Card B'],
          ['"Card B" now looks different', '"Card A" no longer'],
          [gold('Card B')],
          ['style=""'],
        )
      })(),
      (async () => {
        const one = await person('/swap')
        const blue = (words: string) => `button "${words}" (looks different: bg-blue)`
        await chooses(
          'two cards that swap',
          one,
          ['Tue'],
          ['button "Tue" now looks different: bg-blue'],
          [blue('Tue')],
          ['bg-white'],
        )
        await chooses(
          'and back',
          one,
          ['Mon'],
          [
            'button "Mon" now looks different: bg-blue',
            'button "Tue" no longer: bg-blue',
          ],
          [blue('Mon')],
          ['bg-white'],
        )
      })(),
    ])
  },
  async 'what a person cannot see'() {
    const { tab } = await person('/unseen')
    const page = await tab.read()
    const listed = page
      .split('\n')
      .slice(3)
      .map((line) => line.replace(/\[\d+\] /g, ''))
    report.check(
      'is not listed, and a visible label of a hidden field is',
      JSON.stringify(listed) ===
        JSON.stringify([
          '# Seen',
          'expander "Closed" (collapsed)',
          'checkbox "Wrapped" (not checked)',
          'radio "Beside" (not checked)',
          'checkbox "Clear" (not checked)',
          'radio "Boxless" (not checked)',
          'checkbox "Second label" (not checked)',
          'checkbox "Shown again" (not checked)',
        ]),
      page,
    )
  },
  async 'another order'() {
    const { tab, ref } = await person('/order')
    const said = await tab.do({ act: 'press', ref: await ref('"Sort"') })
    report.check(
      'lines in another order are told',
      said.includes('The order changed.') && !said.includes('No words'),
      said,
    )
    has('and read', await tab.read(), '- Cy 30\n- Bob 20\n- Ann 10')
    const idle = await tab.do({ act: 'press', ref: await ref('"Idle"') })
    report.check(
      'and the same order is not',
      idle.includes('No words on the page changed.') && !idle.includes('order'),
      idle,
    )
  },
  async 'a form that comes back to its own address'() {
    const { tab, ref } = await person('/again')
    const said = await tab.do({ act: 'press', ref: await ref('"Post"') })
    report.check(
      'a page loaded again is told by its lines',
      said.includes('The page loaded again.') &&
        said.includes('New on the page: Your reflection is saved.') &&
        !said.includes('No words'),
      said,
    )
  },
  async 'windows and shared workers'() {
    const { tab, ref, traffic } = await person('/windows')
    has(
      'a link in a drawing opens here',
      await tab.do({ act: 'press', ref: await ref('"Drawn link"') }),
      'Now at',
      '/second?svg',
    )
    await tab.do({ act: 'open', path: '/windows' })
    has(
      'a window we could not keep here is told',
      await tab.do({ act: 'press', ref: await ref('"Loose"') }),
      'new window',
      '/second?loose',
    )
    report.check(
      'and on record, unread',
      traffic.unread('studentA').some((one) => one.url.endsWith('/second?loose')),
    )
    const { targetInfos } = await chrome.send<{ targetInfos: { url: string }[] }>(
      'Target.getTargets',
    )
    report.check('and closed', !targetInfos.some((one) => one.url.endsWith('?loose')))
    const shared = await person('/shared')
    report.check(
      'a shared worker leaves an unread record',
      shared.traffic.unread('studentA').some((one) => one.url.endsWith('/shared.js')),
    )
    report.check(
      "and none of another person's",
      !traffic.list('studentA').some((one) => one.url.endsWith('/shared.js')),
    )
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
  async 'a slow answer to a form'() {
    const { tab, ref } = await person('/slowform')
    for (const ms of [7000, 12_000]) {
      await tab.do({ act: 'open', path: '/slowform' })
      const said = await tab.do({ act: 'press', ref: await ref(`"Ask ${ms}"`) })
      has(
        `an answer after ${ms} ms is waited for`,
        said,
        '/after',
        'The app took ',
        ' s to answer.',
      )
      has('and read', await tab.read(), 'The answer')
    }
  },
  async 'an answer that never comes'() {
    await Promise.all(
      ['"Ask for ever"', '"Read for ever"'].map(async (what) => {
        const { tab, ref } = await person('/slowform')
        const on = await ref(what)
        const [said, ms] = await timed(tab.do({ act: 'press', ref: on }))
        report.check(
          `${what}: it is said in words`,
          said.includes('had not answered after 30 s') && !said.includes('took'),
          said,
        )
        report.check(`${what}: and not waited for without end`, ms < 45_000, `${ms} ms`)
        has(`${what}: the page is still there`, await tab.read(), '# Ask')
        has(
          `${what}: and can be used`,
          await tab.do({ act: 'press', ref: await ref('"Ask 7000"') }),
          '/after',
        )
      }),
    )
  },
  async 'a script that hangs is no slow answer'() {
    const { tab, ref } = await person('/spin')
    const [said, ms] = await timed(tab.do({ act: 'press', ref: await ref('"Spin"') }))
    report.check(
      'it is stopped or closed, and soon',
      /script was stopped|was closed/.test(said) && ms < 20_000,
      `${ms} ms: ${said}`,
    )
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
const waiting = Object.entries(groups).filter(([name]) => !only || name === only)
// Eight at a time: some checks are of how long a page takes, which a crowd of tabs would tell of.
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [name, run] = next
      await run().catch((error: Error) =>
        report.check(`${name}: ran to its end`, false, error.stack),
      )
    }
  }),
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
