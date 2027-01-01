// pi.mjs <design> <ms between looks> pi [its arguments]: pi, with its input closed, and what it prints cut to what our
// server reads. pi says each message again and again, whole, every picture it read among them, and last all of them on
// one line; and the platform breaks off a talk with a line of 16 MB in it, which stops the room and all who draw there.
// Each line goes on as it comes, and none is held. It ends as pi does, with its code. What it gives pi in its
// environment is for bash.mjs, beside this.
import { spawn } from 'node:child_process'
import { once } from 'node:events'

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
const NEWLINE = 10

const [design, looks, command, ...its] = process.argv.slice(2)
if (!command) process.exit(2)
const pi = spawn(command, its, {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, MFA_DESIGN: design, MFA_LOOKS_MS: looks },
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

/** What goes on of a line that begins so, and whether the rest of it does. */
function begins(head) {
  const text = head.toString('latin1')
  if (DROPPED.some((one) => text.startsWith(one))) return [null, false]
  const cut = CUT.exec(text)
  return cut === null ? [head, true] : [Buffer.from(`${cut[0]}}\n`, 'latin1'), false]
}

/** The beginning of the line that comes, while it is too short to say; then whether its rest goes on. */
let head = Buffer.alloc(0)
let goesOn = null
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
      from = to
    }
    if (out.length > 0 && !process.stdout.write(Buffer.concat(out)))
      await once(process.stdout, 'drain')
  }
  // A last line without its end.
  if (goesOn === null && head.length > 0) process.stdout.write(head)
} catch {
  // Its output was closed by us, above.
}
