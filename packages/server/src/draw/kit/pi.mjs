// pi.mjs <design> <ms between looks> pi [its arguments]: pi, with its input closed, and what it prints cut to what our
// server reads. pi says each message again and again, whole, every picture it read among them, and last all of them on
// one line; and the platform breaks off a talk with a line of 16 MB in it, which stops the room and all who draw there.
// Each line goes on as it comes, and none is held. It ends as pi does, with its code. What it gives pi in its
// environment is for bash.mjs, beside this, which counts there the commands that were stuck: as there are more of them, a
// line of our own says how many, {"type":"stuck","many":2}.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/** Never read by us (draw/asking.ts): a message as it begins, one that is neither a prompt nor an answer, and each turn and run once more. */
const DROPPED = [
  '{"type":"agent_end"',
  '{"type":"turn_end"',
  '{"type":"message_start"',
  '{"type":"message_end","message":{"role":"toolResult"',
  '{"type":"message_end","message":{"role":"system"',
]
/** Read only as signs: that the model writes, and which tool of its begins, says something or ends. */
const CUT =
  /^\{"type":"(?:message_update"|tool_execution_(?:start|update|end)","toolCallId":"[^"\\]{1,200}","toolName":"[^"\\]{1,100}")/
/** So much of a line says which it is. */
const HEAD = 512
/** As a tool of pi's ends, a command may have been stuck. */
const TOOL_ENDS = '{"type":"tool_execution_end"'
const NEWLINE = 10

const [design, looks, command, ...its] = process.argv.slice(2)
if (!command) process.exit(2)
let counted = ''
try {
  counted = path.join(fs.mkdtempSync(path.join(tmpdir(), 'mfa-')), 'stuck')
} catch {
  // Then none is counted.
}
const pi = spawn(command, its, {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, MFA_DESIGN: design, MFA_LOOKS_MS: looks, MFA_STUCK: counted },
})
pi.on('error', () => (process.exitCode = 127))
pi.on('exit', (code, signal) => {
  process.exitCode = signal === null ? code : 137
  // What it left behind may hold its output open for ever.
  setTimeout(() => pi.stdout.destroy(), 2000).unref()
})
// Nobody hears us any more.
process.stdout.on('error', () => {
  pi.kill('SIGKILL')
  process.exit(1)
})

let told = 0
/** How many were stuck by now, when that is more than was said; else null. */
function stuckSince() {
  let many = 0
  try {
    many = fs.statSync(counted).size
  } catch {
    // None was.
  }
  if (many <= told) return null
  told = many
  return Buffer.from(`{"type":"stuck","many":${many}}\n`)
}

/** What goes on of a line that begins so, and whether the rest of it does. */
function begins(head) {
  const text = head.toString('latin1')
  isToolEnd = text.startsWith(TOOL_ENDS)
  if (DROPPED.some((one) => text.startsWith(one))) return [null, false]
  const cut = CUT.exec(text)
  return cut === null ? [head, true] : [Buffer.from(`${cut[0]}}\n`, 'latin1'), false]
}

/** The beginning of the line that comes, while it is too short to say; then whether its rest goes on. */
let head = Buffer.alloc(0)
let goesOn = null
let isToolEnd = false
/** A piece of one line; `isWhole` when it is the last. */
function pass(piece, isWhole) {
  let out = goesOn === true ? piece : null
  if (goesOn === null) {
    head = Buffer.concat([head, piece])
    if (isWhole || head.length >= HEAD) [out, goesOn] = begins(head)
  }
  if (isWhole) {
    head = Buffer.alloc(0)
    goesOn = null
  }
  return out
}

try {
  for await (const bytes of pi.stdout) {
    const out = []
    for (let from = 0; from < bytes.length;) {
      const at = bytes.indexOf(NEWLINE, from)
      const to = at === -1 ? bytes.length : at + 1
      const some = pass(bytes.subarray(from, to), at !== -1)
      if (some !== null) out.push(some)
      const stuck = isToolEnd && at !== -1 ? stuckSince() : null
      if (stuck !== null) out.push(stuck)
      from = to
    }
    if (out.length > 0 && !process.stdout.write(Buffer.concat(out)))
      await once(process.stdout, 'drain')
  }
  // A last line without its end.
  if (goesOn === null && head.length > 0) process.stdout.write(head)
  // pi gave up with it, and said no more. That last line may have had no end.
  const stuck = stuckSince()
  if (stuck !== null) process.stdout.write(Buffer.concat([Buffer.from('\n'), stuck]))
} catch {
  // Its output was closed by us, above.
}
if (counted !== '') fs.rmSync(path.dirname(counted), { recursive: true, force: true })
