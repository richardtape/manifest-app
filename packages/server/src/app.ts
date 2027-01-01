import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import proxy from '@fastify/http-proxy'
import Fastify, { type FastifyInstance } from 'fastify'
import { registerApps } from './api/apps.js'
import { registerAssessment } from './api/assessment.js'
import { registerBuild } from './api/build.js'
import { registerConversations } from './api/conversations.js'
import { createHub, publishState, registerEvents, type Hub } from './api/events.js'
import { registerIntake } from './api/intake.js'
import { registerKeeping } from './api/keeping.js'
import { registerMinted } from './api/minted.js'
import { registerMockups } from './api/mockups.js'
import { mockupsOf } from './api/mockups-state.js'
import { registerPlan } from './api/plan.js'
import { problem, registerProblems } from './api/problems.js'
import { registerProject } from './api/project.js'
import { registerTheirAgents } from './api/their-agents.js'
import { endWork } from './api/work-end.js'
import { createWork, Refused } from './api/work.js'
import { beginPiece, createLine, type Line } from './build/line.js'
import { createRounds } from './build/round/index.js'
import type { RoundDeps, Rounds } from './build/rounds.js'
import { builderOfPerson, modelOf } from './builders/choice.js'
import { buildersOf, roomPlace, type BuilderNamed } from './builders/index.js'
import type { Config } from './config.js'
import { roomDrawer, type Drawer } from './draw/drawer.js'
import { createDrawings } from './draw/drawings.js'
import { readyMade } from './draw/ready-made.js'
import { whoIs } from './identity.js'
import { idleKeeper, type Keeper } from './keeping/keeper.js'
import {
  notAvailable,
  ASKING_DEADLINES,
  openAiCompatible,
  modelFor,
  PLAN_DEADLINES,
  PLAN_MAX_TOKENS,
  ROUND_DEADLINES,
  ROUND_MAX_TOKENS,
  type Answered,
  type Hearing,
  type Model,
  type OnModel,
} from './model/client.js'
import { platformSignIn, type SignIn } from './platform/sign-in.js'
import { walkthroughModel } from './model/walkthrough.js'
import { platformAgentSessions, type AgentSessions } from './platform/agent-sessions.js'
import { platformAuthoring, type Authoring } from './platform/authoring.js'
import { platformBuilds } from './platform/builds.js'
import { platformDetails } from './platform/details.js'
import { platformInstances, type DraftOutput } from './platform/instances.js'
import { platformMembers } from './platform/members.js'
import { createIntakeKeys, type IntakeKeys } from './platform/intake.js'
import {
  createConversationTokens,
  platformProjects,
  type ConversationTokens,
  type Projects,
} from './platform/project.js'
import { platformReleases } from './platform/releases.js'
import { platformRooms, type PlatformRooms } from './platform/rooms.js'
import { platformSecrets } from './platform/secrets.js'
import { platformSource, type Source } from './platform/source.js'
import { platformStream } from './platform/stream.js'
import { conversationTrace, storeTrace } from './runtime/trace.js'
import type { Conversation, Store } from './store/db.js'

/** The rounds of work over this server's own store, hub, work and tokens (F3 Task 9). */
export type RoundsOf = (
  base: Pick<RoundDeps, 'store' | 'hub' | 'work' | 'tokens'>,
) => Rounds

/** Whatever serves the app: Vite's middlewares while we develop (main.ts). */
export type WebHandler = (request: IncomingMessage, response: ServerResponse) => void

/**
 * THE PATHS FASTIFY OWNS, in both modes (M4). `/api` is ours. `/v1` and `/auth` belong to
 * the platform: in mock mode we proxy them, and in edge mode the edge never sends them here,
 * so they are Fastify's 404, and never the app's `index.html`.
 */
const FASTIFY = ['/api', '/v1', '/auth']

function fastifyOwns(url: string | undefined): boolean {
  const path = (url ?? '/').split('?', 1)[0] ?? '/'
  return FASTIFY.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
}

function decodable(url: string | undefined): boolean {
  try {
    decodeURI(url ?? '/')
    return true
  } catch {
    return false
  }
}

/**
 * ONE PROCESS ON 7105 (Decision 4; M4 chose Fastify's `serverFactory`). The factory's
 * handler is the front door: Fastify's paths to Fastify, everything else to the app. It is
 * why Vite's SPA fallback can never answer an `/api` path with `index.html`.
 */
export function buildServer(
  config: Config,
  web: WebHandler,
  {
    store,
    hub = createHub(),
    heartbeatMs = 25_000,
    intakeModel = () => notAvailable,
    intakeKeys = createIntakeKeys(),
    tokens = createConversationTokens(),
    projects = platformProjects(config.platformOrigin),
    sessions = platformAgentSessions(config.platformOrigin),
    authoring = platformAuthoring(config.platformOrigin),
    instances = platformInstances(config.platformOrigin),
    source = platformSource(config.platformOrigin),
    onModel = () => undefined,
    fellBack = () => false,
    again,
    planModel: givenPlanModel,
    rounds: roundsOf,
    builderNamed = buildersOf(store.ownId(), config.piPlace),
    keeper = idleKeeper,
    agentRooms = platformRooms(config.platformOrigin),
    drawer = drawerFor(config),
  }: {
    store: Store
    hub?: Hub
    heartbeatMs?: number
    /** The platform's intake key for this conversation, once the browser hands it over (Task 6). */
    intakeModel?: (conversation: Conversation) => Model
    /** Where the handed-over intake keys are held, in memory only (Decision 1). */
    intakeKeys?: IntakeKeys
    /** Each conversation's token, handed over at Make it: in memory only (Decision 1). */
    tokens?: ConversationTokens
    /** `getProject` and `getKnowledgePack` with a conversation's token (Tasks 8 and 9). */
    projects?: Projects
    /** The person's agent sessions, with a conversation's token (Task 9). */
    sessions?: AgentSessions
    /** The tree and the plan's commit, with a conversation's token (Task 9). */
    authoring?: Authoring
    /** A1: what the draft printed last, for a change's planner, with a conversation's token. */
    instances?: DraftOutput
    /** F5b Task 5: the app's files, for Privacy answers, with its own token. */
    source?: Source
    /** The slower model: told of each attempt of a round's or a plan's model, answered or not (`model-watch.ts`). */
    onModel?: OnModel
    /** Whether the last answer our server heard of a model fell back, just now (`last-heard.ts`). */
    fellBack?: (model: string) => boolean
    /** How long before each try of the plan's own while no model answers, and how long it goes on. */
    again?: { againMs: readonly number[]; awayMs: number }
    /** The plan's model, by name, on an agent session's key (Task 9; A1: the name chosen). */
    planModel?: (key: string, model: string, heard?: Hearing) => Model
    /** F3: the rounds of work; by default over the platform, on each mode's model. */
    rounds?: RoundsOf
    /** Each builder by its name, for the rounds and for the planner; a test gives a pretend one. */
    builderNamed?: BuilderNamed
    /** F6: the keeper (D4); by default one that keeps nothing. Started once the line is. */
    keeper?: Keeper
    /** The platform's closed rooms: one for all that asks for them here, since it keeps whose turn it is. */
    agentRooms?: PlatformRooms
    /** What draws the mock-ups; a test gives a pretend one. */
    drawer?: Drawer
  },
): FastifyInstance {
  const planModel = givenPlanModel ?? planModelFor(config, onModel)
  const app = Fastify({
    serverFactory: (handler) =>
      createServer((request, response) => {
        if (fastifyOwns(request.url)) return handler(request, response)
        // A path that cannot be decoded reaches the app as its home page, whose own router
        // reads the address and says there is nothing here. Vite would answer it an empty
        // 404: a blank page (the final review).
        if (!decodable(request.url)) request.url = '/'
        web(request, response)
      }),
  })

  // THE PLATFORM'S `make doctor` ASKS WHO HOLDS 7105 (its F12), as it asks the mock on 7102
  // for `/v1/__doctor`: our name, and only that. No session, no call to the platform, so it
  // answers with the platform down, and a stray process on 7105 stays foreign.
  app.get('/api/__doctor', async () => ({ name: 'manifest-app' }))

  app.get('/api/me', async (request, reply) => {
    let person
    try {
      person = await whoIs(request.headers.cookie, config)
    } catch {
      return reply.code(502).send({ error: { code: 'PLATFORM_UNAVAILABLE' } })
    }
    if (person === undefined)
      return reply.code(401).send({ error: { code: 'UNAUTHENTICATED' } })
    return person
  })

  // Our own API (F2): every route guarded by the person and, for a change, by Origin.
  registerConversations(app, { config, store })
  registerProblems(app, { config, store })
  registerEvents(app, { config, store, hub, heartbeatMs })
  // One piece of work per conversation at a time, whichever route began it. When one ends, the
  // app's line starts its next conversation if nothing holds the app now (F4 Decision 5).
  // (`line` is made below, from the rounds; work only ever ends after it exists.)
  // F6 Decision 14: and the keeper tells the person, if no page is watching.
  const work = createWork(hub, store, (conversation) => {
    line.released(conversation.projectId)
    keeper.workEnded(conversation)
  })
  const rounds = (
    roundsOf ??
    ((base) =>
      createRounds({
        ...base,
        sessions,
        projects,
        source: platformSource(config.platformOrigin),
        builds: platformBuilds(config.platformOrigin),
        releases: platformReleases(config.platformOrigin),
        instances: platformInstances(config.platformOrigin),
        secrets: platformSecrets(config.platformOrigin),
        members: platformMembers(config.platformOrigin),
        details: platformDetails(config.platformOrigin),
        rooms: agentRooms,
        stream: platformStream(config.platformOrigin),
        trace: storeTrace(store),
        now: () => new Date(),
        modelFor: roundModelFor(config, onModel),
        onModel,
        fellBack,
        signIn: roundSignInFor(config),
        builderNamed,
        choice: config.builderChoice,
      }))
  )({ store, hub, work, tokens })
  // THE MOCK-UPS of a first app, drawn beside its plan, for whoever's apps are built in rooms; and for everybody in mock
  // mode, which has pages of its own to show.
  const builderOf = (personId: string) =>
    builderNamed(builderOfPerson(store, personId, config.builderChoice))
  const drawings = createDrawings({
    ...{ store, tokens, sessions, authoring, rooms: agentRooms, drawer, onModel },
    readyMade: config.mode === 'mock',
    mayDraw: (personId) => config.mode === 'mock' || builderOf(personId).inRooms === true,
    modelOf(personId, offered) {
      const builder = builderOf(personId)
      return builder.asks === undefined ? modelFor(offered) : modelOf(builder, offered)
    },
    gateway: config.modelGateway,
    trace: conversationTrace(store),
    problem: ({ id, personId }, code, platformRequestId) =>
      problem(store, {
        ...{ code, operation: 'the mock-ups', status: null, personId },
        ...{ conversationId: id, platformRequestId, reason: null },
      }),
    changed(conversationId) {
      const conversation = store.conversationById(conversationId)
      if (conversation !== undefined) publishState(hub, store, conversation)
    },
  })
  // Whoever will have them is asked how their app should look, and nobody else.
  hub.asksLooksBy((conversation) => drawings.draws(conversation))
  hub.mockupsBy((conversation) => mockupsOf(store, drawings, conversation))
  // Moment 5, and a change's plan (F4 Decision 7): the same routes, and the same work.
  const planning = registerPlan(app, {
    config,
    store,
    hub,
    ...(again === undefined ? {} : { again }),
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
  })
  const { agreeing } = planning
  registerMockups(app, { config, store, hub, work, tokens, drawings, agreeing })
  // THE LINE (F4 Decision 5): at the front, a stopped round carries on, a fix is built, and a
  // change is planned.
  const line: Line = createLine({
    store,
    hub,
    now: () => new Date(),
    begin: beginPiece({ store, tokens, rounds, planning }),
  })
  // F6b DECISION 5: SOMEONE TAKEN OFF AN APP has their work here ended, as Stop ends it, recorded
  // `removed`: theirs waiting first, so a round's stop never lets one of theirs start; their
  // conversations' tokens dropped and their own agents' ids forgotten (their conversations' ids stay
  // ours: F7 D7.2).
  keeper.onRemoved((projectId, personId) => {
    const theirs = store.listConversationsOn(projectId, personId)
    const waitingFirst = [
      ...theirs.filter((conversation) => conversation.state === 'waiting'),
      ...theirs.filter((conversation) => conversation.state !== 'waiting'),
    ]
    for (const conversation of waitingFirst) {
      endWork({ store, hub, rounds, line, drawings }, conversation, {
        by: personId,
        why: 'removed',
      })
      tokens.drop(conversation.id)
    }
    store.forgetMintedOf(projectId, personId)
  })
  // ONCE THIS SERVER HOLDS ITS PORT, and only then (minors m70 and m133, Rich's "Fix it"): an idle
  // watcher refused 7105 marks none of the live server's rounds, starts none of its line, and opens
  // no stream. Before any request is read: Fastify (5.12.3) calls this hook in the same turn as
  // `listen` resolves, and what it does before the keeper is synchronous. A harness that never
  // listens does its own. Each part said, never lost: Fastify's own log of a hook's failure is off
  // here (the review).
  app.addHook('onListen', async () => {
    // A RESTART (Review Focus 3): a round that was working, or waiting on a question, lost its key
    // and its token with the last process. Then every app with a conversation waiting, and none
    // holding it, starts its next (Review Focus 5).
    try {
      rounds.interruptedOnBoot()
    } catch (error) {
      console.error(error)
    }
    // Before the line: its drawing goes on when its page brings a token.
    try {
      drawings.interruptedOnBoot()
    } catch (error) {
      console.error(error)
    }
    try {
      line.onBoot()
    } catch (error) {
      console.error(error)
    }
    // F6 (D4): every kept watch token's stream opened; closed with the server.
    try {
      keeper.start()
    } catch (error) {
      console.error(error)
    }
  })
  app.addHook('onClose', async () => keeper.stop())
  app.addHook('onClose', () => drawings.close())
  registerKeeping(app, { config, store, keeper, hub, rounds, drawings })
  registerIntake(app, { config, store, work, intakeModel, intakeKeys, drawings })
  registerProject(app, { config, store, hub, projects, tokens, intakeKeys, drawings })
  registerBuild(app, { config, store, hub, work, tokens, rounds, line, drawings })
  registerApps(app, { config, store, hub, projects, tokens, line, keeper })
  registerMinted(app, { config, store })
  // F7 Task 1: their agents' work, read from our own history.
  registerTheirAgents(app, { config, store })
  // F5b Task 5: Privacy answers, on the person's agent session, with a token the page minted.
  registerAssessment(app, {
    config,
    store,
    projects,
    sessions,
    authoring,
    source,
    planModel: givenPlanModel ?? planModelFor(config, onModel, 'privacy'),
    keeper,
  })

  // MOCK MODE ONLY: the browser reaches only us, so we carry `/v1` (and its event stream's
  // WebSocket, which Vite's own proxy cannot carry in middleware mode: M4) and `/auth` to
  // manifest-mock, untouched.
  if (config.mode === 'mock') {
    // With the mock down, answer as the edge does with the control plane down: an EMPTY 502,
    // which the page reads as "can't reach" (M7). Left to itself, the proxy answered 500 with
    // its own message, `connect ECONNREFUSED …`, which the page read as a refusal (review #2).
    const replyOptions = {
      onError: (reply: { code(status: number): { send(): unknown } }) => {
        void reply.code(502).send()
      },
    }
    app.register(proxy, {
      upstream: config.platformOrigin,
      prefix: '/v1',
      rewritePrefix: '/v1',
      websocket: true,
      replyOptions,
    })
    app.register(proxy, {
      upstream: config.platformOrigin,
      prefix: '/auth',
      rewritePrefix: '/auth',
      replyOptions,
    })
  }

  return app
}

/** EACH MODE'S DRAWER: pi in the platform's rooms; or, in mock mode alone, pages made once. */
export const drawerFor = (config: Pick<Config, 'mode'>): Drawer =>
  config.mode === 'mock' ? readyMade(config.mode) : roomDrawer(roomPlace())

/**
 * EACH MODE'S MODEL FOR A ROUND (F3 Task 8): the one a session lists, on our own gateway alone
 * (F2 Task 6: a key is never sent to a URL the platform did not give us, nor to one it did that
 * is not ours), hearing each answer. Against the mock, which has no model, the walk-through's
 * answers, heard as answered by what was asked.
 */
export function roundModelFor(
  config: Config,
  onModel: OnModel = () => undefined,
): RoundDeps['modelFor'] {
  const trimmed = (url: string) => url.replace(/\/+$/, '')
  if (config.mode === 'mock') {
    const walkthrough = walkthroughModel()
    return (session, onAnswer) => ({
      async complete(agent, schema, messages, check) {
        const answer = await walkthrough.complete(agent, schema, messages, check)
        // The walk-through answers at once, and whole: counted as the gateway's would be.
        onAnswer({
          model: session.model,
          fallback: false,
          usage: null,
          received: {
            chars: JSON.stringify(answer).length,
            firstWordMs: 0,
            ms: 0,
            longestQuietMs: 0,
          },
        } satisfies Answered)
        return answer
      },
    })
  }
  return (session, onAnswer, signal, onHeaders) => {
    if (trimmed(session.baseUrl) !== trimmed(config.modelGateway))
      throw new Refused('MODEL_GATEWAY_REFUSED')
    return openAiCompatible({
      baseUrl: config.modelGateway,
      key: session.key,
      model: session.model,
      deadlines: ROUND_DEADLINES,
      maxTokens: ROUND_MAX_TOKENS,
      onHeaders(began) {
        onModel(session.model, began.fallback)
        onHeaders(began)
      },
      onUnanswered: () => onModel(session.model, null),
      onAnswer,
      // Minors m60: Stop cuts an answer still streaming.
      signal,
    })
  }
}

/**
 * EACH MODE'S SIGN-IN CHECK (FE-37). Through the edge, the draft's own `/login` followed to the
 * IdP. Against the mock, which has no IdP and whose drafts answer nothing, it starts.
 */
export function roundSignInFor(config: Config): SignIn {
  return config.mode === 'mock' ? { starts: async () => 'ok' } : platformSignIn()
}

/**
 * EACH MODE'S PLAN MODEL (F2 Task 9). Through the edge, the model `api/plan.ts` chose from the
 * session's list (A1: Config's when offered) on our own gateway, with the agent session's key.
 * Against the mock, which has no model, the walk-through's plan (Decision 7): the mock's session
 * and its key are still asked for.
 */
export function planModelFor(
  config: Config,
  onModel: OnModel = () => undefined,
  /** Privacy answers are written on the same model, while the page waits four minutes and no more. */
  use: 'plan' | 'privacy' = 'plan',
): (key: string, model: string, heard?: Hearing) => Model {
  if (config.mode === 'mock') {
    const walkthrough = walkthroughModel()
    return () => walkthrough
  }
  return (key, model, heard = {}) =>
    openAiCompatible({
      ...heard,
      onHeaders(began) {
        onModel(model, began.fallback)
        heard.onHeaders?.(began)
      },
      onUnanswered() {
        onModel(model, null)
        heard.onUnanswered?.()
      },
      baseUrl: config.modelGateway,
      key,
      model,
      ...(use === 'plan'
        ? { deadlines: PLAN_DEADLINES, maxTokens: PLAN_MAX_TOKENS }
        : { deadlines: ASKING_DEADLINES }),
    })
}
