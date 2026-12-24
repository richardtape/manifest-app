import { describe, expect, it, vi } from 'vitest'
import { LIMITS, receivedIn, watched, type Exec } from './agent/lib/progress.js'

const SHORT = { every: 10, work: 1, bytes: 1_000, idle: 4, longest: 1_000 }
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** A command that ends after so long, or as pi's own does when it is told to. `prints`: every so often. */
const command =
  (ms: number, prints?: number): Exec =>
  (_command, _cwd, { onData, signal }) =>
    new Promise((done, failed) => {
      onData(Buffer.from('begun\n'))
      const printing = prints && setInterval(() => onData(Buffer.from('.')), prints)
      const over = (how: () => void) => {
        clearInterval(printing || undefined)
        clearTimeout(end)
        how()
      }
      const end = setTimeout(() => over(() => done({ exitCode: 3 })), ms)
      signal?.addEventListener('abort', () => over(() => failed(new Error('aborted'))))
    })
async function ran(
  exec: Exec,
  limits = SHORT,
  timeOf: () => Map<number, number> | null = () => new Map([[1, 5]]),
  signal?: AbortSignal,
  bytesOf: () => number | null = () => 0,
) {
  const out: string[] = []
  const onData = (data: Buffer) => void out.push(data.toString())
  const options = { onData, ...(signal === undefined ? {} : { signal }) }
  const { exitCode } = await watched(exec, limits, timeOf, bytesOf)('x', '/', options)
  return { exitCode, out: out.join('') }
}
/** So much more processor time at each look. */
const working = (each: number) => {
  let seconds = 0
  return () => new Map([[1, (seconds += each)]])
}

describe('what the container has received', () => {
  it('is what came from outside it: what its own programs say to each other is not', () => {
    const table = [
      'Inter-|   Receive                                                |  Transmit',
      ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets',
      '    lo: 9999999    1200    0    0    0     0          0         0  9999999    1200',
      '  eth0:  120000     300    0    0    0     0          0         0     5000      80',
      '  eth1:5000000000    9    0    0    0     0          0         0     5000      80',
      '',
    ].join('\n')
    expect(receivedIn(table)).toBe(5_000_120_000)
    expect(receivedIn('')).toBeNull()
  })
})

describe('a command of pi’s', () => {
  it('has 10 minutes with nothing done, and an hour in all', () => {
    expect(LIMITS.every * LIMITS.idle).toBe(600_000)
    expect(LIMITS.every * LIMITS.longest).toBe(3_600_000)
  })

  it('that waits and prints nothing is ended, with what it had printed and how to start a server', async () => {
    const { exitCode, out } = await ran(command(5_000))
    expect(exitCode).toBe(124)
    expect(out).toMatch(/^begun\n[^]*printed nothing and did nothing[^]*run-app/)
  })

  it('whose waiting ticks a little is ended all the same', async () => {
    expect((await ran(command(5_000), SHORT, working(0.5))).exitCode).toBe(124)
  })

  /** Says nothing at all, so that each look is of what it did alone. */
  const silent: Exec = (_command, _cwd, { signal }) =>
    new Promise((_done, failed) => {
      signal?.addEventListener('abort', () => failed(new Error('aborted')))
    })
  it('whose start was work and which then waits, as a server does, is ended no later for it', async () => {
    let looks = 0
    const timeOf = () => {
      looks += 1
      return new Map([[1, 7]])
    }
    expect((await ran(silent, SHORT, timeOf)).exitCode).toBe(124)
    expect(looks).toBe(SHORT.idle)
  })

  it('that goes on by starting others, each short, goes on to its own end', async () => {
    let pid = 0
    const timeOf = () => new Map([[(pid += 1), 1.5]])
    expect((await ran(command(200), SHORT, timeOf)).exitCode).toBe(3)
  })

  /** So many more bytes had come at each look. */
  const coming = (each: number) => {
    let bytes = 5_000_000
    return () => (bytes += each)
  }
  it('that is silent as something large comes slowly goes on to its own end', async () => {
    const said = await ran(command(200), SHORT, undefined, undefined, coming(1_500))
    expect(said.exitCode).toBe(3)
  })

  it('that waits while a little comes, as a browser left open has it, is ended all the same', async () => {
    const said = await ran(command(5_000), SHORT, undefined, undefined, coming(500))
    expect(said.exitCode).toBe(124)
  })

  it('beside a network that cannot be looked at is not taken for one that does nothing', async () => {
    const said = await ran(command(200), SHORT, undefined, undefined, () => null)
    expect(said.exitCode).toBe(3)
  })

  it('that is silent and works goes on to its own end, unchanged', async () => {
    const said = await ran(command(200), SHORT, working(1.5))
    expect(said).toEqual({ exitCode: 3, out: 'begun\n' })
  })

  it('that prints goes on, though it does next to nothing', async () => {
    const { exitCode, out } = await ran(command(250, 15))
    expect(exitCode).toBe(3)
    expect(out).toMatch(/^begun\n\.+$/)
  })

  it('that cannot be looked at is not taken for one that does nothing', async () => {
    expect((await ran(command(200), SHORT, () => null)).exitCode).toBe(3)
  })

  it('whatever it does, is ended at the longest', async () => {
    const { exitCode, out } = await ran(
      command(5_000, 5),
      { ...SHORT, longest: 12 },
      working(9),
    )
    expect(exitCode).toBe(124)
    expect(out).toContain('the longest that one may')
  })

  it('that pi stops, or that ends by its own time limit, ends as it does without us', async () => {
    const stop = new AbortController()
    const said = ran(command(5_000), { ...SHORT, idle: 100 }, undefined, stop.signal)
    void wait(30).then(() => stop.abort())
    await expect(said).rejects.toThrow('aborted')
    const late: Exec = () => Promise.reject(new Error('timeout:5'))
    await expect(ran(late)).rejects.toThrow('timeout:5')
  })

  it('is given what pi gave it: its words, its folder, its own time limit and its environment', async () => {
    const exec = vi.fn<Exec>(async () => ({ exitCode: 0 }))
    const words = 'cd x && echo "a b" | cat\nsleep 9 &'
    await watched(exec)(words, '/workspace', {
      onData: () => {},
      timeout: 7_200,
      env: { A: 'b' },
    })
    const [command, cwd, { timeout, env }] = exec.mock.calls[0]!
    expect([command, cwd, timeout]).toEqual([words, '/workspace', 7_200])
    expect(env).toMatchObject({ A: 'b' })
  })
})
