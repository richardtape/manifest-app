import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { linesOf, type Pipe } from './rpc.js'

const SCRIPT = fileURLToPath(new URL('./pretend-pi.mjs', import.meta.url))

export interface PretendPi {
  pipe: Pipe
  /** Every record it was sent, in order, as far as its lines have been read. */
  heard: Record<string, unknown>[]
  /** Ends its process at once, and waits until it has gone. */
  kill: () => Promise<void>
}

/** The pretend pi as a child process. `runs`: the steps of each prompt, as pretend-pi.mjs has them. */
export function pretendPi(runs: object[][] = []): PretendPi {
  const child = spawn(process.execPath, [SCRIPT, JSON.stringify(runs)])
  const heard: Record<string, unknown>[] = []
  /** Its lines, without those that say what it heard. */
  async function* lines() {
    for await (const line of linesOf(child.stdout)) {
      if (line.startsWith('{"type":"pretend_heard"'))
        heard.push((JSON.parse(line) as { heard: Record<string, unknown> }).heard)
      else yield line
    }
  }
  // Writing to one that has gone is an error of its own; `closed` is what tells.
  child.stdin.on('error', () => undefined)
  const closed = new Promise<number | null>((done) => child.on('close', done))
  return {
    pipe: {
      write: (line) => void child.stdin.write(`${line}\n`),
      lines: lines(),
      closed,
      end: () => void child.stdin.end(),
    },
    heard,
    async kill() {
      child.kill('SIGKILL')
      await closed
    },
  }
}
