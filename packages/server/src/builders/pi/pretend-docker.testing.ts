import type { Docker, Said } from './docker.js'

/** The kit our server has, in these tests; and the image of a kit, by its name. */
export const KIT_HERE = 'kit-here'
export const imageOf = (kit: string) => `manifest-app-pi:test-${kit}`

type State = 'running' | 'exited'
interface Kept {
  state: State
  run: string
  /** Whether it has our label: another's may have a name of ours. */
  ours: boolean
  /** Which server of ours it says it is of; the one under test, where a test does not say. */
  store?: string
  exitCode: number
  /** The kit of the image it was made from; that of now, where a test does not say. */
  kit?: string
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
  const proxies: {
    args: string[]
    written: string
    /** What it said on its standard error. */
    why: string
    line(text: string): void
  }[] = []
  /** Programs run in the agent, by their arguments, and how to end each. */
  const programs: {
    args: string[]
    written: string[]
    ended: boolean
    go(code: number): void
  }[] = []
  /** The images there are, by their names: that of our server's kit, unless a test says otherwise. */
  const images = [imageOf(KIT_HERE)]
  const say = (code: number | null, out = '', why = ''): Said => ({ code, out, why })
  const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1]!
  const add = (args: string[]) =>
    containers.set(after(args, '--name'), {
      state: 'running',
      run: args.find((one) => one.startsWith('manifest-app.run='))!.split('=')[1]!,
      ours: args.includes('manifest-app.builder=pi'),
      exitCode: 0,
      kit:
        args.find((one) => one.startsWith(imageOf('')))?.slice(imageOf('').length) ?? '',
      whole: false,
    })
  /** Docker takes a name or an id: these ids are `id-` and the name. */
  const named = (one: string) => containers.get(one.replace(/^id-/, ''))

  function does(args: string[]): Said {
    const [verb] = args
    const last = args.at(-1)!
    const names = args.filter((one) => /^(id-)?mfa-pi-/.test(one))
    if (verb === 'ps') {
      const wanted = args.filter((one) => /^(label|name)=/.test(one))
      const matching = [...containers].filter(
        ([name, { run, ours, store = 'store-1' }]) =>
          wanted.every((one) => {
            if (one.startsWith('name=')) return new RegExp(one.slice(5)).test(name)
            if (one.startsWith('label=manifest-app.store='))
              return one === `label=manifest-app.store=${store}`
            return one === 'label=manifest-app.builder=pi'
              ? ours
              : one === `label=manifest-app.run=${run}`
          }),
      )
      const fields = (
        name: string,
        { state, run, ours, store = 'store-1', kit = KIT_HERE }: Kept,
      ): Record<string, string> => ({
        '.ID': `id-${name}`,
        '.Names': name,
        '.State': state,
        '.Label "manifest-app.run"': run,
        '.Label "manifest-app.store"': store,
        '.Label "manifest-app.builder"': ours ? 'pi' : '',
        '.Label "manifest-app.kit"': kit,
      })
      const lines = matching.map(([name, kept]) =>
        after(args, '--format').replace(
          /\{\{(.*?)\}\}/g,
          (_, one: string) => fields(name, kept)[one]!,
        ),
      )
      return say(0, lines.map((line) => `${line}\n`).join(''))
    }
    if (verb === 'run') {
      const its = args.find((one) => one.startsWith('manifest-app-pi:'))
      if (its !== undefined && !images.includes(its))
        return say(125, '', `docker: Error response from daemon: No such image: ${its}`)
      if (containers.has(after(args, '--name')))
        return say(125, '', 'Conflict. The container name is already in use')
      if (!args.includes('--rm')) add(args)
      return say(0, `id-${after(args, '--name')}\n`)
    }
    if (verb === 'rm')
      for (const name of names) containers.delete(name.replace(/^id-/, ''))
    if (verb === 'start' || verb === 'stop' || verb === 'kill') {
      const one = named(last)
      if (one === undefined) return say(1, '', 'No such container')
      one.state = verb === 'start' ? 'running' : 'exited'
      // Its programs go with it, and each `docker exec` says so.
      if (verb === 'kill')
        for (const its of programs) if (!its.ended && its.args.includes(last)) its.go(137)
    }
    if (verb === 'inspect')
      return say(0, `${named(last)?.state} ${named(last)?.exitCode}\n`)
    if (verb === 'exec') {
      const one = named(names[0]!)
      if (one?.state !== 'running') return say(1, '', 'is not running')
      if (last.includes('echo whole')) return say(0, one.whole ? 'whole\n' : 'part\n')
      if (args.includes('touch')) one.whole = true
      // As it is with the real one: the container ends, and takes this command with it.
      if (args.includes('--shutdown')) {
        one.state = 'exited'
        return say(137)
      }
    }
    return say(0)
  }

  /** What a program does when it is ended from inside: unless a test says otherwise, it goes. */
  const inside = { ends: true }

  const docker: Docker = {
    async ask(args, more = {}) {
      asked.push({ args, ...(more.input === undefined ? {} : { input: more.input }) })
      if (args.includes('/opt/manifest-pi/ended.mjs'))
        for (const one of programs) if (!one.ended && inside.ends) one.go(137)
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
      let why = () => ''
      if (args[0] === 'run') {
        add(args)
        const one = {
          args,
          why: '',
          get written() {
            return written.join('')
          },
          line(text: string) {
            waiting.push(Buffer.from(`${text}\n`))
            wake()
          },
        }
        proxies.push(one)
        why = () => one.why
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
        why: () => why(),
        end: () => void written.push('<end>'),
        kill: () => finish(null),
      }
    },
  }
  return { docker, asked, containers, proxies, programs, say, inside, images }
}
