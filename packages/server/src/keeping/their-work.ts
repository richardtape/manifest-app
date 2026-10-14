import type { AgentAct, Place, TheirAgent } from '../api/progress.js'
import type { HistoryEntry } from '../store/keeping.js'

/**
 * F7 TASK 1 (design §5a, §5b, §7): WHAT EACH AGENT OF THEIRS DID, folded from our history, pure.
 * Every event since store version 8 keeps who acted (`EventFrame.actor`), and when a person's agent
 * did, which token; the platform's acting context follows a request into a build's end and a
 * deploy's health, so those name it too. **An agent of theirs is any token there that is not one of
 * ours** (D7.2: every id our server keeps, expired included). Every field is read as `unknown`, as
 * `happenings.ts` reads them: a detail missing what an act needs, or a type from a newer contract, is
 * no act, never a crash. Never an event's own words: a commit's message is the agent's (C3).
 */

type Detail = Record<string, unknown>

const isDetail = (value: unknown): value is Detail =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const detailOf = (entry: HistoryEntry): Detail =>
  isDetail(entry.detail) ? entry.detail : {}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

const PLACES: Record<string, Place> = {
  sandbox: 'draft',
  staging: 'trying-out',
  production: 'students',
}
const placeOf = (value: unknown): Place | undefined =>
  typeof value === 'string' && Object.hasOwn(PLACES, value) ? PLACES[value] : undefined

/** D7.4: the types whose detail names the acting token, beside the actor. */
const NAMES_ITS_TOKEN = new Set([
  'repository.committed',
  'app_secret.set',
  'app_secret.cleared',
  'agent_session.started',
  'pending_action.created',
  'pending_action.confirmed',
  'pending_action.rejected',
  'pending_action.expired',
])

const ANSWERS: Record<string, 'yes' | 'no' | 'stopped'> = {
  'pending_action.confirmed': 'yes',
  'pending_action.rejected': 'no',
  'pending_action.expired': 'stopped',
}

/** A question from before FE-53 says no end: it waits a day from when it was heard, as the band's. */
const QUESTION_MS = 86_400_000

/** Who acted, as the event kept it: a token's id and name, and a person's name. */
interface Acting {
  tokenId: string | undefined
  tokenName: string | undefined
  name: string | undefined
}

/**
 * D7.4: the token of an act is `actor.token.id`, else the detail's `tokenId` where its type carries
 * one. An entry kept with no actor at all (before store version 8, or one of ours) is nobody's.
 */
function actingOf(entry: HistoryEntry): Acting | undefined {
  if (!('actor' in entry)) return undefined
  const actor = isDetail(entry.actor) ? entry.actor : {}
  const token = isDetail(actor.token) ? actor.token : {}
  const tokenId =
    text(token.id) ??
    (NAMES_ITS_TOKEN.has(entry.type) ? text(detailOf(entry).tokenId) : undefined)
  return {
    tokenId,
    tokenName: text(token.id) === undefined ? undefined : text(token.name),
    name: text(actor.name),
  }
}

const NOBODY: Acting = { tokenId: undefined, tokenName: undefined, name: undefined }

interface Agent {
  tokenId: string
  name: string
  maker: string
  acts: AgentAct[]
}

/** A question of theirs, its act, and when it stops waiting. */
interface Asked {
  act: Extract<AgentAct, { kind: 'asked' }>
  tokenId: string
  ends: number
}

/** A deploy's one act: put on once any instance of its run answers. */
type Deploy = {
  kind: 'deployed' | 'deploy-failed'
  at: string
  releaseId: string
  place: Place
}
/**
 * D7.3: the run a place is in: the release it names, who began it (a token's id, a person's name, or
 * nobody), and its one act if the run is theirs. A set fails or answers whole (A1), so an instance
 * of the same release by someone else is their own deploy: a new run (the review's I2).
 */
interface Run {
  releaseId: string
  by: string | undefined
  act: Deploy | null
}

/** Who began a deploy: its token, else the person; nobody where the event names neither. */
const deployerOf = (acting: Acting | undefined): string | undefined =>
  acting?.tokenId ?? (acting?.name === undefined ? undefined : `person ${acting.name}`)

export function theirWorkOf(
  history: HistoryEntry[],
  ours: ReadonlySet<string>,
  now: Date,
): TheirAgent[] {
  const agents = new Map<string, Agent>()
  /** Each build's starter, anyone's, while it has no end. */
  const builds = new Map<string, { tokenId: string | undefined }>()
  const runs = new Map<string, Run>()
  const questions = new Map<string, Asked>()

  const theirs = (tokenId: string | undefined): tokenId is string =>
    tokenId !== undefined && !ours.has(tokenId)

  /** The agent `tokenId`, named afresh by this entry where it names it. */
  const agentOf = (tokenId: string, acting: Acting): Agent => {
    const agent = agents.get(tokenId) ?? { tokenId, name: '', maker: '', acts: [] }
    agents.set(tokenId, agent)
    if (acting.tokenId === tokenId && acting.tokenName !== undefined)
      agent.name = acting.tokenName
    if (acting.name !== undefined) agent.maker = acting.name
    return agent
  }
  const act = (tokenId: string, acting: Acting, done: AgentAct) => {
    agentOf(tokenId, acting).acts.push(done)
  }

  for (const entry of history) {
    const detail = detailOf(entry)
    const acting = actingOf(entry)

    // A deploy's instances (D7.3): every actor's moves the place's run, ours and persons' too, so the
    // same release put back after another is a new act; an entry kept with no actor moves it as well.
    if (entry.type === 'instance.healthy' || entry.type === 'instance.failed') {
      const place = placeOf(detail.environment)
      const releaseId = text(detail.releaseId)
      if (place === undefined || releaseId === undefined) continue
      const healthy = entry.type === 'instance.healthy'
      const run = runs.get(place)
      const by = deployerOf(acting)
      // An instance that names nobody (A1's replacement, a wake) is the run's, whoever began it.
      if (
        run !== undefined &&
        run.releaseId === releaseId &&
        (by === undefined || by === run.by)
      ) {
        if (healthy && run.act !== null) run.act.kind = 'deployed'
        continue
      }
      const tokenId = acting?.tokenId
      if (!theirs(tokenId) || acting === undefined) {
        runs.set(place, { releaseId, by, act: null })
        continue
      }
      const done: Deploy = {
        kind: healthy ? 'deployed' : 'deploy-failed',
        at: entry.at,
        releaseId,
        place,
      }
      runs.set(place, { releaseId, by, act: done })
      act(tokenId, acting, done)
      continue
    }

    // A build's end belongs to whoever started it, where we saw it start.
    if (entry.type === 'build.started') {
      const buildId = text(detail.buildId)
      if (buildId === undefined) continue
      const tokenId = acting?.tokenId
      builds.set(buildId, { tokenId })
      if (theirs(tokenId) && acting !== undefined)
        act(tokenId, acting, { kind: 'building', at: entry.at, buildId })
      continue
    }
    if (entry.type === 'build.succeeded' || entry.type === 'build.failed') {
      const buildId = text(detail.buildId)
      if (buildId === undefined) continue
      const started = builds.get(buildId)
      const tokenId = started === undefined ? acting?.tokenId : started.tokenId
      builds.delete(buildId)
      if (!theirs(tokenId)) continue
      const agent = agentOf(tokenId, acting ?? NOBODY)
      agent.acts = agent.acts.filter(
        (one) => !(one.kind === 'building' && one.buildId === buildId),
      )
      agent.acts.push({
        kind: entry.type === 'build.succeeded' ? 'built' : 'build-failed',
        at: entry.at,
        buildId,
      })
      continue
    }

    // An answer is no act of its own: it completes its question's (D7.4).
    const said = Object.hasOwn(ANSWERS, entry.type) ? ANSWERS[entry.type] : undefined
    if (said !== undefined) {
      const asked = questions.get(text(detail.pendingActionId) ?? '')
      if (asked === undefined || asked.act.answer !== null) continue
      asked.act.answer = { said, by: acting?.name ?? null, at: entry.at }
      continue
    }

    if (acting === undefined || !theirs(acting.tokenId)) continue
    const tokenId = acting.tokenId
    switch (entry.type) {
      case 'repository.committed':
        act(tokenId, acting, { kind: 'changed', at: entry.at })
        break
      case 'app_secret.set':
      case 'app_secret.cleared': {
        const place = placeOf(detail.environmentKind)
        if (place === undefined) break
        const kind = entry.type === 'app_secret.set' ? 'secret-set' : 'secret-cleared'
        act(tokenId, acting, { kind, at: entry.at, place })
        break
      }
      case 'repository.secret_refused':
        act(tokenId, acting, { kind: 'secret-refused', at: entry.at })
        break
      case 'agent_session.started':
        act(tokenId, acting, { kind: 'ai-started', at: entry.at })
        break
      case 'pending_action.created': {
        const pendingActionId = text(detail.pendingActionId)
        const action = text(detail.action)
        if (pendingActionId === undefined || action === undefined) break
        if (questions.has(pendingActionId)) break
        const expiresAt = text(detail.expiresAt) ?? null
        const said = Date.parse(expiresAt ?? '')
        const asked: Asked['act'] = {
          kind: 'asked',
          at: entry.at,
          pendingActionId,
          action,
          object: isDetail(detail.object) ? detail.object : null,
          expiresAt,
          answer: null,
        }
        questions.set(pendingActionId, {
          act: asked,
          tokenId,
          ends: Number.isNaN(said) ? Date.parse(entry.at) + QUESTION_MS : said,
        })
        act(tokenId, acting, asked)
        break
      }
      default:
        break
    }
  }

  const at = now.getTime()
  return [...agents.values()]
    .filter((agent) => agent.acts.length > 0)
    .map((agent): TheirAgent => {
      const acts = agent.acts
        .map((one, index) => ({ one, index }))
        .sort((a, b) => b.one.at.localeCompare(a.one.at) || b.index - a.index)
        .map(({ one }) => one)
      return {
        tokenId: agent.tokenId,
        name: agent.name,
        maker: agent.maker,
        lastAt: acts[0]!.at,
        building: acts.some((one) => one.kind === 'building'),
        asking: [...questions.values()].some(
          (asked) =>
            asked.tokenId === agent.tokenId &&
            asked.act.answer === null &&
            asked.ends > at,
        ),
        acts,
      }
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
}
