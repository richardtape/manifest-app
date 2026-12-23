import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { planMarkdown, readPlanMarkdown } from '../agents/plan.js'
import { NO_DETAIL, roundOf } from '../api/round-state.js'
import { shownPlanOf } from '../api/intake-state.js'
import { holderOf, waitsOnOthersOf, waitsOnPerson } from '../api/line-state.js'
import { createHub, type Hub } from '../api/events.js'
import type { Progress, RoundView } from '../api/progress.js'
import { createWork } from '../api/work.js'
import {
  answered,
  ModelError,
  openAiCompatible,
  type Answered,
  type Message,
  type Model,
  type Received,
} from '../model/client.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Build, Builds } from '../platform/builds.js'
import type { Incident, Instances } from '../platform/instances.js'
import type { Members } from '../platform/members.js'
import { createConversationTokens, type Projects } from '../platform/project.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Instance, Releases } from '../platform/releases.js'
import type { Secrets } from '../platform/secrets.js'
import type { Change, Source } from '../platform/source.js'
import type { ProjectStream } from '../platform/stream.js'
import { storeTrace } from '../runtime/trace.js'
import { openStore, type Conversation, type RunDetail, type Store } from '../store/db.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import { createLine, type Line } from './line.js'
import type { Guided, Optional } from '../platform/optional.js'
import {
  LIVE,
  LOCK_MARK,
  packageWith,
  PLAIN,
  SIGNIN,
} from '../platform/optional.testing.js'
import { createRounds, WAITS, type RoundDeps } from './round.js'

/**
 * F3 TASK 8: THE ROUND OF WORK. Moment 6's five steps, each ticking on its own platform signal;
 * three tries; the checkpoint and the session's clock; Stop; messages; questions; a restart
 * resumed. Every dependency is a recording fake, the platform's events are driven by hand, and
 * the lead is scripted.
 */
const TOKEN = 'mft_test_x_the_conversations_token'
const NEW_TOKEN = 'mft_test_z_a_token_handed_over_again'
const GATEWAY = 'http://127.0.0.1:7106/v1'
const ALICE = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  displayName: 'Alice Instructor',
  email: 'alice@example.test',
}
const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Reading responses',
  slug: 'reading-responses',
  blueprint: 'node-ts-mongo@1',
}
const ENV = '33333333-3333-4333-8333-333333333333'
const SANDBOX = {
  environmentId: ENV,
  hostname: 'reading-responses.sandbox.manifest.internal',
  url: 'https://reading-responses.sandbox.manifest.internal',
}
const BASE = 'c2ac2119'.padEnd(40, '0')
const WORDS =
  "A page where students post a response to the week's reading. My TA, sam.lee@ubc.ca, sees everything."
const PLAN = {
  studentsSee: 'One page listing the weeks.',
  youSee: 'Every response for a week on one page.',
  itKeeps: 'The text students write, their name, and when they posted it.',
  whoGetsIn: 'Anyone with a CWL can sign in.',
  ai: 'None.',
  assumed: ['Twelve weeks, matching a standard term'],
  onlyYouKnow: [{ id: 'late', ask: 'Is a late post still a post?' }],
  changed: [],
}
const PACKAGE = JSON.stringify({
  name: 'app',
  type: 'module',
  dependencies: { express: '4.22.2' },
})
const FILES: Record<string, string> = {
  'server.js':
    "import express from 'express'\nimport { weeks } from './routes/weeks.js'\nconst app = express()\n",
  'routes/weeks.js': 'export const weeks = []\n',
  'package.json': PACKAGE,
  'package-lock.json': '{}',
  'manifest.yaml': 'manifest: 1\n',
}
const PAGE = '<!doctype html>\n<h1>This week’s reading</h1>\n'
const LOG = [
  'npm error `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync.',
  'npm error Missing: marked@14.1.0 from lock file',
]
const EXPLAINED = {
  note: 'A piece it depends on was missing',
  sentence:
    'We asked for a piece the app does not have yet, so it could not be put together.',
}

const write = (path: string, content: string): Change => ({ op: 'write', path, content })
const read = (...paths: string[]) => ({ move: { kind: 'read', paths } })
const commit = (changes: Change[] = [write('public/weeks.html', PAGE)], over = {}) => ({
  move: {
    kind: 'commit',
    message: 'The page students post on',
    changes,
    line: 'Writing the page students post on.',
    account: 'One page listing the weeks',
    ...over,
  },
})
/** The round's one sentence (Rich): What changed. */
const ACCOUNT = 'One page listing the weeks, where students post.'
const done = (
  line = 'The pages are written.',
  cannot: string | null = null,
  account = ACCOUNT,
) => ({
  move: { kind: 'done', line, cannot, account },
})
const ask = (
  question: string,
  fallback: string | null,
  secret: string | null = null,
) => ({
  move: { kind: 'ask_person', ask: question, default: fallback, secret },
})

const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** A deferred: a platform call held open until the test says. */
function held<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

/** Waits for a condition the round reaches on its own time, or fails with what it saw. */
async function until(check: () => boolean, what: () => unknown, ms = 1500) {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline)
      throw new Error(`never reached; saw ${JSON.stringify(what(), null, 1)}`)
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
}

type Script = Record<string, unknown[]>

/**
 * THE MODEL, SCRIPTED, over every session: an answer that is an Error is thrown (the gateway's
 * refusal), anything else goes through the same parse, check and retry as a real answer. Each
 * answer is heard by the session's `onHeaders`, then its `onAnswer`, as the gateway's would be.
 */
function scriptedModel(script: Script, fallback: (agent: string, n: number) => boolean) {
  const next = new Map<string, number>()
  const calls: { agent: string; messages: Message[] }[] = []
  const bound = (
    onAnswer: (a: Answered) => void,
    onHeaders: (heard: { fallback: boolean }) => void = () => undefined,
  ): Model => ({
    complete(agent, schema, messages, check) {
      calls.push({ agent, messages })
      return answered(
        async () => {
          const index = next.get(agent) ?? 0
          next.set(agent, index + 1)
          const scriptedAnswer = (script[agent] ?? [])[index]
          // The gateway's headers come before the first word, as they do from LiteLLM.
          // Nobody answering, or silence from the start, has none (`ModelError.fallback` null).
          const none =
            scriptedAnswer instanceof ModelError && scriptedAnswer.fallback === null
          if (!none) onHeaders({ fallback: fallback(agent, index) })
          if (scriptedAnswer === undefined) return new Promise(() => undefined)
          // A function is an answer the test holds until it says.
          const answer =
            typeof scriptedAnswer === 'function'
              ? await (scriptedAnswer as () => Promise<unknown>)()
              : scriptedAnswer
          if (answer instanceof Error) throw answer
          onAnswer({
            model: fallback(agent, index)
              ? 'ollama_chat/qwen3.5:4b'
              : 'default-chat-large',
            fallback: fallback(agent, index),
            usage: { in: 100, out: 10 },
            received: {
              chars: JSON.stringify(answer).length,
              firstWordMs: 5,
              ms: 10,
              longestQuietMs: 0,
            },
          })
          return answer
        },
        schema,
        check,
      )
    },
  })
  return { calls, bound }
}

interface Options {
  script: Script
  fallback?: (agent: string, n: number) => boolean
  remainingUsd?: number | null
  spent?: (number | null)[]
  deploy?: (releaseId: string, n: number) => Promise<Instance> | Instance
  commit?: (n: number, body: { baseCommit: string; changes: Change[] }) => void
  /** The sensitive fields each landed commit (its nth) changes, as the platform names them (F6b Task 8). */
  sensitive?: (n: number) => string[]
  /** FE-54: what each landed commit (its nth) changes against the release last approved; null by default (the mock's). */
  sinceApproved?: (n: number) => string[] | null
  /** F6b Task 9: what the newest valid manifest asks of the people who sign in (getSpec); may throw. */
  asked?: () => { commitSha: string; attributes: string[] }
  /** F6b Task 9: production's registered attributes (getLaunchRecords), null when none. */
  registered?: () => string[] | null
  /** The project's `launchedAt` as the token reads it at each round's start; may throw (the review's I1). */
  launchedAt?: () => string | null
  tree?: (n: number) => Promise<{ commitSha: string }> | { commitSha: string }
  /** Each read of a file, before it answers (its nth read of that path): may throw (m19). */
  fileRead?: (path: string, n: number) => void
  listInstances?: () => (Instance & { serving: boolean })[]
  /** Each build succeeds on the stream by itself, for a test that does not drive them. */
  autoBuild?: boolean
  /** What this server's sessions are called: a restarted server's are its own. */
  sessionIds?: string
  /** The round's waits, shortened: a test cannot wait 30 s for a poll. */
  waits?: RoundDeps['waits']
  /** The round's clock: the real one by default. */
  now?: () => Date
  /** What each session lists: a project at high or above whose sessions offer neither default-chat-large nor default-chat is built on the on-campus model. */
  models?: string[]
  /** What each session lists, by its index, when they differ (FE-36: a setting that withdraws a model). */
  modelsOf?: (n: number) => string[]
  /** Whether the draft's sign-in starts, each time it is checked (FE-37). */
  signIn?: (n: number) => 'ok' | 'refused' | 'unknown'
  /** Told when a piece of work ends (F4: the app's line starts its next). */
  ended?: (conversation: Conversation) => void
  /** Files of the tree's own beside FILES: docs/plan.md, as committed (F4 Task 8). */
  files?: Record<string, string>
  /** The pieces an app may have, as the pack answers them (better apps, Task 7). */
  optional?: Optional[]
  /** The guides of the pieces every new app has (Task 8); none, by default. */
  installed?: Guided[]
  /** The incident a fix names, where it happened, as our token reads it (F4 Task 8; F5 Decision 13). */
  incident?: (
    environment: 'staging' | 'production',
    incidentId: string,
  ) => Incident | 'high' | undefined
  /** Why the platform ended each session (its index), when it did: models_withdrawn (FE-36). */
  endReason?: (n: number) => string | null
  /** A session's start refused, as `platformAgentSessions` throws it (m125). */
  startRefused?: Error
  /** Its nth asking for a start (from 0) refused, or let through (undefined). */
  startFails?: (n: number) => Error | undefined
  /**
   * What each session's key holds now, when the platform narrowed it in place (its sitting 5,
   * `d061ad7`): undefined is what it started with.
   */
  narrowed?: (n: number) => string[] | undefined
  /** The round's model itself, in place of the script: the real client over a fake gateway (F5 Task 2). */
  modelFor?: RoundDeps['modelFor']
  /** Whether the last answer this server heard of a model fell back (the slower model). */
  fellBack?: RoundDeps['fellBack']
}

function harness(options: Options, file?: string, store0?: Store) {
  let where = file
  if (where === undefined) {
    const { dir, remove } = scratchDir()
    cleanups.push(remove)
    where = join(dir, 'app.sqlite')
  }
  const store = store0 ?? openStore(where)
  if (store0 === undefined) cleanups.push(() => store.close())
  const hub: Hub = createHub()
  const work = createWork(hub, store, (conversation) => options.ended?.(conversation))
  const tokens = createConversationTokens()
  const did: string[] = []
  const frames: Progress[] = []
  const model = scriptedModel(options.script, options.fallback ?? (() => false))

  // THE PLATFORM, as recording fakes.
  let sessionsStarted = 0
  let startsAsked = 0
  const sessionStarts: { token: string; options: unknown }[] = []
  const ended: string[] = []
  const models: { key: string; baseUrl: string; model: string }[] = []
  const sessions: AgentSessions = {
    budget: async (token) => {
      did.push(`budget ${token.slice(0, 10)}`)
      return {
        monthlyUsd: 10,
        remainingUsd: options.remainingUsd === undefined ? 9.6 : options.remainingUsd,
        resetsAt: '2026-10-01T07:00:00.000Z',
      }
    },
    start: async (token, projectId, name, opts) => {
      if (options.startRefused !== undefined) throw options.startRefused
      const refused = options.startFails?.(startsAsked++)
      if (refused !== undefined) throw refused
      sessionsStarted++
      sessionStarts.push({ token, options: opts })
      did.push(`startAgentSession ${projectId.slice(0, 4)} ${name}`)
      return {
        sessionId: `${options.sessionIds ?? 'session'}-${sessionsStarted}`,
        key: `sk-test-key-${sessionsStarted}`,
        baseUrl: GATEWAY,
        models: options.modelsOf?.(sessionsStarted - 1) ??
          options.models ?? ['default-chat', 'default-chat-large', 'default-embed'],
        expiresAt: '2026-09-28T23:00:00.000Z',
        capUsd: 2,
      }
    },
    end: async (_token, sessionId) => {
      ended.push(sessionId)
      did.push(`endAgentSession ${sessionId}`)
    },
    list: async () =>
      Array.from({ length: sessionsStarted }, (_, i) => ({
        id: `${options.sessionIds ?? 'session'}-${i + 1}`,
        spentUsd: options.spent?.[i] === undefined ? 0.1 : options.spent[i]!,
        endReason: options.endReason?.(i) ?? null,
        models: options.narrowed?.(i) ??
          options.modelsOf?.(i) ??
          options.models ?? ['default-chat', 'default-chat-large', 'default-embed'],
      })),
  }

  const attempts: { baseCommit: string; message: string; changes: Change[] }[] = []
  const commits: { baseCommit: string; message: string; changes: Change[] }[] = []
  let trees = 0
  const fileReads = new Map<string, number>()
  const source: Source = {
    tree: async (token) => {
      trees++
      did.push(`getTree ${token.slice(0, 10)}`)
      const sha = (await options.tree?.(trees))?.commitSha ?? BASE
      return {
        commitSha: sha,
        paths: Object.keys({ ...FILES, ...options.files }).map((path) => ({
          path,
          size: 1,
          binary: false,
        })),
        truncated: false,
      }
    },
    file: async (_token, _project, path) => {
      fileReads.set(path, (fileReads.get(path) ?? 0) + 1)
      did.push(`getFile ${path}`)
      options.fileRead?.(path, fileReads.get(path)!)
      const landed = commits
        .flatMap((c) => c.changes)
        .filter((c) => c.path === path)
        .at(-1)
      if (landed?.op === 'write') return { content: landed.content }
      const content = { ...FILES, ...options.files }[path]
      return content === undefined ? { unreadable: 'not-found' } : { content }
    },
    commit: async (_token, _project, body, sent = []) => {
      attempts.push(body)
      // As the real one records them: the dry run, then the commit.
      const paths = body.changes.map((c) => c.path)
      sent.push({ dryRun: true, baseCommit: body.baseCommit, paths })
      options.commit?.(attempts.length, body)
      sent.push({ dryRun: false, baseCommit: body.baseCommit, paths })
      commits.push(body)
      did.push(`createCommit ${body.baseCommit.slice(0, 7)}`)
      return {
        commitSha: `c${commits.length}`.padEnd(40, '0'),
        changed: body.changes.map((c) => ({ path: c.path, status: 'added' as const })),
        warnings: [],
        sensitive: options.sensitive?.(commits.length) ?? [],
        sinceApproved: options.sinceApproved?.(commits.length) ?? null,
      }
    },
  }

  const started: Build[] = []
  const buildStatus = new Map<string, Build['status']>()
  const builds: Builds = {
    start: async (_token, _project, commitSha) => {
      const build = {
        id: `build-${started.length + 1}`,
        commitSha,
        status: 'pending' as const,
        error: null,
      }
      started.push(build)
      did.push(`startBuild ${commitSha.slice(0, 7)}`)
      if (options.autoBuild === true)
        setTimeout(() => emit('build.succeeded', { buildId: build.id }), 1)
      return build
    },
    get: async (_token, buildId) => {
      did.push(`getBuild ${buildId}`)
      const build = started.find((b) => b.id === buildId)!
      return {
        ...build,
        status: buildStatus.get(buildId) ?? 'running',
        error:
          buildStatus.get(buildId) === 'failed'
            ? 'BUILD_FAILED: build failed (exit 1)'
            : null,
      }
    },
    log: async (_token, buildId) => {
      did.push(`getBuildLog ${buildId}`)
      return LOG
    },
  }

  const deployed: Instance[] = []
  const releasesMade: { buildId: string; summary: string }[] = []
  const releases: Releases = {
    create: async (_token, _project, buildId, summary) => {
      releasesMade.push({ buildId, summary })
      did.push(`createRelease ${buildId}`)
      return { id: `release-${releasesMade.length}` }
    },
    sandbox: async () => SANDBOX,
    deploy: async (_token, projectId, releaseId) => {
      did.push(`deploy ${projectId.slice(0, 4)} ${releaseId}`)
      const n = deployed.length + 1
      const instance = (await options.deploy?.(releaseId, n)) ?? {
        id: `instance-${n}`,
        releaseId,
        state: 'healthy' as const,
      }
      deployed.push(instance)
      return instance
    },
  }

  const outputs: string[] = []
  const INCIDENT: Omit<Incident, 'id' | 'instanceId' | 'releaseId'> = {
    exitReason: 'the process exited with code 1',
    failedCheck: 'readiness: GET /healthz … the edge last answered 0 after 87 attempt(s)',
    logTail:
      "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/missing.js' imported from /app/server.js",
    diffSinceHealthy: '+ import ./missing.js',
    prompt: 'The app could not start: a module it imports is missing.',
  }
  const instances: Instances = {
    list: async (_token, environmentId) => {
      did.push(`listInstances ${environmentId === ENV ? 'sandbox' : environmentId}`)
      return (
        options.listInstances?.() ??
        deployed.map((i) => ({ ...i, serving: i.state === 'healthy' }))
      )
    },
    output: async (_token, _project, instanceId) => {
      outputs.push(instanceId)
      did.push(`getInstanceOutput ${instanceId}`)
      return { lines: ['proof app listening'], failure: null }
    },
    incidents: async () =>
      deployed
        .filter((i) => i.state === 'failed')
        .map((i, n) => ({
          ...INCIDENT,
          id: `incident-${n + 1}`,
          instanceId: i.id,
          releaseId: i.releaseId,
        })),
    incident: async (_token, _project, environment, incidentId) => {
      did.push(`listIncidents ${environment} ${incidentId}`)
      return options.incident?.(environment, incidentId)
    },
  }

  const secretsSet: { token: string; projectId: string; name: string; value: string }[] =
    []
  const secrets: Secrets = {
    setInSandbox: async (token, projectId, name, value) => {
      secretsSet.push({ token, projectId, name, value })
      did.push(`setAppSecret ${name}`)
    },
  }
  const members: Members = {
    instructor: async () => ({ puid: 'ins000001', email: 'alice@ubc.ca' }),
  }
  const projects: Projects = {
    read: async () => PROJECT,
    launched: async () => {
      did.push('getProject')
      return (
        (options.launchedAt === undefined
          ? '2026-09-18T22:30:00.000Z'
          : options.launchedAt()) !== null
      )
    },
    knowledgePack: async () => ({
      text: '## AGENTS.md\n\nThe stack is fixed.',
      optional: options.optional ?? [],
      installed: options.installed ?? [],
    }),
  }

  const watches: {
    token: string
    handlers: Parameters<ProjectStream['watch']>[2]
    closed: boolean
  }[] = []
  const stream: ProjectStream = {
    watch(token, _project, handlers) {
      const watch = { token, handlers, closed: false }
      watches.push(watch)
      return { ready: Promise.resolve(), close: () => void (watch.closed = true) }
    },
  }
  let signInChecks = 0
  let events = 0
  /** A platform event on the round's open stream. */
  const emit = (type: string, detail: Record<string, unknown>) => {
    const open = watches.filter((w) => !w.closed).at(-1)
    open?.handlers.event({
      id: `event-${++events}`,
      type,
      subject: 'project:x',
      detail,
      at: new Date().toISOString(),
      actor: null,
    })
  }

  const rounds = createRounds({
    store,
    hub,
    work,
    tokens,
    sessions,
    source,
    builds,
    releases,
    instances,
    secrets,
    members,
    stream,
    projects,
    details: {
      asked: async (token) => {
        did.push(`getSpec ${token.slice(0, 10)}`)
        return options.asked?.() ?? { commitSha: BASE, attributes: [] }
      },
      registered: async (token) => {
        did.push(`getLaunchRecords ${token.slice(0, 10)}`)
        return options.registered?.() ?? null
      },
    },
    signIn: {
      starts: async (url) => {
        signInChecks++
        did.push(`signIn ${url}`)
        return options.signIn?.(signInChecks) ?? 'ok'
      },
    },
    trace: storeTrace(store),
    now: options.now ?? (() => new Date()),
    ...(options.waits === undefined ? {} : { waits: options.waits }),
    ...(options.fellBack === undefined ? {} : { fellBack: options.fellBack }),
    modelFor: (session, onAnswer, signal, onHeaders) => {
      models.push(session)
      return (
        options.modelFor?.(session, onAnswer, signal, onHeaders) ??
        model.bound(onAnswer, onHeaders)
      )
    },
  })

  return {
    store,
    hub,
    tokens,
    rounds,
    file: where,
    did,
    frames,
    model,
    sessionStarts,
    ended,
    models,
    attempts,
    commits,
    started,
    buildStatus,
    deployed,
    releasesMade,
    outputs,
    secretsSet,
    watches,
    emit,
    trees: () => trees,
  }
}

type H = ReturnType<typeof harness>

/** A conversation whose plan is agreed and committed: moment 5 is over. */
function agreed(h: H) {
  h.store.rememberPerson(ALICE)
  const conversation = h.store.createConversation(ALICE.id, WORDS)
  h.store.addMessage(conversation.id, 'we', { kind: 'project', project: PROJECT })
  h.store.savePlan(conversation.id, PLAN)
  h.store.addMessage(conversation.id, 'person', {
    kind: 'agreed',
    version: 1,
    answers: { late: 'It closes at the deadline.' },
    commitSha: BASE,
    sent: [],
  })
  const made = h.store.setState(conversation.id, 'agreed', { projectId: PROJECT.id })
  h.hub.subscribe(made.id, (frame) => h.frames.push(frame))
  return made
}

const viewOf = (h: H, id: string): RoundView | null => roundOf(h.store, id)
const stepOf = (h: H, id: string, key: string) =>
  viewOf(h, id)?.steps.find((s) => s.key === key)
const stateOf = (h: H, id: string) => h.store.getConversation(id, ALICE.id)?.state
const said = (h: H, id: string) =>
  h.store.listMessages(id).map((m) => ({ from: m.from, ...(m.body as object) })) as {
    from: string
    kind: string
    [key: string]: unknown
  }[]
/** Every user message the lead was sent, one string per call. */
const leadPrompts = (h: H) =>
  h.model.calls
    .filter((c) => c.agent === 'lead')
    .map((c) => c.messages.map((m) => m.content).join('\n'))

async function startedRound(options: Options) {
  const h = harness(options)
  const conversation = agreed(h)
  h.tokens.put(conversation.id, TOKEN)
  h.rounds.start(conversation, TOKEN)
  return { h, id: conversation.id, conversation }
}

async function untilStatus(h: H, id: string, status: RoundView['status']) {
  await until(
    () => viewOf(h, id)?.status === status,
    () => ({ view: viewOf(h, id), did: h.did }),
  )
}

/** A whole round, straight through: read, commit, done; built, deployed healthy, answered. */
const STRAIGHT: Script = { lead: [read('server.js'), commit(), done()] }

describe('the five steps, each on its own signal (Decision 5)', () => {
  it('ticks each step on its signal, never before, and ends built with the session ended', async () => {
    const deploy = held<Instance>()
    const { h, id } = await startedRound({
      script: STRAIGHT,
      deploy: () => deploy.promise,
    })

    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    // Writing the pages ticked on done after a landed commit; holds on its own check.
    expect(stepOf(h, id, 'pages')?.state).toBe('done')
    expect(stepOf(h, id, 'holds')?.state).toBe('done')
    expect(stepOf(h, id, 'build')?.state).toBe('now')
    expect(h.started[0]?.commitSha).toBe('c1'.padEnd(40, '0'))

    // Another build's success is not this build's.
    h.emit('build.succeeded', { buildId: 'build-99' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(stepOf(h, id, 'build')?.state).toBe('now')
    expect(h.releasesMade).toEqual([])

    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => stepOf(h, id, 'draft')?.state === 'now',
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.state).toBe('done')
    // The version's summary is the round's one account.
    expect(h.releasesMade).toEqual([{ buildId: 'build-1', summary: ACCOUNT }])

    // The deploy answered before the instance was healthy: draft waits for ITS instance.
    deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'starting' })
    await until(
      () => h.deployed.length === 1,
      () => h.did,
    )
    h.emit('instance.healthy', { instanceId: 'instance-66' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(stepOf(h, id, 'draft')?.state).toBe('now')
    expect(h.outputs).toEqual([])

    h.deployed[0]!.state = 'healthy'
    h.emit('instance.healthy', { instanceId: 'instance-1' })
    await untilStatus(h, id, 'done')

    const view = viewOf(h, id)!
    expect(view.steps.map((s) => s.state)).toEqual([
      'done',
      'done',
      'done',
      'done',
      'done',
    ])
    expect(view.line).toBe('The pages are written.')
    expect(view.draft).toEqual({
      address: SANDBOX.url,
      serving: true,
      lastAttempt: 'healthy',
    })
    expect(h.outputs).toEqual(['instance-1'])
    expect(stateOf(h, id)).toBe('built')
    expect(h.ended).toEqual(['session-1'])
    expect(h.watches.every((w) => w.closed)).toBe(true)
    // The round folds into the conversation as one line (Decision 16).
    expect(said(h, id).at(-1)).toMatchObject({
      from: 'we',
      kind: 'built',
      round: 1,
      line: 'The pages are written.',
    })
    // Its steps travel whole in RoundView: never as F2's step frames.
    expect(h.frames.filter((f) => f.kind === 'step')).toEqual([])
    const last = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(last?.kind === 'state' && last.round?.status).toBe('done')
  })

  it("the line under Writing the pages is each commit's, while the lead works; done's replaces it (moment 6: a line now)", async () => {
    const next = held<unknown>()
    const last = held<unknown>()
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit(),
          () => next.promise,
          commit([write('public/post.html', PAGE)], {
            line: 'Writing the page they post on.',
          }),
          () => last.promise,
        ],
      },
      autoBuild: true,
    })
    await until(
      () => h.commits.length === 1,
      () => h.did,
    )
    await until(
      () => viewOf(h, id)?.line === 'Writing the page students post on.',
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'pages')?.state).toBe('now')

    next.resolve(read('server.js'))
    await until(
      () => h.commits.length === 2,
      () => h.did,
    )
    await until(
      () => viewOf(h, id)?.line === 'Writing the page they post on.',
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'pages')?.state).toBe('now')

    last.resolve(done())
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.line).toBe('The pages are written.')
  })

  it('the lead’s view is the capable model’s, 120,000, when its session lists default-chat-large, and 48,000 on any other (Rich, sitting 6)', async () => {
    const BIG = {
      'routes/a.js': `// a\n${'a'.repeat(30_000)}\n`,
      'routes/b.js': `// b\n${'b'.repeat(30_000)}\n`,
      'routes/c.js': `// c\n${'c'.repeat(30_000)}\n`,
    }
    const script = {
      lead: [
        read('routes/a.js', 'routes/b.js', 'routes/c.js'),
        read('server.js'),
        commit(),
        done(),
      ],
    }
    const { h, id } = await startedRound({ script, files: BIG, autoBuild: true })
    await until(
      () => leadPrompts(h).length >= 2,
      () => h.did,
    )
    for (const content of Object.values(BIG)) expect(leadPrompts(h)[1]).toContain(content)
    const { h: onprem, id: onpremId } = await startedRound({
      script,
      files: BIG,
      autoBuild: true,
      models: ['default-chat-onprem', 'default-embed'],
    })
    await until(
      () => leadPrompts(onprem).length >= 2,
      () => onprem.did,
    )
    expect(leadPrompts(onprem)[1]).toMatch(
      /Read or written, and not shown for want of room: /,
    )
    expect(
      Object.values(BIG).filter((c) => leadPrompts(onprem)[1]!.includes(c)).length,
    ).toBeLessThan(3)
    // Both rounds end before the test does: a round left running writes to a store its cleanup closed.
    await untilStatus(h, id, 'done')
    await untilStatus(onprem, onpremId, 'done')
  })

  it('each file a read asks for is traced by its path, never its content: a loop of reads can be seen (sitting 6, the real walk)', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js', 'public/weeks.html'),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const entries = h.store.listTrace(h.store.latestRun(id)!.id).map((t) => t.entry)
    const reads = entries
      .map((e) => e as { kind: string; operation?: string; named?: string | null })
      .filter((e) => e.kind === 'platform' && e.operation === 'getFile')
      .map((e) => e.named)
    expect(reads).toEqual(['server.js', 'public/weeks.html', 'server.js'])
    expect(JSON.stringify(entries)).not.toContain('express')
  })

  it("another name in manifest.yaml is never sent, and the lead is told the app's own (381F-2DC7)", async () => {
    const named = (name: string) =>
      commit([
        { op: 'write', path: 'manifest.yaml', content: `manifest: 1\nname: ${name}\n` },
      ])
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('manifest.yaml'),
          named('post-reflections-now'),
          named('reading-responses'),
          done(),
        ],
      },
      files: { 'manifest.yaml': 'manifest: 1\nname: reading-responses\n' },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts[0]).toContain("The app's name in manifest.yaml is reading-responses.")
    expect(prompts[2]).toContain("manifest.yaml's name must be exactly reading-responses")
    expect(JSON.stringify(h.commits)).not.toContain('post-reflections-now')
  })

  it('an answer that was not one of the moves costs a move and is told, and the round goes on', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          new ModelError('MODEL_ANSWER_INVALID'),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toMatch(/Your answer was not one of the moves/)
  })

  /** Neither is a move: the first is no kind of ours, the second a line past its length. */
  const NO_MOVE = { move: { kind: 'zanzibar-9917' } }
  const LONG_LINE = done('zanzibar-9917 '.repeat(100))

  it('why an answer was refused twice is in the trace, in our words alone; the next move is told once, as before', async () => {
    const { h, id } = await startedRound({
      script: { lead: [NO_MOVE, LONG_LINE, read('server.js'), commit(), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const entries = h.store.listTrace(h.store.latestRun(id)!.id).map((t) => t.entry)
    expect(entries.filter((e) => (e as { kind: string }).kind === 'answer')).toEqual([
      {
        kind: 'answer',
        agent: 'lead',
        refused:
          'these parts do not fit the form: move.kind (invalid_union); then: these parts do not fit the form: move.line (too_big)',
      },
    ])
    const told = leadPrompts(h)[1]!
    expect(told.match(/Your answer was not one of the moves/g)).toHaveLength(1)
    expect(told).not.toContain('You have answered this once already')
    expect(JSON.stringify(dumpAll(h.file))).not.toContain('zanzibar')
  })

  it('answers refused to the move limit: the problem keeps why', async () => {
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 80 }, () => NO_MOVE) },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({
        code: 'ROUND_MOVES',
        reason: 'these parts do not fit the form: move.kind (invalid_union)',
      }),
    ])
  })

  it('a request the provider refused (FE-34, a 422) is the round’s refusal at once: one call, never re-asked to the move limit', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          new ModelError('MODEL_ANSWER_INVALID', 422),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({
      kind: 'refused',
      code: 'MODEL_ANSWER_INVALID',
    })
    expect(leadPrompts(h)).toHaveLength(1)
  })

  it('the sign-in specialist’s request refused (FE-34, a 422): the round’s refusal, never "ask it again"', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          {
            move: {
              kind: 'ask_cwl',
              brief: {
                whoGetsIn: 'Anyone with a CWL.',
                youSee: 'Every response.',
                studentsSee: 'Their own.',
                namedEmails: [],
              },
            },
          },
          read('server.js'),
          done(),
        ],
        cwl: [new ModelError('MODEL_ANSWER_INVALID', 422)],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({
      kind: 'refused',
      code: 'MODEL_ANSWER_INVALID',
    })
    expect(leadPrompts(h)).toHaveLength(1)
  })

  it("the specialist's proposal stays in the lead's view across a read, and leaves once committed (the real platform's ping-pong)", async () => {
    const STAFF = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: [] }),
    )
    const { h, id } = await startedRound({
      script: {
        lead: [
          {
            move: {
              kind: 'ask_cwl',
              brief: {
                whoGetsIn: 'Anyone with a CWL.',
                youSee: 'Every response.',
                studentsSee: 'Their own.',
                namedEmails: [],
              },
            },
          },
          read('server.js'),
          commit([STAFF], {
            line: 'Setting who is staff.',
            account: 'Only you see every response',
          }),
          done(),
        ],
        cwl: [{ changes: [STAFF], summary: 'Only you see every response.' }],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts).toHaveLength(4)
    // After the read, the proposal is still there to commit.
    expect(prompts[2]).toMatch(/proposal, not yet committed/i)
    expect(prompts[2]).toContain('{"puids":["ins000001"],"emails":[]}')
    // Committed: it leaves.
    expect(prompts[3]).not.toMatch(/not yet committed/i)
  })

  it("a proposed file already as it is leaves the proposal, and once all of it is in place the lead is told it is settled (the real platform's recommits)", async () => {
    const STAFF = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: [] }),
    )
    const ASK_CWL = {
      move: {
        kind: 'ask_cwl',
        brief: {
          whoGetsIn: 'Anyone with a CWL.',
          youSee: 'Every response.',
          studentsSee: 'Their own.',
          namedEmails: [],
        },
      },
    }
    const { h, id } = await startedRound({
      script: {
        lead: [ASK_CWL, commit([STAFF]), read('server.js'), commit(), done()],
        cwl: [{ changes: [STAFF], summary: 'Only you see every response.' }],
      },
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts[1]).toMatch(/proposal, not yet committed/i)
    expect(prompts[2]).not.toMatch(/proposal, not yet committed/i)
    expect(prompts[2]).toMatch(/specialist's proposal is committed/i)
    expect(prompts[3]).toMatch(/specialist's proposal is committed/i)
  })

  it('the questions it asked this round stay in its view, with what we went on with, so it never asks them again', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          ask('When do posts close?', 'No deadline until you give one.'),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    for (const prompt of prompts.slice(2)) {
      expect(prompt).toMatch(/What you have asked this round/)
      expect(prompt).toContain('When do posts close?')
      expect(prompt).toContain('No deadline until you give one.')
    }
    expect(prompts[0]).not.toMatch(/What you have asked this round/)
  })

  it("What changed is done's one account (Rich); the exact changes are each commit's account, then its files, in order", async () => {
    const thinking = held<unknown>()
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('public/weeks.html', PAGE)], {
            account: 'One page listing the weeks.',
          }),
          // F4's `unread`: server.js is already in the app, so it is read before it is rewritten.
          read('server.js'),
          commit(
            [
              write('config/staff.json', '{"puids":["ins000001"],"emails":[]}'),
              write('server.js', FILES['server.js']! + '// staff\n'),
            ],
            { account: 'The rule about who sees what.' },
          ),
          () => thinking.promise,
        ],
      },
      autoBuild: true,
    })
    // While it writes, nothing is said to have changed yet: the exact changes grow commit by commit.
    await until(
      () => (stepOf(h, id, 'pages')?.exact?.length ?? 0) === 5,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'pages')?.changed).toBeNull()
    thinking.resolve(
      done('The pages are written.', null, 'Students post on a weekly page.'),
    )
    await untilStatus(h, id, 'done')
    expect(stepOf(h, id, 'pages')?.changed).toBe('Students post on a weekly page.')
    expect(stepOf(h, id, 'pages')?.exact).toEqual([
      'One page listing the weeks.',
      'public/weeks.html',
      'The rule about who sees what.',
      'config/staff.json',
      'server.js',
    ])
  })

  it('Writing the pages stays now on a done with nothing committed: the lead is told, and ticks after a commit lands', async () => {
    const { h, id } = await startedRound({
      script: { lead: [done(), commit(), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts).toHaveLength(3)
    expect(prompts[1]).toMatch(/nothing (is|has been) committed/i)
    expect(h.started).toHaveLength(1)
  })

  it('Checking it holds together: an import that names no file sends the lead back, before any build', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('routes/posts.js', "import { x } from './missing.js'\n")]),
          done(),
          commit([write('routes/posts.js', 'export const posts = []\n')]),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts[2]).toContain('./missing.js')
    expect(h.started).toHaveLength(1)
    expect(h.started[0]?.commitSha).toBe('c2'.padEnd(40, '0'))
  })

  it('a lead that keeps writing an import that holds nothing is bounded by its 40 moves, never sent back for ever (Review Focus 2)', async () => {
    const broken = commit([
      write('routes/posts.js', "import { x } from './missing.js'\n"),
    ])
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 30 }, () => [broken, done()]).flat() },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(leadPrompts(h)).toHaveLength(40)
    expect(h.started).toEqual([])
  })

  it('starts by itself on a session of $2 and 240 minutes, with the most capable model it lists', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    expect(h.sessionStarts).toEqual([
      { token: TOKEN, options: { capUsd: 2, durationMinutes: 240 } },
    ])
    expect(h.models).toEqual([
      { key: 'sk-test-key-1', baseUrl: GATEWAY, model: 'default-chat-large' },
    ])
    expect(h.store.latestRun(id)).toMatchObject({
      round: 1,
      sessionIds: ['session-1'],
      model: 'default-chat-large',
    })
    expect(stateOf(h, id)).toBe('building')
  })
})

describe('three tries, then ask (Decision 7)', () => {
  const failing: Script = {
    lead: [commit(), done(), commit(), done(), commit(), done(), commit(), done()],
    explaining: [EXPLAINED, EXPLAINED, EXPLAINED],
  }

  async function failBuild(h: H, n: number) {
    await until(
      () => h.started.length === n,
      () => h.did,
    )
    h.buildStatus.set(`build-${n}`, 'failed')
    h.emit('build.failed', { buildId: `build-${n}`, reason: 'npm ci failed' })
  }

  it("W8 (the review's I1): sent back by a failed build, the lead is told what failed after its commits until one lands, and a done before then says so", async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          commit(),
          done(),
          read('routes/weeks.js'),
          done(),
          commit(),
          done(),
        ],
        explaining: [EXPLAINED],
      },
    })
    await failBuild(h, 1)
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    const prompts = leadPrompts(h)
    // After the read that follows the failure: still said, below what it committed.
    expect(prompts[4]).toMatch(/What you have committed this round/)
    expect(prompts[4]).toMatch(
      /^Since your last commit, this failed, and nothing is committed after it:$/m,
    )
    expect(prompts[4]).toContain('Building it failed.')
    // A done before a commit lands is told why, never "nothing is committed yet".
    expect(prompts[5]).toContain(
      'Nothing is committed since it failed: fix it with a commit, then answer done.',
    )
    expect(prompts[5]).not.toContain('Nothing is committed yet in this round')
    // A commit landed: the failure leaves the view.
    expect(prompts[6]).not.toMatch(/Since your last commit, this failed/)
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
  })

  it("W8 (the review's I1): Carry on after three failed builds tells the lead what failed last, though its last move is none", async () => {
    const { h, id } = await startedRound({ script: failing })
    await failBuild(h, 1)
    await failBuild(h, 2)
    await failBuild(h, 3)
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => leadPrompts(h).length >= 7,
      () => h.did,
    )
    const after = leadPrompts(h)[6]!
    expect(after).toContain('Your last move: none yet.')
    expect(after).toMatch(
      /^Since your last commit, this failed, and nothing is committed after it:$/m,
    )
    expect(after).toContain('Building it failed.')
    await until(
      () => h.started.length === 4,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-4' })
    await untilStatus(h, id, 'done')
  })

  it('three failed builds: needs you, with the note, the tries, the exact words, and whether anything is serving', async () => {
    const { h, id } = await startedRound({ script: failing })
    await failBuild(h, 1)
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    // The explaining agent's sentence is the one line in the conversation.
    expect(said(h, id).filter((m) => m.kind === 'explained')).toEqual([
      { from: 'we', kind: 'explained', round: 1, step: 'build', ...EXPLAINED },
    ])
    expect(stepOf(h, id, 'build')).toMatchObject({ tries: 1, note: EXPLAINED.note })
    // The lead was given the platform's words and the explanation.
    expect(leadPrompts(h)[2]).toContain('npm error Missing: marked@14.1.0 from lock file')
    expect(leadPrompts(h)[2]).toContain(EXPLAINED.sentence)

    await failBuild(h, 2)
    await failBuild(h, 3)
    await untilStatus(h, id, 'needs-you')
    const view = viewOf(h, id)!
    expect(view.needs).toEqual({ kind: 'tries', step: 'build', servingBefore: false })
    expect(view.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(stepOf(h, id, 'build')).toMatchObject({
      state: 'halted',
      tries: 3,
      note: EXPLAINED.note,
      exact: expect.arrayContaining([LOG[1]]),
    })
    expect(stateOf(h, id)).toBe('building')
    // The session is kept for Try a different way: never a new one without asking.
    expect(h.ended).toEqual([])

    // Try a different way: the count starts again, and the lead is told what failed.
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN, 'different')
    await until(
      () => h.started.length === 4,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
    const after = leadPrompts(h)[6]!
    expect(after).toMatch(/trying a different way/i)
    // A later round of a first build still shows what they first wrote.
    expect(after).toContain(
      `What they first wrote, in their words. Where the plan differs, the plan wins, and what the plan leaves out was left out on purpose:\n${WORDS}\n`,
    )
    expect(after.match(/could not be put together/g)?.length).toBeGreaterThanOrEqual(3)
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('a failed draft: the incident is read, the lead is given its words and its prompt, and the step says it failed', async () => {
    let failures = 1
    const { h, id } = await startedRound({
      script: { lead: [commit(), done(), commit(), done()], explaining: [EXPLAINED] },
      deploy: (releaseId, n) => ({
        id: `instance-${n}`,
        releaseId,
        state: failures-- > 0 ? 'failed' : 'healthy',
      }),
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'draft')).toMatchObject({ tries: 1, note: EXPLAINED.note })
    const prompt = leadPrompts(h)[2]!
    expect(prompt).toContain('ERR_MODULE_NOT_FOUND')
    expect(prompt).toContain('The app could not start: a module it imports is missing.')
    expect(viewOf(h, id)?.draft).toMatchObject({ lastAttempt: 'failed', serving: false })
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.draft).toMatchObject({ lastAttempt: 'healthy', serving: true })
  })
})

describe('m55: a deploy cut before it answered', () => {
  it('Carry on adopts the instance it made on the draft address, and never deploys the release again', async () => {
    const MADE = {
      id: 'instance-9',
      releaseId: 'release-1',
      state: 'healthy' as const,
      serving: true,
    }
    let made = false
    const { h, id } = await startedRound({
      script: { lead: [commit(), done()] },
      deploy: (_releaseId, n) => {
        // The platform made it; our deadline cut the answer.
        made = true
        if (n === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return { id: `instance-${n}`, releaseId: 'release-1', state: 'healthy' }
      },
      listInstances: () => (made ? [MADE] : []),
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(1)
    expect(h.outputs).toEqual(['instance-9'])
  })

  it('none made: Carry on deploys it', async () => {
    let tries = 0
    const { h, id } = await startedRound({
      script: { lead: [commit(), done()] },
      deploy: () => {
        // Its first try made nothing, so the harness counts no instance: count the tries here.
        if (++tries === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return { id: `instance-${tries}`, releaseId: 'release-1', state: 'healthy' }
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(2)
  })
})

describe('m204: a commit that landed with its answer lost', () => {
  it('its recommit, refused as leaving every file as it was while the head has moved since the round last knew it, counts as landed: done ends the round', async () => {
    const { h, id } = await startedRound({
      script: { lead: [commit(), commit(), done()] },
      tree: (n) => ({ commitSha: (n === 1 ? 'a' : 'b').repeat(40) }),
      commit: (n) => {
        // The platform wrote the first; its answer never reached us.
        if (n === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        if (n === 2) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'platform' })
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.attempts).toHaveLength(2)
    // Kept with the run as the lead's, at the head it found.
    expect(h.store.latestRun(id)?.detail?.committed).toEqual([
      expect.objectContaining({ sha: 'b'.repeat(40) }),
    ])
    expect(h.started.map((build) => build.commitSha)).toEqual(['b'.repeat(40)])
  })

  it('refused so with the head where the round last knew it, nothing landed: done is still sent back', async () => {
    const { h } = await startedRound({
      script: { lead: [commit(), done()] },
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length >= 3,
      () => h.did,
    )
    expect(leadPrompts(h)[2]).toContain(
      'Nothing is committed yet in this round: write the pages as commits first, then answer done.',
    )
  })
})

describe('someone else changed the app (SOURCE_CONFLICT)', () => {
  it('the tree is read again, and the lead redoes its commit on the new base; three is needs you', async () => {
    const { h, id } = await startedRound({
      script: { lead: [commit(), commit(), commit()] },
      tree: (n) => ({ commitSha: `${n}`.repeat(40) }),
      commit: () => {
        throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'conflict' })
    // Rich: a conflict is no try on the pages; the person sees nothing unless it is three.
    expect(stepOf(h, id, 'pages')?.tries).toBe(0)
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(h.trees()).toBe(3)
    expect(h.attempts.map((c) => c.baseCommit)).toEqual([
      '1'.repeat(40),
      '2'.repeat(40),
      '3'.repeat(40),
    ])
    expect(leadPrompts(h)[1]).toMatch(/someone else changed/i)
  })

  it('W8: after it, no file is shown as it was (none is as it is now) until it is read again; a commit before it is still said', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [read('server.js'), commit(), commit(), read('routes/weeks.js'), done()],
      },
      tree: (n) => ({ commitSha: `${n}`.repeat(40) }),
      commit: (n) => {
        if (n === 2) throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    // Before it: the file read, and the page committed.
    expect(prompts[2]).toContain('--- server.js')
    expect(prompts[2]).toContain(`--- public/weeks.html\n${PAGE}`)
    // After it: neither, though the commit before it is still in the app, and said.
    expect(prompts[3]).toMatch(/someone else changed/i)
    expect(prompts[3]).not.toContain('--- server.js')
    expect(prompts[3]).not.toContain('--- public/weeks.html')
    expect(prompts[3]).toMatch(
      /^- c100000: One page listing the weeks \(public\/weeks\.html\)$/m,
    )
    // Read again, it is shown again.
    expect(prompts[4]).toContain('--- routes/weeks.js')
  })
})

describe('the money and the clock (Decision 9)', () => {
  it("the session's cap: needs the checkpoint, and no new session until Carry on; then one, and it resumes at its step", async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          new ModelError('MODEL_BUDGET_EXHAUSTED', 429),
          commit(),
          done(),
        ],
      },
      remainingUsd: 4,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'checkpoint',
      capUsd: 2,
      monthLeftUsd: 4,
    })
    expect(viewOf(h, id)?.reference).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.sessionStarts).toHaveLength(1)

    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => h.started.length === 1,
      () => viewOf(h, id),
    )
    expect(h.sessionStarts).toHaveLength(2)
    expect(h.store.latestRun(id)?.sessionIds).toEqual(['session-1', 'session-2'])
    // It carried on writing the pages: the read before the checkpoint is still its last move.
    expect(leadPrompts(h)[2]).toContain('Your last move (read)')
  })

  it('the month spent: needs the month, with when it comes back', async () => {
    const { h, id } = await startedRound({
      script: { lead: [new ModelError('MODEL_BUDGET_EXHAUSTED', 429)] },
      remainingUsd: 0,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'month',
      resetsAt: '2026-10-01T07:00:00.000Z',
    })
  })

  it("m126: a start refused for the month (its budget read seconds stale) needs the month, from the refusal's own limit, never the checkpoint", async () => {
    const ID = '1f758a00-2575-409b-bf48-dfbc4218b118'
    const { h, id } = await startedRound({
      script: STRAIGHT,
      // The read before the start and the read after it both say there is money (cached).
      remainingUsd: 4,
      startRefused: new ModelError('MODEL_BUDGET_EXHAUSTED', 409, null, ID, {
        amountUsd: 10,
        resetsAt: '2026-11-01T07:00:00.000Z',
      }),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'month',
      resetsAt: '2026-11-01T07:00:00.000Z',
    })
    const reference = viewOf(h, id)?.reference
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({
        reference,
        code: 'MODEL_BUDGET_EXHAUSTED',
        platform_request_id: ID,
      }),
    ])
  })

  it("m126: the start's limit names no reset: the month says the budget read's", async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      remainingUsd: 4,
      startRefused: new ModelError('MODEL_BUDGET_EXHAUSTED', 409, null, null, {
        amountUsd: 10,
        resetsAt: null,
      }),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'month',
      resetsAt: '2026-10-01T07:00:00.000Z',
    })
  })

  it("the session's clock: an expired key mid-round is the same checkpoint", async () => {
    const { h, id } = await startedRound({
      script: { lead: [read('server.js'), new ModelError('MODEL_KEY_REFUSED', 401)] },
      remainingUsd: 4,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'checkpoint',
      capUsd: 2,
      monthLeftUsd: 4,
    })
  })

  it('40 moves in one step: needs you, never more (Review Focus 2)', async () => {
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 45 }, () => read('server.js')) },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(leadPrompts(h)).toHaveLength(40)
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('the same refusal three times in a row: needs you as moves', async () => {
    const docker = commit([write('Dockerfile', 'FROM node')])
    const { h, id } = await startedRound({
      script: { lead: [docker, docker, docker, done()] },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(leadPrompts(h)).toHaveLength(3)
  })
})

describe('Stop (Review Focus 4)', () => {
  it('mid-build: the session is ended, the run is stopped, and nothing is deployed after it', async () => {
    const { h, id, conversation } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await untilStatus(h, id, 'stopped')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.ended).toEqual(['session-1'])
    expect(h.releasesMade).toEqual([])
    expect(h.deployed).toEqual([])
    expect(stateOf(h, id)).toBe('building')
    // Twice is once.
    h.rounds.stop(conversation)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.ended).toEqual(['session-1'])
  })

  it('pressed while the lead thinks: stopped at once, its session ended at once, and the move it then answers never runs', async () => {
    const thinking = held<unknown>()
    const { h, id, conversation } = await startedRound({
      script: { lead: [read('server.js'), () => thinking.promise] },
    })
    await until(
      () => h.model.calls.filter((c) => c.agent === 'lead').length === 2,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.ended).toEqual(['session-1'])
    thinking.resolve(commit())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.attempts).toEqual([])
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(stateOf(h, id)).toBe('building')
  })

  it('pressed while deploy is in flight: the run is still stopped when deploy answers, and nothing after it runs', async () => {
    const deploy = held<Instance>()
    const { h, id, conversation } = await startedRound({
      script: STRAIGHT,
      deploy: () => deploy.promise,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.did.some((d) => d.startsWith('deploy')),
      () => h.did,
    )
    h.rounds.stop(conversation)
    deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'healthy' })
    await untilStatus(h, id, 'stopped')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.outputs).toEqual([])
    expect(h.ended).toEqual(['session-1'])
  })

  it('minors m144: its app deleted while the round still ends (our DELETE stops it, then forgets its rows): it ends quietly, nothing written, nothing reported', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const deploy = held<Instance>()
      const { h, id, conversation } = await startedRound({
        script: STRAIGHT,
        deploy: () => deploy.promise,
      })
      await until(
        () => h.started.length === 1,
        () => h.did,
      )
      h.emit('build.succeeded', { buildId: 'build-1' })
      await until(
        () => h.did.some((d) => d.startsWith('deploy')),
        () => h.did,
      )
      // As `DELETE /api/apps/:projectId` does: Stop, then the app's rows forgotten.
      h.rounds.stop(conversation)
      h.store.forgetApp(PROJECT.id)
      // The leg still holds its claim: it ends once what is in flight answers (the review's Minor 3).
      expect(h.hub.busy(id)).toBe(true)
      deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'healthy' })
      await until(
        () => !h.hub.busy(id),
        () => h.did,
      )
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(errors).not.toHaveBeenCalled()
      const rows = dumpAll(h.file)
      expect(JSON.parse(rows['problems']!)).toEqual([])
      expect(JSON.parse(rows['runs']!)).toEqual([])
      expect(JSON.parse(rows['trace']!)).toEqual([])
      expect(h.store.getConversation(id, ALICE.id)).toBeUndefined()
      expect(h.ended).toEqual(['session-1'])
    } finally {
      errors.mockRestore()
    }
  })

  it('minors m144: and the lead’s answer arriving after it, from the fallback model, whose line it would say: nothing written, nothing reported', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const thinking = held<unknown>()
      const { h, id, conversation } = await startedRound({
        script: { lead: [read('server.js'), () => thinking.promise] },
        fallback: (agent, n) => agent === 'lead' && n === 1,
      })
      await until(
        () => h.model.calls.filter((c) => c.agent === 'lead').length === 2,
        () => h.did,
      )
      h.rounds.stop(conversation)
      h.store.forgetApp(PROJECT.id)
      expect(h.hub.busy(id)).toBe(true)
      thinking.resolve(commit())
      await until(
        () => !h.hub.busy(id),
        () => h.did,
      )
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(errors).not.toHaveBeenCalled()
      const rows = dumpAll(h.file)
      expect(JSON.parse(rows['problems']!)).toEqual([])
      expect(JSON.parse(rows['messages']!)).toEqual([])
      expect(JSON.parse(rows['trace']!)).toEqual([])
      expect(h.store.getConversation(id, ALICE.id)).toBeUndefined()
    } finally {
      errors.mockRestore()
    }
  })

  it('minors m144 (the review’s Minor 2): stopped and forgotten while a move runs, that move leaves no trace row', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const answer = held<unknown>()
      let midMove = () => undefined as void
      const { h, id, conversation } = await startedRound({
        script: { lead: [read('server.js'), () => answer.promise, done()] },
        commit: () => midMove(),
      })
      // As our DELETE does, while the commit is under way.
      midMove = () => {
        h.rounds.stop(conversation)
        h.store.forgetApp(PROJECT.id)
      }
      await until(
        () => h.model.calls.filter((c) => c.agent === 'lead').length === 2,
        () => h.did,
      )
      answer.resolve(commit())
      await until(
        () => h.attempts.length === 1 && !h.hub.busy(id),
        () => h.did,
      )
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(errors).not.toHaveBeenCalled()
      const rows = dumpAll(h.file)
      expect(JSON.parse(rows['problems']!)).toEqual([])
      expect(JSON.parse(rows['runs']!)).toEqual([])
      expect(JSON.parse(rows['trace']!)).toEqual([])
    } finally {
      errors.mockRestore()
    }
  })
})

describe('m58: what a round holds in memory', () => {
  it('a round built, or stopped, is forgotten here; one that needs them is kept', async () => {
    const built = await startedRound({ script: STRAIGHT, autoBuild: true })
    await untilStatus(built.h, built.id, 'done')
    expect(built.h.rounds.held()).toBe(0)

    const stopped = await startedRound({
      script: { lead: [read('server.js'), commit(), done()] },
    })
    await until(
      () => stopped.h.started.length === 1,
      () => stopped.h.did,
    )
    stopped.h.rounds.stop(stopped.conversation)
    await untilStatus(stopped.h, stopped.id, 'stopped')
    await until(
      () => stopped.h.rounds.held() === 0,
      () => stopped.h.did,
    )

    const waiting = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    })
    await untilStatus(waiting.h, waiting.id, 'needs-you')
    expect(waiting.h.rounds.held()).toBe(1)
  })

  it('Carry on after a Stop reads afresh from what was saved, and goes on with the build it started', async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [read('server.js'), commit(), done()] },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => h.did.filter((d) => d === 'getBuild build-1').length > 0,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    expect(h.started).toHaveLength(1)
  })
})

describe('their words while it works', () => {
  it('a message mid-build is waiting at once, and after the answers step the round goes back to the pages, in the same session', async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [commit(), done(), commit(), done()] },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.message(conversation, 'Make the title bigger, please.')
    expect(viewOf(h, id)?.messageWaiting).toBe(true)
    expect(said(h, id).at(-1)).toMatchObject({
      from: 'person',
      kind: 'message',
      round: 1,
      text: 'Make the title bigger, please.',
    })
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(h.outputs).toEqual(['instance-1'])
    expect(leadPrompts(h)[2]).toContain('- "Make the title bigger, please."')
    expect(viewOf(h, id)?.messageWaiting).toBe(false)
    expect(h.sessionStarts).toHaveLength(1)
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    // Read once: never again.
    expect(leadPrompts(h)[3]).not.toContain('Make the title bigger')
  })

  it('m54: an answer read after it answers, then done with nothing new committed, checks it answers again: the same commit is never built twice', async () => {
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything?', 'Only you can.'),
          commit(),
          done(),
          done(),
        ],
      },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    const [question] = viewOf(h, id)!.questions
    expect(h.rounds.answer(conversation, question!.id, 'Yes, every TA.')).toBe('taken')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[3]).toContain('Yes, every TA.')
    expect(h.started).toHaveLength(1)
    expect(h.deployed).toHaveLength(1)
    expect(h.outputs).toEqual(['instance-1', 'instance-1'])
  })

  it('m54 (the review’s Minor 4): that instance no longer serving the draft (another put a version there): built afresh, never a failed try', async () => {
    let replaced = false
    let deployed: Instance[] = []
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything?', 'Only you can.'),
          commit(),
          done(),
          async () => {
            replaced = true
            return done()
          },
        ],
      },
      listInstances: () =>
        deployed.map((one) => ({
          ...one,
          serving: one.state === 'healthy' && !(replaced && one.id === 'instance-1'),
        })),
    })
    deployed = h.deployed
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    const [question] = viewOf(h, id)!.questions
    h.rounds.answer(conversation, question!.id, 'Yes, every TA.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(h.outputs).toEqual(['instance-1', 'instance-2'])
    expect(stepOf(h, id, 'draft')?.tries).toBe(0)
  })

  it('m54: a commit after their words builds anew', async () => {
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything?', 'Only you can.'),
          commit(),
          done(),
          commit(),
          done(),
        ],
      },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    const [question] = viewOf(h, id)!.questions
    h.rounds.answer(conversation, question!.id, 'Yes, every TA.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(h.deployed).toHaveLength(2)
  })

  it('a message while the pages are written is read at the next move', async () => {
    const reading = held<void>()
    const { h, id, conversation } = await startedRound({
      script: { lead: [read('server.js'), commit(), done()] },
      tree: async () => {
        await reading.promise
        return { commitSha: BASE }
      },
      autoBuild: true,
    })
    h.rounds.message(conversation, 'Call them units, not weeks.')
    reading.resolve()
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[0]).toContain('- "Call them units, not weeks."')
    expect(leadPrompts(h)[1]).not.toContain('Call them units')
  })
})

describe('questions', () => {
  it('one with a default carries on with it; one without pauses, and its answer resumes', async () => {
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything you see?', "We've built it so only you can."),
          ask('Is a late post still a post?', null),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'paused')
    expect(stateOf(h, id)).toBe('paused')
    const questions = viewOf(h, id)!.questions
    expect(questions).toEqual([
      {
        id: expect.any(String),
        ask: 'Should a TA see everything you see?',
        default: "We've built it so only you can.",
        answer: "We've built it so only you can.",
        answered: false,
        secret: false,
      },
      {
        id: expect.any(String),
        ask: 'Is a late post still a post?',
        default: null,
        answer: null,
        answered: false,
        secret: false,
      },
    ])
    expect(h.rounds.answer(conversation, 'no-such-question', 'x')).toBe('unknown')
    expect(
      h.rounds.answer(conversation, questions[1]!.id, 'It closes at the deadline.'),
    ).toBe('taken')
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.questions[1]).toMatchObject({
      answer: 'It closes at the deadline.',
      answered: true,
    })
    expect(leadPrompts(h)[2]).toContain('It closes at the deadline.')
    expect(h.sessionStarts).toHaveLength(1)
  })

  it("a secret's answer goes to the sandbox and nowhere else: no table, no prompt, no trace holds it", async () => {
    const VALUE = 'the-secret-value-9f8e7d'
    const { h, id, conversation } = await startedRound({
      script: { lead: [ask('What is the SIS key?', null, 'SIS_KEY'), commit(), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'paused')
    const question = viewOf(h, id)!.questions[0]!
    expect(question).toMatchObject({ secret: true, answered: false })
    expect(h.rounds.answer(conversation, question.id, 'short')).toBe('invalid')
    expect(h.secretsSet).toEqual([])
    expect(h.rounds.answer(conversation, question.id, VALUE)).toBe('taken')
    await untilStatus(h, id, 'done')
    expect(h.secretsSet).toEqual([
      { token: TOKEN, projectId: PROJECT.id, name: 'SIS_KEY', value: VALUE },
    ])
    expect(viewOf(h, id)?.questions[0]).toMatchObject({ answered: true, answer: null })
    expect(JSON.stringify(dumpAll(h.file))).not.toContain(VALUE)
    expect(JSON.stringify(h.model.calls)).not.toContain(VALUE)
    expect(JSON.stringify(h.frames)).not.toContain(VALUE)
  })
})

describe('FE-32: a piece we cannot install', () => {
  it('a commit guarded for a dependency, then done with what cannot be added: the rest is built, and needs says what', async () => {
    const adds = JSON.stringify({
      name: 'app',
      type: 'module',
      dependencies: { express: '4.22.2', marked: '14.1.0' },
    })
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('package.json', adds)]),
          commit(),
          done('The rest is built.', 'the formatted text box'),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
    expect(leadPrompts(h)[1]).toMatch(/cannot add a package/i)
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'cannot',
      what: 'the formatted text box',
    })
    expect(stateOf(h, id)).toBe('built')
    expect(said(h, id).at(-1)).toMatchObject({
      kind: 'built',
      cannot: 'the formatted text box',
    })
  })
})

describe('a piece the app has only if it needs it (better apps, Task 7)', () => {
  const NEVER_READ =
    /Your last move \(read\): [^\n]*package-lock\.json is never read, and never needs to be/i
  const HAS = { 'package.json': LIVE.packageJson, 'package-lock.json': LIVE.lockfile }

  it("the lead reads the piece's guide after the pack when the app's package.json has it, and never its lockfile", async () => {
    const { h, id } = await startedRound({
      script: { lead: [commit(), done()] },
      autoBuild: true,
      optional: [LIVE],
      files: HAS,
    })
    await untilStatus(h, id, 'done')
    for (const prompt of leadPrompts(h))
      expect(prompt).toContain(
        `The stack is fixed.\n\n## optional/live/SKILL.md\n\n${LIVE.guide}`,
      )
    expect(leadPrompts(h)).toHaveLength(2)
    expect(JSON.stringify(h.model.calls)).not.toContain(LOCK_MARK)
    expect(JSON.stringify(h.frames)).not.toContain(LOCK_MARK)
    expect(JSON.stringify(dumpAll(h.file))).not.toContain(LOCK_MARK)
  })

  it.each([
    [[]],
    [['ubc-manifest-signin']],
    [['ubc-manifest-live']],
    [['ubc-manifest-signin', 'ubc-manifest-live']],
  ])(
    'an app with %j: all the lead is sent names those alone, by guide and by prompt (Task 8)',
    async (packages) => {
      const { h, id } = await startedRound({
        script: { lead: [commit(), done()] },
        autoBuild: true,
        optional: [LIVE],
        installed: [SIGNIN],
        files: { 'package.json': JSON.stringify(packageWith(...packages)) },
      })
      await untilStatus(h, id, 'done')
      const calls = h.model.calls.filter(({ agent }) => agent === 'lead')
      expect(calls).toHaveLength(2)
      for (const { messages } of calls) {
        const sent = messages.map(({ content }) => content).join('\n')
        const signin = packages.includes('ubc-manifest-signin')
        const live = packages.includes('ubc-manifest-live')
        expect(sent.includes('## pieces/signin/SKILL.md')).toBe(signin)
        expect(/roles are installed|requireStaff|manifest-signin/.test(sent)).toBe(signin)
        expect(sent.includes('## optional/live/SKILL.md')).toBe(live)
        expect(sent.includes('Use live updates: never')).toBe(live)
        expect(/live updates|manifest-live/i.test(sent)).toBe(live)
      }
    },
  )

  it.each([
    ['has sign-in installed', packageWith('ubc-manifest-signin'), ['config/staff.json']],
    ['is older', PLAIN, []],
  ])(
    'a helper already in the staff file, whom nobody named in this conversation: the lead may keep them when the app %s (Task 8)',
    async (_, packageJson, landed) => {
      const staff = (...emails: string[]) =>
        write('config/staff.json', JSON.stringify({ puids: ['ins000001'], emails }))
      const kept = staff('jo.park@ubc.ca')
      const { h, id } = await startedRound({
        script: {
          lead: [
            {
              move: {
                kind: 'ask_cwl',
                brief: {
                  whoGetsIn: 'Anyone.',
                  youSee: 'All.',
                  studentsSee: 'Theirs.',
                  namedEmails: [],
                },
              },
            },
            read('config/staff.json'),
            commit([staff('jo.park@ubc.ca', 'x@y.ca')]),
            commit([kept]),
            commit(),
            done(),
          ],
          cwl: [
            {
              changes: [landed.length > 0 ? kept : staff()],
              summary: 'Jo still helps.',
            },
          ],
        },
        autoBuild: true,
        files: {
          'package.json': JSON.stringify(packageJson),
          'config/staff.json': '{"puids":["ins000001"],"emails":["Jo.Park@ubc.ca"]}',
        },
      })
      await untilStatus(h, id, 'done')
      expect(leadPrompts(h)[3]).toMatch(
        landed.length > 0 ? /nobody wrote x@y\.ca/ : /nobody wrote jo\.park@ubc\.ca/,
      )
      expect(h.attempts.flatMap((a) => a.changes.map((c) => c.path))).toEqual([
        ...landed,
        'public/weeks.html',
      ])
    },
  )

  it('a helper our own commit took off is not there any more: a second commit with them is refused (Task 8)', async () => {
    const staff = (...emails: string[]) =>
      write('config/staff.json', JSON.stringify({ puids: ['ins000001'], emails }))
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('config/staff.json'),
          commit([staff()]),
          commit([staff('jo.park@ubc.ca')]),
          done(),
        ],
      },
      autoBuild: true,
      files: {
        'package.json': JSON.stringify(packageWith('ubc-manifest-signin')),
        'config/staff.json': '{"puids":["ins000001"],"emails":["jo.park@ubc.ca"]}',
      },
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[3]).toMatch(/nobody wrote jo\.park@ubc\.ca/)
    expect(h.attempts.map((a) => a.changes)).toEqual([[staff()]])
  })

  it('a co-instructor’s change keeps the first instructor and adds themselves; a commit that drops one is sent back (Task 8)', async () => {
    const staff = (...puids: string[]) =>
      write('config/staff.json', JSON.stringify({ puids, emails: [] }))
    const both = staff('ins000009', 'ins000001')
    const { h, id } = await startedRound({
      script: {
        lead: [
          {
            move: {
              kind: 'ask_cwl',
              brief: {
                whoGetsIn: 'Anyone.',
                youSee: 'All.',
                studentsSee: 'Theirs.',
                namedEmails: [],
              },
            },
          },
          read('config/staff.json'),
          commit([staff('ins000001')]),
          commit([both]),
          done(),
        ],
        // The first drops the first instructor, and is sent back to the specialist.
        cwl: [
          { changes: [staff('ins000001')], summary: 'You run it.' },
          { changes: [both], summary: 'You both run it.' },
        ],
      },
      autoBuild: true,
      files: {
        'package.json': JSON.stringify(packageWith('ubc-manifest-signin')),
        'config/staff.json': '{"puids":["ins000009"],"emails":[]}',
      },
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toContain('You both run it.')
    expect(leadPrompts(h)[3]).toMatch(/a change never takes an owner off/)
    expect(h.attempts.map((a) => a.changes)).toEqual([[both]])
  })

  it('a PUID nobody named never lands: sent back in the round, and the instructor’s own does (Task 8)', async () => {
    const staff = (...puids: string[]) =>
      write('config/staff.json', JSON.stringify({ puids, emails: [] }))
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([staff('ins000001', 'stu000009')]),
          commit([staff('ins000001')]),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toMatch(/only the instructor's own PUID/)
    expect(h.attempts.map((a) => a.changes)).toEqual([[staff('ins000001')]])
  })

  it('the lead asks to read a guide by its path: told it is already shown', async () => {
    const { h, id } = await startedRound({
      script: { lead: [read('optional/live/SKILL.md'), commit(), done()] },
      autoBuild: true,
      optional: [LIVE],
      files: HAS,
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toMatch(
      /Your last move \(read\): Read nothing\. The guide of each piece the app has is already shown/,
    )
  })

  it('an app without it: what the lead is sent is what it is sent when no piece exists', async () => {
    const sent = async (optional: Optional[]) => {
      const { h, id } = await startedRound({
        script: { lead: [commit(), done()] },
        autoBuild: true,
        optional,
      })
      await untilStatus(h, id, 'done')
      return leadPrompts(h)
    }
    const prompts = await sent([LIVE])
    expect(prompts).toEqual(await sent([]))
    expect(prompts.join()).not.toMatch(/ubc-manifest-live|Live updates/)
  })

  it('on an app that has it, the lead still may not write the lockfile, nor change or remove a dependency: each is sent back, and none is committed', async () => {
    const older = LIVE.packageJson.replace('"0.1.0"', '"0.0.9"')
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('package-lock.json', '{}')]),
          commit([write('package.json', older)]),
          commit(),
          commit([write('package.json', JSON.stringify(PLAIN))]),
          done(),
        ],
      },
      autoBuild: true,
      optional: [LIVE],
      files: HAS,
    })
    await untilStatus(h, id, 'done')
    for (const n of [1, 2, 4]) expect(leadPrompts(h)[n]).toMatch(/cannot add a package/i)
    expect(h.attempts.map((a) => a.changes.map((c) => c.path))).toEqual([
      ['public/weeks.html'],
    ])
  })

  it('the lead asks to read the lockfile, alone, beside another file, by a part, and from another folder: told in one line it is never read, nothing of it is fetched, and the other file is', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('package-lock.json'),
          read('package-lock.json', 'routes/weeks.js'),
          read('package-lock.json:1'),
          read('./Package-Lock.json'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
      optional: [LIVE],
      files: {
        ...HAS,
        'package-lock.json:1': LIVE.lockfile,
        './Package-Lock.json': LIVE.lockfile,
      },
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    // The one line reaches it: a read's report is cut to its first.
    for (const n of [1, 2, 3, 4]) expect(prompts[n]).toMatch(NEVER_READ)
    expect(prompts[2]).toContain('--- routes/weeks.js\nexport const weeks = []')
    expect(h.did.filter((did) => /^getFile .*lock/i.test(did))).toEqual([])
    expect(JSON.stringify(h.model.calls)).not.toContain(LOCK_MARK)
    expect(JSON.stringify(dumpAll(h.file))).not.toContain(LOCK_MARK)
  })
})

describe('a restart (Review Focus 3)', () => {
  it('a working run is interrupted at boot; Carry on with a new token re-reads the build it started, and never builds that commit again', async () => {
    const first = await startedRound({ script: STRAIGHT })
    await until(
      () => first.h.started.length === 1,
      () => first.h.did,
    )
    // The process ends: a new server over the same file, with the same platform.
    const second = harness(
      { script: { lead: [] }, sessionIds: 'after' },
      first.h.file,
      first.h.store,
    )
    second.started.push(...first.h.started)
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, first.id)?.status).toBe('interrupted')
    // A restart under its work: a problem of ours, said with a reference (m12).
    expect(viewOf(second, first.id)?.forgotten).toBe(false)
    expect(second.store.getConversation(first.id, ALICE.id)?.state).toBe('building')

    second.buildStatus.set('build-1', 'succeeded')
    second.rounds.carryOn(second.store.getConversation(first.id, ALICE.id)!, NEW_TOKEN)
    await untilStatus(second, first.id, 'done')
    expect(second.did).toContain('getBuild build-1')
    expect(second.did.filter((d) => d.startsWith('startBuild'))).toEqual([])
    expect(second.releasesMade).toEqual([
      { buildId: 'build-1', summary: expect.any(String) },
    ])
    // The session before the restart is ended by its id, before a new one is started with the
    // new token; that one is ended when the round is built.
    expect(second.ended).toEqual(['session-1', 'after-1'])
    const did = second.did
    expect(did.indexOf('endAgentSession session-1')).toBeLessThan(
      did.findIndex((d) => d.startsWith('startAgentSession')),
    )
    expect(second.sessionStarts[0]?.token).toBe(NEW_TOKEN)
    expect(second.store.latestRun(first.id)?.sessionIds).toEqual(['session-1', 'after-1'])
  })

  it("W8: interrupted after a commit, Carry on's first move still says what this round committed (kept with the run)", async () => {
    const first = await startedRound({
      script: { lead: [read('server.js'), commit(), read('routes/weeks.js')] },
    })
    // The fourth move is asked, and never answered: the server ends there.
    await until(
      () => leadPrompts(first.h).length === 4,
      () => first.h.did,
    )
    const second = harness(
      { script: { lead: [] }, sessionIds: 'after' },
      first.h.file,
      first.h.store,
    )
    second.rounds.interruptedOnBoot()
    second.rounds.carryOn(second.store.getConversation(first.id, ALICE.id)!, NEW_TOKEN)
    await until(
      () => leadPrompts(second).length === 1,
      () => second.did,
    )
    expect(leadPrompts(second)[0]).toMatch(/What you have committed this round/)
    expect(leadPrompts(second)[0]).toMatch(
      /^- c100000: One page listing the weeks \(public\/weeks\.html\)$/m,
    )
  })

  it('reaching the front of the line with no token held (withoutToken): interrupted, marked forgotten, since no work was under way (m12)', () => {
    const h = harness({ script: { lead: [] } })
    const conversation = agreed(h)
    h.rounds.withoutToken(conversation)
    expect(viewOf(h, conversation.id)).toMatchObject({
      status: 'interrupted',
      forgotten: true,
    })
  })

  it('m56: a conversation left agreed with no run (a crash between the Yes and its start) is interrupted at a restart, and Carry on starts it', async () => {
    const first = harness({ script: { lead: [] } })
    const conversation = agreed(first)
    const second = harness(
      { script: { lead: [commit(), done()] }, autoBuild: true },
      first.file,
      first.store,
    )
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, conversation.id)).toMatchObject({
      status: 'interrupted',
      forgotten: true,
    })
    expect(second.store.getConversation(conversation.id, ALICE.id)?.state).toBe(
      'building',
    )
    second.tokens.put(conversation.id, NEW_TOKEN)
    second.rounds.carryOn(
      second.store.getConversation(conversation.id, ALICE.id)!,
      NEW_TOKEN,
    )
    await untilStatus(second, conversation.id, 'done')
  })

  it('m56: one agreed whose round is working is a restart under its work, once', () => {
    const h = harness({ script: { lead: [] } })
    const conversation = agreed(h)
    h.store.saveRun({
      id: 'run-1',
      conversationId: conversation.id,
      round: 1,
      step: 'pages',
      moves: 0,
      tries: { build: 0, draft: 0, conflict: 0 },
      status: 'working',
      sessionIds: [],
      model: null,
      last: null,
      sameRefusal: null,
      detail: null,
    })
    const second = harness({ script: { lead: [] } }, h.file, h.store)
    second.rounds.interruptedOnBoot()
    expect(second.store.listRuns(conversation.id)).toHaveLength(1)
    expect(viewOf(second, conversation.id)).toMatchObject({ status: 'interrupted' })
  })

  it('a forgotten run that carried on and was working at a restart is a restart under its work: not forgotten (m12)', () => {
    const h = harness({ script: { lead: [] } })
    const conversation = agreed(h)
    h.rounds.withoutToken(conversation)
    h.store.saveRun({ ...h.store.latestRun(conversation.id)!, status: 'working' })
    const second = harness({ script: { lead: [] } }, h.file, h.store)
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, conversation.id)).toMatchObject({
      status: 'interrupted',
      forgotten: false,
    })
  })

  it('a paused run is interrupted at boot too, and its conversation is building again', async () => {
    const first = await startedRound({
      script: { lead: [ask('Is a late post still a post?', null)] },
    })
    await untilStatus(first.h, first.id, 'paused')
    const second = harness({ script: { lead: [] } }, first.h.file, first.h.store)
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, first.id)?.status).toBe('interrupted')
    expect(second.store.getConversation(first.id, ALICE.id)?.state).toBe('building')
  })
})

describe('the stream (Decision 15; Review Focus 5)', () => {
  it('reconnected during a build whose success fell outside the replay: the build is read again, and ticks from what it reads', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'succeeded')
    h.watches.at(-1)!.handlers.reconnected()
    await untilStatus(h, id, 'done')
    expect(h.did).toContain('getBuild build-1')
  })

  it('a stream open but silent through a build: the build is read on a timer, and ticks from what it reads', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 60_000 },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    await until(
      () => h.did.includes('getBuild build-1'),
      () => h.did,
    )
    expect(stepOf(h, id, 'build')?.state).toBe('now')
    h.buildStatus.set('build-1', 'succeeded')
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('a stream open but silent while the draft starts: the instance is read on a timer, and ticks from what it reads', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      deploy: (releaseId) => ({ id: 'instance-1', releaseId, state: 'starting' }),
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 60_000 },
    })
    await until(
      () => h.deployed.length === 1,
      () => h.did,
    )
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(stepOf(h, id, 'draft')?.state).toBe('now')
    h.deployed[0]!.state = 'healthy'
    await untilStatus(h, id, 'done')
    expect(h.outputs).toEqual(['instance-1'])
  })

  it('a build the platform never finishes: needs you, waiting on Manifest, with a reference, and its session kept', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      waits: { pollMs: 20, buildMs: 150, draftMs: 60_000 },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'platform' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(stepOf(h, id, 'build')?.state).toBe('halted')
    expect(h.releasesMade).toEqual([])
    expect(h.ended).toEqual([])

    // Carry on reads the build it started again, and never builds that commit twice.
    h.buildStatus.set('build-1', 'succeeded')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('an instance that never becomes healthy or failed: needs you, waiting on Manifest, with a reference', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      deploy: (releaseId) => ({ id: 'instance-1', releaseId, state: 'starting' }),
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 150 },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'platform' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(stepOf(h, id, 'draft')?.state).toBe('halted')
    expect(h.outputs).toEqual([])
  })

  it('the token refused on the stream: needs a token; Carry on with a new one resumes', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.watches.at(-1)!.handlers.refused()
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'token' })
    expect(viewOf(h, id)?.reference).toBeNull()
    expect(h.tokens.get(id)).toBeUndefined()

    h.buildStatus.set('build-1', 'succeeded')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.watches.at(-1)?.token).toBe(NEW_TOKEN)
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('m14: a secret answered after the token was refused is never sent with it: no token, until one is handed over', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.watches.at(-1)!.handlers.refused()
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'token' })
    // A secret still open from an earlier leg: the answer route takes it while building.
    const conversation = h.store.getConversation(id, ALICE.id)!
    h.store.addQuestion({
      id: 'q-secret',
      runId: h.store.latestRun(id)!.id,
      conversationId: id,
      ask: 'What is the SIS key?',
      fallback: null,
      secret: 'SIS_KEY',
    })
    expect(h.rounds.answer(conversation, 'q-secret', 'the-secret-value-9f8e7d')).toBe(
      'token',
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(h.secretsSet).toEqual([])
    // The page hands a new token over (TOKEN_MISSING), and the answer goes with it.
    h.tokens.put(id, NEW_TOKEN)
    expect(h.rounds.answer(conversation, 'q-secret', 'the-secret-value-9f8e7d')).toBe(
      'taken',
    )
    await until(
      () => h.secretsSet.length === 1,
      () => h.secretsSet,
    )
    expect(h.secretsSet.map((set) => set.token)).toEqual([NEW_TOKEN])
  })

  it('any call refused 401: needs a token', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('UNAUTHENTICATED', 401)
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'token' })
  })

  it('the platform unreachable: needs you, waiting on someone, with a reference', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'platform' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
  })
})

describe('m19: the platform’s passing git failure (SOURCE_GIT_FAILED: “retry once”)', () => {
  const GIT_FAILED = () => new PlatformRefusal('SOURCE_GIT_FAILED', 409)

  it('a file read failing once is asked once more: the round carries on, no card', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      fileRead: (path, n) => {
        if (path === 'package.json' && n === 1) throw GIT_FAILED()
      },
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.needs).toBeNull()
    expect(
      h.did.filter((d) => d === 'getFile package.json').length,
    ).toBeGreaterThanOrEqual(2)
  })

  it('the tree failing once is asked once more: the round carries on, no card', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      tree: (n) => {
        if (n === 1) throw GIT_FAILED()
        return { commitSha: BASE }
      },
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.needs).toBeNull()
  })

  it('failing again is the platform’s: needs you, with a reference, after two reads and no third', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw GIT_FAILED()
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'SOURCE_GIT_FAILED' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(h.did.filter((d) => d.startsWith('getTree'))).toHaveLength(2)
  })

  it("FE-30: the platform's request id is kept beside the reference, and nothing else of it", async () => {
    const ID = '1f758a00-2575-409b-bf48-dfbc4218b118'
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('SOURCE_GIT_FAILED', 409, ID)
      },
    })
    await untilStatus(h, id, 'needs-you')
    const reference = viewOf(h, id)?.reference
    expect(reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({
        reference,
        code: 'SOURCE_GIT_FAILED',
        place: 'server',
        platform_request_id: ID,
      }),
    ])
  })

  it("m125: a start the platform refused as the model's keeps its request id beside the reference", async () => {
    const ID = '1f758a00-2575-409b-bf48-dfbc4218b118'
    const { h, id } = await startedRound({
      script: STRAIGHT,
      startRefused: new ModelError('MODEL_NOT_AVAILABLE', 503, null, ID),
    })
    await untilStatus(h, id, 'needs-you')
    const reference = viewOf(h, id)?.reference
    expect(reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({ reference, platform_request_id: ID }),
    ])
  })

  it('a commit is never asked again (a write has its own dry run and key)', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      commit: (n) => {
        if (n === 1) throw GIT_FAILED()
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'SOURCE_GIT_FAILED' })
    expect(h.attempts).toHaveLength(1)
  })
})

describe("the draft's sign-in starts (FE-37, found by Rich's click)", () => {
  it('Checking it answers also sees sign-in start: refused is needs you, waiting on Manifest, with a reference, never built; Carry on checks again', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      signIn: (n) => (n === 1 ? 'refused' : 'ok'),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'SIGN_IN_REFUSED' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(h.did).toContain(`signIn ${SANDBOX.url}`)
    expect(stateOf(h, id)).not.toBe('built')
    expect(h.ended).toEqual([])

    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(stateOf(h, id)).toBe('built')
    expect(h.did.filter((d) => d.startsWith('signIn'))).toHaveLength(2)
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('a sign-in it cannot judge (no redirect to the IdP, or our own fetch failing) never holds the round', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      signIn: () => 'unknown',
    })
    await untilStatus(h, id, 'done')
    expect(stateOf(h, id)).toBe('built')
    // Said in the trace, so a check that can never reach the draft is seen, not silent.
    const traced = h.store
      .listTrace(h.store.latestRun(id)!.id)
      .map((t) => t.entry as { operation?: string; code?: string | null })
      .filter((e) => e.operation === 'signIn')
    expect(traced).toEqual([expect.objectContaining({ code: 'SIGN_IN_UNKNOWN' })])
  })
})

describe('a project at high or above offered only the on-campus model (Rich, 2026-09-28: carry on, and say so)', () => {
  it('carries on with it, and says so once in the conversation, never as the fallback, whatever the legs', async () => {
    const deploy = held<Instance>()
    const { h, id } = await startedRound({
      script: { lead: [read('server.js'), commit(), done(), done()] },
      autoBuild: true,
      deploy: () => deploy.promise,
      models: ['default-chat-onprem', 'default-chat-onprem-reasoning', 'default-embed'],
    })
    await until(
      () => h.deployed.length === 0 && h.releasesMade.length === 1,
      () => h.did,
    )
    expect(h.models.map((m) => m.model)).toEqual(['default-chat-onprem'])
    // A second leg, on a second session: Stop, then Carry on.
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    await untilStatus(h, id, 'stopped')
    deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'healthy' })
    // The stopped leg's deploy returns, and is discarded; then its leg is over.
    await new Promise((resolve) => setTimeout(resolve, 50))
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.models.map((m) => m.model)).toEqual([
      'default-chat-onprem',
      'default-chat-onprem',
    ])
    expect(said(h, id).filter((m) => m.kind === 'campus')).toEqual([
      { from: 'we', kind: 'campus', round: 1 },
    ])
    expect(said(h, id).filter((m) => m.kind === 'fallback')).toEqual([])
  })
})

describe('the fallback (Rich: carry on, and say so; Decision 4)', () => {
  it("the round's first fallback answer adds our one line, and carries on; a second adds nothing", async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      fallback: (agent, n) => agent === 'lead' && n <= 1,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    expect(said(h, id).filter((m) => m.kind === 'fallback')).toEqual([
      { from: 'we', kind: 'fallback', round: 1 },
    ])
    const models = h.store
      .listTrace(h.store.latestRun(id)!.id)
      .map((t) => t.entry as { kind: string; answered?: string; fallback?: boolean })
      .filter((e) => e.kind === 'model')
    expect(models.map((m) => m.fallback)).toEqual([true, true, false])
    expect(models[0]).toMatchObject({
      agent: 'lead',
      asked: 'default-chat-large',
      answered: 'ollama_chat/qwen3.5:4b',
    })
  })
})

describe('the slower model: known before the round’s first answer', () => {
  const lines = (h: H, id: string) => said(h, id).filter((m) => m.kind === 'fallback')

  it('said as the round starts, and not again when its own answers fall back', async () => {
    const thinking = held<unknown>()
    const { h, id } = await startedRound({
      // As measured: the fallback's headers come only with its first word.
      script: {},
      fellBack: (model) => model === 'default-chat-large',
      modelFor: (_session, _onAnswer, _signal, onHeaders) => ({
        async complete() {
          await thinking.promise
          onHeaders({ fallback: true })
          return new Promise<never>(() => undefined)
        },
      }),
    })
    await until(
      () => lines(h, id).length === 1,
      () => said(h, id),
    )
    const last = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(last?.kind === 'state' && last.thread.map((t) => t.kind)).toEqual(['fallback'])
    thinking.resolve(undefined)
    await until(
      () => h.store.latestRun(id)?.detail?.fallbackSaid === true,
      () => h.did,
    )
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(lines(h, id)).toHaveLength(1)
  })

  it('the usual model answering after all: what was said stays, once', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      fellBack: () => true,
    })
    await untilStatus(h, id, 'done')
    expect(lines(h, id)).toHaveLength(1)
  })

  it('nothing known: nothing said; and an app on the on-campus model by choice asks of its own model alone', async () => {
    const asked: string[] = []
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      models: ['default-chat-onprem', 'default-embed'],
      fellBack: (model) => {
        asked.push(model)
        return model === 'default-chat-large'
      },
    })
    await untilStatus(h, id, 'done')
    expect(asked).toEqual(['default-chat-onprem'])
    expect(lines(h, id)).toEqual([])
    expect(said(h, id).filter((m) => m.kind === 'campus')).toHaveLength(1)
  })
})

describe('the slower model: known at the headers', () => {
  it('the move after a fallback is shown as much as before: the fallback reads what the usual model does', async () => {
    const files = Object.fromEntries(
      ['a', 'b', 'c'].map((name) => [`routes/${name}.js`, `// ${name.repeat(20_000)}\n`]),
    )
    const { h } = await startedRound({
      script: { lead: [read(...Object.keys(files)), read('server.js')] },
      files,
      fallback: () => true,
    })
    await until(
      () => leadPrompts(h).length === 3,
      () => h.did,
    )
    for (const content of Object.values(files))
      expect(leadPrompts(h)[2]).toContain(content)
  })

  it('the sentence is there before the first move ends', async () => {
    const thinking = held<unknown>()
    const { h, id } = await startedRound({
      script: { lead: [() => thinking.promise] },
      fallback: () => true,
    })
    await until(
      () => said(h, id).some((m) => m.kind === 'fallback'),
      () => said(h, id),
    )
    // Not one move made, and the page is told: its thread, in a frame of the stream.
    expect(h.store.latestRun(id)?.moves).toBe(0)
    const last = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(last?.kind === 'state' && last.thread.map((t) => t.kind)).toEqual(['fallback'])
  })

  it("a stalled call's trace says whether the fallback was answering it", async () => {
    const received = { chars: 12, firstWordMs: 5, ms: 90, longestQuietMs: 85 }
    const { h, id } = await startedRound({
      script: {
        lead: [new ModelError('MODEL_STALLED', null, received, null, null, null, true)],
      },
      fallback: () => true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(
      h.store
        .listTrace(h.store.latestRun(id)!.id)
        .map((t) => t.entry as { kind: string })
        .filter((e) => e.kind === 'model'),
    ).toEqual([
      expect.objectContaining({ answered: null, fallback: true, stalled: 'quiet' }),
    ])
  })
})

describe('a round that stopped on the smaller model says so (the slower model, Task 2)', () => {
  it.each([
    ['MODEL_STALLED', true, 'quiet', true],
    ['MODEL_TOO_LONG', true, 'ceiling', true],
    ['MODEL_STALLED', false, 'quiet', false],
    // No headers ever came: never guessed, though the round fell back before.
    ['MODEL_STALLED', null, 'quiet', false],
  ] as const)('%s, its headers saying %s', async (code, fallback, why, smaller) => {
    const received = { chars: 12, firstWordMs: 5, ms: 90, longestQuietMs: 85 }
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          new ModelError(code, null, received, null, null, null, fallback),
        ],
      },
      fallback: () => fallback !== false,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'stalled', why, smaller })
    // Two fallbacks in one round: said once.
    expect(said(h, id).filter((m) => m.kind === 'fallback')).toHaveLength(
      fallback === false ? 0 : 1,
    )
  })
})

describe('a stall (F5 Decision 14, Review Focus 2)', () => {
  const RECEIVED: Received = {
    chars: 2_354,
    firstWordMs: 13_600,
    ms: 43_600,
    longestQuietMs: 30_000,
  }
  const stall = (why: 'quiet' | 'ceiling') =>
    new ModelError(why === 'quiet' ? 'MODEL_STALLED' : 'MODEL_TOO_LONG', null, RECEIVED)
  const models = (h: H, id: string) =>
    h.store
      .listTrace(h.store.latestRun(id)!.id)
      .map((t) => t.entry as { kind: string })
      .filter((e) => e.kind === 'model')

  it.each(['quiet', 'ceiling'] as const)(
    'the model %s: needs you, a stall, with a reference; the trace says how much came; Carry on resumes in the same session, where it was',
    async (why) => {
      const { h, id } = await startedRound({
        script: { lead: [read('server.js'), stall(why), commit(), done()] },
        autoBuild: true,
      })
      await untilStatus(h, id, 'needs-you')
      expect(viewOf(h, id)?.needs).toEqual({ kind: 'stalled', why, smaller: false })
      expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
      expect(models(h, id).at(-1)).toEqual({
        kind: 'model',
        agent: 'lead',
        asked: 'default-chat-large',
        answered: null,
        fallback: null,
        usage: null,
        received: RECEIVED,
        stalled: why,
      })

      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
      await untilStatus(h, id, 'done')
      expect(h.sessionStarts).toHaveLength(1)
      // It carried on where it was: the read before the stall is still its last move.
      expect(leadPrompts(h)[2]).toContain('Your last move (read)')
    },
  )

  it('a stall is billed for what streamed (S1: M2): the cost line is read again', async () => {
    const spent = [0.1]
    let release = () => undefined as void
    const held = new Promise<void>((resolve) => (release = resolve))
    const { h, id } = await startedRound({
      script: { lead: [async () => (await held, stall('quiet'))] },
      spent,
    })
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.1,
      () => viewOf(h, id),
    )
    spent[0] = 0.25
    release()
    await untilStatus(h, id, 'needs-you')
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.25,
      () => viewOf(h, id)?.cost,
    )
  })

  it('m36: the gateway settles a stall’s spend after the read at the stall, so the cost is read once more then, with no Carry on', async () => {
    const spent = [0.1]
    const { h, id } = await startedRound({
      script: { lead: [stall('quiet')] },
      spent,
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 60_000, settleMs: 500 },
    })
    await untilStatus(h, id, 'needs-you')
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.1,
      () => viewOf(h, id)?.cost,
    )
    // Settled after the stall's own read.
    spent[0] = 0.25
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.25,
      () => viewOf(h, id)?.cost,
    )
  })

  it('a stream broken mid-answer (minors m35): traced with how much came, and billed, so the cost line is read again', async () => {
    const spent = [0.1]
    let release = () => undefined as void
    const held = new Promise<void>((resolve) => (release = resolve))
    const { h, id } = await startedRound({
      script: {
        lead: [
          async () => (await held, new ModelError('MODEL_UNREACHABLE', null, RECEIVED)),
        ],
      },
      spent,
    })
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.1,
      () => viewOf(h, id),
    )
    spent[0] = 0.25
    release()
    await untilStatus(h, id, 'needs-you')
    expect(models(h, id).at(-1)).toEqual({
      kind: 'model',
      agent: 'lead',
      asked: 'default-chat-large',
      answered: null,
      fallback: null,
      usage: null,
      received: RECEIVED,
      stalled: 'broken',
    })
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.25,
      () => viewOf(h, id)?.cost,
    )
  })

  it('every answer is traced with how much came, never what (Global Constraints): the real client over a gateway that streams a sentinel', async () => {
    const SENTINEL = 'SENTINEL-7c1e-never-kept'
    const whole = `{"move":"${SENTINEL}"}`
    const partial = `{"move":{"kind":"read","paths":["${SENTINEL}`
    let n = 0
    const gateway = (async (_url: string, init: RequestInit) => {
      const cut = n++ >= 2
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          const event = (payload: unknown) =>
            c.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
          init.signal?.addEventListener('abort', () => {
            try {
              c.error(init.signal!.reason)
            } catch {
              // Already closed: nothing to cut.
            }
          })
          event({
            model: 'default-chat-large',
            choices: [{ delta: { content: cut ? partial : whole } }],
          })
          if (cut) return
          event({
            model: 'default-chat-large',
            choices: [],
            usage: { prompt_tokens: 4300, completion_tokens: 21 },
          })
          c.enqueue(encoder.encode('data: [DONE]\n\n'))
          c.close()
        },
      })
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'x-litellm-attempted-fallbacks': '0',
        },
      })
    }) as unknown as typeof fetch
    const { h, id } = await startedRound({
      script: {},
      modelFor: (session, onAnswer) =>
        openAiCompatible({
          baseUrl: session.baseUrl,
          key: session.key,
          model: session.model,
          fetch: gateway,
          deadlines: { firstWordMs: 500, quietMs: 50, ceilingMs: 5_000 },
          onAnswer,
        }),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'stalled',
      why: 'quiet',
      smaller: false,
    })
    expect(JSON.stringify(dumpAll(h.file))).not.toContain(SENTINEL)
    expect(JSON.stringify(h.frames)).not.toContain(SENTINEL)
    // Two whole answers that were not moves (one asked twice), then one cut short.
    expect(models(h, id)).toEqual([
      ...[0, 1].map(() => ({
        kind: 'model',
        agent: 'lead',
        asked: 'default-chat-large',
        answered: 'default-chat-large',
        fallback: false,
        usage: { in: 4300, out: 21 },
        received: {
          chars: whole.length,
          firstWordMs: expect.any(Number),
          ms: expect.any(Number),
          longestQuietMs: expect.any(Number),
        },
      })),
      {
        kind: 'model',
        agent: 'lead',
        asked: 'default-chat-large',
        answered: null,
        fallback: false,
        usage: null,
        received: {
          chars: partial.length,
          firstWordMs: expect.any(Number),
          ms: expect.any(Number),
          longestQuietMs: expect.any(Number),
        },
        stalled: 'quiet',
      },
    ])
  })
})

describe('neither model can be reached: we pause, and carry on by ourselves (Rich, 2026-12-21)', () => {
  const down = () => new ModelError('MODEL_UNREACHABLE', 401)
  const SHORT = { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000 }
  const again = (againMs: number[], awayMs = 60_000) => ({ ...SHORT, againMs, awayMs })
  const PAUSED = { kind: 'unreachable', what: 'model', resumes: true }
  const leads = (h: H) => leadPrompts(h).length
  const problems = (h: H) =>
    JSON.parse(dumpAll(h.file)['problems']!) as { code: string; reference: string }[]
  const rounds = (h: H) =>
    h.frames.flatMap((f) => (f.kind === 'state' && f.round !== null ? [f.round] : []))
  const paused = (h: H, id: string) =>
    until(
      () => viewOf(h, id)?.needs?.kind === 'unreachable' && !h.hub.busy(id),
      () => viewOf(h, id),
    )

  /** A gateway whose answer begins, headers and some words, and then breaks off, each time it is asked. */
  function breaking(how: 'ends' | 'errors') {
    let asked = 0
    const fetch = (async () => {
      asked++
      const words = { choices: [{ delta: { content: '{"partly":"' } }] }
      const error = how === 'errors' ? 'data: {"error":{"code":"500"}}\n\n' : ''
      return new Response(`data: ${JSON.stringify(words)}\n\n${error}`, {
        headers: { 'x-litellm-attempted-fallbacks': '0' },
      })
    }) as unknown as typeof globalThis.fetch
    return { fetch, asked: () => asked }
  }

  it.each(['ends', 'errors'] as const)(
    'an answer that began and broke off (its stream %s) is not a model we could not reach: today’s card and its button, never a wait, and never asked and paid for again',
    async (how) => {
      const gateway = breaking(how)
      const { h, id } = await startedRound({
        script: {},
        waits: again([5]),
        modelFor: (session, onAnswer, signal, onHeaders) =>
          openAiCompatible({
            ...session,
            fetch: gateway.fetch,
            onAnswer,
            signal,
            onHeaders,
          }),
      })
      await paused(h, id)
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect(gateway.asked()).toBe(1)
      expect(viewOf(h, id)).toMatchObject({ status: 'needs-you' })
      expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'model' })
      expect(viewOf(h, id)?.reference).toBe(problems(h)[0]!.reference)
      expect(h.store.latestRun(id)?.detail?.away ?? null).toBeNull()
      // Its button is theirs, and asks once.
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
      await until(
        () => gateway.asked() === 2 && !h.hub.busy(id),
        () => h.did,
      )
    },
  )

  it('at a try of ours, an answer that began and broke off ends the wait: today’s card, and no more tries', async () => {
    const broke = new ModelError(
      'MODEL_UNREACHABLE',
      null,
      { chars: 9000, firstWordMs: 5, ms: 90, longestQuietMs: 20 },
      null,
      null,
      null,
      false,
    )
    const { h, id } = await startedRound({
      script: { lead: [down(), broke, broke] },
      waits: again([5]),
    })
    await until(
      () => leads(h) === 2 && !h.hub.busy(id),
      () => h.did,
    )
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(leads(h)).toBe(2)
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'model' })
    expect(h.store.latestRun(id)?.detail?.away).toBeNull()
  })

  it('after 1, 2 and 5 minutes, then every 10, for a day', () => {
    expect(WAITS).toMatchObject({
      againMs: [60_000, 120_000, 300_000, 600_000],
      awayMs: 24 * 60 * 60_000,
    })
  })

  it('waits on the model, on nobody, and holds its app; the next try is the very move, and the round finishes with no press', async () => {
    const { h, id } = await startedRound({
      script: { lead: [read('server.js'), down(), down(), down(), commit(), done()] },
      autoBuild: true,
      waits: again([100, 1]),
    })
    await paused(h, id)
    const run = h.store.latestRun(id)!
    const conversation = h.store.getConversation(id, ALICE.id)!
    expect(viewOf(h, id)?.needs).toEqual(PAUSED)
    expect(viewOf(h, id)?.steps.map((s) => s.state)).not.toContain('halted')
    expect(waitsOnOthersOf(run)).toBe('model')
    expect(waitsOnPerson(conversation, run, false)).toBe(false)
    // A change waiting behind it stays behind it.
    expect(holderOf(h.store, PROJECT.id, () => false)?.id).toBe(id)
    await untilStatus(h, id, 'done')
    // The move it met is the move it asks again, with nothing lost and nothing made twice.
    const [, met, ...tries] = leadPrompts(h)
    expect(tries.slice(0, 3)).toEqual([met, met, met])
    expect(h.commits).toHaveLength(1)
    expect(h.started).toHaveLength(1)
    expect(h.sessionStarts).toHaveLength(1)
    // One problem, and one reference, however many tries.
    expect(problems(h).map((p) => p.code)).toEqual(['MODEL_UNREACHABLE'])
  })

  it('a try says nothing until the model answers: never working, then waiting, then working', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down(), down(), down(), commit(), done()] },
      autoBuild: true,
      waits: again([5]),
    })
    await untilStatus(h, id, 'done')
    const from = rounds(h).findIndex((r) => r.needs !== null)
    const states = rounds(h)
      .slice(from)
      .map((r) => (r.status === 'needs-you' ? 'paused' : r.status))
    const changes = states.filter((s, i) => s !== states[i - 1])
    expect(changes).toEqual(['paused', 'working', 'done'])
  })

  it('what a try costs when it fails: the one model call, on the session it had, and three reads of the app and one of the cost', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down(), down()] },
      waits: again([30, 60_000]),
    })
    await paused(h, id)
    const before = h.did.length
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    await paused(h, id)
    const did = h.did.slice(before).map((d) => d.split(' ')[0])
    expect(did).toEqual(['getTree', 'getFile', 'getFile', 'budget'])
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('after a day of trying: today’s card, theirs to carry on, and no more tries', async () => {
    let at = Date.parse('2026-12-21T22:00:00.000Z')
    const { h, id } = await startedRound({
      script: { lead: [down(), down(), down(), commit()] },
      waits: again([10], 24 * 60 * 60_000),
      now: () => new Date(at),
    })
    await paused(h, id)
    at += 24 * 60 * 60_000
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'model' })
    expect(viewOf(h, id)?.reference).toBe(problems(h)[0]!.reference)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(leads(h)).toBe(2)
    // Carry on begins a day of its own.
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => leads(h) === 3,
      () => h.did,
    )
    await paused(h, id)
    expect(viewOf(h, id)?.needs).toEqual(PAUSED)
  })

  it('Stop while it waits: no more tries, and the session ended', async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [down(), commit()] },
      waits: again([30]),
    })
    await paused(h, id)
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(leads(h)).toBe(1)
    expect(h.ended).toEqual(['session-1'])
    expect(holderOf(h.store, PROJECT.id, () => false)).toBeUndefined()
  })

  it('Stop while a try is under way: stopped at once, and its answer is never done', async () => {
    const answer = held<unknown>()
    const { h, id, conversation } = await startedRound({
      script: { lead: [down(), () => answer.promise, done()] },
      waits: again([5]),
    })
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    answer.resolve(commit())
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect([viewOf(h, id)?.status, h.commits.length, leads(h)]).toEqual(['stopped', 0, 2])
  })

  it('carried on by hand while it waits: once, never by both', async () => {
    const answer = held<unknown>()
    const { h, id } = await startedRound({
      script: { lead: [down(), () => answer.promise, done()] },
      autoBuild: true,
      waits: again([40]),
    })
    await paused(h, id)
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(leads(h)).toBe(2)
    answer.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
  })

  it('carried on by hand and still nobody: one next try, not two', async () => {
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 9 }, down) },
      waits: again([80, 60_000]),
    })
    await paused(h, id)
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(leads(h)).toBe(2)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(leads(h)).toBe(3)
  })

  it.each([
    ['a whole answer since', false],
    ['stopped, and carried on', true],
  ])('a day is counted from the wait at hand: %s begins another', async (_, stop) => {
    let at = Date.parse('2026-12-21T22:00:00.000Z')
    const { h, id, conversation } = await startedRound({
      script: { lead: stop ? [down(), down()] : [down(), read('server.js'), down()] },
      waits: again(stop ? [60_000] : [30, 60_000], 24 * 60 * 60_000),
      now: () => new Date(at),
    })
    await paused(h, id)
    at += 23 * 60 * 60_000
    if (stop) {
      h.rounds.stop(conversation)
      at += 2 * 60 * 60_000
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    }
    await until(
      () => leads(h) === (stop ? 2 : 3),
      () => h.did,
    )
    await paused(h, id)
    expect(h.store.latestRun(id)?.detail?.away).toEqual({
      since: new Date(at).toISOString(),
      tries: 1,
    })
  })

  it('the platform away, or a model that takes the request and never answers, at a try: still waiting, still trying', async () => {
    let trees = 0
    const { h, id } = await startedRound({
      script: {
        lead: [down(), new ModelError('MODEL_STALLED', null, null), commit(), done()],
      },
      fallback: () => false,
      autoBuild: true,
      waits: again([5]),
      tree: () => {
        if (++trees === 2) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return { commitSha: BASE }
      },
    })
    await untilStatus(h, id, 'done')
    expect(rounds(h).flatMap((r) => (r.needs === null ? [] : [r.needs]))).toEqual(
      expect.arrayContaining([PAUSED]),
    )
    for (const r of rounds(h)) if (r.needs !== null) expect(r.needs).toEqual(PAUSED)
  })

  it('a refusal that is theirs to answer, met at a try, is said as ever', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down(), new ModelError('MODEL_NOT_AVAILABLE', 400)] },
      waits: again([5]),
    })
    await until(
      () => viewOf(h, id)?.needs?.kind === 'refused',
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'MODEL_NOT_AVAILABLE' })
    expect(problems(h)).toHaveLength(2)
  })

  it('its session near its end is renewed for a try, for what was left of its $2, and never asked about', async () => {
    let at = Date.parse('2026-12-21T22:00:00.000Z')
    const { h, id } = await startedRound({
      script: { lead: [down(), down()] },
      spent: [0.5],
      waits: again([20, 60_000], 24 * 60 * 60_000),
      now: () => new Date(at),
    })
    await paused(h, id)
    at += 239 * 60_000
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    expect(h.sessionStarts.map((s) => s.options)).toEqual([
      { capUsd: 2, durationMinutes: 240 },
      { capUsd: 1.5, durationMinutes: 240 },
    ])
    expect(h.ended).toEqual(['session-1'])
  })

  describe('what is left of its $2 is kept until a session has started with it', () => {
    const START = Date.parse('2026-12-21T22:00:00.000Z')
    const FULL = { capUsd: 2, durationMinutes: 240 }
    const LEFT = { capUsd: expect.closeTo(0.1, 6) as number, durationMinutes: 240 }
    const gatewayDown = () => new ModelError('MODEL_UNREACHABLE', 503)
    /** A round that waits, $1.90 of its $2 spent, and its session then near its end. */
    async function nearItsEnd(options: Partial<Options>) {
      let at = START
      const begun = await startedRound({
        script: { lead: [down(), down()] },
        spent: [1.9],
        waits: again([30, 5, 5, 5, 5, 60_000], 24 * 60 * 60_000),
        now: () => new Date(at),
        ...options,
      })
      await paused(begun.h, begun.id)
      at += 239 * 60_000
      return begun
    }
    const starts = (h: H) => h.sessionStarts.map((s) => s.options)

    it.each([1, 3])('through %i starts that failed', async (fails) => {
      const { h, id } = await nearItsEnd({
        // The first start is the round's own.
        startFails: (n) => (n >= 1 && n <= fails ? gatewayDown() : undefined),
      })
      await until(
        () => leads(h) === 2,
        () => h.did,
      )
      await paused(h, id)
      expect(starts(h)).toEqual([FULL, LEFT])
      expect(h.ended).toEqual(['session-1'])
      // It has its session: nothing is kept for another.
      expect(h.store.latestRun(id)?.detail?.capLeftUsd ?? null).toBeNull()
    })

    it('what it spent not known (the gateway did not say): still waiting, its session kept, until it is known', async () => {
      const spent: (number | null)[] = [null]
      const { h, id } = await nearItsEnd({ spent })
      await until(
        () => (h.store.latestRun(id)?.detail?.away?.tries ?? 0) >= 4,
        () => h.store.latestRun(id)?.detail,
      )
      expect(viewOf(h, id)?.needs).toEqual(PAUSED)
      expect([starts(h), h.ended, leads(h)]).toEqual([[FULL], [], 1])
      expect(problems(h)).toHaveLength(1)
      spent[0] = 1.9
      await until(
        () => leads(h) === 2,
        () => h.did,
      )
      expect(starts(h)).toEqual([FULL, LEFT])
    })

    it('our server restarted before a session started with it: the next is still for what was left', async () => {
      const kept: unknown[] = []
      const { h, id, conversation } = await nearItsEnd({
        waits: again([30, 60_000], 24 * 60 * 60_000),
        startFails: (n) => {
          if (n === 0) return undefined
          // Already in the store, were our server to stop here.
          kept.push(h.store.latestRun(id)?.detail?.capLeftUsd)
          return gatewayDown()
        },
      })
      await until(
        () => h.ended.length === 1 && !h.hub.busy(id),
        () => h.did,
      )
      expect(kept).toEqual([LEFT.capUsd])
      const after = harness(
        { script: STRAIGHT, autoBuild: true, sessionIds: 'after' },
        h.file,
      )
      after.rounds.interruptedOnBoot()
      after.rounds.carryOn(conversation, NEW_TOKEN)
      await untilStatus(after, id, 'done')
      expect(starts(after)).toEqual([LEFT])
    })

    it('none left: the $2 is theirs to give again, as ever, and Carry on gives it whole', async () => {
      const { h, id } = await nearItsEnd({ spent: [2] })
      await until(
        () => viewOf(h, id)?.needs?.kind === 'checkpoint' && !h.hub.busy(id),
        () => viewOf(h, id),
      )
      expect(starts(h)).toEqual([FULL])
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
      await until(
        () => leads(h) === 2,
        () => h.did,
      )
      expect(starts(h)).toEqual([FULL, FULL])
    })
  })

  it('our server restarted: no token to act with, so nothing promised; a page that watched hands one over, and it carries on', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down()] },
      waits: again([60_000]),
    })
    await paused(h, id)
    const after = harness(
      { script: STRAIGHT, autoBuild: true, sessionIds: 'after' },
      h.file,
    )
    after.rounds.interruptedOnBoot()
    expect(viewOf(after, id)).toMatchObject({
      status: 'needs-you',
      needs: { kind: 'token' },
      reference: null,
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(after.model.calls).toEqual([])
    after.rounds.carryOn(after.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await untilStatus(after, id, 'done')
  })

  it('its app deleted while it waits: nothing is tried, and nothing thrown', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { h, id, conversation } = await startedRound({
        script: { lead: [down(), commit()] },
        waits: again([20]),
      })
      await paused(h, id)
      h.rounds.stop(conversation)
      h.store.forgetApp(PROJECT.id)
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect([leads(h), errors.mock.calls]).toEqual([1, []])
    } finally {
      errors.mockRestore()
    }
  })
})

describe('m60: Stop cuts an answer still streaming', () => {
  it('the request is aborted at Stop, not paid for to its ceiling', async () => {
    const signals: AbortSignal[] = []
    const gateway = (async (_url: string, init: RequestInit) => {
      signals.push(init.signal!)
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          init.signal?.addEventListener('abort', () => {
            try {
              c.error(init.signal!.reason)
            } catch {
              // Already closed: nothing to cut.
            }
          })
          // Words begin, and never end.
          c.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                model: 'default-chat-large',
                choices: [{ delta: { content: '{"move":' } }],
              })}\n\n`,
            ),
          )
        },
      })
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'x-litellm-attempted-fallbacks': '0',
        },
      })
    }) as unknown as typeof fetch
    const { h, id, conversation } = await startedRound({
      script: {},
      modelFor: (session, onAnswer, signal) =>
        openAiCompatible({
          baseUrl: session.baseUrl,
          key: session.key,
          model: session.model,
          fetch: gateway,
          onAnswer,
          signal,
        }),
    })
    await until(
      () => signals.length === 1,
      () => h.did,
    )
    expect(signals[0]!.aborted).toBe(false)
    h.rounds.stop(conversation)
    await until(
      () => signals[0]!.aborted,
      () => h.did,
    )
    await untilStatus(h, id, 'stopped')
    expect(signals).toHaveLength(1)
    // Its leg has ended (forgotten here, m58) before the store closes.
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
  })

  it('the review’s I1 (m58 with m36): carried on after that Stop, the cut answer’s later cost read never writes the stopped leg over the new one', async () => {
    const signals: AbortSignal[] = []
    const gateway = (async (_url: string, init: RequestInit) => {
      signals.push(init.signal!)
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          init.signal?.addEventListener('abort', () => {
            try {
              c.error(init.signal!.reason)
            } catch {
              // Already closed: nothing to cut.
            }
          })
          c.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                model: 'default-chat-large',
                choices: [{ delta: { content: '{"move":' } }],
              })}\n\n`,
            ),
          )
        },
      })
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'x-litellm-attempted-fallbacks': '0',
        },
      })
    }) as unknown as typeof fetch
    const { h, id, conversation } = await startedRound({
      script: {},
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 60_000, settleMs: 200 },
      modelFor: (session, onAnswer, signal) =>
        openAiCompatible({
          baseUrl: session.baseUrl,
          key: session.key,
          model: session.model,
          fetch: gateway,
          onAnswer,
          signal,
        }),
    })
    await until(
      () => signals.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await untilStatus(h, id, 'stopped')
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => signals.length === 2,
      () => h.did,
    )
    // Past the first leg's settle: its read is not the new leg's to write.
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(viewOf(h, id)?.status).toBe('working')
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    await untilStatus(h, id, 'stopped')
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
  })
})
describe('the cost (Decision 14)', () => {
  it("after a model call, the conversation's figure is its sessions' spend, and the month's is the budget's", async () => {
    const { h, id } = await startedRound({ script: STRAIGHT, spent: [0.4] })
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.4,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.cost).toEqual({
      conversationUsd: 0.4,
      monthLeftUsd: 9.6,
      resetsAt: '2026-10-01T07:00:00.000Z',
    })
  })

  it('m18: built, the figure is read again at the end: the last answers came inside the 5 s between reads', async () => {
    const spent = [0.1]
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          async () => {
            // Spend lands while the round answers, faster than the reads come.
            spent[0] = 0.3
            return commit()
          },
          done(),
        ],
      },
      spent,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.3,
      () => viewOf(h, id)?.cost,
    )
  })

  it('a spend the gateway did not say leaves the figure unknown', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT, spent: [null] })
    await until(
      () => viewOf(h, id)?.cost.monthLeftUsd === 9.6,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.cost.conversationUsd).toBeNull()
  })
})

describe('no credential anywhere (Global Constraints)', () => {
  it('after a whole round: no mft_ and no sk- in any prompt, any table, or any frame', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    expect(JSON.stringify(h.model.calls)).not.toMatch(/mft_|sk-/)
    expect(JSON.stringify(dumpAll(h.file))).not.toMatch(/mft_|sk-/)
    expect(JSON.stringify(h.frames)).not.toMatch(/mft_|sk-/)
  })

  it('the trace says what each platform call named: the commits, the build, the release, the sandbox and its instance', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    const platform = h.store
      .listTrace(h.store.latestRun(id)!.id)
      .map((t) => t.entry as { kind: string; operation?: string; named?: string | null })
      .filter((e) => e.kind === 'platform')
      .map((e) => `${e.operation} ${e.named}`)
    expect(platform).toEqual(
      expect.arrayContaining([
        'startAgentSession session-1',
        `createCommit dry run on ${BASE}`,
        `createCommit on ${BASE}`,
        `startBuild ${'c1'.padEnd(40, '0')}`,
        'createRelease build-1',
        'deploy sandbox',
        'getInstanceOutput instance-1',
        'endAgentSession session-1',
      ]),
    )
  })
})

describe('the store is enough (a reconnect, or a restart)', () => {
  it("the round's view is folded from the store alone, and says nothing before a round", async () => {
    const h = harness({ script: STRAIGHT })
    const conversation = agreed(h)
    expect(viewOf(h, conversation.id)).toBeNull()
  })
})

describe('the round frees its app (F4 Task 6, Decision 5)', () => {
  it('built: once its work has ended, the line starts the next change, with no request', async () => {
    const begun: string[] = []
    const h = harness({
      script: STRAIGHT,
      autoBuild: true,
      ended: (conversation) => line.released(conversation.projectId),
    })
    const conversation = agreed(h)
    h.tokens.put(conversation.id, TOKEN)
    const line: Line = createLine({
      store: h.store,
      hub: h.hub,
      now: () => new Date(),
      begin: (next) => {
        begun.push(next.id)
        h.store.setState(next.id, 'planning')
      },
    })
    const next = h.store.createChange(
      ALICE.id,
      PROJECT.id,
      'Word count',
      'Also a word count.',
    )
    expect(line.join(next)).toBe('waiting')
    h.rounds.start(conversation, TOKEN)
    await untilStatus(h, conversation.id, 'done')
    await until(
      () => begun.length > 0,
      () => begun,
    )
    expect(stateOf(h, conversation.id)).toBe('built')
    expect(begun).toEqual([next.id])
  })
})

describe('the lead on an app that exists (F4 Task 8)', () => {
  /** docs/plan.md as F2 committed it: what round 1 reads from the tree. */
  const TREE_PLAN = planMarkdown(PROJECT.name, PLAN, {
    late: 'It closes at the deadline.',
  })
  const WORD_COUNT = 'Also show a word count on each response.'
  const STAGING: Incident = {
    id: 'incident-9',
    instanceId: 'instance-staging-2',
    releaseId: 'release-1',
    exitReason: 'the process exited with code 1',
    failedCheck: 'readiness: GET /healthz, no answer after 87 attempts',
    logTail: "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/count.js'",
    diffSinceHealthy: '+ import ./count.js',
    prompt: 'The app could not start on staging: a module it imports is missing.',
  }

  /** A change on the app, agreed and committed: its round is next. m167: from *[Take it out]*, its attribute. */
  function agreedChange(h: H, attribute?: string) {
    h.store.rememberPerson(ALICE)
    const change = h.store.createChange(ALICE.id, PROJECT.id, 'Word count', WORD_COUNT)
    h.store.addMessage(change.id, 'we', { kind: 'project', project: PROJECT })
    h.store.addMessage(change.id, 'person', {
      kind: 'asked',
      change: 1,
      words: WORD_COUNT,
      fix: null,
      ...(attribute === undefined ? {} : { attribute: { name: attribute } }),
    })
    h.store.savePlan(change.id, {
      ...PLAN,
      youSee: `${PLAN.youSee} Each response shows its word count.`,
      onlyYouKnow: [],
      changed: ['youSee'],
    })
    h.store.addMessage(change.id, 'person', {
      kind: 'agreed',
      version: 1,
      answers: {},
      commitSha: BASE,
      sent: [],
    })
    const made = h.store.setState(change.id, 'agreed')
    h.hub.subscribe(made.id, (frame) => h.frames.push(frame))
    return made
  }

  /** A fix of ours, carrying staging's incident: no plan to agree. */
  function fixing(h: H) {
    h.store.rememberPerson(ALICE)
    const fix = h.store.createChange(
      ALICE.id,
      PROJECT.id,
      "It didn't start on the trying-out address",
      "It didn't start on the trying-out address",
    )
    h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
    h.store.addMessage(fix.id, 'we', {
      kind: 'asked',
      change: 1,
      words: "It didn't start on the trying-out address",
      fix: { incidentId: STAGING.id },
    })
    return fix
  }

  /** The live address's incident: a first launch that did not start (F5 Decision 13). */
  const LIVE: Incident = {
    ...STAGING,
    id: 'incident-live',
    exitReason: 'the live start exited with code 1',
    logTail: 'Error: MONGODB_URI is required (on the live address)',
    prompt: 'The application failed to start in its production environment.',
  }

  /** A fix of ours for a start on the live address, as the page asks it. */
  function fixingLive(h: H) {
    h.store.rememberPerson(ALICE)
    const fix = h.store.createChange(
      ALICE.id,
      PROJECT.id,
      "It didn't start on the live address",
      "It didn't start on the live address",
    )
    h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
    h.store.addMessage(fix.id, 'we', {
      kind: 'asked',
      change: 1,
      words: "It didn't start on the live address",
      fix: { incidentId: LIVE.id, environment: 'production' },
    })
    return fix
  }

  /** A dry run that signed nobody in (F5 Decision 8, M4's shape), as the page hands it over. */
  const DRY_RUN = {
    rehearsalId: '55555555-5555-4555-8555-555555555555',
    signInStatus: null,
    attributesReleased: ['mail'],
    attributesAsked: ['ubcEduCwlPuid', 'mail'],
  }

  /** A fix of ours for a dry run on the live setup that signed nobody in. */
  function fixingDryRun(h: H) {
    h.store.rememberPerson(ALICE)
    const words = "The dry run didn't sign anyone in"
    const fix = h.store.createChange(ALICE.id, PROJECT.id, words, words)
    h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
    h.store.addMessage(fix.id, 'we', {
      kind: 'asked',
      change: 1,
      words,
      fix: { dryRun: DRY_RUN },
    })
    return fix
  }

  /** F6 Decision 9: a fix of ours for the live address that stopped answering. */
  const OUTAGE = { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' }
  function fixingOutage(h: H) {
    h.store.rememberPerson(ALICE)
    const words = "Your students couldn't reach it"
    const fix = h.store.createChange(ALICE.id, PROJECT.id, words, words)
    h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
    h.store.addMessage(fix.id, 'we', {
      kind: 'asked',
      change: 1,
      words,
      fix: { outage: OUTAGE },
    })
    return fix
  }

  /** M280: a fix of ours for a test with everyone at once that didn't keep up, as the page hands it over. */
  const LOAD = {
    loadRehearsalId: '66666666-6666-4666-8666-666666666666',
    reason: '66.6% of requests were answered (12990 of 19500); the mark is 99%',
  }
  function fixingLoad(h: H) {
    h.store.rememberPerson(ALICE)
    const words = 'The test with everyone at once didn’t keep up'
    const fix = h.store.createChange(ALICE.id, PROJECT.id, words, words)
    h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
    h.store.addMessage(fix.id, 'we', {
      kind: 'asked',
      change: 1,
      words,
      fix: { loadRehearsal: LOAD },
    })
    return fix
  }

  function started(options: Options, make: (h: H) => Conversation = agreed) {
    const h = harness(options)
    const conversation = make(h)
    h.tokens.put(conversation.id, TOKEN)
    h.rounds.start(conversation, TOKEN)
    return { h, id: conversation.id, conversation }
  }

  const firstPrompt = async (h: H) => {
    await until(
      () => leadPrompts(h).length > 0,
      () => h.did,
    )
    return leadPrompts(h)[0]!
  }

  const THEIRS =
    'What they first wrote, in their words. Where the plan differs, the plan wins, and what the plan leaves out was left out on purpose:'

  it('a first build shows the lead what they first wrote, at every move', async () => {
    const { h } = started({ script: STRAIGHT })
    await until(
      () => leadPrompts(h).length === 3,
      () => h.did,
    )
    const prompts = leadPrompts(h)
    for (const prompt of prompts) expect(prompt).toContain(`${THEIRS}\n${WORDS}\n`)
  })

  it.each([
    ['a change', agreedChange],
    ['a fix of a start', fixing],
    ['a fix of a dry run', fixingDryRun],
    ['a fix of an outage', fixingOutage],
    ['a fix of a load test', fixingLoad],
  ])('%s is never shown it', async (_, make) => {
    const { h } = started({ script: STRAIGHT }, (made) => make(made))
    expect(await firstPrompt(h)).not.toContain(THEIRS)
  })

  it('reads docs/plan.md from the tree for its round, never the store’s', async () => {
    const { h } = started({
      script: STRAIGHT,
      files: { 'docs/plan.md': `${TREE_PLAN}\nEdited in the tree since.\n` },
    })
    expect(await firstPrompt(h)).toContain('Edited in the tree since.')
  })

  it("round 1 of a first conversation reads the very text the store's plan makes: F2 committed it", async () => {
    const { h } = started({ script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } })
    const prompt = await firstPrompt(h)
    expect(prompt).toContain(
      `The plan we agreed (docs/plan.md, committed):\n${TREE_PLAN}`,
    )
    // The same text it read before F4, from the store.
    const { h: before } = started({ script: STRAIGHT })
    expect(await firstPrompt(before)).toContain(TREE_PLAN)
  })

  it('reads the list they agreed to from the tree, and gives it to the lead after the plan', async () => {
    const list =
      '# Reading responses: what we agreed it does\n\n- S1. Post once a week.\n'
    const { h } = started({
      script: STRAIGHT,
      files: { 'docs/plan.md': TREE_PLAN, 'docs/stories.md': list },
    })
    const prompt = await firstPrompt(h)
    expect(prompt.indexOf(list)).toBeGreaterThan(prompt.indexOf(TREE_PLAN))
    expect(prompt).toContain('check that the code does each one')
  })

  it('someone they named only in a line of the list, or in what they said was wrong, may be staff: those are their words', async () => {
    const line = 'My TA (sam@ubc.ca) sees them all.'
    const staff = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: ['sam@ubc.ca', 'lee@ubc.ca'] }),
    )
    const edits = { changed: {}, removed: [], added: [] }
    const { h, id } = started(
      { script: { lead: [read('server.js'), commit([staff]), done()] }, autoBuild: true },
      (h) => {
        const conversation = agreed(h)
        h.store.addMessage(conversation.id, 'we', {
          kind: 'stories',
          version: 1,
          stories: [{ id: 'S1', about: 'you', text: line, from: line, instead: null }],
          changed: [],
          removed: [],
          cannot: [],
        })
        h.store.addMessage(conversation.id, 'person', {
          kind: 'stories-wrong',
          version: 1,
          words: 'And lee@ubc.ca marks them.',
          edits,
        })
        return conversation
      },
    )
    await untilStatus(h, id, 'done')
    expect(h.commits.flatMap((c) => c.changes)).toContainEqual(staff)
  })

  it('a change’s round names the lines of the list it alters, and takes out', async () => {
    const line = 'See a word count beside each response.'
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      (h) => {
        const change = agreedChange(h)
        h.store.savePlan(change.id, {
          ...PLAN,
          onlyYouKnow: [],
          changed: ['youSee'],
          stories: [{ id: 'S2', about: 'you', text: line, from: line, instead: null }],
          storyMarks: { changed: ['S2'], removed: ['Read them as a list.'] },
        })
        return change
      },
    )
    expect(await firstPrompt(h)).toContain(
      [
        'The lines of docs/stories.md it changed, as they now read:',
        `- S2. ${line}`,
        '- Taken out: Read them as a list.',
      ].join('\n'),
    )
  })

  it('a change of the detail alone is told to the lead, and never the page', async () => {
    const { h, id } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      (h) => {
        const change = agreedChange(h)
        h.store.savePlan(change.id, {
          ...PLAN,
          onlyYouKnow: [],
          detail: '### Words',
          detailChanged: true,
        })
        return change
      },
    )
    expect(await firstPrompt(h)).toContain(
      'The parts of the plan it changed, as they now read:\n- In detail: read it in docs/plan.md, under that heading\n',
    )
    expect(JSON.stringify(shownPlanOf(h.store, id))).not.toContain('detailChanged')
  })

  it("a docs/plan.md it cannot read falls back to the store's plan", async () => {
    const { h } = started({ script: STRAIGHT })
    expect(await firstPrompt(h)).toContain(TREE_PLAN)
  })

  it('a change’s round carries what they asked and the parts that changed, as they now read; a first round neither', async () => {
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      agreedChange,
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toContain(`- "${WORD_COUNT}"`)
    expect(prompt).toContain(
      `- What you see: ${PLAN.youSee} Each response shows its word count.`,
    )
    expect(prompt).not.toContain('- What students see:')
    expect(prompt).toMatch(/already works/)
    const { h: first } = started({ script: STRAIGHT })
    expect(await firstPrompt(first)).not.toMatch(
      /The change we agreed|trying-out address/,
    )
  })

  it("m167: a change from [Take it out] carries the attribute's name into the lead's view, beside their words", async () => {
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      (h) => agreedChange(h, 'givenName'),
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toContain(`- "${WORD_COUNT}"`)
    expect(prompt).toMatch(/auth\.attributes[^\n]*: givenName$/m)
  })

  /** W8: the fix, as office-hour-slots' first commit wrote it (467d4bc), and the commit that made it. */
  const FIXED =
    "import express from 'express'\nconst app = express()\n// any time this week\n"
  const FIX_ACCOUNT = 'Times on any day of this week are taken'
  const commitFix = () =>
    commit([write('server.js', FIXED)], {
      line: 'Taking times on any day of this week.',
      account: FIX_ACCOUNT,
    })

  it("W8: a change's commit stays in the lead's view after the read that follows it, with its account and its file, so it is never made again (office-hour-slots' loop, 7329-495E)", async () => {
    const { h, id } = started(
      {
        script: {
          lead: [read('server.js'), commitFix(), read('routes/weeks.js'), done()],
        },
        files: { 'docs/plan.md': TREE_PLAN },
        autoBuild: true,
      },
      agreedChange,
    )
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts).toHaveLength(4)
    for (const prompt of prompts.slice(0, 2))
      expect(prompt).not.toMatch(/What you have committed this round/)
    // After the read that follows the commit, the run's last move is that read: the commit is
    // still said, in its own section.
    for (const prompt of prompts.slice(2)) {
      expect(prompt).toMatch(/What you have committed this round/)
      expect(prompt).toMatch(
        new RegExp(`^- c100000: ${FIX_ACCOUNT} \\(server\\.js\\)$`, 'm'),
      )
    }
  })

  it('W8: a file the lead committed stays in its view as it wrote it, never to be read again to be seen; a read after it comes first', async () => {
    const { h, id } = started(
      {
        script: {
          lead: [read('server.js'), commitFix(), read('routes/weeks.js'), done()],
        },
        files: { 'docs/plan.md': TREE_PLAN },
        autoBuild: true,
      },
      agreedChange,
    )
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    // Straight after the commit, with no read between: the file as committed, never as it was.
    expect(prompts[2]).toContain(`--- server.js\n${FIXED}`)
    expect(prompts[2]).not.toContain(FILES['server.js'])
    // A read after it: both shown, the newest first.
    const after = prompts[3]!
    expect(after).toContain(`--- server.js\n${FIXED}`)
    expect(after.indexOf('--- routes/weeks.js')).toBeLessThan(
      after.indexOf('--- server.js'),
    )
  })

  it('W8: a change ends once what it asks is committed: its paragraph and the rules say so, and never to commit the same change again', async () => {
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      agreedChange,
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toContain('Once what it asks for is committed, answer done.')
    expect(prompt).toMatch(/never commit the same change again/i)
    const { h: fix } = started({ script: STRAIGHT }, fixing)
    expect(await firstPrompt(fix)).toContain(
      'Once what it asks for is committed, answer done.',
    )
    // A first round has the rules, not the change's paragraph.
    const { h: first } = started({ script: STRAIGHT })
    const firstRound = await firstPrompt(first)
    expect(firstRound).toMatch(/never commit the same change again/i)
    expect(firstRound).not.toContain('Once what it asks for is committed, answer done.')
  })

  it("a fix's round starts at the pages, no plan agreed, with staging's incident in its view", async () => {
    const { h, id } = started(
      {
        script: { lead: [] },
        incident: (environment, incidentId) =>
          environment === 'staging' && incidentId === STAGING.id ? STAGING : undefined,
      },
      fixing,
    )
    const prompt = await firstPrompt(h)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.did).toContain(`listIncidents staging ${STAGING.id}`)
    for (const said of [
      STAGING.exitReason,
      STAGING.failedCheck,
      STAGING.logTail,
      STAGING.prompt,
      STAGING.diffSinceHealthy,
    ])
      expect(prompt).toContain(said)
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it("a staging incident refused to our token (a high or very-high app's): only that it did not start, and why we cannot read it; nothing shown as a problem", async () => {
    const { h, id } = started({ script: { lead: [] }, incident: () => 'high' }, fixing)
    const prompt = await firstPrompt(h)
    expect(prompt).toMatch(/did not start on the trying-out address/)
    expect(prompt).toMatch(/cannot read why/i)
    expect(prompt).not.toContain(STAGING.logTail)
    expect(viewOf(h, id)).toMatchObject({
      status: 'working',
      needs: null,
      reference: null,
    })
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([])
  })

  it("a fix of a start on the live address reads production's incident, and its view says the live address (F5 Decision 13)", async () => {
    const { h, id } = started(
      {
        script: { lead: [] },
        incident: (environment, incidentId) =>
          environment === 'production' && incidentId === LIVE.id ? LIVE : undefined,
      },
      fixingLive,
    )
    const prompt = await firstPrompt(h)
    expect(h.did).toContain(`listIncidents production ${LIVE.id}`)
    expect(h.did).not.toContain(`listIncidents staging ${LIVE.id}`)
    expect(prompt).toMatch(/did not start on the live address/)
    expect(prompt).not.toMatch(/trying-out address/)
    for (const said of [LIVE.exitReason, LIVE.logTail, LIVE.prompt])
      expect(prompt).toContain(said)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
  })

  it("a high or very-high app's live incident refused to our token: only that it did not start there, and why we cannot read it", async () => {
    const { h, id } = started(
      { script: { lead: [] }, incident: () => 'high' },
      fixingLive,
    )
    const prompt = await firstPrompt(h)
    expect(h.did).toContain(`listIncidents production ${LIVE.id}`)
    expect(prompt).toMatch(/did not start on the live address/)
    expect(prompt).toMatch(/cannot read why/i)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(viewOf(h, id)).toMatchObject({
      status: 'working',
      needs: null,
      reference: null,
    })
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([])
  })

  it("a dry run's fix reads no incident: its view says the dry run signed nobody in, what the sign-in answered, and which details it asked for and never got (F5 Decision 8)", async () => {
    const { h, id } = started(
      { script: { lead: [] }, incident: () => LIVE },
      fixingDryRun,
    )
    const prompt = await firstPrompt(h)
    expect(h.did.filter((d) => d.startsWith('listIncidents'))).toEqual([])
    expect(prompt).toMatch(/dry run on the live setup did not sign anyone in/)
    expect(prompt).toMatch(/no sign-in was completed/i)
    expect(prompt).toContain('The details its registration asks for: ubcEduCwlPuid, mail')
    expect(prompt).toContain('The details the sign-in carried: mail')
    expect(prompt).toContain('Asked for and never carried: ubcEduCwlPuid')
    expect(prompt).not.toMatch(/did not start/)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it("m280: a load rehearsal's fix reads no incident: its view says the test with everyone at once didn't keep up on the trying-out address, with the platform's reason", async () => {
    const { h, id } = started({ script: { lead: [] }, incident: () => LIVE }, fixingLoad)
    const prompt = await firstPrompt(h)
    expect(h.did.filter((d) => d.startsWith('listIncidents'))).toEqual([])
    expect(prompt).toMatch(/test with everyone at once did not keep up/)
    expect(prompt).toContain(`What Manifest measured, in its words: ${LOAD.reason}`)
    expect(prompt).not.toMatch(/did not start|dry run/)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(prompt).not.toContain(LOAD.loadRehearsalId)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it("an outage's fix reads no incident: its view says when the live address stopped answering, that nothing records why, and nothing it wrote can be read (F6 Decision 9)", async () => {
    const { h, id } = started(
      { script: { lead: [] }, incident: () => LIVE },
      fixingOutage,
    )
    const prompt = await firstPrompt(h)
    expect(h.did.filter((d) => d.startsWith('listIncidents'))).toEqual([])
    expect(prompt).toMatch(/stopped answering on its live address/)
    expect(prompt).toContain(`between ${OUTAGE.from} and ${OUTAGE.to}`)
    expect(prompt).toMatch(/no record of why/)
    expect(prompt).toMatch(/nothing it wrote while it ran can be read/)
    expect(prompt).not.toMatch(/did not start/)
    expect(prompt).not.toContain(LIVE.logTail)
    expect(viewOf(h, id)?.steps[0]).toMatchObject({ key: 'pages', state: 'now' })
    expect(h.store.latestPlan(id)).toBeUndefined()
  })

  it('m198: an outage whose live member was heard stopping in its window: its fix reads that exit’s Incident, and its lead is told what Manifest recorded', async () => {
    const heardStopping = (h: H) => {
      const fix = fixingOutage(h)
      const production = (more: Record<string, unknown>) => ({
        instanceId: 'i-9',
        releaseId: 'r-1',
        environment: 'production',
        ...more,
      })
      // An unhealthy exit is said about a minute in: before the outage's first miss.
      h.store.addHistory({
        id: 'e-incident',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:10.000Z',
        type: 'incident.opened',
        detail: production({ incidentId: 'incident-live' }),
      })
      h.store.addHistory({
        id: 'e-exited',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:11.000Z',
        type: 'instance.exited',
        detail: production({ reason: 'unhealthy', replacement: 'scheduled' }),
      })
      return fix
    }
    const read: string[] = []
    const { h } = started(
      {
        script: { lead: [] },
        incident: (environment, incidentId) => {
          read.push(`${environment} ${incidentId}`)
          return LIVE
        },
      },
      heardStopping,
    )
    const prompt = await firstPrompt(h)
    expect(read).toEqual(['production incident-live'])
    expect(prompt).toMatch(/stopped answering on its live address/)
    expect(prompt).toMatch(/Manifest saw it stop, and recorded this:/)
    expect(prompt).toContain(LIVE.logTail)
    expect(prompt).not.toMatch(/no record of why/)

    const high = started({ script: { lead: [] }, incident: () => 'high' }, heardStopping)
    const unread = await firstPrompt(high.h)
    expect(unread).toMatch(/Manifest saw it stop, but we cannot read its record/)
    expect(unread).not.toContain(LIVE.logTail)
  })

  it('m198 (the review’s Minor 9): that Incident’s read refused: the fix goes on with no record, as before', async () => {
    const heardStopping = (h: H) => {
      const fix = fixingOutage(h)
      h.store.addHistory({
        id: 'e-incident-2',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:10.000Z',
        type: 'incident.opened',
        detail: {
          instanceId: 'i-9',
          environment: 'production',
          incidentId: 'incident-live',
        },
      })
      h.store.addHistory({
        id: 'e-exited-2',
        projectId: PROJECT.id,
        at: '2026-10-01T17:02:11.000Z',
        type: 'instance.exited',
        detail: {
          instanceId: 'i-9',
          environment: 'production',
          replacement: 'scheduled',
        },
      })
      return fix
    }
    const { h } = started(
      {
        script: { lead: [] },
        incident: () => {
          throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        },
      },
      heardStopping,
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toMatch(/no record of why/)
  })

  it("a dry run's fix whose sign-in answered says what the app answered at its sign-in address", async () => {
    const answered = (h: H) => {
      const fix = fixingDryRun(h)
      h.store.addMessage(fix.id, 'we', {
        kind: 'asked',
        change: 2,
        words: "The dry run didn't sign anyone in",
        fix: {
          dryRun: {
            ...DRY_RUN,
            signInStatus: 500,
            attributesReleased: ['ubcEduCwlPuid', 'mail'],
          },
        },
      })
      return fix
    }
    const { h } = started({ script: { lead: [] } }, answered)
    const prompt = await firstPrompt(h)
    expect(prompt).toContain('What the app answered at its sign-in address: 500')
    expect(prompt).not.toMatch(/Asked for and never carried/)
  })

  it('unread (Review Focus 3): a first move that writes server.js whole is sent back, read it first; read, the same commit is taken', async () => {
    const WHOLE = [
      write('server.js', "import express from 'express'\n// with a word count\n"),
    ]
    const { h, id } = started({
      script: { lead: [commit(WHOLE), read('server.js'), commit(WHOLE), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.attempts).toHaveLength(1)
    expect(h.attempts[0]!.changes).toEqual(WHOLE)
    expect(leadPrompts(h)[1]).toMatch(
      /server\.js is already in the app[^\n]*read it first/,
    )
  })

  it('a read at an older tree does not count: after someone else’s commit, the write is sent back until it reads again', async () => {
    const WHOLE = [write('server.js', "import express from 'express'\n// ours\n")]
    const { h, id } = started({
      script: {
        lead: [
          read('server.js'),
          commit(WHOLE),
          commit(WHOLE),
          read('server.js'),
          commit(WHOLE),
          done(),
        ],
      },
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
      tree: (n) => ({ commitSha: n === 1 ? BASE : 'e'.repeat(40) }),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    // The conflict's attempt, then only the one after the second read.
    expect(h.attempts).toHaveLength(2)
    expect(leadPrompts(h)[3]).toMatch(/read it first/)
  })

  it("the specialist's proposal committed as proposed is taken unread; changed by the lead, it is sent back", async () => {
    const STAFF = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: [] }),
    )
    const WIRED = write('server.js', "import express from 'express'\n// staff only\n")
    const ASK_CWL = {
      move: {
        kind: 'ask_cwl',
        brief: {
          whoGetsIn: 'Anyone with a CWL.',
          youSee: 'Every response.',
          studentsSee: 'Their own.',
          namedEmails: [],
        },
      },
    }
    const { h, id } = started({
      script: {
        lead: [
          ASK_CWL,
          commit([STAFF, write('server.js', 'our own guess\n')]),
          commit([STAFF, WIRED]),
          done(),
        ],
        cwl: [{ changes: [STAFF, WIRED], summary: 'Only you see every response.' }],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.attempts.map((a) => a.changes)).toEqual([[STAFF, WIRED]])
    expect(leadPrompts(h)[2]).toMatch(/read it first/)
  })

  it('their words join a docs/plan.md with a detail: the detail stays, whole and last', async () => {
    const detail = '### One week\n\n```\n## In detail\n```\n'
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done()] },
      files: {
        'docs/plan.md': planMarkdown(PROJECT.name, { ...PLAN, detail }, {}),
      },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    const [plan] = h.commits[1]!.changes as [
      { op: 'write'; path: string; content: string },
    ]
    const after = readPlanMarkdown(plan.content)
    expect(after?.plan.detail).toBe(detail)
    expect(after?.changes.map((c) => c.words)).toEqual([
      'Show the count beside each name, please.',
    ])
  })

  it('a message the lead read during the round joins docs/plan.md’s Changes after done, in one commit of ours, dry run first, before the build', async () => {
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done()] },
      files: { 'docs/plan.md': TREE_PLAN },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(2)
    const ours = h.commits[1]!
    expect(ours.baseCommit).toBe('c1'.padEnd(40, '0'))
    expect(ours.changes).toHaveLength(1)
    const [plan] = ours.changes as [{ op: 'write'; path: string; content: string }]
    expect(plan.path).toBe('docs/plan.md')
    expect(plan.content.startsWith(TREE_PLAN)).toBe(true)
    expect(plan.content).toMatch(
      /## Changes since we first agreed\n\n- \d{1,2} [A-Z][a-z]+ \d{4}: Show the count beside each name, please\.\n$/,
    )
    // Ours, then the build: the build holds the agreement as it now stands.
    const order = h.did.filter(
      (d) => d.startsWith('createCommit') || d.startsWith('startBuild'),
    )
    expect(order).toEqual([
      'createCommit c2ac211',
      'createCommit c100000',
      'startBuild c200000',
    ])
  })

  it('their words would make docs/plan.md longer than a plan may be: left as it is, not cut, and the round goes on', async () => {
    const plan = planMarkdown(
      PROJECT.name,
      { ...PLAN, changed: [], youSee: 'y'.repeat(127_900) },
      {},
    )
    const heldCommit = held<unknown>()
    const { h, conversation, id } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done(), done()] },
      files: { 'docs/plan.md': plan },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits.flatMap((c) => c.changes).map((c) => c.path)).not.toContain(
      'docs/plan.md',
    )
  })

  it("W8 (the review's Minor 2): after our own commit of their words, a docs/plan.md the lead read is no longer shown as it was", async () => {
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: {
        lead: [read('docs/plan.md'), () => heldCommit.promise, done(), done()],
        explaining: [EXPLAINED],
      },
      files: { 'docs/plan.md': TREE_PLAN },
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    expect(leadPrompts(h)[1]).toContain(`--- docs/plan.md\n${TREE_PLAN}`)
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.emit('build.failed', { buildId: 'build-1', reason: 'npm ci failed' })
    await until(
      () => leadPrompts(h).length >= 4,
      () => viewOf(h, id),
    )
    expect(leadPrompts(h)[3]).not.toContain('--- docs/plan.md')
  })

  it('a docs/plan.md that no longer reads back as ours (minors m28): left as it is, and their words not marked noted, so a later round can still add them', async () => {
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done()] },
      files: { 'docs/plan.md': '# Ours no more\n\nSomeone wrote this by hand.\n' },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
    expect(h.store.latestRun(id)?.detail?.noted ?? 0).toBe(0)
  })

  it('no message read, no commit of ours', async () => {
    const { h, id } = started({
      script: STRAIGHT,
      files: { 'docs/plan.md': TREE_PLAN },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
  })

  it.each([
    ['paused on a question', [ask('When do posts close?', null)], 'paused'],
    ['needing them', [new ModelError('MODEL_UNREACHABLE')], 'needs-you'],
  ] as const)(
    'a round %s keeps its app: the line starts nothing',
    async (_, lead, status) => {
      const begun: string[] = []
      const h = harness({
        script: { lead: [...lead] },
        ended: (conversation) => line.released(conversation.projectId),
      })
      const conversation = agreed(h)
      h.tokens.put(conversation.id, TOKEN)
      const line: Line = createLine({
        store: h.store,
        hub: h.hub,
        now: () => new Date(),
        begin: (next) => void begun.push(next.id),
      })
      line.join(h.store.createChange(ALICE.id, PROJECT.id, 'Next', 'Next.'))
      h.rounds.start(conversation, TOKEN)
      await untilStatus(h, conversation.id, status)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(begun).toEqual([])
      expect(line.holder(PROJECT.id)?.id).toBe(conversation.id)
    },
  )

  it('models_withdrawn (FE-36) with the model we were using still listed: we carry on by ourselves in a new session, and say so once, never the card (Rich, 2026-09-29, at his click; since the platform narrows a session instead, only when what it may use comes back)', async () => {
    const { h, id } = started({
      script: {
        lead: [
          new ModelError('MODEL_KEY_REFUSED', 401),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      endReason: (n) => (n === 0 ? 'models_withdrawn' : null),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.sessionStarts).toHaveLength(2)
    expect(h.models.map((m) => m.model)).toEqual([
      'default-chat-large',
      'default-chat-large',
    ])
    expect(said(h, id).filter((m) => m.kind === 'carried')).toEqual([
      { from: 'we', kind: 'carried', round: 1 },
    ])
    expect(viewOf(h, id)?.needs ?? null).toBeNull()
  })

  it('models_withdrawn with the model we were using gone (an on-campus-only setting): stop and ask first — the new session ended unused, the card; Carry on continues on what the app now allows (Rich: stop and ask first)', async () => {
    const { h, id, conversation } = started({
      script: {
        lead: [
          new ModelError('MODEL_KEY_REFUSED', 401),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      endReason: (n) => (n === 0 ? 'models_withdrawn' : null),
      modelsOf: (n) =>
        n === 0
          ? ['default-chat', 'default-chat-large', 'default-embed']
          : ['default-chat-onprem', 'default-chat-onprem-reasoning', 'default-embed'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)).toMatchObject({ needs: { kind: 'withdrawn' }, reference: null })
    expect(h.sessionStarts).toHaveLength(2)
    expect(h.ended).toContain('session-2')
    expect(said(h, id).filter((m) => m.kind === 'carried')).toEqual([])
    h.rounds.carryOn(h.store.getConversation(conversation.id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.sessionStarts).toHaveLength(3)
    expect(h.models.at(-1)?.model).toBe('default-chat-onprem')
  })

  it('a model narrowed away from the live session (the platform’s sitting 5): never "waiting on an administrator"; renewed once, and with it gone, stop and ask first (Rich), then on what the app allows', async () => {
    const ONPREM = [
      'default-chat-onprem',
      'default-chat-onprem-reasoning',
      'default-embed',
    ]
    const { h, id, conversation } = started({
      script: {
        lead: [
          new ModelError('MODEL_NOT_AVAILABLE', 403),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      narrowed: (n) => (n === 0 ? ONPREM : undefined),
      modelsOf: (n) =>
        n === 0 ? ['default-chat', 'default-chat-large', 'default-embed'] : ONPREM,
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)).toMatchObject({ needs: { kind: 'withdrawn' }, reference: null })
    expect(h.sessionStarts).toHaveLength(2)
    h.rounds.carryOn(h.store.getConversation(conversation.id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.models.at(-1)?.model).toBe('default-chat-onprem')
  })

  it('m140: a session that offers none of the models we build with is Manifest’s to put right, its own refusal, never an administrator’s', async () => {
    const { h, id } = started({
      script: { lead: [read('server.js'), commit(), done()] },
      modelsOf: () => ['default-embed'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'BUILD_MODEL_NONE' })
    expect(h.models).toHaveLength(0)
  })

  it('a model refused while the key still holds it is not a narrowing: the refusal stands', async () => {
    const { h, id } = started({
      script: { lead: [new ModelError('MODEL_NOT_AVAILABLE', 403)] },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({
      kind: 'refused',
      code: 'MODEL_NOT_AVAILABLE',
    })
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('a key refused because its person was removed from the app (member_removed, the platform’s sitting 5): the token’s, never the checkpoint', async () => {
    const { h, id } = started({
      script: { lead: [new ModelError('MODEL_KEY_REFUSED', 401)] },
      endReason: (n) => (n === 0 ? 'member_removed' : null),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'token' })
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('a key refused with no such reason (its clock ran out) is still the checkpoint', async () => {
    const { h, id } = started({
      script: { lead: [new ModelError('MODEL_KEY_REFUSED', 401)] },
      endReason: () => null,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'checkpoint' })
  })
})

describe("the kind of change: the sensitive fields the round's commits change (F6b Task 8, Decision 8)", () => {
  it("keeps the union over the round's commits, in the platform's order, said from the first commit that names one", async () => {
    const second = held<unknown>()
    const last = held<unknown>()
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit(),
          () => second.promise,
          commit([write('public/post.html', PAGE)]),
          commit([write('public/about.html', PAGE)]),
          () => last.promise,
        ],
      },
      sensitive: (n) => (n === 1 ? ['egress.allow'] : n === 2 ? [] : ['services']),
      autoBuild: true,
    })
    await until(
      () => h.commits.length === 1,
      () => h.did,
    )
    await until(
      () => (viewOf(h, id)?.sensitive ?? []).length > 0,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])
    expect(viewOf(h, id)?.status).toBe('working')
    const told = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(told?.kind === 'state' && told.round?.sensitive).toEqual(['egress.allow'])

    second.resolve(read('server.js'))
    await until(
      () => h.commits.length === 3,
      () => h.did,
    )
    await until(
      () => (viewOf(h, id)?.sensitive ?? []).length === 2,
      () => viewOf(h, id),
    )
    // The platform's order (services before egress.allow), not the order they came in.
    expect(viewOf(h, id)?.sensitive).toEqual(['services', 'egress.allow'])

    last.resolve(done())
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['services', 'egress.allow'])
  })

  it('keeps a field it does not know after the seven, once, and a round with none says none', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit(),
          commit([write('public/post.html', PAGE)]),
          commit([write('public/about.html', PAGE)]),
          done(),
        ],
      },
      sensitive: (n) =>
        n === 1 ? ['quotas', 'blueprint'] : n === 2 ? ['quotas'] : ['ai.models'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['ai.models', 'blueprint', 'quotas'])

    // None, as the platform says it since 1.8.0 (FE-54): nothing against the approved release.
    const plain = await startedRound({
      script: STRAIGHT,
      sinceApproved: () => [],
      autoBuild: true,
    })
    await untilStatus(plain.h, plain.id, 'done')
    expect(viewOf(plain.h, plain.id)?.sensitive).toEqual([])
  })

  it('a round saved before F6b, with no sensitive fields kept, reads as none', () => {
    const h = harness({ script: STRAIGHT })
    const conversation = agreed(h)
    const before: Partial<RunDetail> = { ...NO_DETAIL }
    delete before.sensitive
    h.store.saveRun({
      id: 'run-saved-before-f6b',
      conversationId: conversation.id,
      round: 1,
      step: 'answers',
      moves: 0,
      tries: {},
      status: 'done',
      sessionIds: [],
      model: null,
      last: null,
      sameRefusal: null,
      detail: before as RunDetail,
    })
    expect(viewOf(h, conversation.id)?.sensitive).toBeNull()
  })

  it('a round begun before the app launched says nothing of the kind, whatever its commits change (the review’s I1)', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => ['services', 'auth.attributes'],
      launchedAt: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })

  it('a project it could not read: nothing said', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => ['egress.allow'],
      launchedAt: () => {
        throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 503)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })

  it("a later round keeps what this conversation's rounds since launch changed: never under-says (the review's I1)", async () => {
    let launched: string | null = null
    const { h, id, conversation } = await startedRound({
      script: { lead: [commit(), done(), commit(), done(), commit(), done()] },
      sensitive: (n) => (n === 1 ? ['services'] : n === 2 ? ['egress.allow'] : []),
      launchedAt: () => launched,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    // Round 1 began before launch: its starter's fields are launch's, not this change's.
    expect(viewOf(h, id)?.sensitive).toBeNull()

    launched = '2026-09-18T22:30:00.000Z'
    h.rounds.start(h.store.getConversation(id, ALICE.id) ?? conversation, TOKEN)
    await until(
      () => viewOf(h, id)?.round === 2 && viewOf(h, id)?.status === 'done',
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])

    h.rounds.start(h.store.getConversation(id, ALICE.id) ?? conversation, TOKEN)
    await until(
      () => viewOf(h, id)?.round === 3 && viewOf(h, id)?.status === 'done',
      () => viewOf(h, id),
    )
    // Round 3 changed nothing sensitive; the draft still carries round 2's.
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])
  })
})

describe('the kind of change against the release last approved (FE-54; minors m104)', () => {
  it('an addition and its own removal cancel: the newest commit’s change since approval, not the commits added up', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [commit(), commit([write('public/post.html', PAGE)]), done()],
      },
      // The first commit asks for a detail; the second takes it out again ([Leave it out]'s).
      sensitive: () => ['auth.attributes'],
      sinceApproved: (n) => (n === 1 ? ['auth.attributes'] : []),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual([])
  })

  it('in the platform’s order, each once', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => [],
      sinceApproved: () => ['egress.allow', 'quotas', 'services'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['services', 'egress.allow', 'quotas'])
  })

  it('the platform not saying (null: nothing approved yet, or the mock): the commits added up, as before, never under-saying', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => ['egress.allow'],
      sinceApproved: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])
  })

  it('the platform’s null after launch (its gate’s no-baseline asks an administrator) with nothing in the commits: nothing said, never “straight to your students” (the review’s I1)', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => [],
      sinceApproved: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })

  it("a later round's commit replaces an earlier round's word: the draft against the approved release now", async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [commit(), done(), commit(), done()] },
      sensitive: () => ['egress.allow'],
      sinceApproved: (n) => (n === 1 ? ['egress.allow'] : []),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])

    h.rounds.start(h.store.getConversation(id, ALICE.id) ?? conversation, TOKEN)
    await until(
      () => viewOf(h, id)?.round === 2 && viewOf(h, id)?.status === 'done',
      () => viewOf(h, id),
    )
    // Round 2's commit took it out again: nothing against the approved release.
    expect(viewOf(h, id)?.sensitive).toEqual([])
  })

  it('a later round with no commit keeps the newest word of a round since launch; a run saved before FE-54 counts as the commits added up', () => {
    const h = harness({ script: STRAIGHT })
    const conversation = agreed(h)
    const save = (round: number, detail: Partial<RunDetail>) =>
      h.store.saveRun({
        id: `run-${round}`,
        conversationId: conversation.id,
        round,
        step: 'answers',
        moves: 0,
        tries: {},
        status: 'done',
        sessionIds: [],
        model: null,
        last: null,
        sameRefusal: null,
        detail: { ...NO_DETAIL, launched: true, ...detail } as RunDetail,
      })
    save(1, { sensitive: ['services', 'egress.allow'], sinceApproved: ['egress.allow'] })
    save(2, { sensitive: [] })
    expect(viewOf(h, conversation.id)?.sensitive).toEqual(['egress.allow'])
    // The newest word is the platform's null: the commits added up, every round since launch.
    save(3, { sensitive: ['ai.models'], sinceApproved: null })
    expect(viewOf(h, conversation.id)?.sensitive).toEqual([
      'services',
      'egress.allow',
      'ai.models',
    ])
  })

  it('a round begun before launch still says nothing of the kind', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sinceApproved: () => ['services'],
      launchedAt: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })
})

describe('a new detail about the people who sign in (F6b Task 9, Decision 9)', () => {
  const C1 = 'c1'.padEnd(40, '0')
  const ASKED = {
    commitSha: C1,
    attributes: ['ubcEduCwlPuid', 'mail', 'eduPersonAffiliation', 'givenName', 'sn'],
  }
  const REGISTERED = ['ubcEduCwlPuid', 'mail', 'eduPersonAffiliation', 'givenName']
  /** As measured on 7100 (S1: M1): the code in machineDetail, the attributes only in free text. */
  const REASON = (named: string) =>
    `SPEC_ATTRIBUTE_NOT_REGISTERED: manifest.yaml asks for 1 CWL attribute(s) UBC IAM did not register for 'reading-responses': ${named}. Registered: eduPersonAffiliation, givenName, mail, ubcEduCwlPuid.`
  const lead: Script = {
    lead: [commit(), done(), commit(), done()],
    explaining: [EXPLAINED, EXPLAINED],
  }
  async function refuse(h: H, n: number, detail: Record<string, unknown>) {
    await until(
      () => h.started.length === n,
      () => h.did,
    )
    h.buildStatus.set(`build-${n}`, 'failed')
    h.emit('build.failed', { buildId: `build-${n}`, ...detail })
  }

  it('stops at once after one build, needing them: what the manifest asks that production has not registered', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
    // Never three tries: no retry can pass, so the lead is not asked to fix it, nor anything built again.
    expect(h.started).toHaveLength(1)
    expect(h.commits).toHaveLength(1)
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
    expect(h.did).toContain(`getSpec ${TOKEN.slice(0, 10)}`)
    expect(h.did).toContain(`getLaunchRecords ${TOKEN.slice(0, 10)}`)
  })

  it('after an ordinary failed try in the same leg, the stop clears that try’s note (minors m100)', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, { code: 'BUILD_FAILED', reason: 'npm ci failed' })
    await until(
      () => stepOf(h, id, 'build')?.note === EXPLAINED.note,
      () => viewOf(h, id),
    )
    await refuse(h, 2, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await untilStatus(h, id, 'needs-you')
    // (Its details are read at the first commit, so this second build names none.)
    expect(viewOf(h, id)?.needs?.kind).toBe('detail')
    expect(stepOf(h, id, 'build')?.note).toBeNull()
  })

  it('never from the free-text reason: a reason naming another detail changes nothing', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, {
      code: 'SPEC_ATTRIBUTE_NOT_REGISTERED',
      reason: REASON('eduPersonAffiliation, givenName'),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
  })

  it('a manifest read at another commit, or reads refused: it still stops at once, naming no detail', async () => {
    const elsewhere = await startedRound({
      script: lead,
      asked: () => ({ ...ASKED, commitSha: 'f'.repeat(40) }),
      registered: () => REGISTERED,
    })
    await refuse(elsewhere.h, 1, {
      code: 'SPEC_ATTRIBUTE_NOT_REGISTERED',
      reason: REASON('sn'),
    })
    await untilStatus(elsewhere.h, elsewhere.id, 'needs-you')
    expect(viewOf(elsewhere.h, elsewhere.id)?.needs).toEqual({
      kind: 'detail',
      details: [],
    })

    const refused = await startedRound({
      script: lead,
      asked: () => {
        throw new PlatformRefusal('FORBIDDEN', 403)
      },
      registered: () => REGISTERED,
    })
    await refuse(refused.h, 1, {
      code: 'SPEC_ATTRIBUTE_NOT_REGISTERED',
      reason: REASON('sn'),
    })
    await untilStatus(refused.h, refused.id, 'needs-you')
    expect(viewOf(refused.h, refused.id)?.needs).toEqual({ kind: 'detail', details: [] })
    expect(refused.h.started).toHaveLength(1)
  })

  it('carried on from it, or from a Stop after it, the round builds anew: never the failed build read again as a try (the review’s M2)', async () => {
    // As the platform's tree: its head is the last commit made (a resume builds what it reads).
    let head = BASE
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
      commit: (n) => void (head = `c${n}`.padEnd(40, '0')),
      tree: () => ({ commitSha: head }),
    })
    await refuse(h, 1, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    // Built again, as it was: UBC may have agreed meanwhile.
    await until(
      () => h.started.length === 2,
      () => ({ view: viewOf(h, id), did: h.did }),
    )
    expect(h.commits).toHaveLength(1)
    await refuse(h, 2, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await until(
      () => viewOf(h, id)?.status === 'needs-you' && h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
    expect(stepOf(h, id, 'build')?.tries).toBe(0)

    // Stopped (as [Leave it out] does), then carried on: built anew again.
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    await untilStatus(h, id, 'stopped')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => h.started.length === 3,
      () => ({ view: viewOf(h, id), did: h.did }),
    )
    expect(h.commits).toHaveLength(1)
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
  })

  it('a refusal missed on the stream, found by reading the build: still the new detail at once, from the two reads (the review’s M1)', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.watches.at(-1)!.handlers.reconnected()
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
    expect(h.started).toHaveLength(1)
    expect(h.commits).toHaveLength(1)
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
  })

  it('a failure read from the build while every detail asked is registered: a try, as before', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => [...REGISTERED, 'sn'],
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.watches.at(-1)!.handlers.reconnected()
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.tries).toBe(1)
  })

  it('any other failed build is still a try, the lead asked to fix it (Decision 7)', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, { code: 'BUILD_FAILED', reason: 'npm ci failed' })
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.tries).toBe(1)
    expect(h.did).not.toContain(`getSpec ${TOKEN.slice(0, 10)}`)
  })
})
