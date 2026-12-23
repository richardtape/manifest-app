import { networkInterfaces } from 'node:os'
import { posix } from 'node:path'
import { z } from 'zod/v4'
import { ModelError } from '../../model/client.js'
import type { ModelHeard } from '../builder.js'
import {
  agentArgs,
  freshArgs,
  gatewayOf,
  isWholeArgs,
  JOB,
  KIT,
  LABEL,
  mongoArgs,
  nameOf,
  NOT_CLOSED,
  nowWholeArgs,
  PI,
  proxyArgs,
  readyArgs,
  rulesArgs,
  RUN_LABEL,
  shutdownArgs,
  USER,
  WORKSPACE,
} from './containers.js'
import { dockerCommand, type Docker, type Said } from './docker.js'
import { AGENT } from './images.js'
import { linesOf } from './lines.js'
import { program } from './programs.js'
import type { Pipe } from './rpc.js'
import { inTurn, places } from './turns.js'

/**
 * WHERE pi RUNS: for each piece of work a container for pi and the app it tries, one for the database, and one
 * for the proxy that alone holds the model key. A run has many legs, and its files, pi's conversations and
 * the database outlive each. Nothing but the files this one imports knows of Docker.
 *
 * NOTHING THAT RUNS IT IS THE APP'S FAULT. When Docker is away, its image is not made, or it stopped in the
 * middle of a leg, what is thrown is a `ModelError`, MODEL_UNREACHABLE with `fallback` null: the round waits
 * and tries again by itself, and the page says what it says of that wait. Our server's log has the cause.
 */
export interface Place {
  /**
   * Makes the run's containers, or starts those it has, and gives the proxy this key: call it at each `go`.
   * What ran there before is stopped first, pi and the app under trial too.
   * - `new`: nothing of the run was there, or only a part. Give it the app: `workspace(…).begin`.
   * - `as-it-was`: its files, pi's conversations and the database are as they were left.
   * - `stopped`: `stopped()` said true while it waited for one of the two places, or as it was made. It has
   *   no place, and nothing of it runs: end the `go` with `stopped`.
   * At most two runs are up at once, and a third waits here, in the order they came.
   */
  up(
    run: string,
    given: { key: string; baseUrl: string; stopped: () => boolean },
  ): Promise<'new' | 'as-it-was' | 'stopped'>
  /**
   * Starts a program in the workspace, as pi's user, with both its ends. After `end()`, `closed` comes only
   * once the program and what it started are gone, within 5 seconds. A new `pi` first ends what is left
   * of the last one. The app under trial is no part of either: `rest` ends it, and the next `up`.
   */
  run(run: string, command: string[]): Pipe
  /**
   * Writes files, over what is there. A path is the workspace's, or an absolute one in /workspace, in /job
   * (root's: pi may read it, and not change it), or in pi's own folder, /home/agent/.pi/agent, which each
   * `up` makes afresh.
   */
  put(run: string, files: { path: string; bytes: Buffer }[]): Promise<void>
  /** Each answer the proxy has for that run, across its legs. Answers how to stop listening. */
  heard(run: string, on: (answer: ModelHeard) => void): () => void
  /** Throws that ModelError when the run's containers no longer run: asked when a program ended by itself. */
  there(run: string): Promise<void>
  /** Stops them and keeps them, and gives the place back. Well for a run that is not up, or not there. */
  rest(run: string): Promise<void>
  /** Takes them away with all they kept, and gives the place back. */
  down(run: string): Promise<void>
  /** `down` for every run of ours that `keep` says false for. Answers which. */
  sweep(keep: (run: string) => boolean): Promise<string[]>
}

const AT_ONCE = 2
const A_RUN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/
/** As the proxy takes one (kit/proxy.mjs). */
const A_KEY = /^[\w.~+/=-]{8,4096}$/

const HEARD = z.object({
  model: z.string(),
  costUsd: z.number().nullable(),
  fallback: z.boolean(),
  firstWordMs: z.number().nullable(),
  longestQuietMs: z.number().nullable(),
  status: z.number(),
})

/** The laptop's addresses, as other machines and its own containers may reach it. */
const laptopsOwn = () =>
  Object.values(networkInterfaces())
    .flatMap((all) => all ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => address)

/** The folder a file goes in, and its whole path; null when it is no place for one. */
function goesTo(path: string): { folder: string; path: string } | null {
  const whole = path.startsWith('/') ? path : `${WORKSPACE}/${path}`
  if (whole !== posix.normalize(whole) || /[\x00-\x1f\x7f]/.test(whole)) return null
  const folder = [JOB, WORKSPACE, PI].find((one) => whole.startsWith(`${one}/`))
  return folder === undefined || whole.endsWith('/') ? null : { folder, path: whole }
}

export function dockerPlace({
  image = AGENT,
  docker = dockerCommand(),
  log = (line) => console.warn(line),
  laptop = laptopsOwn,
}: {
  image?: string
  docker?: Docker
  log?: (line: string) => void
  laptop?: () => string[]
} = {}): Place {
  const seats = places(AT_ONCE)
  const after = inTurn()
  const isUp = new Set<string>()
  const listeners = new Map<string, Set<(answer: ModelHeard) => void>>()

  function away(why: string): ModelError {
    log(`pi cannot work, and we wait: ${why}`)
    return new ModelError('MODEL_UNREACHABLE')
  }
  /** What a command that failed means, and a line in the log. No key was in it, so none is in what it says. */
  async function meaning(what: string, { why }: Said): Promise<Error> {
    if (/no such image|unable to find image/i.test(why))
      return away('an image is not here. Run scripts/pi-image.sh')
    const version = ['version', '--format', '{{.Server.Version}}']
    if ((await docker.ask(version, { within: 10_000 })).code !== 0)
      return away('Docker does not answer. Is it running?')
    if (/is not running|no such container/i.test(why))
      return away('its containers have stopped')
    log(`pi's place: ${what} did not work: ${why.trim().slice(-300)}`)
    return new Error(`pi's place: ${what} did not work`)
  }
  async function must(what: string, args: string[], more?: Parameters<Docker['ask']>[1]) {
    const said = await docker.ask(args, more)
    if (said.code !== 0) throw await meaning(what, said)
    return said.out
  }

  /** Ours alone, by the label: each container's name, state and run. */
  async function standing(run?: string) {
    const filters = [LABEL, ...(run === undefined ? [] : [`${RUN_LABEL}=${run}`])]
    const out = await must('looking for its containers', [
      ...['ps', '-a', ...filters.flatMap((one) => ['--filter', `label=${one}`])],
      ...['--format', `{{.Names}}\t{{.State}}\t{{.Label "${RUN_LABEL}"}}`],
    ])
    return out
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => line.split('\t') as [name: string, state: string, run: string])
  }

  /** Stops all of a run, the database in its own way and first: all it was told is then on disk. */
  async function halt(run: string) {
    isUp.delete(run)
    const all = await standing(run)
    const running = (name: string) =>
      all.some(
        ([one, state]) => one === name && state !== 'exited' && state !== 'created',
      )
    const [agent, mongo] = [nameOf(run, 'agent'), nameOf(run, 'mongo')]
    if (running(mongo)) {
      const shut = await docker.ask(shutdownArgs(run), { within: 15_000 })
      if (shut.code !== 0) log('pi’s place: the database did not shut down by itself')
    }
    // The proxy is not kept: with it goes the key.
    const passing = [nameOf(run, 'proxy'), nameOf(run, 'rules')]
    const there = passing.filter((name) => all.some(([one]) => one === name))
    await Promise.all([
      running(mongo) && must('stopping the database', ['stop', '-t', '10', mongo]),
      there.length > 0 && must('removing the proxy', ['rm', '-f', ...there]),
      running(agent) && must('stopping it', ['stop', '-t', '1', agent]),
    ])
  }

  /** The same after something failed: what it can, and in silence, since what failed first is what is said. */
  async function leave(run: string) {
    isUp.delete(run)
    const within = 15_000
    await docker.ask(shutdownArgs(run), { within })
    await Promise.all([
      docker.ask(['stop', '-t', '10', nameOf(run, 'mongo')], { within }),
      docker.ask(['rm', '-f', nameOf(run, 'proxy'), nameOf(run, 'rules')], { within }),
      docker.ask(['stop', '-t', '1', nameOf(run, 'agent')], { within }),
    ])
  }

  /** The agent's last: the workspace is a volume of its own, and goes only when nobody else has it. */
  async function remove(run: string) {
    isUp.delete(run)
    const names = (await standing(run)).map(([name]) => name)
    const agent = nameOf(run, 'agent')
    const others = names.filter((name) => name !== agent)
    if (others.length > 0) await must('removing it', ['rm', '-f', '-v', ...others])
    if (names.includes(agent)) await must('removing it', ['rm', '-f', '-v', agent])
  }

  /** Starts the run's own agent again. False: there is none that was ever whole. */
  async function woken(run: string) {
    const names = (await standing(run)).map(([name]) => name)
    if (names.length === 0) return false
    if (names.includes(nameOf(run, 'agent')) && names.includes(nameOf(run, 'mongo'))) {
      await halt(run)
      await must('starting it again', ['start', nameOf(run, 'agent')])
      const is = (await must('looking whether it is whole', isWholeArgs(run))).trim()
      if (is === 'whole') return true
      // Only a plain no lets go of what pi made.
      if (is !== 'part') throw new Error('pi’s place does not say whether it is whole')
    }
    await remove(run)
    return false
  }

  /** Listens until it goes, which is when its container is removed. */
  async function startProxy(run: string, key: string, gateway: string) {
    const proxy = docker.open(proxyArgs(run, gateway, image))
    proxy.write(`${key}\n`)
    proxy.end()
    for await (const line of linesOf(proxy.out)) {
      let said: unknown
      try {
        said = JSON.parse(line)
      } catch {
        continue
      }
      const heard = HEARD.safeParse(said)
      if (heard.success) for (const on of listeners.get(run) ?? []) on(heard.data)
    }
  }

  async function start(run: string, key: string, gateway: string, goOn: () => void) {
    const again = await woken(run)
    goOn()
    if (!again) await must('making its container', agentArgs(run, image))
    // Before anything of pi's runs. The rules went with the network, when the agent last stopped.
    await must('closing the private network to it', rulesArgs(run, laptop(), image))
    goOn()
    await must(
      'starting the database',
      again ? ['start', nameOf(run, 'mongo')] : mongoArgs(run),
    )
    startProxy(run, key, gateway).catch(() =>
      log('pi’s place: the proxy’s lines broke off'),
    )
    const ready = await docker.ask(readyArgs(run))
    if (ready.code !== 0)
      throw await meaning(
        ready.code === NOT_CLOSED
          ? 'closing the private network to it'
          : 'starting the proxy and the database',
        ready,
      )
    await must('making pi’s own folder afresh', freshArgs(run))
    goOn()
    if (!again) await must('marking it as whole', nowWholeArgs(run))
    isUp.add(run)
    return again ? 'as-it-was' : 'new'
  }

  const down = (run: string) =>
    after(run, () => remove(run)).finally(() => seats.give(run))

  const STOPPED = Symbol('stopped')
  return {
    async up(run, { key, baseUrl, stopped }) {
      if (!A_RUN.test(run)) throw new Error('not a run’s id')
      if (!A_KEY.test(key)) throw new Error('the model key is not one')
      const gateway = gatewayOf(baseUrl)
      if (!(await seats.take(run, stopped))) return 'stopped'
      return after(run, async () => {
        // A `rest` that was still under way has given the place back since.
        if (!(await seats.take(run, stopped))) return 'stopped'
        try {
          return await start(run, key, gateway, () => {
            if (stopped()) throw STOPPED
          })
        } catch (error) {
          await leave(run)
          seats.give(run)
          if (error === STOPPED) return 'stopped'
          throw error
        }
      })
    },

    run(run, command) {
      if (!isUp.has(run)) throw new Error('this run is not up')
      return program(docker, run, command)
    },

    async put(run, files) {
      const going = files.map(({ path, bytes }) => {
        const to = goesTo(path)
        if (to === null) throw new Error('not a place for a file of ours')
        return { ...to, bytes }
      })
      for (const folder of [JOB, WORKSPACE, PI]) {
        const its = going.filter((one) => one.folder === folder)
        if (its.length === 0) continue
        const lines = its.map(({ path, bytes }) =>
          JSON.stringify({ path, bytes: bytes.toString('base64') }),
        )
        // Root only where pi can have left no link to lead it elsewhere.
        const user = folder === JOB ? 'root' : USER
        await must(
          'putting files in',
          [
            ...['exec', '-i', '--user', user, '-w', '/', nameOf(run, 'agent')],
            ...['node', `${KIT}/files.mjs`, 'put', folder],
          ],
          { input: `${lines.join('\n')}\n{"end":${its.length}}\n`, within: 120_000 },
        )
      }
    },

    heard(run, on) {
      const its = listeners.get(run) ?? new Set()
      listeners.set(run, its.add(on))
      return () => {
        its.delete(on)
        if (its.size === 0 && listeners.get(run) === its) listeners.delete(run)
      }
    },

    async there(run) {
      const args = ['inspect', '--format', '{{.State.Running}}', nameOf(run, 'agent')]
      if ((await must('looking at its container', args)).trim() !== 'true')
        throw away('its containers have stopped')
    },

    rest: (run) => after(run, () => halt(run)).finally(() => seats.give(run)),

    down,

    async sweep(keep) {
      const runs = new Set((await standing()).map(([, , run]) => run))
      const gone = [...runs].filter((run) => A_RUN.test(run) && !keep(run))
      for (const run of gone) await down(run)
      return gone
    },
  }
}
