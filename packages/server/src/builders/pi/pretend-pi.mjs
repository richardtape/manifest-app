/**
 * A PRETEND pi FOR OUR TESTS, run as a child process: the few commands of pi 1.10.0's RPC mode that we
 * use, answered as its documentation (rpc.md, rpc-commands.md, json.md) and its own code have them. No
 * model, no tools: what each prompt brings is a list of steps, given as JSON in the first argument.
 * With a second argument it has a workspace and a conversation, as in a container: JSON with `app`, the folder
 * it writes in; `sessions`, where its conversations are kept; `session`, the one to go on with; and `turns`, a
 * folder with the steps of each prompt in a file of its own. The first file by name is the next prompt's, and is
 * taken away, so several of these, one after another, go through one list.
 *
 * What it hears it says back as `{ type: 'pretend_heard', heard: {…} }`, before it does anything with it,
 * for the test to read (pretend-pi.testing.ts).
 *
 * A step is one of:
 *   { say: '…' }               an answer in words, streamed, then whole
 *   { fail: '…' }              an answer that ended in an error
 *   { emit: {…} }             a record, as it is
 *   { ask: {…} }               a dialog of an extension's; the run goes on when it is answered
 *   { until: 'steer' }         waits until a message is in the queue
 *   { deliver: true }          takes the queue into the conversation, as pi does between two turns
 *   { pause: 50 }              does nothing, for so many milliseconds
 *   { gap: true }              no more work: pi settles, but only once a message was queued
 *   { deaf: true }             from here on `abort` changes nothing
 *   { exit: 3 }                the process ends
 *   { write: '…', text: '…' }  a file of the app, written
 *   { remove: '…' }            and one deleted
 *   { proxy: {…} }             the proxy's line for an answer, which a pretend place passes on
 */
import { randomUUID } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { StringDecoder } from 'node:string_decoder'

const runs = JSON.parse(process.argv[2] ?? '[]')
const has = process.argv[3] === undefined ? null : JSON.parse(process.argv[3])
const conversation = has?.session
  ? basename(has.session)
  : has
    ? `${randomUUID()}.jsonl`
    : 'pretend.jsonl'

/** The next prompt's steps. */
function nextTurn() {
  if (!has?.turns) return runs.shift()
  const [next] = readdirSync(has.turns)
    .filter((name) => name.endsWith('.json'))
    .sort()
  if (next === undefined) return undefined
  const steps = JSON.parse(readFileSync(join(has.turns, next), 'utf8'))
  rmSync(join(has.turns, next))
  return steps
}
/** As pi does: the file is made with its first answer, and holds what came before it too. */
let unwritten = []
function keep(record, answered) {
  if (has === null) return
  const file = join(has.sessions, conversation)
  if (!existsSync(file) && unwritten.length === 0)
    unwritten.push({ type: 'session', id: conversation })
  unwritten.push(record)
  if (!existsSync(file) && !answered) return
  appendFileSync(file, unwritten.map((one) => `${JSON.stringify(one)}\n`).join(''))
  unwritten = []
}
const out = (record) => process.stdout.write(`${JSON.stringify(record)}\n`)
const user = (text) => ({ role: 'user', content: [{ type: 'text', text }] })
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

let queue = []
let active = false
let aborted = false
let deaf = false
const dialogs = new Map()
let idle = []
let changed = []

/** Wakes whatever waits for the queue, or for an abort. */
const wake = () => changed.splice(0).forEach((go) => go())
async function until(so) {
  while (!so() && !aborted) await new Promise((go) => changed.push(go))
}

function message(content, stopReason, more = {}) {
  const whole = { role: 'assistant', content, stopReason, ...more }
  keep({ type: 'message', message: whole }, true)
  out({ type: 'message_start', message: { ...whole, stopReason: 'pending' } })
  for (const { text } of content)
    out({
      type: 'message_update',
      usage: {},
      assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: text },
    })
  out({ type: 'message_end', message: whole })
}

async function step(one) {
  if ('say' in one) message([{ type: 'text', text: one.say }], 'stop')
  if ('fail' in one) message([], 'error', { errorMessage: one.fail })
  if ('emit' in one) out(one.emit)
  if ('until' in one || 'gap' in one) await until(() => queue.length > 0)
  if ('pause' in one) await wait(one.pause)
  if ('deaf' in one) deaf = true
  if ('write' in one) {
    mkdirSync(dirname(join(has.app, one.write)), { recursive: true })
    writeFileSync(join(has.app, one.write), one.text)
  }
  if ('remove' in one) rmSync(join(has.app, one.remove))
  if ('proxy' in one) out({ type: 'pretend_proxy', line: one.proxy })
  if ('exit' in one) process.exit(one.exit)
  if ('deliver' in one)
    for (const text of queue.splice(0)) {
      keep({ type: 'message', message: user(text) })
      out({ type: 'message_start', message: user(text) })
      out({ type: 'message_end', message: user(text) })
    }
  if ('ask' in one) {
    const id = randomUUID()
    const answered = new Promise((done) => dialogs.set(id, done))
    out({ type: 'extension_ui_request', id, method: 'input', ...one.ask })
    await answered
  }
}

async function run(text) {
  active = true
  aborted = false
  keep({ type: 'message', message: user(text) })
  out({ type: 'agent_start' })
  out({ type: 'turn_start' })
  out({ type: 'message_start', message: user(text) })
  out({ type: 'message_end', message: user(text) })
  let ended = false
  for (const one of nextTurn() ?? [{ say: 'Done.' }]) {
    if (aborted) break
    // pi has ended its work, and settles a moment later: a message now is queued, and not read.
    if ('gap' in one) {
      out({ type: 'agent_end', messages: [], willRetry: false })
      ended = true
    }
    await step(one)
  }
  if (aborted) message([], 'aborted', { errorMessage: 'Request was aborted' })
  if (!ended) out({ type: 'agent_end', messages: [], willRetry: false })
  active = false
  out({ type: 'agent_settled', aborted })
  idle.splice(0).forEach((go) => go())
}

async function handle(line) {
  const heard = JSON.parse(line)
  out({ type: 'pretend_heard', heard })
  const { id, type, message: text, ...rest } = heard
  const ok = (data) => out({ id, type: 'response', command: type, success: true, data })
  if (type === 'extension_ui_response') {
    dialogs.get(id)?.(rest)
    dialogs.delete(id)
  } else if (type === 'prompt') {
    if (active)
      return out({
        id,
        type: 'response',
        command: type,
        success: false,
        error: 'Agent is already processing.',
      })
    ok({ disposition: 'started' })
    void run(text)
  } else if (type === 'steer') {
    // pi's own handling yields before it queues, so a `clear_queue` right behind it comes first.
    await Promise.resolve()
    queue.push(text)
    wake()
    ok({ disposition: 'queued' })
  } else if (type === 'clear_queue') ok({ steering: queue.splice(0), followUp: [] })
  else if (type === 'abort') {
    if (deaf) return
    if (active) {
      aborted = true
      wake()
      dialogs.forEach((done) => done({ cancelled: true }))
      dialogs.clear()
      await new Promise((go) => idle.push(go))
    }
    ok()
  } else if (type === 'get_state')
    ok({
      sessionId: 'pretend',
      sessionFile: `/home/agent/sessions/${conversation}`,
      isStreaming: active,
      isCompacting: false,
    })
}

const decoder = new StringDecoder('utf8')
let left = ''
process.stdin.on('data', (chunk) => {
  const lines = (left + decoder.write(chunk)).split('\n')
  left = lines.pop()
  for (const line of lines) void handle(line)
})
process.stdin.on('end', () => process.exit(0))
