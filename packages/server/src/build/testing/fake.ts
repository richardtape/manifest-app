import { join } from 'node:path'
import { createHub, type Hub } from '../../api/events.js'
import type { Progress } from '../../api/progress.js'
import { createWork } from '../../api/work.js'
import { OURS_FOR_EVERYBODY } from '../../builders/choice.js'
import { buildersOf } from '../../builders/index.js'
import type { AgentSessions } from '../../platform/agent-sessions.js'
import type { Build, Builds } from '../../platform/builds.js'
import type { Incident, Instances } from '../../platform/instances.js'
import type { Members } from '../../platform/members.js'
import { createConversationTokens, type Projects } from '../../platform/project.js'
import type { Instance, Releases } from '../../platform/releases.js'
import type { Secrets } from '../../platform/secrets.js'
import type { Change, Source } from '../../platform/source.js'
import type { ProjectStream } from '../../platform/stream.js'
import { storeTrace } from '../../runtime/trace.js'
import { openStore, type Store } from '../../store/db.js'
import { scratchDir } from '../../store/testing.js'
import { createRounds } from '../round/index.js'
import {
  GATEWAY,
  PROJECT,
  ENV,
  SANDBOX,
  BASE,
  FILES,
  LOG,
  cleanups,
  scriptedModel,
} from './fixtures.js'
import type { Options } from './options.js'
import { pretendRooms } from './rooms.js'

export function harness(options: Options, file?: string, store0?: Store) {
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
        capUsd: options.gives?.(sessionsStarted - 1) ?? opts?.capUsd ?? 2,
      }
    },
    end: async (token, sessionId) => {
      ended.push(sessionId)
      await options.ending?.(token, sessionId)
      did.push(`endAgentSession ${sessionId}`)
    },
    list: async () => {
      await options.listWaits?.()
      const refused = options.listFails?.()
      if (refused !== undefined) throw refused
      return Array.from({ length: sessionsStarted }, (_, i) => ({
        id: `${options.sessionIds ?? 'session'}-${i + 1}`,
        spentUsd: options.spent?.[i] === undefined ? 0.1 : options.spent[i]!,
        endReason: options.endReason?.(i) ?? null,
        models: options.narrowed?.(i) ??
          options.modelsOf?.(i) ??
          options.models ?? ['default-chat', 'default-chat-large', 'default-embed'],
      }))
    },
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
    file: async (_token, _project, path, ref, encoding) => {
      /** As the platform answers it: text to 1 MiB, or bytes when they are asked for. */
      const as = (text: string) =>
        encoding === 'base64'
          ? { content: Buffer.from(text).toString('base64') }
          : Buffer.byteLength(text) > 1024 * 1024
            ? { unreadable: 'too-large' as const }
            : { content: text }
      fileReads.set(path, (fileReads.get(path) ?? 0) + 1)
      did.push(`getFile ${path}`)
      await options.fileRead?.(path, fileReads.get(path)!, ref)
      if (options.unreadable?.includes(path)) return { unreadable: 'too-large' as const }
      const landed = commits
        .flatMap((c) => c.changes)
        .filter((c) => c.path === path)
        .at(-1)
      if (landed?.op === 'write')
        return landed.encoding === 'base64'
          ? { content: landed.content }
          : as(landed.content)
      const content = { ...FILES, ...options.files }[path]
      return content === undefined ? { unreadable: 'not-found' } : as(content)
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
      if (options.startBuild !== undefined) await options.startBuild()
      if (options.autoBuild === true)
        setTimeout(() => emit('build.succeeded', { buildId: build.id }), 1)
      return build
    },
    get: async (_token, buildId) => {
      did.push(`getBuild ${buildId}`)
      options.getBuild?.()
      const build = started.find((b) => b.id === buildId)!
      return {
        ...build,
        status: buildStatus.get(buildId) ?? 'running',
        error:
          buildStatus.get(buildId) === 'failed'
            ? (options.buildError ?? 'BUILD_FAILED: build failed (exit 1)')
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
      (
        options.incidentsOf?.() ??
        deployed.filter((i) => i.state === 'failed').map((i) => i.id)
      ).map((instanceId, n) => ({
        ...INCIDENT,
        id: `incident-${n + 1}`,
        instanceId,
        releaseId: 'release-1',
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
    sessions: options.sessions ?? sessions,
    source: options.source ?? source,
    builds,
    releases,
    instances,
    secrets,
    members,
    stream,
    projects,
    rooms: options.rooms ?? pretendRooms().rooms,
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
    builderNamed:
      options.builderNamed ??
      (options.builder === undefined
        ? buildersOf(store.ownId(), 'rooms')
        : () => options.builder!),
    choice: options.choice ?? OURS_FOR_EVERYBODY,
    ...(options.waits === undefined ? {} : { waits: options.waits }),
    onModel: options.onModel ?? (() => undefined),
    ...(options.fellBack === undefined ? {} : { fellBack: options.fellBack }),
    modelFor: (session, onAnswer, signal, onHeaders) => {
      models.push(session)
      return (
        options.modelFor?.(session, onAnswer, signal, onHeaders) ??
        model.bound(onAnswer, onHeaders)
      )
    },
  })

  // One that waits for our models tries again by a timer, which must not find the store closed.
  cleanups.push(() => {
    for (const { conversationId } of store.runsIn(['needs-you'])) {
      const conversation = store.conversationById(conversationId)
      if (conversation !== undefined) rounds.stop(conversation)
    }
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

export type H = ReturnType<typeof harness>
