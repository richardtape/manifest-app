import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { cleanups } from '../../build/testing/fixtures.js'
import { ModelError } from '../../model/client.js'
import type { ModelHeard } from '../builder.js'
import { listing } from './kit/files.mjs'
import { apply, aside, plan, take, unfinished } from './kit/merge.mjs'
import type { Place } from './place.js'
import { pretendPi, type PretendPi } from './pretend-pi.testing.js'
import type { Pipe } from './rpc.js'

export type Step = Record<string, unknown>

/** An answer of the building model's, as the proxy says it. */
export const answer = (over: Partial<ModelHeard> = {}): ModelHeard => ({
  model: 'default-chat-large',
  costUsd: null,
  fallback: false,
  firstWordMs: 900,
  longestQuietMs: 20,
  status: 200,
  ...over,
})
/** Nobody said a word: a refusal, by its status and its kind. */
export const refusal = (status: number, refused?: string) =>
  answer({
    status,
    firstWordMs: null,
    longestQuietMs: null,
    ...(refused === undefined ? {} : { refused }),
  })

/**
 * A PLACE WITH NO DOCKER: each run has a folder of its own, where the image's own merge and listing, and the pretend
 * pi, work as in a container. `turns`: what each prompt brings, in order, over every run and leg (pretend-pi.mjs).
 */
export function pretendPlace(turns: Step[][] = []) {
  const root = mkdtempSync(join(tmpdir(), 'pretend-place-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  const next = join(root, 'turns')
  mkdirSync(next)
  let count = 0
  const add = (...more: Step[][]) => {
    for (const steps of more)
      writeFileSync(
        join(next, `${String((count += 1)).padStart(4, '0')}.json`),
        JSON.stringify(steps),
      )
  }
  add(...turns)
  execFileSync('git', ['init', '-q', '--template=', join(root, 'none')])

  const did: string[] = []
  const ups: { run: string; key: string; baseUrl: string }[] = []
  /** Everything a program or a file was given, as text: for what must be in none of it. */
  const given: string[] = []
  const pis: { run: string; pi: PretendPi; gone: boolean; session: string | null }[] = []
  const isUp = new Set<string>()
  const listeners = new Map<string, Set<(answer: ModelHeard) => void>>()
  /** What `up` throws, or waits for, before anything else; and how a look at a conversation ends. */
  const over: { up?: () => Promise<void> | void; looks?: () => number } = {}
  /** Each word of a save in doubt. */
  const doubts: boolean[] = []

  const at = (run: string) => {
    const folder = join(root, run)
    return {
      folder,
      app: join(folder, 'app'),
      job: join(folder, 'job'),
      sessions: join(folder, 'sessions'),
      git: 'git',
      scratch: join(folder, 'scratch'),
    }
  }
  const real = (run: string, path: string) => {
    const its = at(run)
    for (const [there, here] of [
      ['/job/', its.job],
      ['/workspace/', its.app],
      ['/sessions/', its.sessions],
      ['/home/agent/.pi/agent/', join(its.folder, 'pi')],
    ] as const)
      if (path.startsWith(there)) return join(here, path.slice(there.length))
    return join(its.app, path)
  }
  /** pi and what it started are gone. */
  const endPis = (run: string) =>
    Promise.all(
      pis.filter((one) => one.run === run && !one.gone).map((one) => one.pi.kill()),
    )

  function piOf(run: string, command: string[]): Pipe {
    const session = command.includes('--session')
      ? command[command.indexOf('--session') + 1]!
      : null
    const { app, sessions } = at(run)
    const pi = pretendPi(
      [],
      {
        app,
        sessions,
        turns: next,
        session,
      },
      (line) => listeners.get(run)?.forEach((on) => on(line as ModelHeard)),
    )
    const one = { run, pi, gone: false, session }
    pis.push(one)
    void pi.pipe.closed.then(() => (one.gone = true))
    return {
      ...pi.pipe,
      // As `docker exec` says it of a program that was killed; null is for one never seen to be gone.
      closed: pi.pipe.closed.then((code) => code ?? 137),
      end() {
        pi.pipe.end()
        setTimeout(() => void pi.kill(), 100)
      },
    }
  }

  /** What a script of the image answers, each a line. */
  function* scriptOf(
    run: string,
    [, script, command, one, other, path]: string[],
  ): Generator<object, void> {
    const where = at(run)
    const listOf = (commit: string) =>
      JSON.parse(
        readFileSync(join(where.job, 'apps', `${commit}.json`), 'utf8'),
      ) as Record<string, string>
    switch (`${basename(script!)} ${command}`) {
      case 'files.mjs base': {
        const file = join(where.job, 'app')
        const commit = existsSync(file) ? readFileSync(file, 'utf8') : null
        return void (yield {
          commit,
          ...(commit === null ? {} : { files: listOf(commit) }),
        })
      }
      case 'files.mjs list': {
        const none = join(root, 'none/.git')
        let n = 0
        for (const line of listing(where.app, listOf(one!), { git: 'git', none })) {
          n += 1
          yield line
        }
        return void (yield { end: n })
      }
      // The files as history.mjs has them, and no history: git is slow to start, and no round here reads it.
      case 'history.mjs begin':
        rmSync(where.app, { recursive: true })
        mkdirSync(where.app)
        for (const [path, hash] of Object.entries(listOf(one!))) {
          mkdirSync(dirname(join(where.app, path)), { recursive: true })
          copyFileSync(join(where.job, 'files', hash), join(where.app, path))
        }
        return
      case 'history.mjs base':
        return
      case 'merge.mjs plan': {
        const first = unfinished(one!, other!, where)
        if (first !== null) return void (yield { unfinished: first })
        const { record, bytes } = plan(one!, other!, where)
        for (const its of bytes)
          yield { hash: its.hash, bytes: its.bytes.toString('base64') }
        return void (yield record)
      }
      case 'merge.mjs apply':
        return void apply(one!, other!, where)
      case 'merge.mjs aside':
        return void (yield { setAside: aside(one!, other!, path!, where) })
      case 'merge.mjs take':
        return void (yield take(one!, other!, path!, where))
    }
    throw new Error('no script of the image')
  }
  const answers = (work: () => Iterable<object>) =>
    answersIn(function* () {
      for (const line of work()) yield JSON.stringify(line)
    })
  function answersIn(work: () => Iterable<string>): Pipe {
    const lines: string[] = []
    let code = 0
    try {
      for (const line of work()) lines.push(line)
    } catch {
      code = 1
    }
    return {
      write: () => undefined,
      lines: (async function* () {
        yield* lines
      })(),
      closed: Promise.resolve(code),
      end: () => undefined,
    }
  }

  const place: Place = {
    async up(run, { key, baseUrl, stopped }) {
      did.push(`up ${run}`)
      await over.up?.()
      if (stopped()) return 'stopped'
      await endPis(run)
      ups.push({ run, key, baseUrl })
      const its = at(run)
      const was = existsSync(its.folder)
      for (const folder of [its.app, join(its.job, 'files'), join(its.job, 'apps')])
        mkdirSync(folder, { recursive: true })
      for (const folder of [its.sessions, its.scratch])
        mkdirSync(folder, { recursive: true })
      isUp.add(run)
      return was ? 'as-it-was' : 'new'
    },
    run(run, command) {
      if (!isUp.has(run)) throw new Error('this run is not up')
      given.push(JSON.stringify(command))
      did.push(
        `run ${command[0] === 'pi' ? 'pi' : command.map((one) => basename(one)).join(' ')}`,
      )
      if (command[0] === 'pi') return piOf(run, command)
      // What level.ts asks: a real shell answers, of the run's own folder.
      if (command[0] === 'sh' && command[2]!.includes('head -c')) {
        const path = real(run, command.at(-1)!)
        return answersIn(() =>
          execFileSync('sh', [...command.slice(1, -1), path], { encoding: 'utf8' })
            .replace(/\n$/, '')
            .split('\n'),
        )
      }
      if (command[0] === 'sh') {
        // What conversation.ts asks, and what the shell answers.
        const [words, path] = command.slice(-2)
        const file = real(run, path!)
        const has = existsSync(file) && readFileSync(file, 'utf8').includes(words!)
        return {
          ...answers(() => []),
          lines: (async function* () {
            yield has ? 'yes' : 'no'
          })(),
          closed: Promise.resolve(over.looks?.() ?? 0),
        }
      }
      return answers(() => scriptOf(run, command))
    },
    async put(run, files) {
      if (!isUp.has(run)) throw new Error('this run is not up')
      for (const { path, bytes } of files) {
        given.push(path, bytes.toString('utf8'))
        const to = real(run, path)
        mkdirSync(dirname(to), { recursive: true })
        writeFileSync(to, bytes)
      }
    },
    heard(run, on) {
      const its = listeners.get(run) ?? new Set()
      listeners.set(run, its.add(on))
      return () => void its.delete(on)
    },
    doubt: async (_run, inDoubt) => void doubts.push(inDoubt),
    async there(run) {
      did.push('there')
      if (!isUp.has(run)) throw new ModelError('MODEL_UNREACHABLE')
    },
    async rest(run) {
      did.push(`rest ${run}`)
      isUp.delete(run)
      await endPis(run)
    },
    async down(run) {
      did.push(`down ${run}`)
      isUp.delete(run)
      await endPis(run)
      rmSync(at(run).folder, { recursive: true, force: true })
    },
    async sweep(keep) {
      did.push('sweep')
      const gone = readdirSync(root).filter(
        (run) => run !== 'turns' && run !== 'none' && !keep(run),
      )
      for (const run of gone) await place.down(run)
      return { gone, left: [] }
    },
  }

  /** Every record pi was sent, over all of its processes. */
  const heard = () => pis.flatMap(({ pi }) => pi.heard)
  return {
    place,
    add,
    /** The last so many of the turns that wait are the next, before the others. */
    first(many: number) {
      const names = readdirSync(next).sort()
      for (const [n, name] of names.slice(-many).entries())
        renameSync(join(next, name), join(next, `0000-${n}.json`))
    },
    did,
    ups,
    given,
    over,
    doubts,
    heard,
    /** What pi was told, a prompt each. */
    prompts: () =>
      heard()
        .filter(({ type }) => type === 'prompt')
        .map(({ message }) => String(message)),
    /** The proxy's line, for the run it is of. */
    says: (run: string, line: ModelHeard) =>
      listeners.get(run)?.forEach((on) => on(line)),
    /** How many of pi's processes run. */
    alive: () => pis.filter(({ gone }) => !gone).length,
    started: () => pis.length,
    read: (run: string, path: string) => readFileSync(real(run, path), 'utf8'),
    write(run: string, path: string, text: string) {
      mkdirSync(dirname(real(run, path)), { recursive: true })
      writeFileSync(real(run, path), text)
    },
    remove: (run: string, path: string) =>
      rmSync(real(run, path), { recursive: true, force: true }),
    folder: (run: string) => at(run).app,
    /** Where all of a run is. */
    all: (run: string) => at(run).folder,
    /** The conversation each of pi's processes went on with; null for a new one. */
    resumed: () => pis.map(({ session }) => session),
    conversations: (run: string) => readdirSync(at(run).sessions),
  }
}
export type Pretended = ReturnType<typeof pretendPlace>
