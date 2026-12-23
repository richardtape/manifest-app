/**
 * THE MODEL PROXY, which alone holds the model's key. It runs in a container of its own that shares only
 * the network of pi's, so pi reaches it on 127.0.0.1 and can see neither its process nor its memory.
 *
 *   node proxy.mjs        the key is the first line of its standard input
 *   MODEL_GATEWAY         where the gateway is, `/v1` included; never a secret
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
import { listening, problem, refusalOf } from './proxy-answer.mjs'
import { BUILDING, modelsOf } from './proxy-models.mjs'
import { passedOn } from './proxy-request.mjs'

export const PORTS = { pi: 4100, app: 4101 }
const GATEWAY = 'http://host.docker.internal:7106/v1'
const MANIFEST = '/workspace/manifest.yaml'

/** Two thousand by two thousand pictures add up, and pi sends its whole conversation each time. */
const MOST_ASKED = 64 * 1024 * 1024
const MOST_REFUSED = 64 * 1024
/** Shorter than pi's own wait (agent/settings.json), and longer than our server's: that one decides. */
const QUIET_MS = 15 * 60 * 1000

function answer(res, status, body) {
  if (res.headersSent || res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(body)
}

/** A request's body whole, or null when it is too large. */
async function bodyOf(req) {
  const parts = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > MOST_ASKED) return null
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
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
function forward({ key, gateway, print }, asked, res) {
  const started = performance.now()
  const to = new URL(`${gateway.replace(/\/+$/, '')}/chat/completions`)
  let ear = listening(asked.model, {})
  let over = false
  const finish = (status) => {
    if (over) return false
    over = true
    print(JSON.stringify(ear.heard(status, started)))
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
      'content-length': Buffer.byteLength(asked.body),
    },
  })
  up.setTimeout(QUIET_MS, () => {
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
    if (status !== 200) return void refused(from, status)
    res.writeHead(200, {
      'content-type': from.headers['content-type'] ?? 'application/json',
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
      if (!finish(status)) return
      // How long to wait before asking again is the one header of the gateway's that pi uses.
      const after = from.headers['retry-after']
      if (after !== undefined) res.setHeader('retry-after', after)
      answer(res, status, refusalOf(status, text, key))
    })
  }
  up.end(asked.body)
}

async function serve(options, allowed, req, res) {
  // The address as it was sent, whole: nothing to decode, so nothing to disagree about.
  const what = `${req.method} ${req.url}`
  if (what === 'GET /v1/models') {
    const data = allowed().map((id) => ({ id, object: 'model', owned_by: 'manifest' }))
    return answer(res, 200, JSON.stringify({ object: 'list', data }))
  }
  if (what !== 'POST /v1/chat/completions')
    return answer(res, 403, problem('only chat completions may be asked here'))
  const body = await bodyOf(req)
  if (body === null) return answer(res, 413, problem('the request is too large'))
  const asked = passedOn(body, allowed())
  if ('refused' in asked) return answer(res, asked.status, problem(asked.refused))
  forward(options, asked, res)
}

function listen(options, allowed, port) {
  const server = http.createServer((req, res) => {
    // Whoever asked went away before the end of their request, or a fault of ours: no detail of either.
    serve(options, allowed, req, res).catch(() =>
      answer(res, 500, problem('the proxy failed')),
    )
  })
  // An answer may take as long as it takes: `QUIET_MS` is the limit.
  server.requestTimeout = 0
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
  print,
}) {
  const options = { key, gateway, print }
  const pi = await listen(options, () => BUILDING, ports.pi)
  const app = await listen(options, () => modelsOf(manifest), ports.app)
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
  return /^[\x21-\x7e]{8,4096}$/.test(key) ? key : null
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
  await startProxy({
    key,
    gateway: process.env.MODEL_GATEWAY || GATEWAY,
    print: (line) => process.stdout.write(`${line}\n`),
  })
}
