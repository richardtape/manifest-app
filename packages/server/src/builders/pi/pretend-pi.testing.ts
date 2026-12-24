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

/** Its second argument, as pretend-pi.mjs has it. */
export interface PretendHas {
  app: string
  sessions: string
  turns: string
  session: string | null
}

/**
 * The pretend pi as a child process. `runs`: the steps of each prompt, as pretend-pi.mjs has them. `proxy`: told
 * of each answer the proxy would have a line for.
 */
export function pretendPi(
  runs: object[][] = [],
  has?: PretendHas,
  proxy: (line: unknown) => void = () => undefined,
): PretendPi {
  const child = spawn(process.execPath, [
    SCRIPT,
    JSON.stringify(runs),
    ...(has === undefined ? [] : [JSON.stringify(has)]),
  ])
  const heard: Record<string, unknown>[] = []
  /** Its lines, without those that say what it heard. */
  async function* lines() {
    for await (const line of linesOf(child.stdout)) {
      if (line.startsWith('{"type":"pretend_heard"'))
        heard.push((JSON.parse(line) as { heard: Record<string, unknown> }).heard)
      else if (line.startsWith('{"type":"pretend_proxy"'))
        proxy((JSON.parse(line) as { line: unknown }).line)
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
