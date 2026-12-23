import { spawn } from 'node:child_process'

/**
 * THE `docker` COMMAND, and nothing of what it is used for: only place.ts imports this. A command that
 * fails, or is not there, is an answer and never thrown, so that whoever asked can say what it means.
 */

/** `code` null: it was not there, or did not come back in time. `why` is its standard error's end. */
export type Said = { code: number | null; out: string; why: string }

/** One that stays, with its two ends. */
export interface Open {
  write(text: string): void
  out: AsyncIterable<Uint8Array>
  /** Its exit code when it has gone; null when it was ended, or never there. Never rejects. */
  gone: Promise<number | null>
  /** Closes its standard input. */
  end(): void
  /** Ends the command here. What it started in a container goes on. */
  kill(): void
}

export interface Docker {
  /** Runs one to its end. `within`: how long it may take, in milliseconds. */
  ask(args: string[], more?: { input?: string; within?: number }): Promise<Said>
  open(args: string[]): Open
}

const MOST_WHY = 2_000

export function dockerCommand([command, ...before]: string[] = ['docker']): Docker {
  const start = (args: string[], why: 'pipe' | 'ignore') => {
    const child = spawn(command!, [...before, ...args], { stdio: ['pipe', 'pipe', why] })
    // Writing to one that has gone is an error of its own; how it ended is what tells.
    child.stdin!.on('error', () => undefined)
    return child
  }
  return {
    ask: (args, { input, within = 60_000 } = {}) =>
      new Promise((done) => {
        const child = start(args, 'pipe')
        const out: Buffer[] = []
        let why = ''
        const late = setTimeout(() => child.kill('SIGKILL'), within)
        const finish = (code: number | null) => {
          clearTimeout(late)
          done({ code, out: Buffer.concat(out).toString('utf8'), why })
        }
        child.stdout!.on('data', (part: Buffer) => out.push(part))
        child.stderr!.on('data', (part: Buffer) => {
          why = (why + part.toString('utf8')).slice(-MOST_WHY)
        })
        child.on('error', () => finish(null))
        child.on('close', finish)
        child.stdin!.end(input)
      }),

    open(args) {
      const child = start(args, 'ignore')
      return {
        write: (text) => void child.stdin!.write(text),
        out: child.stdout!,
        // Not `close`: something may hold its output open when it has gone.
        gone: new Promise((done) => {
          child.on('exit', done)
          child.on('error', () => done(null))
        }),
        end: () => void child.stdin!.end(),
        kill: () => void child.kill('SIGKILL'),
      }
    },
  }
}
