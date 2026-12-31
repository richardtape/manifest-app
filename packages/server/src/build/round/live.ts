import { randomUUID } from 'node:crypto'
import { isRoomWait, NO_DETAIL } from '../../api/round-state.js'
import type { Went, Working } from '../../builders/builder.js'
import type { Model } from '../../model/client.js'
import type { Guided } from '../../platform/optional.js'
import type { Sandbox } from '../../platform/releases.js'
import type { Watch } from '../../platform/stream.js'
import type { TraceEntry } from '../../runtime/trace.js'
import type { Conversation, Run, RunDetail, Store } from '../../store/db.js'
import type { Changed, Fix } from './piece.js'

/**
 * What the round holds in memory for one conversation: its token never leaves here, and its key only
 * by the desk's `model`.
 */
export interface Live {
  conversation: Conversation
  projectId: string
  token: string
  run: Run
  session: {
    id: string
    model: Model
    key: string
    baseUrl: string
    startedAt: number
    capUsd: number
  } | null
  /**
   * The session that another token started, ended when this one came, until the next has started: what is left of its
   * cap is the next one's (`takeToken`, build/session.ts).
   */
  before: { id: string; capUsd: number } | null
  /**
   * What the platform let this piece of work cost, as its first session was given it: one renewed for what is left
   * has less. Null before one, and after a restart.
   */
  givenUsd: number | null
  /** Our own next try, while no model answers, the platform is away, or there is no room. */
  again: ReturnType<typeof setTimeout> | null
  /** A try of our own is under way, and what it waits for has not come: what is shown is still the wait. */
  trying: boolean
  /**
   * This leg is a try of our own in a wait for our models, and none has answered in it. A room that came since does not
   * end that wait, as it ends one for a room.
   */
  unanswered: boolean
  /**
   * How many times in a row there was no room to be had, or it was lost before a model answered in it. A place in the
   * line ends the row.
   */
  roomless: number
  /** When a room was last asked for; or when this leg began, until it asks for one. */
  askedAt: number
  /** When it was asked for the room that it was last given a place in the line for; null once there was a room. */
  placeAt: number | null
  /** The passing fault that every try has met since then (`passes`, round/room-waits.ts); null after any other end. */
  fault: { code: string; since: number } | null
  /** The codes of those that our log has already, for the wait at hand. */
  logged: Set<string>
  /** This leg began by a press of Carry on, and not by a try of our own. */
  pressed: boolean
  /** Its session was ended for another: never a second time for a room's refusal of it, before there is a room. */
  renewed: boolean
  /** What a try for a room did, for the trace: told once something came of it, and else forgotten. */
  held: TraceEntry[]
  /** The commit that all a leg reads of the app was last read at. */
  readAt: string | null
  /** Minors m60: aborts the session's model requests when it ends. */
  cut: AbortController | null
  /** Sessions ended from here: a restart's are ended again, by id, at the next Carry on. */
  ended: Set<string>
  stopped: boolean
  running: boolean
  watch: Watch | null
  refused: boolean
  /** They answered a question during this leg: looked at again once it has ended. */
  answered: boolean
  /** Each build's and instance's outcome, as the stream or a re-read said it. */
  /** Each build's end, as the stream or a read said it; `code` the stream's alone (`machineDetail.code`). */
  builds: Map<string, { ok: boolean; reason: string | null; code: string | null }>
  instances: Map<string, boolean>
  wakers: Set<() => void>
  base: string
  paths: string[]
  packageJson: unknown
  /** config/staff.json as it is, for an app with sign-in installed (Task 8); else null. */
  staffFile: string | null
  /** The app's address, read with the project at each leg's start. */
  slug: string
  /** The builder's work, open from the leg's first writing to the leg's end. */
  working: Working | null
  /** This leg's desk. Null until one is lent. */
  lent: {
    /** Whether it still takes anything: see `Working.close`. */
    shut: 'closing' | 'closed' | null
    /** The last `open` of its room, until it is over, which never rejects: the leg waits for it as it ends. */
    opening: Promise<unknown> | null
  } | null
  /** The builder's own, between legs (`Desk.memory`): never stored. */
  memory: unknown
  /** What its builder said as it was done, until their words are in the plan: it is not asked, and paid, for it again. */
  written: Extract<Went, { kind: 'done' }> | null
  /** Somebody else changed the app since the builder was last told. */
  moved: boolean
  plan: string
  /** docs/stories.md, as the tree holds it: null for an app that has none. */
  stories: string | null
  pack: string | null
  /** The pieces an app may have: the lead is shown the guide of each this app has. */
  pieces: Guided[]
  sandbox: Sandbox | null
  /** The agent whose answer the gateway is sending: the trace's. */
  agent: string
  costAt: number
  /** F4: the agreed change, or the fix, as the builder's job carries it; read once a leg. */
  change: Changed | null
  fix: Fix | null
  /**
   * FE-36: the model we were using when the platform withdrew the session. The next session
   * carries on by itself if it still lists that model, and asks them first if not (Rich).
   */
  renewing: string | null
}

export const detail = (live: Live): RunDetail => live.run.detail as RunDetail

/**
 * A TRY FOR A ROOM, AND THERE IS NONE YET. There may be one every few seconds for hours: so it leaves no row, no write
 * and no frame, and reads the app only when somebody changed it.
 */
export const isQuiet = (live: Live): boolean =>
  live.trying && !live.stopped && isRoomWait(detail(live).needs)

/** A try of ours while the platform is away, which has not answered it yet. */
export const isOutage = (live: Live): boolean => {
  const { needs } = detail(live)
  const isIts = needs?.kind === 'unreachable' && needs.what === 'platform'
  return live.trying && !live.stopped && isIts
}

export function liveOf(run: Run, conversation: Conversation, token: string): Live {
  return {
    conversation,
    projectId: conversation.projectId ?? '',
    token,
    run: { ...run, detail: run.detail ?? structuredClone(NO_DETAIL) },
    session: null,
    before: null,
    givenUsd: null,
    again: null,
    trying: false,
    unanswered: false,
    roomless: 0,
    askedAt: 0,
    placeAt: null,
    fault: null,
    logged: new Set(),
    pressed: false,
    renewed: false,
    held: [],
    readAt: null,
    cut: null,
    ended: new Set(),
    stopped: false,
    running: false,
    watch: null,
    refused: false,
    answered: false,
    builds: new Map(),
    instances: new Map(),
    wakers: new Set(),
    base: '',
    paths: [],
    packageJson: null,
    staffFile: null,
    slug: '',
    working: null,
    lent: null,
    memory: undefined,
    written: null,
    moved: false,
    plan: '',
    stories: null,
    pack: null,
    pieces: [],
    sandbox: null,
    agent: 'lead',
    costAt: 0,
    change: null,
    fix: null,
    renewing: null,
  }
}

/** The conversation's next round, from its first step, with the builder it keeps to its end. */
export function newRun(
  store: Store,
  conversation: Conversation,
  status: Run['status'],
  builder: string,
): Run {
  const previous = store.latestRun(conversation.id)
  return {
    id: randomUUID(),
    conversationId: conversation.id,
    round: (previous?.round ?? 0) + 1,
    step: 'pages',
    moves: 0,
    tries: { build: 0, draft: 0, conflict: 0 },
    status,
    sessionIds: [],
    model: null,
    last: null,
    sameRefusal: null,
    detail: structuredClone(NO_DETAIL),
    builder,
    place: null,
  }
}
