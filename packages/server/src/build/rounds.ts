import type { Hub } from '../api/events.js'
import type { Work } from '../api/work.js'
import { AGAIN_MS, AWAY_MS, SOON_MS } from '../model/again.js'
import type { Builder } from '../builders/builder.js'
import type { BuilderChoice } from '../builders/choice.js'
import type { Answered, Model, OnModel } from '../model/client.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Builds } from '../platform/builds.js'
import type { Details } from '../platform/details.js'
import type { Instances } from '../platform/instances.js'
import type { Members } from '../platform/members.js'
import type { ConversationTokens, Projects } from '../platform/project.js'
import type { Releases } from '../platform/releases.js'
import type { PlatformRooms } from '../platform/rooms.js'
import type { SignIn } from '../platform/sign-in.js'
import type { Secrets } from '../platform/secrets.js'
import type { Source } from '../platform/source.js'
import type { ProjectStream } from '../platform/stream.js'
import type { Trace } from '../runtime/trace.js'
import type { Conversation, Store } from '../store/db.js'

/**
 * THE ROUND OF WORK (F3 Task 8): moment 6's five steps in a fixed order, each ticking only on
 * its own platform signal (Decision 5). The lead writes the pages, one move a turn, through our
 * runtime; the round holds the signals, the three tries, the checkpoint and the clock, Stop,
 * their messages and questions. It runs inside `work.run`, one piece of work per conversation,
 * and says where it is by saving its run: the page's `RoundView` is folded from the store.
 */
export interface Rounds {
  /** Decision 11: after the plan's commit, round 1 starts by itself. */
  start(conversation: Conversation, token: string): void
  /** Carry on, Try a different way, Try again: from needs you, a Stop, or a restart. */
  carryOn(conversation: Conversation, token: string, way?: 'different'): void
  /** Read by the lead at its next move; after the step when it is building (Got it, after this step). */
  message(conversation: Conversation, words: string): void
  /**
   * Their answer: `taken`, or why not. A secret's goes to the sandbox and nowhere else, and is
   * never stored; one under 6 characters is `invalid` before anything is sent (M1).
   */
  answer(
    conversation: Conversation,
    questionId: string,
    words: string,
  ): 'taken' | 'unknown' | 'invalid' | 'token'
  /**
   * Idempotent. Stop wins over anything in flight (Review Focus 4). `stopped` says who and why
   * (F6b Decision 6): the first stop's is kept.
   */
  stop(
    conversation: Conversation,
    stopped?: { by: string; why: 'stopped' | 'removed' },
  ): void
  /** A restart: a working or paused run is interrupted (Review Focus 3). */
  interruptedOnBoot(): void
  /**
   * F4 Decision 5: it reached the front of the app's line with no token held (a restart forgot
   * it). Its stopped round, or a fix's first, is saved interrupted, so the page hands one over
   * and carries on, as after any restart. Nothing is started without one.
   */
  withoutToken(conversation: Conversation): void
  /** It was set aside, and nobody goes on with it: what its builder keeps for it outside goes now. */
  setAside(conversation: Conversation): void
}

export interface RoundDeps {
  store: Store
  hub: Hub
  work: Work
  /** The conversations' tokens: a refused one is dropped, and the page mints another. */
  tokens: ConversationTokens
  sessions: AgentSessions
  source: Source
  builds: Builds
  releases: Releases
  instances: Instances
  secrets: Secrets
  members: Members
  /** F6b Task 9: what the manifest asks of the people who sign in, and production's registered. */
  details: Details
  /** The closed rooms a builder's programs run in: lent by the desk, bound to one run (`desk-rooms.ts`). */
  rooms: PlatformRooms
  stream: ProjectStream
  /**
   * The model on a session's key, which calls `onHeaders` as the gateway answers each attempt, and
   * `onAnswer` with each answer paid for.
   */
  modelFor: (
    session: { key: string; baseUrl: string; model: string },
    onAnswer: (answered: Answered) => void,
    /** Minors m60: aborted when the session ends (Stop): an answer still streaming is cut. */
    signal: AbortSignal,
    onHeaders: (heard: { fallback: boolean }) => void,
  ) => Model
  /**
   * Told of each attempt at a model that a builder made without our client (`Desk.modelAnswered`), as
   * `modelFor`'s own tells of each: for the model watch, and for whoever starts next.
   */
  onModel: OnModel
  /** Whose apps which builder makes, read as each run is made: ours for everybody, unless told. */
  choice?: BuilderChoice
  /** Each builder by its name: the one set of this server (`buildersOf`). */
  builderNamed: (name: string) => Builder
  /** Whether the last answer our server heard of this model fell back, just now (`last-heard.ts`). */
  fellBack?: (model: string) => boolean
  projects: Projects
  trace: Trace
  now: () => Date
  /** Whether the draft's sign-in starts (FE-37): the IdP took the app's request. */
  signIn: SignIn
  /**
   * The build's and the instance's waits (`WAITS`), and how long the gateway takes to settle a
   * stalled answer's spend (`SETTLE_MS`); how long before each try of our own while no model answers
   * (the last again and again), the sooner ones that come first while the platform is away, and how long we go on
   * trying in either; how long before each try in line for a room
   * (`LINE_MS`), and how long a fault that passes may be all we meet (`FAULT_MS`); how long the end of a session waits, at a
   * Stop, to hear what it spent (`SPENT_MS`); and before a start that left no incident is taken for one that was cut
   * (`INCIDENT_MS`); a test shortens them.
   */
  waits?: {
    pollMs: number
    buildMs: number
    draftMs: number
    settleMs?: number
    againMs?: number[]
    soonMs?: number[]
    awayMs?: number
    lineMs?: number
    faultMs?: number
    spentMs?: number
    incidentMs?: number
  }
}

/** Minors m36: the gateway settles what a cut answer streamed within a minute (S1: M2). */
export const SETTLE_MS = 60_000

/** Between two askings in line for a room, and how long the platform keeps a place that nobody asks about. */
export const LINE_MS = 5_000
export const PLACE_MS = 30_000
/** The page has been told by then, and the session may go on spending until it ends. */
export const SPENT_MS = 2_000
/** The platform says that an app did not start, and only then reads its log and writes the incident. */
export const INCIDENT_MS = 5_000
/** For how long a fault of the platform's that passes, and nothing else, may be what our tries meet before we say so. */
export const FAULT_MS = 60 * 60_000

/**
 * REVIEW FOCUS 5, ON A TIMER TOO (the whole-branch review's I3): a stream open but silent, a
 * socket that died without closing, would leave a step waiting on an event that never comes. So
 * while it waits, the build or the instance is read every 30 s, and a wait longer than any the
 * platform takes (M4: a build of 18 s; a deploy that cannot start answers in 91 s) is needs you,
 * waiting on Manifest.
 */
export const WAITS: NonNullable<RoundDeps['waits']> = {
  pollMs: 30_000,
  buildMs: 15 * 60_000,
  draftMs: 5 * 60_000,
  settleMs: SETTLE_MS,
  againMs: AGAIN_MS,
  soonMs: SOON_MS,
  awayMs: AWAY_MS,
  lineMs: LINE_MS,
  faultMs: FAULT_MS,
  spentMs: SPENT_MS,
  incidentMs: INCIDENT_MS,
}
