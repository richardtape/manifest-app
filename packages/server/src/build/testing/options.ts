import type { Builder } from '../../builders/builder.js'
import type { Incident } from '../../platform/instances.js'
import type { Instance } from '../../platform/releases.js'
import type { AgentSessions } from '../../platform/agent-sessions.js'
import type { Change, Source } from '../../platform/source.js'
import type { Conversation, Store } from '../../store/db.js'
import type { Guided, Optional } from '../../platform/optional.js'
import type { RoundDeps } from '../rounds.js'
import type { Script } from './fixtures.js'

export interface Options {
  script: Script
  /** What is in the store before the round starts, beside its plan: `startedRound` waits for it. */
  before?: (store: Store, conversationId: string) => Promise<void>
  /** Who writes the app, in place of ours: whatever builder is asked for. */
  builder?: Builder
  /** Or each builder by its name, for a test of which one is asked for. */
  builderNamed?: RoundDeps['builderNamed']
  /** Whose apps which builder makes: ours for everybody, by default. */
  choice?: RoundDeps['choice']
  fallback?: (agent: string, n: number) => boolean
  remainingUsd?: number | null
  /** The cap each session is given (its index), when it is not what was asked for. */
  gives?: (n: number) => number | undefined
  spent?: (number | null)[]
  /** What startBuild waits for before it answers. */
  startBuild?: () => Promise<void>
  /** Each reading of a build, before it answers: may throw. And what a failed one says of itself. */
  getBuild?: () => void
  buildError?: string
  /** The instances that left an incident, when it is not each that a deploy answered as failed. */
  incidentsOf?: () => string[]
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
  /** Each read of a file, before it answers (its nth read of that path, at that commit): may throw (m19). */
  fileRead?: (path: string, n: number, ref: string) => void | Promise<void>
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
  /** Files of the tree's that are too large to be read. */
  unreadable?: string[]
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
  /** Each reading of the project's sessions: refused by what this answers, or let through (undefined). */
  listFails?: () => Error | undefined
  /** What each reading of them waits for first, if anything. */
  listWaits?: () => Promise<unknown> | undefined
  /** Each asking to end a session, before it is answered: may throw, or never answer. */
  ending?: (token: string, sessionId: string) => Promise<void> | void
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
  /** The platform's rooms: `pretendRooms`, for a test that looks at them; its own, by default. */
  rooms?: RoundDeps['rooms']
  /** The platform's sessions and its source, in place of the harness's: a real server's (builders/pi/room.live.testing.ts). */
  sessions?: AgentSessions
  source?: Source
  /** Told of each attempt at a model, as the model watch is. */
  onModel?: RoundDeps['onModel']
  /** Whether the last answer this server heard of a model fell back (the slower model). */
  fellBack?: RoundDeps['fellBack']
}
