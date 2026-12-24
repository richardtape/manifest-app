import { describe, expect, it, vi } from 'vitest'
import { LIMITS, watched, type Exec } from './agent/lib/progress.js'

const SHORT = { every: 10, work: 1, idle: 4, longest: 1_000 }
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
) {
  const out: string[] = []
  const onData = (data: Buffer) => void out.push(data.toString())
  const options = { onData, ...(signal === undefined ? {} : { signal }) }
  const { exitCode } = await watched(exec, limits, timeOf)('x', '/', options)
  return { exitCode, out: out.join('') }
}
/** So much more processor time at each look. */
const working = (each: number) => {
  let seconds = 0
  return () => new Map([[1, (seconds += each)]])
}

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
