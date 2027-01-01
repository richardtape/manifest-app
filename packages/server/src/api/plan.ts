import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { changedPlanMarkdown, dayOf, settledOf, writeChange } from '../agents/change.js'
import { largerIn } from '../agents/larger.js'
import {
  NO_PIECES,
  planMarkdown,
  readPlanMarkdown,
  tooLong,
  writePlan,
  type Pieces,
  type Plan,
} from '../agents/plan.js'
import { readStoriesMarkdown, storiesMarkdown } from '../agents/stories.js'
import { sortWish } from '../agents/wish.js'
import type { Rounds } from '../build/rounds.js'
import type { Builder } from '../builders/builder.js'
import { builderOfPerson, canWorkWith, OURS } from '../builders/choice.js'
import type { Config } from '../config.js'
import type { Drawings } from '../draw/drawings.js'
import { AGAIN_MS, AWAY_MS, waitFor } from '../model/again.js'
import { ModelError, modelFor, type Hearing, type Model } from '../model/client.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import { PLAN_FILE, STORIES_FILE, type Authoring } from '../platform/authoring.js'
import type { DraftOutput } from '../platform/instances.js'
import {
  filesOf,
  packageFrom,
  packagesOf,
  SIGNIN_PACKAGE,
  stateOfText,
  forPlanner,
  withAll,
  withGuides,
  type Optional,
} from '../platform/optional.js'
import type { ConversationTokens, Projects } from '../platform/project.js'
import { PlatformRefusal, refusalFrom } from '../platform/refusal.js'
import { conversationTrace, tracedModel } from '../runtime/trace.js'
import type { Conversation, ConversationState, Store } from '../store/db.js'
import {
  agreementOf,
  drawingOver,
  hasSeenMockups,
  keptAnswers,
  toMockups,
} from './agreement.js'
import { publishState, type Hub } from './events.js'
import { guard } from './guard.js'
import {
  agreedList,
  intakeOf,
  listTalkOf,
  pendingCorrection,
  planOf,
  type Said,
} from './intake-state.js'
import { pieceOf } from './piece-state.js'
import { LIMITS, type StepKey } from './progress.js'
import { problem } from './problems.js'
import { mayAct, reachable } from './sharing.js'
import { unmadeOf } from './unmade.js'
import { createWishes } from './wishes.js'
import { Paused, Refused, type Work } from './work.js'

/**
 * F4: WHAT THE LINE'S `begin` CALLS FOR A CHANGE (Decision 5), and what `/plan` runs on a press:
 * the same work. To `planning`; the planner runs if the conversation's token is held.
 */
export interface Planning {
  begin(conversation: Conversation): void
  agreeing: Agreeing
  /** What they ask to change at the mock-ups, kept already: sorted, the plan corrected, and drawn (`api/wishes.ts`). */
  changing(conversation: Conversation, token: string): void
  /**
   * Nothing but a wait for our models, also while a try of ours is under way that no model has answered: a yes may end it
   * (`agreeing`).
   */
  isWaiting(conversationId: string): boolean
}
/**
 * YES TO THE PLAN, and the build: `body` is `{ version, answers }`. It answers the request. Whoever calls it has the
 * conversation from `Work.mine`, and has waited for nothing since. A wait for our models ends by it; and a drawing of its
 * mock-ups is over before the plan is saved, for the build wants the one room there is. `design`: the mock-up that they
 * chose with it; without, the build is given none.
 */
export type Agreeing = (
  conversation: Conversation,
  body: unknown,
  reply: FastifyReply,
  design?: string,
) => FastifyReply

/**
 * MOMENT 5 ON OUR SERVER (F2 Task 9): the plan, written on the person's agent session with
 * the conversation's token; corrected in a sentence; agreed, and committed into the app as
 * `docs/plan.md` (D6).
 * - **A session never outlives its step**: started, used, and ended, whatever happened.
 * - **The model Config names, when the session offers it; else the most capable it lists**, as
 *   the round chooses (A1: a `high` app's session never offers `default-chat`); else our own
 *   refusal, `PLAN_MODEL_NONE`, which no administrator holds. Only on our own gateway, as the
 *   intake's key is.
 * - **A spent allowance says whose, and when it resets** (Rich), from the budget read, or from the
 *   platform's own `error.limit` when the start refused it (m126), the read filling what it names not.
 * - **Without the token** (a restart forgot it: Decision 1), `409 TOKEN_MISSING`, and the page
 *   mints another and carries on (Review Focus 5).
 * - **A change (F4 Decision 7) takes the same routes**, dispatched on the conversation's piece:
 *   written from `docs/plan.md` as the tree holds it, agreed, and committed with its Changes.
 *   **Their change is given what the draft printed last** (A1: a fault they met is often in it),
 *   the sandbox's alone; a fix's is not (the draft is not where it failed). A read that fails
 *   plans without it.
 */
const refuse = (reply: FastifyReply, status: number, code: string) =>
  reply.code(status).send({ error: { code } })

/** Where a plan is written: in `choosing`, as they correct it from the mock-ups, and the conversation stays there. */
const WRITTEN_IN = new Set<ConversationState>(['planning', 'choosing'])

/** A1: the draft's last lines a change's planner is given, as many as a round reads. */
const PRINTED_LINES = 50

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const trimmed = (url: string) => url.replace(/\/+$/, '')

/** `{ correction }`, one sentence of their words, or undefined. */
function correctionOf(body: unknown): string | undefined {
  if (!isObject(body) || Object.keys(body).length !== 1) return undefined
  const { correction } = body
  if (typeof correction !== 'string' || correction.length > LIMITS.sentence)
    return undefined
  return correction.trim() === '' ? undefined : correction.trim()
}

const empty = (body: unknown) =>
  body === undefined ||
  body === null ||
  (isObject(body) && Object.keys(body).length === 0)

export function registerPlan(
  app: FastifyInstance,
  {
    config,
    store,
    hub,
    work,
    tokens,
    sessions,
    projects,
    authoring,
    instances,
    planModel,
    fellBack,
    rounds,
    drawings,
    builderNamed,
    now = () => new Date(),
    again = { againMs: AGAIN_MS, awayMs: AWAY_MS },
  }: {
    config: Config
    store: Store
    hub: Hub
    work: Work
    tokens: ConversationTokens
    sessions: AgentSessions
    projects: Projects
    authoring: Authoring
    /** A1: what the draft printed last, for their change's planner. */
    instances: DraftOutput
    /** The plan's model, by name, on an agent session's key and our own gateway. */
    planModel: (key: string, model: string, heard?: Hearing) => Model
    /** Whether the last answer our server heard of this model fell back, just now (`last-heard.ts`). */
    fellBack: (model: string) => boolean
    /** F3 Decision 11: the round starts itself once the plan is committed. */
    rounds: Rounds
    /** The mock-ups of an app with no list to draw from wait for its plan. */
    drawings: Pick<
      Drawings,
      'start' | 'draws' | 'stop' | 'again' | 'mayBeginAgain' | 'redraw' | 'record'
    >
    /** Each builder by its name: the plan is written for whoever will build it. */
    builderNamed: (name: string) => Builder
    /** The day a change is dated by, in docs/plan.md's Changes. */
    now?: () => Date
    /** How long before each try of our own while no model answers, and how long we go on (`again.ts`). */
    again?: { againMs: readonly number[]; awayMs: number }
  },
): Planning {
  const check = guard(config)
  // The slower model: the planner's calls, kept under their conversation (it has no run).
  const trace = conversationTrace(store)
  const wishes = createWishes(store, drawings)
  const say = (conversation: Conversation, from: 'person' | 'we', said: Said) =>
    store.addMessage(conversation.id, from, said)

  /**
   * Whether the plan's long half is written: when the person's builder, as the setting is now, wants
   * it. The builder itself is taken when the round begins, and may be another by then. `offered`: the models this app
   * may use now. Without its builder's own, ours will build it (build/round/hand-over.ts), so the plan is ours'.
   */
  const wantsDetail = ({ personId }: Conversation, offered: string[]) => {
    const theirs = builderNamed(builderOfPerson(store, personId, config.builderChoice))
    const builder = canWorkWith(theirs, offered) ? theirs : builderNamed(OURS)
    return builder.wantsDetail || (builder.name === 'pi' && config.piDetail === true)
  }

  /** The conversation's token, or it has replied: a restart forgot it (Decision 1). */
  const tokenFor = (conversation: Conversation, reply: FastifyReply) => {
    const token = tokens.get(conversation.id)
    if (token === undefined) void refuse(reply, 409, 'TOKEN_MISSING')
    return token
  }

  /** A call the token itself was refused on: the token is dropped, and the page mints another. */
  async function asked<T>(
    conversation: Conversation,
    call: () => Promise<T>,
  ): Promise<T> {
    try {
      return await call()
    } catch (error) {
      if (error instanceof PlatformRefusal && error.status === 401) {
        tokens.drop(conversation.id)
        throw new Refused('TOKEN_REFUSED')
      }
      throw error
    }
  }

  /**
   * A1: WHAT THE DRAFT PRINTED LAST, for their change's planner. A refused token as at every read;
   * anything else is planned without it, and said with its code and request id (the review's I2:
   * a refusal that lasted would bring A1's defect back unseen).
   */
  async function printedFor(
    conversation: Conversation,
    token: string,
    projectId: string,
  ) {
    try {
      return await asked(conversation, () =>
        instances.sandboxOutput(token, projectId, PRINTED_LINES),
      )
    } catch (error) {
      if (error instanceof Refused) throw error
      const refusal = refusalFrom(error)
      console.warn(
        `We planned a change without what its draft printed: ${refusal.message}${refusal.requestId === null ? '' : `, request ${refusal.requestId}`}`,
        // Ours, not the platform's: its stack too.
        ...(error instanceof PlatformRefusal ? [] : [error]),
      )
      return null
    }
  }

  /** The list the app holds, or null: it has none, or somebody edited it by hand, and it is theirs. */
  async function listAt(
    conversation: Conversation,
    token: string,
    projectId: string,
    commitSha: string,
    paths: string[],
  ) {
    if (!paths.includes(STORIES_FILE)) return null
    const text = await asked(conversation, () =>
      authoring.readStories(token, projectId, commitSha),
    )
    const stories = text === null ? null : readStoriesMarkdown(text)
    return stories === null
      ? null
      : { stories, hash: createHash('sha256').update(text!).digest('hex') }
  }

  /**
   * THE PIECES THIS APP MAY BE GIVEN (better apps, Task 7), by its own package.json; read only when
   * the blueprint has one. Two at once would each need a lockfile with the other in it, which nothing
   * makes yet (FE-32): neither is offered, and our log says so.
   */
  async function piecesFor(
    packageFile: () => Promise<string | null>,
    optional: Optional[],
  ): Promise<Pieces> {
    const [piece] = optional
    if (piece === undefined) return NO_PIECES
    if (optional.length > 1) {
      console.warn(
        `We offer one optional piece at a time, and there are ${optional.length}, so none: ${optional.map(({ name }) => name).join(', ')}`,
      )
      return NO_PIECES
    }
    const state = stateOfText(piece, await packageFile())
    // An app that can take none is planned and built as it was before there were any.
    if (state === 'other')
      console.warn(`We planned without a piece this app cannot be given: ${piece.name}`)
    if (state !== 'plain') return NO_PIECES
    // Its name and what it is for, and nothing else of it: the rest never reaches a planner.
    return { offered: [{ name: piece.name, description: piece.description }] }
  }

  /** The package files of what the plan named, for the app as it is now; none when it has it already. */
  async function packageFilesFor(
    conversation: Conversation,
    token: string,
    project: { id: string; blueprint: string },
    commitSha: string,
    names: string[],
  ): Promise<{ path: string; content: string }[]> {
    // Never more than one is offered, so never more than one is named.
    const [name] = names
    if (name === undefined) return []
    const { optional } = await asked(conversation, () =>
      projects.knowledgePack(token, project.blueprint),
    )
    const packageJson = await asked(conversation, () =>
      authoring.readPackage(token, project.id, commitSha),
    )
    const piece = optional.find((one) => one.name === name)
    const state = piece === undefined ? 'other' : stateOfText(piece, packageJson)
    if (piece !== undefined && packageJson !== null && state === 'plain')
      return filesOf(piece, packageJson)
    // Rare: the app, or what the blueprint offers, changed between the plan and the yes. Agreed
    // without the piece, though the plan still says what needs it: our log says so here, and the
    // person hears it from the lead's `cannot`, when it finds the app has no such package.
    if (state === 'other')
      console.warn(`An agreed plan names a piece its app can no longer be given: ${name}`)
    return []
  }

  /** What the page is told of a plan being written; `answering`, that a model began to answer. */
  type Steps = {
    next: (key: StepKey) => void
    by: (smaller: boolean) => void
    answering: () => void
    /** They said yes as this try was made: it asks nothing more, and nothing that it finds is kept or drawn. */
    isOver: () => boolean
  }

  /** At the mock-ups, what they ask for is read first. */
  const firstOf = (conversation: Conversation): StepKey =>
    wishes.isToWrite(conversation) ? 'reading' : 'sorting'

  /** The plans waiting for our models, each with its next try: in memory, as our tokens are. */
  type Wait = {
    since: number
    tries: number
    /** The step that waits: the one to stop, if a try ends before it reaches it. */
    step: StepKey
    reference: string
    /** A model answers the try under way: from then on it is at work, and not a wait. */
    isAnswered: boolean
    /** They said yes, and wait for it no more: a try under way comes to nothing. */
    isEnded: boolean
    timer: ReturnType<typeof setTimeout> | undefined
  }
  const waits = new Map<string, Wait>()
  const forget = (id: string) => {
    clearTimeout(waits.get(id)?.timer)
    waits.delete(id)
  }

  const isWaiting = (id: string) => waits.get(id)?.isAnswered === false

  /**
   * At the mock-ups, where the conversation stays as it is: a step that waited, and that what comes now may never come to,
   * must not look as if it still did.
   */
  const noLonger = ({ id, state }: Conversation, next: StepKey[]) => {
    const step = waits.get(id)?.step
    if (state === 'choosing' && step !== undefined && !next.includes(step))
      hub.publish(id, { kind: 'step', step, state: 'halted' })
  }

  /**
   * NEITHER MODEL CAN BE REACHED, SO THE PLAN WAITS AND CARRIES ON BY ITSELF (Rich, 2026-12-21), as a
   * round does. A try is the plan itself, asked again; it says nothing until a model answers. At a try,
   * the platform away, or silence, is the same wait. Anything else, or a day of it, is said as ever:
   * an answer that began and broke off too, since a model was reached, and each try would pay for it.
   */
  async function writing(
    conversation: Conversation,
    token: string | undefined,
    steps: Omit<Steps, 'answering' | 'isOver'>,
    trying: boolean,
  ) {
    const { id } = conversation
    let quiet = trying
    const first = firstOf(conversation)
    let key = first
    /** The wait that this is a try of. */
    const its = trying ? waits.get(id) : undefined
    const isOver = () => its?.isEnded === true
    const answering = () => {
      if (!quiet || isOver()) return
      quiet = false
      if (its !== undefined) its.isAnswered = true
      noLonger(conversation, [first, key])
      steps.next(first)
      if (key !== first) steps.next(key)
    }
    try {
      if (token === undefined) throw new Refused('TOKEN_MISSING')
      const state = await write(conversation, token, {
        next(at) {
          key = at
          if (!quiet) steps.next(at)
        },
        by(smaller) {
          if (!quiet) steps.by(smaller)
        },
        answering,
        isOver,
      })
      if (isOver()) return undefined
      // The conversation stays where it is, so nothing else would say that the wait is over.
      if (conversation.state === 'choosing') answering()
      forget(id)
      return state
    } catch (error) {
      if (isOver()) return undefined
      const away =
        (error instanceof ModelError &&
          ((error.code === 'MODEL_UNREACHABLE' && error.fallback === null) ||
            (quiet && error.code === 'MODEL_STALLED'))) ||
        (quiet &&
          error instanceof PlatformRefusal &&
          error.code === 'PLATFORM_UNAVAILABLE')
      const at = now().getTime()
      const waited = waits.get(id)
      const over = waited !== undefined && at - waited.since >= again.awayMs
      // Set aside, or its app deleted, while we asked: nothing waits.
      const isAtIt = store.conversationById(id)?.state === conversation.state
      if (!away || over || !isAtIt) {
        forget(id)
        if (!isAtIt) return undefined
        // The step that waited is the one that stops: said, so the page never shows it waiting on.
        if (quiet && waited !== undefined) key = waited.step
        answering()
        throw error
      }
      const wait: Wait = waited ?? {
        since: at,
        tries: 0,
        step: key,
        reference: problem(store, {
          code: error.code,
          operation: `conversation ${key}`,
          status: null,
          personId: conversation.personId,
          conversationId: id,
          platformRequestId: error.requestId,
          reason: null,
        }),
        ...{ isAnswered: false, isEnded: false, timer: undefined },
      }
      wait.tries += 1
      wait.isAnswered = false
      if (!quiet) wait.step = key
      waits.set(id, wait)
      later(id, wait)
      throw new Paused(wait.reference)
    }
  }

  function later(id: string, wait: Wait) {
    clearTimeout(wait.timer)
    wait.timer = setTimeout(
      () => {
        try {
          if (waits.get(id) !== wait) return
          const conversation = store.conversationById(id)
          if (conversation === undefined || !WRITTEN_IN.has(conversation.state))
            return forget(id)
          if (hub.busy(id)) return later(id, wait)
          work.run(conversation, null, (next, by) =>
            writing(conversation, tokens.get(id), { next, by }, true),
          )
        } catch (error) {
          // Never lost without a word: they were told we would carry on.
          console.error(error)
        }
      },
      waitFor(wait.tries, again.againMs),
    )
    wait.timer.unref()
  }
  app.addHook('onClose', async () => {
    for (const id of [...waits.keys()]) forget(id)
  })

  /** The plan, asked for: by a press, or by the line. A wait under way is over: this is its next try. */
  const ask = (conversation: Conversation, token: string) => {
    const { id } = conversation
    const first = firstOf(conversation)
    noLonger(conversation, [first])
    forget(id)
    work.run(conversation, first, (next, by) =>
      writing(conversation, token, { next, by }, false),
    )
  }

  /** THE PLAN STEP: read how it is built, then write the plan, on a session of its own. */
  async function write(
    conversation: Conversation,
    token: string,
    { next, by, answering, isOver }: Steps,
  ) {
    const intake = intakeOf(store, conversation.id)
    const project = intake.project
    if (project === null) throw new Refused('PROJECT_MISSING')
    const budget = await asked(conversation, () => sessions.budget(token))
    // No session of its own beside the build's.
    if (isOver()) return undefined
    const allowance = { monthlyUsd: budget.monthlyUsd, resetsAt: budget.resetsAt }
    // A budget the gateway could not read (null) starts anyway: the platform refuses a spent
    // month itself (the walk-through).
    if (budget.remainingUsd !== null && budget.remainingUsd <= 0)
      throw new Refused('MODEL_BUDGET_EXHAUSTED', allowance)
    let session: Awaited<ReturnType<AgentSessions['start']>>
    try {
      session = await asked(conversation, () =>
        sessions.start(token, project.id, conversation.title.slice(0, 64)),
      )
    } catch (error) {
      // A budget read can be seconds stale ("spend lands a few seconds after a call"), and the
      // platform caches it; its start reads the month fresh, and states it (m126): its limit is
      // the allowance when it gave one, the read's amount and reset only where it named none (a
      // spent allowance says when it resets, Rich).
      if (error instanceof ModelError && error.code === 'MODEL_BUDGET_EXHAUSTED')
        throw new Refused(
          'MODEL_BUDGET_EXHAUSTED',
          error.limit === null
            ? allowance
            : {
                monthlyUsd: error.limit.amountUsd ?? allowance.monthlyUsd,
                resetsAt: error.limit.resetsAt ?? allowance.resetsAt,
              },
        )
      throw error
    }
    try {
      if (trimmed(session.baseUrl) !== trimmed(config.modelGateway))
        throw new Refused('MODEL_GATEWAY_REFUSED')
      const model = session.models.includes(config.planModel)
        ? config.planModel
        : modelFor(session.models)
      if (model === undefined) throw new Refused('PLAN_MODEL_NONE')
      const detailed = wantsDetail(conversation, session.models)
      // THE SLOWER MODEL: whether the fallback is answering, as each attempt's headers say. The last
      // attempt's is the one whose plan is kept.
      let smaller = false
      const planner = tracedModel(
        model,
        (entry) => trace(conversation.id, entry),
        (heard) => planModel(session.key, model, heard),
        ({ fallback }) => {
          smaller = fallback
          answering()
          by(fallback)
        },
      )
      /** Said at once when we know it already: this answer's own headers then keep it, or take it away. */
      const begin = () => {
        next('writing')
        by(fellBack(model))
      }
      const keep = (plan: Plan) =>
        store.savePlan(conversation.id, plan, smaller ? 'smaller' : null)
      /** What a model makes of it; for a try that is over, nothing is asked, and no answer is kept. */
      const answerOf = async <T>(call: () => Promise<T>): Promise<T> => {
        const over = () => {
          if (isOver()) throw new Error('This try is over.')
        }
        over()
        const answer = await spending(token, call)
        over()
        return answer
      }
      const isToSort = wishes.isToSort(conversation)
      const wish = await wishes.sorted(
        conversation,
        pendingCorrection(store, conversation.id),
        (input) => answerOf(() => sortWish(planner, input)),
      )
      // Sorted before, and no model was asked: nothing above has looked.
      if (isOver()) return undefined
      if (!isStill(conversation)) return undefined
      if (conversation.state === 'choosing') {
        // What we cannot do is said now, whatever becomes of the rest.
        if (isToSort) publishState(hub, store, conversation)
        // Nothing in it that the plan has to say.
        if (wish === null || wish.does === null) {
          seeTo(conversation, token, wish)
          return 'choosing'
        }
        if (isToSort) next('reading')
      }
      const {
        text: pack,
        optional,
        installed: all,
      } = await asked(conversation, () =>
        projects.knowledgePack(token, project.blueprint),
      )
      const installed = forPlanner(all)
      const { commitSha, paths } = await asked(conversation, () =>
        authoring.tree(token, project.id),
      )
      const previous = planOf(store, conversation.id)
      const correction = pendingCorrection(store, conversation.id)
      const piece = pieceOf(store, conversation.id)
      let packageRead: Promise<string | null> | undefined
      const packageFile = () =>
        (packageRead ??= asked(conversation, () =>
          authoring.readPackage(token, project.id, commitSha),
        ))
      // The guides of the pieces every new app has; an app that exists, those it has (Task 8).
      const knowledgePack =
        piece.kind === 'first' || installed.length === 0
          ? withAll(pack, installed)
          : withGuides(pack, installed, packageFrom(await packageFile()))
      const signin =
        piece.kind === 'change' &&
        installed.length > 0 &&
        packagesOf(packageFrom(await packageFile())).includes(SIGNIN_PACKAGE)
      // A fix of ours never gives an app more than it had.
      const pieces =
        piece.kind === 'fix' ? NO_PIECES : await piecesFor(packageFile, optional)
      if (piece.kind !== 'first') {
        // F4 Decision 7: the agreement as it stands is the file in the tree, read back.
        const text = await asked(conversation, () =>
          authoring.readPlan(token, project.id, commitSha),
        )
        // A1: what the draft printed last, for their change alone.
        const printed =
          piece.kind === 'change'
            ? await printedFor(conversation, token, project.id)
            : null
        // Theirs alone too: a fix of ours is asked for no larger model. A read that fails stops the step, as
        // docs/plan.md's does: its planner would be told, as a fact, what we could not read.
        const larger =
          piece.kind === 'change'
            ? largerIn(
                await asked(conversation, () =>
                  authoring.readManifest(token, project.id, commitSha),
                ),
              )
            : {}
        // Their change alone: a fix of ours never alters what they agreed the app does.
        const list =
          piece.kind === 'change'
            ? await listAt(conversation, token, project.id, commitSha, paths)
            : null
        begin()
        const read = text === null ? null : readPlanMarkdown(text)
        // The file never says whether students sign in: the plan last agreed on the app does, if
        // any, whoever agreed to it, as the file is everybody's.
        const agreed = store.agreedPlanOn(project.id, null) as
          { studentsSignIn?: unknown } | undefined
        const signIn = agreed?.studentsSignIn
        const change = await spending(token, () =>
          writeChange(planner, {
            current: read?.plan ?? null,
            currentText: text ?? '',
            settled: settledOf(read),
            asked: piece.asked,
            ...(typeof signIn === 'boolean' ? { studentsSignIn: signIn } : {}),
            knowledge: knowledgePack,
            signin,
            ...larger,
            pieces,
            wantsDetail: detailed,
            ...(piece.kind === 'fix' ? { fix: true as const } : {}),
            stories: list?.stories ?? null,
            since: (read?.changes ?? []).map(({ at, words }) => `${at}: ${words}`),
            ...(printed === null ? {} : { printed }),
            // m167: [Take it out]'s change names its attribute, for the planner to know, never to write.
            ...(piece.attribute === null ? {} : { attribute: piece.attribute }),
            ...(previous !== null && correction !== undefined
              ? { previous: { ...previous.plan, title: conversation.title }, correction }
              : {}),
          }),
        )
        // Not now while it wrote: set aside, and what it wrote is dropped.
        const now = store.getConversation(conversation.id, conversation.personId)
        if (now?.state !== 'planning') return undefined
        const { title, ...plan } = change
        keep(list === null ? plan : { ...plan, storiesFrom: list.hash })
        store.setState(conversation.id, 'planning', { title })
        return 'plan-ready' as const
      }
      begin()
      const agreed = agreedList(intake)
      const talk = listTalkOf(store, conversation.id)
      // What the reading of their words found, and what their edits to the list added.
      const cannot = new Set([
        ...(intake.understood?.cannot ?? []),
        ...(intake.stories?.cannot ?? []),
      ])
      const plan = await answerOf(() =>
        writePlan(planner, {
          description: conversation.description,
          restatement: intake.understood?.restatement ?? conversation.description,
          answers: intake.answers,
          skipped: intake.skipped,
          knowledgePack,
          pieces,
          wantsDetail: detailed,
          tree: paths,
          stories: agreed,
          ...(intake.understood === null ? {} : { audience: intake.understood.audience }),
          cannot: [...cannot],
          // What they took out is theirs whether or not they agreed to the rest: their first words,
          // given whole, still ask for it. An agreed list holds the other two already.
          said: {
            lines: agreed === null ? talk.kept.map(({ text }) => text) : [],
            removed: talk.removed,
            wrong: agreed === null ? talk.wrong : [],
          },
          ...(previous !== null && correction !== undefined
            ? { previous: previous.plan, correction }
            : {}),
        }),
      )
      if (!isStill(conversation)) return undefined
      const isNew = wishes.isToKeep(conversation, plan, previous?.plan)
      // After the plan is kept: what is drawn is drawn by it.
      seeTo(conversation, token, wish, isNew ? () => keep(plan) : undefined)
      drawings.start(conversation, token)
      // Corrected from there: they read it there.
      return hasSeenMockups(store, conversation.id) ? 'choosing' : 'plan-ready'
    } finally {
      await sessions.end(token, session.sessionId).catch(() => undefined)
    }
  }

  /** What is drawn is told as it is asked for: when that could not be kept with the rest, the page is told that it is not. */
  const seeTo: typeof wishes.seenTo = (conversation, ...rest) => {
    try {
      wishes.seenTo(conversation, ...rest)
    } catch (error) {
      publishState(hub, store, store.conversationById(conversation.id) ?? conversation)
      throw error
    }
  }

  /** Where it was when this began: not set aside since, nor its app deleted. */
  const isStill = ({ id, state }: Conversation) =>
    store.conversationById(id)?.state === state

  /** The same, and they may still say yes to it: nobody has taken them off its app. */
  const isStillTheirs = ({ id, personId, state }: Conversation) =>
    reachable(store, id, personId, mayAct)?.state === state

  /** A model's answer; the gateway's 429 is a session's cap or a spent month alike: the budget says which. */
  async function spending<T>(token: string, call: () => Promise<T>): Promise<T> {
    try {
      return await call()
    } catch (error) {
      if (error instanceof ModelError && error.code === 'MODEL_BUDGET_EXHAUSTED') {
        const again = await sessions.budget(token).catch(() => undefined)
        if (again !== undefined && again.remainingUsd !== null && again.remainingUsd <= 0)
          throw new Refused('MODEL_BUDGET_EXHAUSTED', {
            monthlyUsd: again.monthlyUsd,
            resetsAt: again.resetsAt,
          })
      }
      throw error
    }
  }

  /**
   * Whether the first plan is in the app already, as we would save it now: our server was cut off, or the answer lost,
   * between that commit and our hearing of it. Then it is not committed a second time. An app has none before its first.
   */
  async function isInApp(
    conversation: Conversation,
    token: string,
    projectId: string,
    commitSha: string,
    paths: string[],
    files: { path: string; content: string }[],
  ): Promise<boolean> {
    if (!files.every(({ path }) => paths.includes(path))) return false
    for (const { path, content } of files) {
      const read = path === STORIES_FILE ? authoring.readStories : authoring.readPlan
      if (
        (await asked(conversation, () => read(token, projectId, commitSha))) !== content
      )
        return false
    }
    return true
  }

  /** docs/plan.md, with their answers, the list it keeps to, and the piece it needs, in one commit (D6). */
  const agreeing: Agreeing = (conversation, body, reply, design) => {
    const { id } = conversation
    const latest = planOf(store, conversation.id)
    const project = intakeOf(store, conversation.id).project
    if (latest === null || project === null) return refuse(reply, 409, 'PLAN_MISSING')
    const agreement = agreementOf(body, latest)
    if (agreement === undefined)
      return refuse(reply, 400, design === undefined ? 'AGREE_INVALID' : 'CHOICE_INVALID')
    if (agreement === 'changed') return refuse(reply, 409, 'PLAN_CHANGED')
    // The page offers no Yes to it; one open since before it could would start a round that builds nothing.
    if (latest.plan.nothing !== undefined) return refuse(reply, 409, 'NOTHING_TO_DO')
    if (design !== undefined && !store.mockups(id).some((one) => one.id === design))
      return refuse(reply, 409, 'MOCKUP_UNKNOWN')
    const answers = { ...keptAnswers(store, id, latest.plan), ...agreement.answers }
    const token = tokenFor(conversation, reply)
    if (token === undefined) return reply
    // Before anything is stopped or saved, so that whatever cuts this off, the same press again goes on from there.
    const drawing = store.drawing(id)
    if (design !== undefined)
      say(conversation, 'person', {
        ...toMockups(latest, answers),
        unmade: drawing === undefined ? [] : unmadeOf(store, drawing, isWaiting(id)),
      })
    // A change of theirs that waits for our models holds nobody: from here on no try of it is made, or heard.
    noLonger(conversation, [])
    const wait = waits.get(id)
    if (wait !== undefined) wait.isEnded = true
    forget(id)
    if (drawing !== undefined) store.keepDrawing({ ...drawing, chosen: design ?? null })
    const piece = pieceOf(store, conversation.id)
    work.run(conversation, 'agreeing', async () => {
      await drawingOver(drawings, conversation)
      // Set aside, its app deleted, or they taken off it, as we waited: nothing of it is saved.
      if (!isStillTheirs(conversation)) return undefined
      const { commitSha, paths } = await asked(conversation, () =>
        authoring.tree(token, project.id),
      )
      let markdown = planMarkdown(project.name, latest.plan, answers)
      let message: string | undefined
      let stories = latest.plan.stories ?? null
      if (piece.kind !== 'first') {
        // F4 Decision 7: the agreement as it now stands, and its Changes, before the round.
        const text = await asked(conversation, () =>
          authoring.readPlan(token, project.id, commitSha),
        )
        markdown = changedPlanMarkdown(
          project.name,
          text === null ? null : readPlanMarkdown(text),
          latest.plan,
          answers,
          { at: dayOf(now()), words: piece.asked.join(' ') },
        )
        message = `The change we agreed: ${conversation.title}`
        // Not the file it was planned from: edited by hand since, and left as they made it.
        const file =
          stories === null
            ? null
            : await listAt(conversation, token, project.id, commitSha, paths)
        if (file === null || file.hash !== latest.plan.storiesFrom) stories = null
      }
      // The one hard check on a plan (Rich, 2026-12-22): on the very files, before either is sent.
      const files = [
        { path: PLAN_FILE, content: markdown },
        ...(stories === null
          ? []
          : [{ path: STORIES_FILE, content: storiesMarkdown(project.name, stories) }]),
      ]
      if (tooLong(...files.map(({ content }) => content)) !== null)
        throw new Refused('PLAN_TOO_LONG')
      const isSaved =
        piece.kind === 'first' &&
        (await isInApp(conversation, token, project.id, commitSha, paths, files))
      // In the same commit as the plan that needs them; none, if the app can no longer take the piece.
      if (!isSaved)
        files.push(
          ...(await packageFilesFor(
            conversation,
            token,
            project,
            commitSha,
            latest.plan.pieces ?? [],
          )),
        )
      // Once more on either side of the saving, for each takes its time: no build begins that nobody is at any more.
      if (!isStillTheirs(conversation)) return undefined
      const committed = isSaved
        ? { commitSha, sent: [] }
        : await asked(conversation, () =>
            authoring.commitPlan(token, project.id, commitSha, files, message),
          )
      if (!isStillTheirs(conversation)) return undefined
      say(conversation, 'person', {
        kind: 'agreed',
        version: latest.version,
        answers,
        commitSha: committed.commitSha,
        sent: committed.sent,
      })
      // The chosen one alone is kept: for the build, and to be looked at.
      if (design !== undefined) store.forgetMockups(id, design)
      // F3 Decision 11: agreed, and round 1 starts at once, on our server. A page closed
      // right after Yes still gets its build. The round holds its own claim (Task 9).
      rounds.start(work.moveTo(conversation, 'agreed'), token)
      drawings.record(id)
      return undefined
    })
    return reply.code(202).send()
  }

  /** The plan step, begun: its planner runs now if the token is ours, else Carry on hands one over. */
  const planning: Planning = {
    agreeing,
    isWaiting,
    changing(conversation, token) {
      ask(conversation, token)
      // After its first step, so that no page takes it for idle: every window hears what is asked.
      publishState(hub, store, conversation)
    },
    begin(conversation) {
      const moved = work.moveTo(conversation, 'planning')
      const token = tokens.get(conversation.id)
      if (token !== undefined) ask(moved, token)
    },
  }

  /** Write the plan: after Make it, or Carry on after a restart or a refusal. */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/plan',
    { errorHandler: (_error, _request, reply) => refuse(reply, 400, 'PLAN_INVALID') },
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      if (!empty(request.body)) return refuse(reply, 400, 'PLAN_INVALID')
      const conversation = work.mine(request, reply, who, ['making', 'planning'])
      if (conversation === undefined) return reply
      const token = tokenFor(conversation, reply)
      if (token === undefined) return reply
      const planning = work.moveTo(conversation, 'planning')
      ask(planning, token)
      return reply.code(202).send()
    },
  )

  /** Not quite: one sentence, and the plan comes back with the rows it changed marked. */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/plan/correction',
    {
      errorHandler: (_error, _request, reply) => refuse(reply, 400, 'CORRECTION_INVALID'),
    },
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const correction = correctionOf(request.body)
      if (correction === undefined) return refuse(reply, 400, 'CORRECTION_INVALID')
      const conversation = work.mine(request, reply, who, ['plan-ready'])
      if (conversation === undefined) return reply
      const latest = planOf(store, conversation.id)
      if (latest === null) return refuse(reply, 409, 'PLAN_MISSING')
      const token = tokenFor(conversation, reply)
      if (token === undefined) return reply
      say(conversation, 'person', {
        kind: 'correction',
        text: correction,
        after: latest.version,
      })
      const planning = work.moveTo(conversation, 'planning')
      ask(planning, token)
      return reply.code(202).send()
    },
  )

  /** Yes, build that. */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/plan/agree',
    { errorHandler: (_error, _request, reply) => refuse(reply, 400, 'AGREE_INVALID') },
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const conversation = work.mine(request, reply, who, ['plan-ready'])
      if (conversation === undefined) return reply
      return agreeing(conversation, request.body, reply)
    },
  )

  return planning
}
