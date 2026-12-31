import { planMarkdown, type Plan } from '../../agents/plan.js'
import { intakeOf, planOf } from '../../api/intake-state.js'
import { PLAN_FILE, STORIES_FILE } from '../../platform/authoring.js'
import { packagesOf, SIGNIN_PACKAGE } from '../../platform/optional.js'
import { parsed } from '../checks/files.js'
import { STAFF_FILE } from '../checks/staff.js'
import type { modelSessions } from '../session.js'
import type { Rounding } from './context.js'
import { needs, type Ending } from './endings.js'
import { detail, isQuiet, type Live } from './live.js'
import type { pieces } from './piece.js'
import type { roomWaits } from './room-waits.js'
import type { signals } from './signals.js'

/** How each leg of a round starts. */
export function starting(
  r: Rounding,
  parts: {
    signals: ReturnType<typeof signals>
    sessions: ReturnType<typeof modelSessions>
    piece: ReturnType<typeof pieces>
    rooms: Pick<ReturnType<typeof roomWaits>, 'over'>
  },
) {
  const { deps, source, save, record, call, builderOf } = r
  const { store, releases } = deps
  const { openWatch, servingNow } = parts.signals
  const { start, atWork, refreshCost } = parts.sessions
  const { pieceFor, agreedAnswers } = parts.piece

  /** At a try for a room: nobody has changed the app since all of it was read. */
  const isRead = (live: Live) => isQuiet(live) && live.readAt === live.base

  /** The files at main, `package.json` as it is there, and the next commit's base. */
  async function readTree(live: Live) {
    const tree = await source.tree(live.token, live.projectId)
    record(live, 'getTree', tree.commitSha, null)
    // Someone else's commit since: nothing the builder read is as it is now (F4 Decision 9), so
    // nothing it read or wrote is shown as it was (W8). It is told before it goes on.
    if (live.base !== '' && tree.commitSha !== live.base) live.moved = true
    live.base = tree.commitSha
    if (isRead(live)) return
    // m204: the head as the round first knew it; only its own commits move it after.
    const d = detail(live)
    d.head ??= tree.commitSha
    live.paths = tree.paths.map((entry) => entry.path)
    const packageJson = await source.file(
      live.token,
      live.projectId,
      'package.json',
      live.base,
    )
    live.packageJson = 'content' in packageJson ? parsed(packageJson.content) : null
    const staff =
      live.paths.includes(STAFF_FILE) &&
      packagesOf(live.packageJson).includes(SIGNIN_PACKAGE)
        ? await source.file(live.token, live.projectId, STAFF_FILE, live.base)
        : null
    live.staffFile = staff !== null && 'content' in staff ? staff.content : null
  }

  /** A session, the tree, the pack, the sandbox and the stream: what every leg starts from. */
  async function prepare(live: Live): Promise<Ending | null> {
    const d = detail(live)
    const project = intakeOf(store, live.conversation.id).project
    if (project === null)
      return needs({ kind: 'refused', code: 'PROJECT_MISSING' }, 'PROJECT_MISSING')
    live.slug = project.slug
    const early = await start(live)
    if (early !== null) return early
    // The work is now that of one that waits for no room (hand-over.ts): what the page said of one goes, as when there is a
    // room. Perhaps handed over at an earlier try, whose own session could not be had.
    if (isQuiet(live) && builderOf(live).inRooms !== true) {
      parts.rooms.over(live, 'other')
      atWork(live)
    }
    // F6b (the review's I1): whether this run began after the app first reached its students, read
    // once a run. Unread, nothing is said of the kind of change.
    if (d.launched === undefined) {
      const launched = await call(live, 'getProject', null, () =>
        deps.projects.launched(live.token, live.projectId),
      ).then(
        (yes) => yes,
        () => undefined,
      )
      if (launched !== undefined) d.launched = launched
    }
    await readTree(live)
    if (isRead(live)) return null
    if (live.pack === null) {
      const known = await deps.projects.knowledgePack(live.token, project.blueprint)
      live.pack = known.text
      live.pieces = [...known.installed, ...known.optional]
    }
    // F4 Decision 8: the agreement as the tree holds it, for every round; the store's plan
    // only when the file cannot be read.
    const latest = planOf(store, live.conversation.id)
    const committed = await source.file(live.token, live.projectId, PLAN_FILE, live.base)
    live.plan =
      'content' in committed
        ? committed.content
        : latest === null
          ? ''
          : planMarkdown(project.name, latest.plan as Plan, agreedAnswers(live))
    // Asked for only when the tree has it: an app from before there was a list costs no read more.
    const list = live.paths.includes(STORIES_FILE)
      ? await source.file(live.token, live.projectId, STORIES_FILE, live.base)
      : null
    live.stories = list !== null && 'content' in list ? list.content : null
    await pieceFor(live, latest?.plan as Plan | undefined)
    if (live.sandbox === null)
      live.sandbox = await releases.sandbox(live.token, live.projectId)
    d.draft ??= {
      address: live.sandbox.url,
      serving: await servingNow(live),
      lastAttempt: null,
    }
    live.readAt = live.base
    // The rest is for the work, and is done once there is a room (round/room-waits.ts).
    if (isQuiet(live)) return null
    openWatch(live)
    void refreshCost(live, true)
    save(live)
    return null
  }

  return { prepare, readTree }
}
