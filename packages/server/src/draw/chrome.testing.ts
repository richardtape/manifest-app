import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * A REAL CHROME FOR A TEST, over its DevTools protocol, as scripts/walk/chrome.ts has it: a fresh profile, a
 * port the system picks, a process group of its own, stopped whole. Not that file itself: it sweeps up other
 * walks' Chromes and ends the process on a throw, and a test may do neither.
 */
type Params = Record<string, unknown>
export interface Chrome {
  send<T = Params>(method: string, params?: Params, sessionId?: string): Promise<T>
  /** A new tab, attached. Frames that Chrome keeps apart are in `frames`, by their own session. */
  tab(url: string, width: number, height: number): Promise<Tab>
  stop(): void
}
export interface Tab {
  sessionId: string
  /** Sessions of the frames within it that have a process of their own: a sandboxed one does. */
  frames: string[]
  close(): Promise<void>
}

export const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

export async function startChrome(program: string): Promise<Chrome> {
  const profile = mkdtempSync(join(tmpdir(), 'draw-chrome-'))
  const child = spawn(
    program,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--disable-background-networking',
      '--hide-scrollbars',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: 'ignore', detached: true },
  )
  child.on('error', () => {})
  const end = () => {
    if (child.pid !== undefined)
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        // Gone already.
      }
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
  process.once('exit', end)
  const stop = () => {
    process.removeListener('exit', end)
    end()
  }

  const said = join(profile, 'DevToolsActivePort')
  for (let i = 0; i < 150 && !existsSync(said); i++) await pause(100)
  await pause(100)
  const [port, path] = existsSync(said) ? readFileSync(said, 'utf8').split('\n') : []
  if (!port || !path) {
    stop()
    throw new Error('Chrome did not start')
  }
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`)
  await new Promise((done, failed) => {
    socket.addEventListener('open', done, { once: true })
    socket.addEventListener('error', failed, { once: true })
  })

  let last = 0
  const waiting = new Map<
    number,
    (answer: { result?: unknown; error?: Params }) => void
  >()
  const heard = new Set<(method: string, params: Params, sessionId?: string) => void>()
  socket.addEventListener('message', ({ data }) => {
    const said = JSON.parse(String(data)) as {
      id?: number
      method?: string
      params?: Params
      sessionId?: string
    }
    if (said.id !== undefined) waiting.get(said.id)?.(said as Params)
    else
      for (const hear of heard) hear(said.method ?? '', said.params ?? {}, said.sessionId)
  })
  const send = <T>(method: string, params: Params = {}, sessionId?: string) =>
    new Promise<T>((done, failed) => {
      const id = ++last
      waiting.set(id, ({ result, error }) => {
        waiting.delete(id)
        if (error) failed(new Error(`${method}: ${String(error['message'])}`))
        else done(result as T)
      })
      socket.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }))
    })

  return {
    send,
    async tab(url, width, height) {
      const { targetId } = await send<{ targetId: string }>('Target.createTarget', {
        url: 'about:blank',
      })
      const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', {
        targetId,
        flatten: true,
      })
      const frames: string[] = []
      heard.add((method, params, from) => {
        if (from !== sessionId) return
        if (method === 'Target.attachedToTarget') frames.push(String(params['sessionId']))
        if (method === 'Target.detachedFromTarget')
          frames.splice(frames.indexOf(String(params['sessionId'])), 1)
      })
      await send(
        'Target.setAutoAttach',
        { autoAttach: true, waitForDebuggerOnStart: false, flatten: true },
        sessionId,
      )
      const size = { width, height, deviceScaleFactor: 1, mobile: false }
      await send('Emulation.setDeviceMetricsOverride', size, sessionId)
      await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId)
      await send('Page.enable', {}, sessionId)
      const there = new Promise<void>((done) => {
        const hear = (method: string, _: Params, from?: string) => {
          if (from !== sessionId || method !== 'Page.loadEventFired') return
          heard.delete(hear)
          done()
        }
        heard.add(hear)
      })
      await send('Page.navigate', { url }, sessionId)
      await there
      return {
        sessionId,
        frames,
        close: async () => void (await send('Target.closeTarget', { targetId })),
      }
    },
    stop,
  }
}
