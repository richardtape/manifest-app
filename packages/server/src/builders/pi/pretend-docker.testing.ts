import type { Docker, Said } from './docker.js'

type State = 'running' | 'exited'
interface Kept {
  state: State
  run: string
  /** What our server marks last, in the agent's container. */
  whole: boolean
}

/**
 * A `docker` that is not one: it keeps which containers there are, and every command with what was sent on its
 * standard input. `fail`: an answer in the place of its own, or null.
 */
export function pretendDocker(fail: (args: string[]) => Said | null = () => null) {
  const asked: { args: string[]; input?: string }[] = []
  const containers = new Map<string, Kept>()
  const proxies: { args: string[]; written: string; line(text: string): void }[] = []
  /** Programs run in the agent, by their arguments, and how to end each. */
  const programs: {
    args: string[]
    written: string[]
    ended: boolean
    go(code: number): void
  }[] = []
  const say = (code: number | null, out = '', why = ''): Said => ({ code, out, why })
  const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1]!
  const add = (args: string[]) =>
    containers.set(after(args, '--name'), {
      state: 'running',
      run: args.find((one) => one.startsWith('manifest-app.run='))!.split('=')[1]!,
      whole: false,
    })

  function does(args: string[]): Said {
    const [verb] = args
    const last = args.at(-1)!
    const names = args.filter((one) => one.startsWith('mfa-pi-'))
    if (verb === 'ps') {
      const only = args.find((one) => one.startsWith('label=manifest-app.run='))
      const lines = [...containers]
        .filter(([, { run }]) => only === undefined || only.endsWith(`=${run}`))
        .map(([name, { state, run }]) => `${name}\t${state}\t${run}\n`)
      return say(0, lines.join(''))
    }
    if (verb === 'run') {
      if (!args.includes('--rm')) add(args)
      return say(0)
    }
    if (verb === 'rm') for (const name of names) containers.delete(name)
    if (verb === 'start' || verb === 'stop' || verb === 'kill') {
      const one = containers.get(last)
      if (one === undefined) return say(1, '', 'No such container')
      one.state = verb === 'start' ? 'running' : 'exited'
    }
    if (verb === 'inspect')
      return say(0, `${containers.get(last)?.state === 'running'}\n`)
    if (verb === 'exec') {
      const one = containers.get(names[0]!)
      if (one?.state !== 'running') return say(1, '', 'is not running')
      if (last.includes('echo whole')) return say(0, one.whole ? 'whole\n' : 'part\n')
      if (args.includes('touch')) one.whole = true
      if (args.includes('--shutdown')) one.state = 'exited'
    }
    return say(0)
  }

  const docker: Docker = {
    async ask(args, more = {}) {
      asked.push({ args, ...(more.input === undefined ? {} : { input: more.input }) })
      if (args.includes('/opt/manifest-pi/ended.mjs'))
        for (const one of programs) if (!one.ended) one.go(137)
      const answer = fail(args) ?? does(args)
      if (args.includes('put') && answer.code === 0)
        return {
          ...answer,
          out: `{"put":${more.input!.trim().split('\n').length - 1}}\n`,
        }
      return answer
    },
    open(args) {
      let wake = () => {}
      let over = false
      const waiting: Buffer[] = []
      let close: (code: number | null) => void = () => undefined
      const gone = new Promise<number | null>((done) => (close = done))
      const finish = (code: number | null) => {
        over = true
        wake()
        close(code)
      }
      const written: string[] = []
      if (args[0] === 'run') {
        add(args)
        proxies.push({
          args,
          get written() {
            return written.join('')
          },
          line(text) {
            waiting.push(Buffer.from(`${text}\n`))
            wake()
          },
        })
      } else {
        const one = {
          args,
          written,
          ended: false,
          go(code: number) {
            one.ended = true
            finish(code)
          },
        }
        programs.push(one)
      }
      return {
        write: (text) => void written.push(text),
        out: (async function* () {
          for (;;) {
            while (waiting.length > 0) yield waiting.shift()!
            if (over) return
            await new Promise<void>((go) => (wake = go))
          }
        })(),
        gone,
        end: () => void written.push('<end>'),
        kill: () => finish(null),
      }
    },
  }
  return { docker, asked, containers, proxies, programs, say }
}
