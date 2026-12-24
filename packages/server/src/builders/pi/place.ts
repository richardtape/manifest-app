import { networkInterfaces } from 'node:os'
import { posix } from 'node:path'
import { ModelError } from '../../model/client.js'
import type { ModelHeard } from '../builder.js'
import {
  agentArgs,
  freshArgs,
  gatewayOf,
  howArgs,
  IN_ORDER,
  isWholeArgs,
  JOB,
  KIT,
  mongoArgs,
  namesakesArgs,
  nameOf,
  NOT_CLOSED,
  nowWholeArgs,
  oursArgs,
  PI,
  proxyArgs,
  readyArgs,
  rulesArgs,
  shutdownArgs,
  USER,
  WORKSPACE,
  type Part,
} from './containers.js'
import { dockerCommand, type Docker, type Said } from './docker.js'
import { heardFrom } from './heard.js'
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
   * - `as-it-was`: its files, pi's conversations and the database are as they were left. Were the database's
   *   container gone, an empty one is made, and our log says so.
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
  /** Throws that ModelError unless all three containers run: asked when a program ended by itself. */
  there(run: string): Promise<void>
  /** Stops them and keeps them, and gives the place back. Well for a run that is not up, or not there. */
  rest(run: string): Promise<void>
  /** Takes them away with all they kept, and gives the place back. */
  down(run: string): Promise<void>
  /**
   * `down` for every run of ours that `keep` says false for. `left`: those that could not go, which our log names and
   * the next sweep finds again. Another server's of ours, by its store, is nothing to us.
   */
  sweep(keep: (run: string) => boolean): Promise<{ gone: string[]; left: string[] }>
}

interface One {
  id: string
  name: string
  run: string
  state: string
}
const runs = (one: One) => !/^(exited|created)$/.test(one.state)

const AT_ONCE = 2
const A_RUN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/
/** As the proxy takes one (kit/proxy.mjs). */
const A_KEY = /^[\w.~+/=-]{8,4096}$/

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
  owner,
  image = AGENT,
  docker = dockerCommand(),
  log = (line) => console.warn(line),
  laptop = laptopsOwn,
}: {
  /** The id of our server's own store. Without one it could not tell its containers from another server's. */
  owner?: string
  image?: string
  docker?: Docker
  log?: (line: string) => void
  laptop?: () => string[]
} = {}): Place {
  const whose = () => {
    if (owner === undefined || !A_RUN.test(owner))
      throw new Error('pi’s place: this server has no name for its containers')
    return owner
  }
  const seats = places(AT_ONCE)
  const after = inTurn()
  /** Each run that is up, and its agent's id. */
  const isUp = new Map<string, string>()
  function agentOf(run: string) {
    const agent = isUp.get(run)
    if (agent === undefined) throw new Error('this run is not up')
    return agent
  }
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

  /** Ours alone, by both labels. Whatever is done to a container is done by the id seen here. */
  const read = (out: string): One[] =>
    out
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => {
        const [id = '', name = '', state = '', run = ''] = line.split('\t')
        return { id, name, run, state }
      })
  const standing = async (run?: string) =>
    read(await must('looking for its containers', oursArgs(whose(), run)))

  /** Another's with a name of ours is left alone, so this run cannot be up until it has gone. */
  async function nobodyElses(run: string) {
    const out = await must('looking for others of its names', namesakesArgs(run))
    for (const line of out.split('\n').filter((one) => one !== '')) {
      const [name, builder, its, store] = line.split('\t')
      if (builder === 'pi' && its === run && store === whose()) continue
      log(`pi's place: ${name} is not ours, and has a name we need. We leave it as it is`)
      throw new Error('pi’s place: another’s container has its name')
    }
  }

  /**
   * Stops all of a run, the database in its own way. `quiet`: after something failed, when that is what is
   * said: it does what it can, and is silent.
   */
  async function halt(run: string, all: One[], quiet = false) {
    isUp.delete(run)
    const part = (one: Part) => all.find(({ name }) => name === nameOf(run, one))
    // One that will not stop does not keep the others running: it is said once they have.
    const failed: unknown[] = []
    const step = (what: string, args: string[]) =>
      quiet
        ? docker.ask(args, { within: 15_000 })
        : must(what, args).catch((error: unknown) => failed.push(error))
    const [agent, mongo] = [part('agent'), part('mongo')]
    if (mongo !== undefined && runs(mongo)) {
      // How this ends tells nothing: the container ends with the database, and takes the command with it.
      await docker.ask(shutdownArgs(mongo.id), { within: 15_000 })
      await step('stopping the database', ['stop', '-t', '10', mongo.id])
      const how = await docker.ask(howArgs(mongo.id), { within: 15_000 })
      if (!quiet && how.out.trim() !== IN_ORDER)
        log(`pi's place: the database did not shut down by itself (${how.out.trim()})`)
    }
    // The proxy is not kept: with it goes the key.
    const passing = [part('proxy'), part('rules')].flatMap((one) => one?.id ?? [])
    await Promise.all([
      passing.length > 0 && step('removing the proxy', ['rm', '-f', ...passing]),
      agent !== undefined &&
        runs(agent) &&
        step('stopping it', ['stop', '-t', '1', agent.id]),
    ])
    if (failed.length > 0) throw failed[0]
  }

  /** The agent's last: the workspace is a volume of its own, and goes only when nobody else has it. */
  async function remove(run: string) {
    isUp.delete(run)
    const all = await standing(run)
    const ids = (which: (name: string) => boolean) =>
      all.filter(({ name }) => which(name)).map(({ id }) => id)
    const agent = nameOf(run, 'agent')
    for (const its of [ids((name) => name !== agent), ids((name) => name === agent)])
      if (its.length > 0) await must('removing it', ['rm', '-f', '-v', ...its])
  }

  /** Starts the run's own agent again: its id, and its database's. Null: none was ever whole. */
  async function woken(run: string) {
    const all = await standing(run)
    const idOf = (part: Part) => all.find(({ name }) => name === nameOf(run, part))?.id
    const agent = idOf('agent')
    if (agent !== undefined) {
      await halt(run, all)
      await must('starting it again', ['start', agent])
      const is = (await must('looking whether it is whole', isWholeArgs(run))).trim()
      if (is === 'whole') return { agent, mongo: idOf('mongo') }
      // Only a plain no lets go of what pi made.
      if (is !== 'part') throw new Error('pi’s place does not say whether it is whole')
    }
    if (all.length > 0) await remove(run)
    return null
  }

  /** Listens until it goes, which is when its container is removed. */
  async function startProxy(run: string, key: string, gateway: string) {
    const proxy = docker.open(proxyArgs(run, whose(), gateway, image))
    proxy.write(`${key}\n`)
    proxy.end()
    for await (const line of linesOf(proxy.out)) {
      const heard = heardFrom(line)
      if (heard !== null) for (const on of listeners.get(run) ?? []) on(heard)
    }
  }

  async function start(run: string, key: string, gateway: string, goOn: () => void) {
    await nobodyElses(run)
    const again = await woken(run)
    goOn()
    const agent =
      again?.agent ??
      (await must('making its container', agentArgs(run, whose(), image))).trim()
    // Before anything of pi's runs. The rules went with the network, when the agent last stopped.
    await must(
      'closing the private network to it',
      rulesArgs(run, whose(), laptop(), image),
    )
    goOn()
    // pi's files matter more than what it tried the app with.
    if (again !== null && again.mongo === undefined)
      log(`pi's place: the database of ${run} had gone, and is made again, empty`)
    const mongo = again?.mongo
    await must(
      'starting the database',
      mongo ? ['start', mongo] : mongoArgs(run, whose()),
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
    if (again === null) await must('marking it as whole', nowWholeArgs(run))
    isUp.set(run, agent)
    return again === null ? 'new' : 'as-it-was'
  }

  const down = (run: string) =>
    after(run, () => remove(run)).finally(() => seats.give(run))

  const STOPPED = Symbol('stopped')
  return {
    async up(run, { key, baseUrl, stopped }) {
      if (!A_RUN.test(run)) throw new Error('not a run’s id')
      if (!A_KEY.test(key)) throw new Error('the model key is not one')
      whose()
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
          const its = await docker.ask(oursArgs(whose(), run), { within: 15_000 })
          await halt(run, read(its.out), true)
          seats.give(run)
          if (error === STOPPED) return 'stopped'
          throw error
        }
      })
    },

    run: (run, command) => program(docker, agentOf(run), command),

    async put(run, files) {
      const going = files.map(({ path, bytes }) => {
        const to = goesTo(path)
        if (to === null) throw new Error('not a place for a file of ours')
        return { ...to, bytes }
      })
      const agent = agentOf(run)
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
            ...['exec', '-i', '--user', user, '-w', '/', agent],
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
      const all = await standing(run)
      const parts = (['agent', 'mongo', 'proxy'] as const).filter(
        (part) =>
          !all.some((one) => one.name === nameOf(run, part) && one.state === 'running'),
      )
      if (parts.length > 0) throw away(`these have stopped: ${parts.join(', ')}`)
    },

    rest: (run) =>
      after(run, async () => halt(run, await standing(run))).finally(() =>
        seats.give(run),
      ),

    down,

    async sweep(keep) {
      const runs = new Set((await standing()).map(({ run }) => run))
      const [gone, left]: [string[], string[]] = [[], []]
      for (const run of [...runs].filter((one) => A_RUN.test(one) && !keep(one)))
        try {
          await down(run)
          gone.push(run)
        } catch {
          left.push(run)
          log(
            `pi's place: ${run} could not be swept away, and is tried again the next time`,
          )
        }
      return { gone, left }
    },
  }
}
