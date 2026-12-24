/**
 * THE MODEL PROXY, which alone holds the model's key. It runs in a container of its own that shares only
 * the network of pi's, so pi reaches it on 127.0.0.1 and can see neither its process nor its memory.
 *
 *   node proxy.mjs        the key is the first line of its standard input
 *   MODEL_GATEWAY         where the gateway is, `/v1` included; never a secret
 *   MODEL_PROXY_PORTS     `4100,4101` unless a test says otherwise. It is this process's own: pi's container
 *                         has an environment of its own, and cannot set it
 *
 * Two ports: one for pi, which may ask only the model we build with; one for the app pi is trying, which
 * may ask only what its manifest.yaml allows. Each answers `POST /v1/chat/completions` and
 * `GET /v1/models`, and nothing else. On its standard output there is one line of JSON for each answer
 * asked of the gateway (`ModelHeard`, builders/builder.ts): never a word of either side, never the key.
 *
 * Another key is another start: it reads one line, once.
 */
import http from 'node:http'
import https from 'node:https'
import { kindOf, listening, problem, refusalOf } from './proxy-answer.mjs'
import { BUILDING, modelsOf } from './proxy-models.mjs'
import { passedOn, TOO_LARGE } from './proxy-request.mjs'

export const PORTS = { pi: 4100, app: 4101 }
const GATEWAY = 'http://host.docker.internal:7106/v1'
const MANIFEST = '/workspace/manifest.yaml'

const MB = 1024 * 1024
/**
 * The most of one request, and of all of them on that port together, each from its first byte until it is
 * sent on. pi sends its whole conversation each time, its pictures too (agent/models.json keeps each
 * small); the trial's longest was 0.7 MB, without any. Each port has its own room, so that an app whose
 * uploads never end leaves pi's as it was. Reading one takes several times its size, but only one is read
 * at a time.
 */
const ROOM = {
  pi: { one: 20 * MB, all: 24 * MB },
  app: { one: 10 * MB, all: 12 * MB },
}
/** One over the most is read to its end, and dropped as it comes, so that its answer is heard. */
const MOST_DROPPED = 200 * MB
const MOST_REFUSED = 64 * 1024
/** Shorter than pi's own wait (agent/settings.json), and longer than our server's, which decides first. */
const QUIET_MS = 15 * 60 * 1000

function answer(res, status, body) {
  if (res.headersSent || res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(body)
}

/** How much one port holds now. `free` lets go of a request, once however often it is called. */
function holding(most) {
  let all = 0
  return () => {
    let its = 0
    return {
      /** False when there is no room for more. */
      take(size) {
        if (all + size > most) return false
        all += size
        its += size
        return true
      },
      free() {
        all -= its
        its = 0
      },
    }
  }
}

/** A request's body whole; or why it is not taken, once it has been read to its end. */
async function bodyOf(req, hold, most) {
  let parts = []
  let size = 0
  let why = null
  for await (const part of req) {
    size += part.length
    if (why === null) {
      if (size > most) why = 413
      else if (!hold.take(part.length)) why = 503
      else parts.push(part)
    }
    if (why === null) continue
    parts = []
    hold.free()
    if (size > MOST_DROPPED) break
  }
  return why === null ? Buffer.concat(parts) : why
}

/**
 * Passes on whole lines as they come, so that the key can be looked for in each. Each piece of a streamed
 * answer ends its line, so nothing waits. An answer that is not streamed is one line, sent at its end.
 */
function byLine(each) {
  let kept = []
  return {
    take(bytes) {
      const end = bytes.lastIndexOf(0x0a)
      if (end === -1) return void kept.push(bytes)
      const whole = Buffer.concat([...kept, bytes.subarray(0, end + 1)])
      kept = [bytes.subarray(end + 1)]
      for (let from = 0; from < whole.length;) {
        const to = whole.indexOf(0x0a, from) + 1
        each(whole.subarray(from, to))
        from = to
      }
    },
    end() {
      const rest = Buffer.concat(kept)
      if (rest.length > 0) each(rest)
    },
  }
}

/** Asks the gateway, and passes its answer on; says one line, once, however it ends. */
function forward({ key, gateway, print, quietMs }, asked, res, hold) {
  const started = performance.now()
  const to = new URL(`${gateway.replace(/\/+$/, '')}/chat/completions`)
  let ear = listening(asked.model, {})
  let over = false
  const finish = (status, refused = null) => {
    if (over) return false
    over = true
    print(JSON.stringify(ear.heard(status, started, refused)))
    return true
  }
  /** Nobody answered, or an answer broke off: whoever asked sees it break too, never a whole answer. */
  const lost = (status) => {
    if (!finish(status)) return
    if (res.headersSent) res.destroy()
    else answer(res, status, problem('server_error: the model could not be reached'))
  }
  const up = (to.protocol === 'https:' ? https : http).request(to, {
    method: 'POST',
    // A connection kept open may be closed by the gateway just as we use it again.
    agent: false,
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      accept: asked.stream ? 'text/event-stream' : 'application/json',
      'accept-encoding': 'identity',
      'content-length': asked.body.length,
    },
  })
  // Sent on, or never to be: it is let go of here, and not when the answer ends.
  up.on('finish', hold.free)
  up.on('close', hold.free)
  up.setTimeout(quietMs, () => {
    lost(504)
    up.destroy()
  })
  up.on('error', () => lost(502))
  res.on('close', () => {
    if (finish(499)) up.destroy()
  })
  up.on('response', (from) => {
    const status = from.statusCode ?? 502
    ear = listening(asked.model, from.headers)
    from.on('error', () => lost(502))
    // It may answer before it has read all we send, and keep the connection: then neither event above comes.
    // Nothing more is to be had from it, so the room is given back, and the request ended.
    from.on('end', () => {
      hold.free()
      up.destroy()
    })
    if (status !== 200) return void refused(from, status)
    const streamed = String(from.headers['content-type']).includes('event-stream')
    res.writeHead(200, {
      'content-type': streamed ? 'text/event-stream' : 'application/json',
    })
    const lines = byLine((line) => {
      const text = line.toString('utf8')
      ear.line(text)
      res.write(text.includes(key) ? text.replaceAll(key, '…') : line)
    })
    from.on('data', (bytes) => {
      if (!over) lines.take(bytes)
    })
    from.on('end', () => {
      if (over) return
      lines.end()
      // The gateway ends every whole stream with `[DONE]`. One without it was cut off, and is broken off
      // here too, so that nobody takes the half of an answer for all of it.
      if (!ear.ended()) return lost(502)
      finish(ear.whole() ? 200 : 502)
      res.end()
    })
  })
  const refused = (from, status) => {
    let text = ''
    from.setEncoding('utf8')
    from.on('data', (part) => {
      if (text.length < MOST_REFUSED) text += part
    })
    from.on('end', () => {
      if (!finish(status, kindOf(text, key))) return
      // How long to wait before asking again: for the app's toolkit. pi has waits of its own, and ignores it.
      const after = from.headers['retry-after']
      if (/^\d{1,6}$/.test(after ?? '')) res.setHeader('retry-after', after)
      answer(res, status, refusalOf(status, text, key))
    })
  }
  up.end(asked.body)
  asked.body = null
}

async function serve(options, port, allowed, req, res) {
  // The address as it was sent, whole: nothing to decode, so nothing to disagree about.
  const what = `${req.method} ${req.url}`
  if (what === 'GET /v1/models') {
    const data = allowed().map((id) => ({ id, object: 'model', owned_by: 'manifest' }))
    return answer(res, 200, JSON.stringify({ object: 'list', data }))
  }
  if (what !== 'POST /v1/chat/completions')
    return answer(res, 403, problem('only chat completions may be asked here'))
  const hold = options.hold[port]()
  let sending = false
  try {
    const body = await bodyOf(req, hold, ROOM[port].one)
    if (body === 413) return answer(res, 413, problem(TOO_LARGE))
    if (body === 503) {
      // For the app: pi asks again after 2, 4 and 8 seconds, whatever is said here, and then gives up.
      res.setHeader('retry-after', '5')
      return answer(
        res,
        503,
        problem('service unavailable: another large request is under way'),
      )
    }
    const asked = passedOn(body, allowed(), port)
    if ('refused' in asked) return answer(res, asked.status, problem(asked.refused))
    forward(options, asked, res, hold)
    sending = true
  } finally {
    // Whatever happened, unless it is on its way: then `forward` lets go of it.
    if (!sending) hold.free()
  }
}

function listen(options, name, allowed, port) {
  const server = http.createServer((req, res) => {
    // Whoever asked went away before the end of their request, or a fault of ours: no detail of either.
    serve(options, name, allowed, req, res).catch(() =>
      answer(res, 500, problem('the proxy failed')),
    )
  })
  // For a request to come whole, so that one which never does holds nothing for long. Not for its answer.
  server.requestTimeout = 60_000
  return new Promise((done, failed) => {
    server.once('error', failed)
    server.listen(port, '127.0.0.1', () => done(server))
  })
}

export async function startProxy({
  key,
  gateway = GATEWAY,
  manifest = MANIFEST,
  ports = PORTS,
  quietMs = QUIET_MS,
  print,
}) {
  const hold = { pi: holding(ROOM.pi.all), app: holding(ROOM.app.all) }
  const options = { key, gateway, print, quietMs, hold }
  const pi = await listen(options, 'pi', () => BUILDING, ports.pi)
  const app = await listen(options, 'app', () => modelsOf(manifest), ports.app)
  return {
    ports: { pi: pi.address().port, app: app.address().port },
    async close() {
      for (const server of [pi, app]) {
        const closed = new Promise((done) => server.close(done))
        server.closeAllConnections()
        await closed
      }
    },
  }
}

/** The first line of standard input. What follows is not read, and it may end or stay open. */
async function keyFromInput() {
  let text = ''
  for await (const part of process.stdin.setEncoding('utf8')) {
    text += part
    if (text.includes('\n') || text.length > 4096) break
  }
  const key = text.split('\n')[0].trim()
  return /^[\w.~+/=-]{8,4096}$/.test(key) ? key : null
}

if (import.meta.main) {
  const stop = (why) => {
    console.error(`proxy: ${why}`)
    process.exit(1)
  }
  // By its code alone: an error of a request can carry the request, and so the key.
  process.on('uncaughtException', (error) => stop(error?.code ?? 'a fault'))
  const key = await keyFromInput()
  if (key === null) stop('no key on the first line of standard input')
  const [pi, app] = (process.env.MODEL_PROXY_PORTS ?? '').split(',').map(Number)
  await startProxy({
    key,
    gateway: process.env.MODEL_GATEWAY || GATEWAY,
    ports: pi && app ? { pi, app } : PORTS,
    print: (line) => process.stdout.write(`${line}\n`),
  })
}
