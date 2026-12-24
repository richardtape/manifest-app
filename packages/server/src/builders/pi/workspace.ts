import { z } from 'zod/v4'
import type { Change } from '../../platform/source.js'
import { PLAN_FILE } from '../../platform/authoring.js'
import { MIRROR } from './kit/mirror.mjs'
import { JOB, KIT } from './paths.js'
import type { Place } from './place.js'
import { changesIn, hashOf } from './stranger.js'

/**
 * AN APP'S FILES, IN pi's WORKSPACE AND OUT OF IT. What the app holds at the commit pi began from is kept twice:
 * here, and in the place's /job, which pi can read and not change, so that it is there after our server began
 * again. /job/app names the commit, and is written last: a workspace without it was never ready.
 */

type Files = { path: string; bytes: Buffer }[]
/** The app at a commit: each file's path, and its bytes by their hash. */
type App = { commit: string; files: Record<string, string> }

const MERGE = `${JOB}/merge.json`
const TAKEN = `${JOB}/taken.json`
const MOST_MS = 120_000
const A_COMMIT = /^[0-9a-f]{7,64}$/
const A_HASH = /^[0-9a-f]{64}$/
const HASH = z.string().regex(A_HASH)
const PART = z.object({ hash: HASH, bytes: z.string() })
const MERGES = z.object({
  from: z.string(),
  to: z.string(),
  overlaps: z.array(z.string()),
  writes: z.array(z.object({ path: z.string(), hash: HASH, had: HASH.nullable() })),
  leaving: z.array(z.object({ path: z.string(), had: HASH })),
})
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

/**
 * The merge as merge.mjs planned it, for our server to keep: held here, since it ran as pi's user. Null when it
 * is not one: another's commits, a path neither has, a hash that is none, or bytes that are not its own.
 */
function mergeIn(said: unknown[], old: App, next: App) {
  const its = MERGES.safeParse(said.at(-1))
  const parts = z.array(PART).safeParse(said.slice(0, -1))
  if (!its.success || !parts.success) return null
  const record = its.data
  const known = (path: string) =>
    Object.hasOwn(old.files, path) || Object.hasOwn(next.files, path)
  const paths = [
    ...record.overlaps,
    ...[...record.writes, ...record.leaving].map((one) => one.path),
  ]
  if (record.from !== old.commit || record.to !== next.commit || !paths.every(known))
    return null
  const bytes = parts.data.map((one) => ({
    hash: one.hash,
    bytes: Buffer.from(one.bytes, 'base64'),
  }))
  if (!bytes.every((one) => hashOf(one.bytes) === one.hash)) return null
  return {
    record,
    bytes: bytes.map((one) => ({ path: `${JOB}/files/${one.hash}`, bytes: one.bytes })),
  }
}

export function workspace(place: Place, run: string) {
  const { mirror = MIRROR } = place
  /** Undefined until it is asked for. */
  let app: App | null | undefined

  /** A program of our image, ended when it does not come back: whoever reads it then sees it broke off. */
  function started(script: string, ...args: string[]) {
    const pipe = place.run(run, ['node', `${KIT}/${script}`, ...args])
    let isLate = false
    const late = setTimeout(() => {
      isLate = true
      pipe.end()
    }, MOST_MS)
    void pipe.closed.then(() => clearTimeout(late))
    return { pipe, late: () => isLate }
  }
  /**
   * One step, to its answer. Each is written to be asked again, after a stop anywhere in it: so one that failed is,
   * once, when the place says that all is up. Not one that did not come back: that would be as long again. The first
   * is gone by then, with all it started: two at once would write in one workspace.
   */
  async function step<T>(
    what: string,
    once: () => Promise<{ said: T } | 'failed' | 'late'>,
  ): Promise<T> {
    let its = await once()
    if (its === 'failed') {
      // Docker may be what went: then the place says so.
      await place.there(run)
      console.warn('A step in pi’s workspace failed, and is asked once more.')
      its = await once()
    }
    if (typeof its === 'object') return its.said
    await place.there(run)
    throw new Error(what)
  }
  /** One that did not answer, ended: which of the two it was. */
  async function over({ pipe, late }: ReturnType<typeof started>) {
    pipe.end()
    await pipe.closed
    return late() ? 'late' : 'failed'
  }
  /** What one answers, each line of it JSON. */
  const answers = (what: string, script: string, ...args: string[]) =>
    step<unknown[]>(what, async () => {
      const its = started(script, ...args)
      const said: unknown[] = []
      let broken = false
      for await (const line of its.pipe.lines)
        try {
          said.push(JSON.parse(line))
        } catch {
          broken = true
        }
      return (await its.pipe.closed) === 0 && !broken ? { said } : over(its)
    })

  async function now(): Promise<App | null> {
    if (app === undefined)
      app = appIn(
        (await answers('pi’s workspace could not be asked', 'files.mjs', 'base')).at(-1),
      )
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
        .map(([hash, its]) => ({ path: `${JOB}/files/${hash}`, bytes: its })),
      { path: `${JOB}/apps/${commit}.json`, bytes: Buffer.from(JSON.stringify(files)) },
    ])
    return { commit, files }
  }
  /** What was recorded on the way is done, and is not to be found by a step that begins from the same commits. */
  async function isNow(next: App) {
    await place.put(run, [
      { path: `${JOB}/app`, bytes: Buffer.from(next.commit) },
      { path: MERGE, bytes: Buffer.from('null') },
      { path: TAKEN, bytes: Buffer.from('null') },
    ])
    app = next
  }
  const hashed = (files: Files) => {
    const bytes = new Map(files.map((one) => [hashOf(one.bytes), one.bytes]))
    const list = files.map((one) => [one.path, hashOf(one.bytes)] as const)
    return { bytes, list: Object.fromEntries(list) }
  }

  /**
   * Another commit brought in, in two steps: what will be done is kept in /job, which pi cannot change, before any
   * of it is. So when our server dies in the middle, the next asking does the rest, and answers the same. When the
   * app has moved on since, the one that was under way is finished first. `first`: that it is that one.
   */
  async function merge(
    next: App,
    old: App,
    told: (overlaps: string[]) => void,
    first = false,
  ): Promise<{ overlaps: string[] }> {
    const what = 'the new commit could not be brought in'
    const said = await answers(what, 'merge.mjs', 'plan', old.commit, next.commit)
    const last = said.at(-1)
    if (!first && isObject(last) && isObject(last['unfinished'])) {
      const between = appIn(last['unfinished'])
      if (between === null) throw new Error(what)
      const before = await merge(between, old, told, true)
      const after = await merge(next, between, told, true)
      return { overlaps: [...new Set([...before.overlaps, ...after.overlaps])] }
    }
    const made = mergeIn(said, old, next)
    if (made === null) throw new Error(what)
    await place.put(run, [
      ...made.bytes,
      { path: MERGE, bytes: Buffer.from(JSON.stringify(made.record)) },
    ])
    await answers(what, 'merge.mjs', 'apply', old.commit, next.commit)
    // Before the merge is forgotten: until then, asking again has the same answer.
    told(made.record.overlaps)
    await isNow(next)
    return { overlaps: made.record.overlaps }
  }

  /** The app at a commit of ours, on top of the one it is on. */
  async function onTop(changes: Change[], commit: string) {
    const old = await begun()
    const files = { ...old.files }
    const bytes = new Map<string, Buffer>()
    for (const change of changes) {
      if (change.op === 'delete') delete files[change.path]
      else {
        const its = Buffer.from(change.content, change.encoding ?? 'utf8')
        files[change.path] = hashOf(its)
        bytes.set(files[change.path]!, its)
      }
    }
    return { old, next: await keep(commit, files, bytes) }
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
      await answers('pi’s workspace could not be begun', 'history.mjs', 'begin', base)
      await isNow(next)
    },

    /**
     * What pi changed, as `desk.save` takes it. Throws `Unsendable` for what no commit can hold, in words
     * for pi: a link, a file far too large, a name that cannot be. All else is the desk's to refuse.
     */
    async changes(): Promise<Change[]> {
      const { commit, files } = await begun()
      return step('pi’s workspace could not be read', async () => {
        const its = started('files.mjs', 'list', commit)
        try {
          const said = await changesIn(its.pipe.lines, files, mirror)
          return (await its.pipe.closed) === 0 ? { said } : over(its)
        } catch (error) {
          const how = await over(its)
          // `Unsendable` is an answer. The rest is a list that is not whole.
          if (error instanceof Error && error.name === 'Error') return how
          throw error
        }
      })
    },

    /**
     * Somebody else's commit, all its files, with pi's unsaved work kept. `overlaps`: where both changed the
     * same thing. In a text both are there, between git's markers; else, as for a picture, pi's is there,
     * and `git show HEAD:<path>` has theirs; one that a side deleted is there as the other left it. pi must
     * settle each. When it throws, the base is the old one: ask again, with the same commit, and it goes on from
     * where it was and answers the same overlaps. `told` has them while that is still so: what it keeps of them is
     * kept before the workspace says that it is on the new commit.
     */
    async bringIn(
      files: Files,
      base: string,
      told: (overlaps: string[]) => void = () => {},
    ): Promise<{ overlaps: string[] }> {
      const old = await begun()
      const { bytes, list } = hashed(files)
      return merge(await keep(base, list, bytes), old, told)
    },

    /**
     * A `save` of these changes landed: it is the new base, with no need to read the whole app again. The
     * workspace is left as it is, since it holds that work, or something newer.
     */
    async landed(changes: Change[], base: string): Promise<void> {
      const { old, next } = await onTop(changes, base)
      const what = 'pi’s workspace could not take our own commit'
      await answers(what, 'history.mjs', 'base', old.commit, base)
      await isNow(next)
    },

    /**
     * Our own commit put their words in docs/plan.md (`Working.agreed`): it is the new base, and that file is ours
     * whole, since no builder may write it. `setAside`: pi had changed it, and that change is gone.
     */
    async agreed(plan: string, base: string): Promise<{ setAside: boolean }> {
      const change: Change = { op: 'write', path: PLAN_FILE, content: plan }
      const { old, next } = await onTop([change], base)
      const what = 'pi’s workspace could not take the agreed plan'
      const said = (
        await answers(what, 'merge.mjs', 'aside', old.commit, base, PLAN_FILE)
      ).at(-1)
      if (!isObject(said) || typeof said['setAside'] !== 'boolean') throw new Error(what)
      const { setAside } = said
      // Kept before it is taken, when nobody could tell any more: so asking again has the same answer.
      const taken = { from: old.commit, to: base, setAside }
      await place.put(run, [{ path: TAKEN, bytes: Buffer.from(JSON.stringify(taken)) }])
      await answers(what, 'merge.mjs', 'take', old.commit, base, PLAN_FILE)
      await isNow(next)
      return { setAside }
    },
  }
}
