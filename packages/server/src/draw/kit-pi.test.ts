import { spawn, spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signOf, watched, wordOf } from './kit/moves.mjs'

/** THE TWO PROGRAMS OF THE KIT THAT pi RUNS IN AND RUNS ITS COMMANDS BY. With real pi: drawer.docker.test.ts. */
const PI = fileURLToPath(new URL('./kit/pi.mjs', import.meta.url))
const line = (event: object) => `${JSON.stringify(event)}\n`

describe('pi.mjs', () => {
  const ran = (script: string) =>
    spawnSync(process.execPath, [PI, 'one', '300000', process.execPath, '-e', script], {
      encoding: 'utf8',
      maxBuffer: 64 * MiB,
      timeout: 20_000,
    })
  const MiB = 1024 * 1024
  const PICTURE = '<a picture>'
  /** Prints these, each as pi does, in one piece. */
  const prints = (...lines: string[]) =>
    ran(
      `for (const one of ${JSON.stringify(lines)}) process.stdout.write(one.replaceAll('${PICTURE}', 'A'.repeat(300_000)))`,
    )
  const content = [{ type: 'image', data: PICTURE }]
  const message = { role: 'toolResult', toolCallId: 'c', content }

  it('what has pictures in it again and again is not sent on, and what we read is whole', () => {
    const kept = [
      line({ type: 'session', version: 3, id: 'x' }),
      line({ type: 'message_end', message: { role: 'user', content: 'é'.repeat(900) } }),
      line({ type: 'message_end', message: { role: 'assistant', stopReason: 'stop' } }),
      line({ type: 'turn_start' }),
      'no JSON at all\n',
      '\n',
      line({ type: 'agent_settled' }),
    ]
    const { stdout, status } = prints(
      ...kept.slice(0, 2),
      line({ type: 'message_start', message }),
      line({ type: 'message_end', message }),
      line({ type: 'turn_end', message, toolResults: [message] }),
      ...kept.slice(2, 5),
      line({ type: 'agent_end', messages: [message] }),
      ...kept.slice(5),
    )
    expect(stdout).toBe(kept.join(''))
    expect(status).toBe(0)
  })

  it('a sign goes on as a short one, with the tool that it is of', () => {
    const its = { toolCallId: 'call-1', toolName: 'read' }
    const { stdout } = prints(
      line({ type: 'message_update', usage: {}, assistantMessageEvent: { PICTURE } }),
      line({ type: 'tool_execution_start', ...its, args: { PICTURE } }),
      line({ type: 'tool_execution_end', ...its, result: { content } }),
    )
    expect(stdout).toBe(
      line({ type: 'message_update' }) +
        line({ type: 'tool_execution_start', ...its }) +
        line({ type: 'tool_execution_end', ...its }),
    )
  })

  it('a line without its end goes on too, and the code is pi’s', () => {
    const { stdout, status } = ran('process.stdout.write("half"); process.exitCode = 7')
    expect([stdout, status]).toEqual(['half', 7])
  })

  it('pi’s input is closed, and it is told what it draws and how often to look', () => {
    const { stdout } = ran(
      `process.stdin.on('data', () => {}).on('end', () => console.log(process.env.MFA_DESIGN, process.env.MFA_LOOKS_MS))`,
    )
    expect(stdout).toBe('one 300000\n')
  })

  it('a pi that was killed is 137, and one that is not there 127', () => {
    expect(ran(`process.kill(process.pid, 'SIGKILL')`).status).toBe(137)
    const none = spawnSync(process.execPath, [PI, 'one', '1', '/no/such/pi'])
    expect(none.status).toBe(127)
  })

  /** As bash.mjs counts one, in pi. */
  const STUCK = "require('node:fs').appendFileSync(process.env.MFA_STUCK, '.');"
  const ENDED = line({ type: 'tool_execution_end', toolCallId: 'c', toolName: 'bash' })
  const many = (n: number) => line({ type: 'stuck', many: n })

  it('how many commands were stuck is said as each ends, in all, and only when there are more', () => {
    const print = `process.stdout.write(${JSON.stringify(ENDED)});`
    // A moment between, so that each is read by itself.
    const then = (script: string, ms: number) => `setTimeout(() => { ${script} }, ${ms});`
    const { stdout } = ran(
      print + then(STUCK + print, 300) + then(print, 600) + then(STUCK + print, 900),
    )
    expect(stdout).toBe(ENDED + ENDED + many(1) + ENDED + ENDED + many(2))
  })

  it('the last of them too, when pi gives up with it, on a line of its own', () => {
    const { stdout, status } = ran(
      `process.stdout.write('half', () => { ${STUCK}${STUCK} process.exit(75) })`,
    )
    expect([stdout, status]).toEqual([`half\n${many(2)}`, 75])
  })

  it('it ends with pi, though something that pi left holds its output open', () => {
    const from = performance.now()
    const { stdout, status } = ran(
      `require('node:child_process').spawn('sleep', ['15'], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] }).unref(); console.log('hi')`,
    )
    expect([stdout, status]).toEqual(['hi\n', 0])
    expect(performance.now() - from).toBeLessThan(12_000)
  })

  it('each line goes on as it comes', async () => {
    const child = spawn(process.execPath, [
      ...[PI, 'one', '1', process.execPath, '-e'],
      `console.log('now'); setTimeout(() => {}, 60000)`,
    ])
    try {
      for await (const one of createInterface({ input: child.stdout })) {
        expect(one).toBe('now')
        break
      }
      expect(child.exitCode).toBeNull()
    } finally {
      child.kill('SIGKILL')
    }
  })
})

describe('whether a command moves its design on', () => {
  let root: string
  beforeEach(() => (root = mkdtempSync(join(tmpdir(), 'moves-'))))
  afterEach(() => rmSync(root, { recursive: true, force: true }))
  const put = (path: string, text = 'x') => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  /** Whether that is a sign for design `one`. */
  const isSign = (does: () => void, design = 'one') => {
    const before = signOf(design, root)
    does()
    return signOf(design, root) !== before
  }

  it('a file of its own, new, changed or gone, and what npm installs, are signs', () => {
    expect(isSign(() => undefined)).toBe(false)
    expect(isSign(() => put('one/front.html'))).toBe(true)
    expect(isSign(() => put('one/front.html', 'longer'))).toBe(true)
    expect(isSign(() => put('one/fonts/a.woff2'))).toBe(true)
    expect(isSign(() => rmSync(join(root, 'one/front.html')))).toBe(true)
    expect(isSign(() => put('node_modules/@fontsource/a/LICENSE'))).toBe(true)
  })

  it('what it prints into a file, another design’s files and what a link leads to are none', () => {
    put('one/front.html')
    put('two/front.html')
    symlinkSync(join(root, 'two'), join(root, 'one/other'))
    for (const path of ['one/server.log', 'one/out', 'one/nohup.out', 'one/a.txt'])
      expect(isSign(() => put(path, 'GET /'))).toBe(false)
    expect(isSign(() => put('two/front.html', 'another'))).toBe(false)
    expect(isSign(() => put('ideas.json', '{}'))).toBe(false)
    expect(isSign(() => put('ideas.json', '{"a":1}'), 'ideas')).toBe(true)
  })

  it('the word of its own files is another only as what is in them is, and not as they are written anew', () => {
    const word = () => wordOf('one', root)
    expect(word()).toBeNull()
    put('one/notes.txt')
    expect(word()).toBeNull()
    put('one/front.html')
    const first = word()
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    put('one/front.html')
    utimesSync(join(root, 'one/front.html'), 1, 1)
    put('node_modules/a/index.js')
    put('two/front.html')
    expect(word()).toBe(first)
    put('one/front.html', 'y')
    expect(word()).not.toBe(first)
  })

  it('a file too large to read counts by its size; and no link is followed for it', () => {
    put('two/front.html')
    symlinkSync(join(root, 'two'), join(root, 'one'))
    expect(wordOf('one', root)).toBeNull()
    put('three/a.png', 'x'.repeat(3 * 1024 * 1024))
    const first = wordOf('three', root)
    put('three/a.png', 'x'.repeat(3 * 1024 * 1024 + 1))
    expect(wordOf('three', root)).not.toBe(first)
  })

  const LOOK = 60
  /** As pi runs one: it prints each `tick`, does `does` then, and ends after `ms`, or when it is told to. */
  const run = async (
    { ms = 60_000, prints = false, does = () => undefined as unknown, goes = true },
    its = watched,
    gaveUp = vi.fn(),
    stuck = vi.fn(),
  ) => {
    const out: string[] = []
    let isOver = false
    type Options = { onData(data: Buffer): void; signal?: AbortSignal }
    const exec = (_command: string, _cwd: string, { onData, signal }: Options) =>
      new Promise<{ exitCode: number }>((done, failed) => {
        const over = (how: () => void) => {
          clearInterval(ticks)
          clearTimeout(end)
          isOver = true
          how()
        }
        const ticks = setInterval(() => {
          does()
          if (prints) onData(Buffer.from('GET /\n'))
        }, 10)
        const end = setTimeout(() => over(() => done({ exitCode: 3 })), ms)
        signal?.addEventListener('abort', () => {
          if (goes) over(() => failed(new Error('aborted')))
        })
      })
    const limits = { every: LOOK, most: 3, sign: () => signOf('one', root) }
    const onData = (data: Buffer) => void out.push(data.toString())
    const how = await its(exec, { ...limits, gaveUp, stuck })('x', '/', { onData })
    return { ...how, out: out.join(''), isOver, gaveUp, stuck }
  }
  let count = 0
  const writes = (path: string) => () => put(path, 'x'.repeat((count += 1)))

  it('a server that prints without end is ended, and its result says why and what to do', async () => {
    const { exitCode, out, isOver, stuck } = await run({ prints: true })
    expect([exitCode, isOver]).toEqual([124, true])
    expect(stuck).toHaveBeenCalledOnce()
    expect(out).toMatch(
      /GET \/\n[^]*\[We ended this command: .*nothing of the design changed/,
    )
    expect(out).toMatch(
      /in the background, with its output in a file in \/tmp.*smaller steps/,
    )
  })

  it('a silent one that writes the design’s files is left alone over many looks', async () => {
    const { exitCode, out } = await run({ ms: LOOK * 8, does: writes('one/front.html') })
    expect([exitCode, out]).toEqual([3, ''])
  })

  it.each([
    ['changes nothing', () => undefined],
    ['changes another design', () => writes('two/front.html')()],
    ['only prints into a file', () => writes('one/server.log')()],
  ])('a silent one that %s is ended', async (_, does) => {
    expect((await run({ does })).exitCode).toBe(124)
  })

  it('one that ends by itself in time is as it was', async () => {
    const { stuck, ...its } = await run({ ms: 20 })
    expect(its).toMatchObject({ exitCode: 3, out: '' })
    expect(stuck).not.toHaveBeenCalled()
  })

  it('three in a row with nothing changed between them are given up, and no fewer', async () => {
    const gaveUp = vi.fn()
    // One pi, so one watch over all its commands.
    let inner: (...all: unknown[]) => Promise<{ exitCode: number }>
    const one = watched((...all: unknown[]) => inner(...all), {
      ...{ every: LOOK, most: 3, sign: () => signOf('one', root), gaveUp },
      stuck: () => undefined,
    })
    const same = ((exec: typeof inner) => {
      inner = exec
      return one
    }) as typeof watched
    await run({}, same)
    await run({}, same)
    put('one/front.html', 'it did something')
    await run({}, same)
    await run({}, same)
    expect(gaveUp).not.toHaveBeenCalled()
    await run({}, same)
    expect(gaveUp).toHaveBeenCalledOnce()
  })
})
