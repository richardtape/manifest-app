import type { Change } from '../../platform/source.js'
import type { Place } from './place.js'
import type { Pipe } from './rpc.js'
import { changesIn, hashOf } from './stranger.js'

/**
 * AN APP'S FILES, IN pi's WORKSPACE AND OUT OF IT. What the app holds at the commit pi began from is kept twice:
 * here, and in the place's /job, which pi can read and not change, so that it is there after our server began
 * again. /job/app names the commit, and is written last: a workspace without it was never ready.
 */

type Files = { path: string; bytes: Buffer }[]
/** The app at a commit: each file's path, and its bytes by their hash. */
type App = { commit: string; files: Record<string, string> }

const KIT = '/opt/manifest-pi'
const MOST_MS = 120_000
const A_COMMIT = /^[0-9a-f]{7,64}$/
const A_HASH = /^[0-9a-f]{64}$/
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function appIn(said: unknown): App | null {
  if (!isObject(said))
    throw new Error('pi’s workspace does not say which commit it is on')
  const { commit, files } = said
  if (commit === null) return null
  if (
    typeof commit !== 'string' ||
    !A_COMMIT.test(commit) ||
    !isObject(files) ||
    !Object.values(files).every((hash) => typeof hash === 'string' && A_HASH.test(hash))
  )
    throw new Error('pi’s workspace does not say which commit it is on')
  return { commit, files: files as Record<string, string> }
}

export function workspace(place: Place, run: string) {
  /** Undefined until it is asked for. */
  let app: App | null | undefined

  /** A program of our image, ended when it does not come back: whoever reads it then sees it broke off. */
  function started(script: string, ...args: string[]): Pipe {
    const pipe = place.run(run, ['node', `${KIT}/${script}`, ...args])
    const late = setTimeout(() => pipe.end(), MOST_MS)
    void pipe.closed.then(() => clearTimeout(late))
    return pipe
  }
  /** What one answers, in one line of JSON. */
  async function answer(
    what: string,
    script: string,
    ...args: string[]
  ): Promise<unknown> {
    const pipe = started(script, ...args)
    let last: unknown
    let broken = false
    for await (const line of pipe.lines)
      try {
        last = JSON.parse(line)
      } catch {
        broken = true
      }
    if ((await pipe.closed) !== 0 || broken) await failed(what)
    return last
  }
  /** Docker may be what went: then the place says so. */
  async function failed(what: string): Promise<never> {
    await place.there(run)
    throw new Error(what)
  }

  async function now(): Promise<App | null> {
    app ??= appIn(await answer('pi’s workspace could not be asked', 'files.mjs', 'base'))
    return app
  }
  async function begun(): Promise<App> {
    const its = await now()
    if (its === null) throw new Error('pi’s workspace has no app yet: begin first')
    return its
  }

  /** Keeps the app at a commit in /job, sending only bytes that are not there. */
  async function keep(
    commit: string,
    files: Record<string, string>,
    bytes: Map<string, Buffer>,
  ) {
    if (!A_COMMIT.test(commit)) throw new Error('not a commit')
    const there = new Set(Object.values(app?.files ?? {}))
    await place.put(run, [
      ...[...bytes]
        .filter(([hash]) => !there.has(hash))
        .map(([hash, its]) => ({ path: `/job/files/${hash}`, bytes: its })),
      { path: `/job/apps/${commit}.json`, bytes: Buffer.from(JSON.stringify(files)) },
    ])
    return { commit, files }
  }
  async function isNow(next: App) {
    await place.put(run, [{ path: '/job/app', bytes: Buffer.from(next.commit) }])
    app = next
  }
  const hashed = (files: Files) => {
    const bytes = new Map(files.map((one) => [hashOf(one.bytes), one.bytes]))
    const list = files.map((one) => [one.path, hashOf(one.bytes)] as const)
    return { bytes, list: Object.fromEntries(list) }
  }

  async function merge(
    commit: string,
    files: Record<string, string>,
    bytes: Map<string, Buffer>,
  ) {
    const old = await begun()
    const next = await keep(commit, files, bytes)
    const what = 'the new commit could not be brought in'
    const said = await answer(what, 'history.mjs', 'merge', old.commit, commit)
    const overlaps = isObject(said) ? said['overlaps'] : null
    const known = (path: unknown): path is string =>
      typeof path === 'string' &&
      (Object.hasOwn(files, path) || Object.hasOwn(old.files, path))
    if (!Array.isArray(overlaps) || !overlaps.every(known)) throw new Error(what)
    await isNow(next)
    return { overlaps }
  }

  return {
    /**
     * The commit it is on, to compare with `desk.base()` at each `go`; null when it has no app, as after an
     * `up` that answered `new`, or a `begin` that did not finish: `begin`.
     */
    async base(): Promise<string | null> {
      return (await now())?.commit ?? null
    },

    /** The app at `base`, and nothing else in the workspace. git has it as its first commit, for pi to read. */
    async begin(files: Files, base: string): Promise<void> {
      const { bytes, list } = hashed(files)
      const next = await keep(base, list, bytes)
      await answer('pi’s workspace could not be begun', 'history.mjs', 'begin', base)
      await isNow(next)
    },

    /**
     * What pi changed, as `desk.save` takes it. Throws `Unsendable` for what no commit can hold, in words
     * for pi: a link, a file far too large, a name that cannot be. All else is the desk's to refuse.
     */
    async changes(): Promise<Change[]> {
      const { commit, files } = await begun()
      const pipe = started('files.mjs', 'list', commit)
      let made: Change[]
      try {
        made = await changesIn(pipe.lines, files)
      } catch (error) {
        pipe.end()
        await pipe.closed
        // Not `Unsendable`: then it may be that Docker went.
        if (error instanceof Error && error.name === 'Error') await place.there(run)
        throw error
      }
      if ((await pipe.closed) !== 0) await failed('pi’s workspace could not be read')
      return made
    },

    /**
     * Somebody else's commit, all its files, with pi's unsaved work kept. `overlaps`: where both changed the
     * same thing. In a text both are there, between git's markers; else, as for a picture, pi's is there,
     * and `git show HEAD:<path>` has theirs; one that a side deleted is there as the other left it. pi must
     * settle each. When it throws, no file was changed and the base is the old one; asked again, it finishes.
     */
    async bringIn(files: Files, base: string): Promise<{ overlaps: string[] }> {
      const { bytes, list } = hashed(files)
      return merge(base, list, bytes)
    },

    /**
     * A commit of our own on top of `base()`: a `save` of these changes, or the plan with their words
     * (`Working.agreed`). It is the new base, with no need to read the whole app again.
     */
    async landed(changes: Change[], base: string): Promise<void> {
      const files = { ...(await begun()).files }
      const bytes = new Map<string, Buffer>()
      for (const change of changes) {
        if (change.op === 'delete') delete files[change.path]
        else {
          const its = Buffer.from(change.content, change.encoding ?? 'utf8')
          files[change.path] = hashOf(its)
          bytes.set(files[change.path]!, its)
        }
      }
      await merge(base, files, bytes)
    },
  }
}
