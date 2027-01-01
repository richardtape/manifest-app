import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Line } from '../build/line.js'
import type { Config } from '../config.js'
import { changeWaitsOf, type ChangeWaits } from '../keeping/happenings.js'
import type { Keeper } from '../keeping/keeper.js'
import type { FixEnvironment } from '../platform/instances.js'
import type { ConversationTokens, Made, Projects } from '../platform/project.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Conversation, Run, Store } from '../store/db.js'
import type { Hub } from './events.js'
import { guard } from './guard.js'
import {
  awaitsMockup,
  lineOf,
  waitsOnOf,
  waitsOnOthersOf,
  waitsOnPerson,
  type Doing,
} from './line-state.js'
import { keepConversationToken, tokenIdOf } from './minted.js'
import { secretNames } from './token-names.js'
import type {
  Asked,
  DryRunEvidence,
  LoadRehearsalEvidence,
  Outage,
} from './piece-state.js'
import { LIMITS, type AppConversation, type Chip } from './progress.js'

/**
 * AN APP'S CONVERSATIONS ON OUR SERVER (F4 Task 6). Every route is guarded by the person, and a
 * change by `Origin` too (F2 Decision 3).
 * - **Ask for a change** posts their words with a token the browser has just minted for it, in
 *   one request. The token is checked as F2 checks it (`getProject` must answer that project)
 *   before anything is stored, and is kept in memory only (Decision 1). The line then says
 *   whether it starts now or waits (Decision 5).
 * - **A fix** is ours: its words are ours, and it carries the incident it answers (Decision 6).
 */
/**
 * Our refusal. One that relays the platform's carries the platform's request id beside our code
 * (FE-30, m124), so the page's report of it finds the platform's line.
 */
const refuse = (
  reply: FastifyReply,
  status: number,
  code: string,
  platformRequestId: string | null = null,
) =>
  reply.code(status).send({
    error: { code, ...(platformRequestId === null ? {} : { platformRequestId }) },
  })

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOKEN = /^\S{1,512}$/
/** A moment in UTC, as the platform and `toISOString` write one (the plan's `before`). */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/
/** The change planner's own title is at most this long (Task 7); theirs is cut to fit. */
const TITLE = 60
/** A fix conversation's title and words (Words proposed for Rich). */
export const FIX_WORDS = "It didn't start on the trying-out address"
/** A fix for a start on the live address (F5 Decision 13; Words proposed for Rich). */
export const LIVE_FIX_WORDS = "It didn't start on the live address"
/** A fix for a dry run that signed nobody in (F5 Task 7; Words proposed for Rich, S1: M4). */
export const DRY_RUN_FIX_WORDS = "The dry run didn't sign anyone in"
/** F6 Decision 9: a fix for the live address that stopped answering (Words proposed for Rich). */
export const OUTAGE_FIX_WORDS = "Your students couldn't reach it"
/**
 * M280: a fix for a test with everyone at once that didn't keep up: its line in *what happened*, as the dry run's fix is
 * its own (Rich approved the line, manifest `c3c25955`; `manifest-coord5`'s ruling 2 put it here).
 */
export const LOAD_FIX_WORDS = 'The test with everyone at once didn’t keep up'
/** The platform's reason for a load rehearsal, as the page hands it over: one line, given to the agent alone. */
const REASON = 500
/**
 * A detail a sign-in carries, as the platform names one (`mail`, `ubcEduCwlPuid`, an `urn:oid:`):
 * never a sentence, since the page's evidence reaches the lead's view.
 */
const DETAIL = /^[A-Za-z0-9._:-]{1,128}$/
/** More than any registration asks for. */
const DETAILS = 32

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isDetails = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= DETAILS &&
  value.every((d) => typeof d === 'string' && DETAIL.test(d))

/**
 * A dry run's evidence, exactly its four fields (F5 Task 7): the page's, so held to its shape, and
 * never the platform's `reason`.
 */
function dryRunOf(value: unknown): DryRunEvidence | undefined {
  if (!isObject(value) || Object.keys(value).length !== 4) return undefined
  const { rehearsalId, signInStatus, attributesReleased, attributesAsked } = value
  if (typeof rehearsalId !== 'string' || !ID.test(rehearsalId)) return undefined
  if (signInStatus !== null && !Number.isInteger(signInStatus)) return undefined
  if (!isDetails(attributesReleased) || !isDetails(attributesAsked)) return undefined
  return {
    rehearsalId,
    signInStatus: signInStatus as number | null,
    attributesReleased,
    attributesAsked,
  }
}

/**
 * M280: a load rehearsal's run and the platform's reason, exactly: the page's, so held to its shape; the reason is one
 * line (no control character, no line or paragraph separator) of at most 500 characters, kept trimmed, for the agent
 * alone (never a sentence of the person's).
 */
function loadRehearsalOf(value: unknown): LoadRehearsalEvidence | undefined {
  if (!isObject(value) || Object.keys(value).length !== 2) return undefined
  const { loadRehearsalId, reason } = value
  if (typeof loadRehearsalId !== 'string' || !ID.test(loadRehearsalId)) return undefined
  if (typeof reason !== 'string') return undefined
  const said = reason.trim()
  if (said === '' || said.length > REASON || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(said))
    return undefined
  return { loadRehearsalId, reason: said }
}

/**
 * An outage's two moments (F6 Decision 9), exactly: when the live address stopped answering, and
 * when it answered again, as our own watch wrote them; never a sentence, and never backwards.
 */
function outageOf(value: unknown): Outage | undefined {
  if (!isObject(value) || Object.keys(value).length !== 2) return undefined
  const { from, to } = value
  if (typeof from !== 'string' || !MOMENT.test(from)) return undefined
  if (typeof to !== 'string' || !MOMENT.test(to)) return undefined
  return Date.parse(from) < Date.parse(to) ? { from, to } : undefined
}

/** The words a change asks in, and what it answers: an administrator's refusal, or an attribute. */
type Words = {
  words: string
  token: string
  refusal: { approvalId: string } | null
  attribute: { name: string } | null
}

/**
 * `{ words, token }`, `{ words, token, refusal: { approvalId } }` (*[Talk it through]*: F5 Task 8),
 * `{ words, token, attribute: { name } }` (*[Take it out]*: F5b Task 7, the name held to `DETAIL`),
 * `{ fix: { incidentId, environment? }, token }` (`staging` when absent, as F4's; `production`
 * for the live address: F5 Decision 13), `{ fix: { dryRun }, token }` (F5 Task 7),
 * `{ fix: { outage: { from, to } }, token }` (F6 Decision 9) or `{ fix: { loadRehearsal: { loadRehearsalId, reason } },
 * token }` (m280), and nothing else; each may carry its token's `tokenId` beside it (F6b D5).
 */
function changeOf(
  body: unknown,
):
  | ((
      | Words
      | { incidentId: string; environment: FixEnvironment; token: string }
      | { dryRun: DryRunEvidence; token: string }
      | { outage: Outage; token: string }
      | { loadRehearsal: LoadRehearsalEvidence; token: string }
    ) & { tokenId: string | null })
  | undefined {
  if (!isObject(body)) return undefined
  // F6b D5: the token's id, beside any of them; never the secret's place.
  const { tokenId: handedId, ...rest } = body
  const tokenId = tokenIdOf(handedId)
  if (tokenId === undefined) return undefined
  const asked = askedOf(rest)
  if (asked === undefined) return undefined
  // m83: an id handed over is the one its secret names, or a page bug marks another token ours.
  if (tokenId !== null && !secretNames(asked.token, tokenId)) return undefined
  return { ...asked, tokenId }
}

function askedOf(
  body: Record<string, unknown>,
):
  | Words
  | { incidentId: string; environment: FixEnvironment; token: string }
  | { dryRun: DryRunEvidence; token: string }
  | { outage: Outage; token: string }
  | { loadRehearsal: LoadRehearsalEvidence; token: string }
  | undefined {
  const keys = Object.keys(body).length
  const { token } = body
  if (typeof token !== 'string' || !TOKEN.test(token)) return undefined
  if ('words' in body) {
    // One of what it answers at most: a refusal, or an attribute.
    const answers = ['refusal', 'attribute'].filter((key) => key in body).length
    if (answers > 1 || keys !== 2 + answers) return undefined
    const { words } = body
    if (typeof words !== 'string' || words.length > LIMITS.description) return undefined
    let refusal: { approvalId: string } | null = null
    if ('refusal' in body) {
      const asked = body['refusal']
      if (!isObject(asked) || Object.keys(asked).length !== 1) return undefined
      const { approvalId } = asked
      if (typeof approvalId !== 'string' || !ID.test(approvalId)) return undefined
      refusal = { approvalId }
    }
    let attribute: { name: string } | null = null
    if ('attribute' in body) {
      const asked = body['attribute']
      if (!isObject(asked) || Object.keys(asked).length !== 1) return undefined
      const { name } = asked
      if (typeof name !== 'string' || !DETAIL.test(name)) return undefined
      attribute = { name }
    }
    return words.trim() === ''
      ? undefined
      : { words: words.trim(), token, refusal, attribute }
  }
  if (keys !== 2) return undefined
  const { fix } = body
  if (!isObject(fix)) return undefined
  if ('dryRun' in fix) {
    if (Object.keys(fix).length !== 1) return undefined
    const dryRun = dryRunOf(fix['dryRun'])
    return dryRun === undefined ? undefined : { dryRun, token }
  }
  if ('outage' in fix) {
    if (Object.keys(fix).length !== 1) return undefined
    const outage = outageOf(fix['outage'])
    return outage === undefined ? undefined : { outage, token }
  }
  if ('loadRehearsal' in fix) {
    if (Object.keys(fix).length !== 1) return undefined
    const loadRehearsal = loadRehearsalOf(fix['loadRehearsal'])
    return loadRehearsal === undefined ? undefined : { loadRehearsal, token }
  }
  const { incidentId, environment = 'staging' } = fix
  if (Object.keys(fix).length !== ('environment' in fix ? 2 : 1)) return undefined
  if (typeof incidentId !== 'string' || !ID.test(incidentId)) return undefined
  if (environment !== 'staging' && environment !== 'production') return undefined
  return { incidentId, environment, token }
}

/** Their words, as a title: the first line, cut at a word, until the plan names it (Decision 6). */
export function titleOf(words: string): string {
  const line = (words.split('\n')[0] ?? words).replace(/\s+/g, ' ').trim()
  const plain = line.replace(/[.!]+$/, '')
  if (plain.length <= TITLE) return plain
  const cut = plain.slice(0, TITLE)
  const space = cut.lastIndexOf(' ')
  return `${(space > 0 ? cut.slice(0, space) : cut.slice(0, TITLE - 1)).replace(/[,;:]$/, '')}…`
}

/** What the platform refused, as the page is told: the token's, or the platform's absence. */
const NOT_THE_TOKENS = new Set([401, 403, 404])

/** The five states, for a row of the app's conversations (`20-states.md`). */
export function chipOf(
  conversation: Conversation,
  run: Run | undefined,
  busy: ReturnType<Doing>,
  change: ChangeWaits = null,
  /** `awaitsMockup`: only one that has no round yet may be there. */
  noMockup = false,
): Chip {
  if (
    conversation.state === 'building' &&
    (waitsOnOf(run, change) !== null || waitsOnOthersOf(run) !== null)
  )
    return 'waiting'
  switch (conversation.state) {
    case 'waiting':
      return 'waiting'
    case 'built':
      return 'steady'
    case 'set-aside':
      return 'notyet'
    case 'making':
    case 'agreed':
      return 'working'
    case 'choosing':
    case 'building':
      if (run?.status === 'stopped') return 'notyet'
      return waitsOnPerson(conversation, run, busy, noMockup) ? 'attention' : 'working'
    case 'planning':
      if (busy === 'waiting') return 'waiting'
      return busy ? 'working' : 'attention'
    default:
      return 'attention'
  }
}

export function registerApps(
  app: FastifyInstance,
  {
    config,
    store,
    hub,
    projects,
    tokens,
    line,
    keeper,
  }: {
    config: Config
    store: Store
    hub: Hub
    projects: Projects
    tokens: ConversationTokens
    line: Line
    /** Minors m82: the members read again, with a change's own token, when it is a stranger's. */
    keeper: Pick<Keeper, 'readMembers'>
  },
): void {
  const check = guard(config)

  app.post<{ Params: { projectId: string } }>(
    '/api/apps/:projectId/conversations',
    { errorHandler: (_error, _request, reply) => refuse(reply, 400, 'CHANGE_INVALID') },
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId } = request.params
      if (!ID.test(projectId)) return refuse(reply, 404, 'NOT_FOUND')
      const asked = changeOf(request.body)
      if (asked === undefined) return refuse(reply, 400, 'CHANGE_INVALID')

      let made: Made
      try {
        made = await projects.read(asked.token, projectId)
      } catch (error) {
        const refusal =
          error instanceof PlatformRefusal ? error : new PlatformRefusal('INTERNAL', null)
        if (refusal.status !== null && NOT_THE_TOKENS.has(refusal.status))
          return refuse(reply, 400, 'TOKEN_NOT_FOR_PROJECT', refusal.requestId)
        return refuse(reply, 502, 'PLATFORM_UNAVAILABLE', refusal.requestId)
      }
      if (made.id !== projectId) return refuse(reply, 400, 'TOKEN_NOT_FOR_PROJECT')
      // MINORS m82 (Rich, "Re-read on a stranger"): someone our kept members do not name has just
      // shown, by this token's read of the project, that they are on it; the members are read
      // again with it and kept as the keeper keeps its own, so their own change is theirs. A read
      // that fails keeps the members we had, and their change answers 404 until our next read.
      const kept = store.members(projectId)
      if (kept.length > 0 && !kept.some((member) => member.userId === who.person.id)) {
        try {
          await keeper.readMembers(projectId, asked.token)
        } catch {
          // Never logged: nothing of the read may carry the token.
        }
      }

      // No await from here to the line's answer: two asked in one tick are one and the next.
      store.rememberPerson(who.person)
      const words =
        'words' in asked
          ? asked.words
          : 'dryRun' in asked
            ? DRY_RUN_FIX_WORDS
            : 'outage' in asked
              ? OUTAGE_FIX_WORDS
              : 'loadRehearsal' in asked
                ? LOAD_FIX_WORDS
                : asked.environment === 'production'
                  ? LIVE_FIX_WORDS
                  : FIX_WORDS
      const change = store.createChange(who.person.id, projectId, titleOf(words), words)
      store.addMessage(change.id, 'we', { kind: 'project', project: made })
      store.addMessage(change.id, 'words' in asked ? 'person' : 'we', {
        kind: 'asked',
        change: 1,
        words,
        // A trying-out fix is stored as F4 stored it; the live address's says so.
        fix:
          'words' in asked
            ? null
            : 'dryRun' in asked
              ? { dryRun: asked.dryRun }
              : 'outage' in asked
                ? { outage: asked.outage }
                : 'loadRehearsal' in asked
                  ? { loadRehearsal: asked.loadRehearsal }
                  : asked.environment === 'production'
                    ? { incidentId: asked.incidentId, environment: 'production' }
                    : { incidentId: asked.incidentId },
        ...('words' in asked && asked.refusal !== null ? { refusal: asked.refusal } : {}),
        ...('words' in asked && asked.attribute !== null
          ? { attribute: asked.attribute }
          : {}),
      } satisfies Asked)
      tokens.put(change.id, asked.token)
      if (asked.tokenId !== null)
        keepConversationToken(store, {
          tokenId: asked.tokenId,
          projectId,
          personId: who.person.id,
          conversationId: change.id,
        })
      line.join(change)
      return reply
        .code(201)
        .send(store.getConversation(change.id, who.person.id) ?? change)
    },
  )

  app.get<{ Params: { projectId: string } }>(
    '/api/apps/:projectId/conversations',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId } = request.params
      // F6b D3: a kept member of the app reads everyone's; with no kept members, as before, their
      // own; anyone else, none (someone taken off it included: Decision 5).
      const members = store.members(projectId)
      const member = members.some((m) => m.userId === who.person.id)
      if (!member && members.length > 0) return []
      const change = changeWaitsOf(store.historyOf(projectId))
      return store
        .listConversationsOn(projectId, member ? null : who.person.id)
        .map((conversation): AppConversation => {
          const busy = hub.doing(conversation.id)
          const run = store.latestRun(conversation.id)
          return {
            id: conversation.id,
            title: conversation.title,
            state: conversation.state,
            chip: chipOf(
              conversation,
              run,
              busy,
              change,
              awaitsMockup(store, conversation),
            ),
            updatedAt: conversation.updatedAt,
            line: lineOf(store, conversation, hub.doing),
            by: {
              id: conversation.personId,
              name: store.personName(conversation.personId),
            },
            waitsOn:
              conversation.state === 'building'
                ? (waitsOnOf(run, change) ?? waitsOnOthersOf(run))
                : conversation.state === 'planning' && busy === 'waiting'
                  ? 'model'
                  : null,
          }
        })
    },
  )

  // TRYING-OUT'S SECRETS (F4 Task 10, Decision 15): which names we asked for, and the question we
  // asked for each, so the page can name one staging lacks. Never a value: none is ever here.
  app.get<{ Params: { projectId: string } }>(
    '/api/apps/:projectId/secrets',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      return { secrets: store.secretsAskedOn(request.params.projectId, who.person.id) }
    },
  )

  // [WHAT WENT WRONG] AGAIN (the whole-branch review's I2): the fix we are already making for this
  // incident, so the page opens it rather than starting a second. One set aside is not under way.
  app.get<{ Params: { projectId: string; incidentId: string } }>(
    '/api/apps/:projectId/incidents/:incidentId/conversation',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId, incidentId } = request.params
      const id = store.fixFor(projectId, incidentId, who.person.id)
      if (id === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return { id }
    },
  )

  // THE HAND-OVER (F5 Task 9, Decision 12): two rows of the plan the person last agreed on the app,
  // *What students see* and *Who gets in*, as written, for the message and the honest line. Never
  // another row; with them, whether students sign in, when the plan says. Nobody else's (their
  // conversations are theirs); no model. **`?before=<moment>`**
  // (the final review's I2): the page names when the version live was made, so a change agreed
  // since, on the draft and not live, never reaches the message to students.
  app.get<{ Params: { projectId: string }; Querystring: { before?: unknown } }>(
    '/api/apps/:projectId/plan',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId } = request.params
      if (!ID.test(projectId)) return refuse(reply, 404, 'NOT_FOUND')
      const { before } = request.query
      let by: string | undefined
      if (before !== undefined) {
        if (typeof before !== 'string' || !MOMENT.test(before))
          return refuse(reply, 400, 'PLAN_QUERY_INVALID')
        const at = new Date(before)
        if (Number.isNaN(at.getTime())) return refuse(reply, 400, 'PLAN_QUERY_INVALID')
        // As the store writes a moment, so the two compare as text.
        by = at.toISOString()
      }
      const agreed = store.agreedPlanOn(projectId, who.person.id, by) as
        | Partial<Record<'studentsSee' | 'whoGetsIn' | 'studentsSignIn', unknown>>
        | undefined
      const { studentsSee, whoGetsIn, studentsSignIn } = agreed ?? {}
      if (typeof studentsSee !== 'string' || typeof whoGetsIn !== 'string')
        return refuse(reply, 404, 'NOT_FOUND')
      return {
        studentsSee,
        whoGetsIn,
        ...(typeof studentsSignIn === 'boolean' ? { studentsSignIn } : {}),
      }
    },
  )

  // [TALK IT THROUGH] AGAIN (F5 Task 8, the final review's I1): the change we are already making
  // for this refusal, so the press opens it rather than starting a second. One set aside is not
  // under way, and pressing again then starts a new one.
  app.get<{ Params: { projectId: string; approvalId: string } }>(
    '/api/apps/:projectId/refusals/:approvalId/conversation',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId, approvalId } = request.params
      const id = store.changeForRefusal(projectId, approvalId, who.person.id)
      if (id === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return { id }
    },
  )

  // [TAKE IT OUT] AGAIN (F5b Task 7, Decision 13): the change we are already making for this
  // attribute, so the press opens it rather than starting a second. One set aside is not under way.
  app.get<{ Params: { projectId: string; name: string } }>(
    '/api/apps/:projectId/attributes/:name/conversation',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId, name } = request.params
      const id = DETAIL.test(name)
        ? store.changeForAttribute(projectId, name, who.person.id)
        : undefined
      if (id === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return { id }
    },
  )

  // [FIX IT] AGAIN (F5 Task 7): the fix we are already making for this dry run, so the press opens
  // it rather than starting a second. One set aside is not under way.
  app.get<{ Params: { projectId: string; rehearsalId: string } }>(
    '/api/apps/:projectId/rehearsals/:rehearsalId/conversation',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId, rehearsalId } = request.params
      const id = store.fixForDryRun(projectId, rehearsalId, who.person.id)
      if (id === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return { id }
    },
  )

  // [FIX IT] AGAIN (m280): the fix we are already making for this load rehearsal, so the press opens it rather than
  // starting a second. One set aside is not under way.
  app.get<{ Params: { projectId: string; loadRehearsalId: string } }>(
    '/api/apps/:projectId/load-rehearsals/:loadRehearsalId/conversation',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId, loadRehearsalId } = request.params
      const id = store.fixForLoadRehearsal(projectId, loadRehearsalId, who.person.id)
      if (id === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return { id }
    },
  )

  // [WHAT HAPPENED?] AGAIN (F6 Task 10, S4): the fix we are already making for this outage, named
  // by the moment it began as our watch wrote it, so the press opens it rather than starting a
  // second. One set aside is not under way.
  app.get<{ Params: { projectId: string; from: string } }>(
    '/api/apps/:projectId/outages/:from/conversation',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId, from } = request.params
      const id = store.fixForOutage(projectId, from, who.person.id)
      if (id === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return { id }
    },
  )

  app.get<{ Params: { projectId: string; instanceId: string } }>(
    '/api/apps/:projectId/instances/:instanceId/conversation',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId, instanceId } = request.params
      const id = store.conversationForInstance(projectId, instanceId, who.person.id)
      if (id === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return { id }
    },
  )
}
