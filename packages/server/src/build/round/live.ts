import { randomUUID } from 'node:crypto'
import type { LeadView } from '../../agents/lead.js'
import { NO_DETAIL } from '../../api/round-state.js'
import type { Model } from '../../model/client.js'
import type { Guided } from '../../platform/optional.js'
import type { Sandbox } from '../../platform/releases.js'
import type { Change } from '../../platform/source.js'
import type { Watch } from '../../platform/stream.js'
import type { Conversation, Run, RunDetail, Store } from '../../store/db.js'

/** What the round holds in memory for one conversation: its key and token never leave here. */
export interface Live {
  conversation: Conversation
  projectId: string
  token: string
  run: Run
  session: { id: string; model: Model; startedAt: number; capUsd: number } | null
  /** Our own next try, while no model answers. */
  again: ReturnType<typeof setTimeout> | null
  /** A try of our own is under way, and no model has answered it: what is shown is still the wait. */
  trying: boolean
  /** Minors m60: aborts the session's model requests when it ends. */
  cut: AbortController | null
  /** Sessions ended from here: a restart's are ended again, by id, at the next Carry on. */
  ended: Set<string>
  stopped: boolean
  running: boolean
  watch: Watch | null
  refused: boolean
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
  files: { path: string; content: string }[]
  /** The sign-in specialist's proposal, until each of its paths is committed (the lead's view). */
  proposal: { changes: Change[]; summary: string } | null
  /** Every path of the specialist's last proposal is committed, or was already so. */
  settled: boolean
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
  /** How many of their words the view being answered showed. */
  shown: number
  /** The changes the commit in flight landed, if it did. */
  landed: Change[] | null
  /**
   * F4 Decision 9: the paths the lead knows as they are now: read at the current tree, or written
   * this round. Someone else's commit (the tree moved under us) forgets them all.
   */
  known: Set<string>
  /** F4: the agreed change, or the fix, as the lead's view carries it; read once a leg. */
  change: LeadView['change']
  fix: LeadView['fix']
  /**
   * FE-36: the model we were using when the platform withdrew the session. The next session
   * carries on by itself if it still lists that model, and asks them first if not (Rich).
   */
  renewing: string | null
}

export const detail = (live: Live): RunDetail => live.run.detail as RunDetail

export function liveOf(run: Run, conversation: Conversation, token: string): Live {
  return {
    conversation,
    projectId: conversation.projectId ?? '',
    token,
    run: { ...run, detail: run.detail ?? structuredClone(NO_DETAIL) },
    session: null,
    again: null,
    trying: false,
    cut: null,
    ended: new Set(),
    stopped: false,
    running: false,
    watch: null,
    refused: false,
    builds: new Map(),
    instances: new Map(),
    wakers: new Set(),
    base: '',
    paths: [],
    packageJson: null,
    staffFile: null,
    slug: '',
    files: [],
    proposal: null,
    settled: false,
    plan: '',
    stories: null,
    pack: null,
    pieces: [],
    sandbox: null,
    agent: 'lead',
    costAt: 0,
    shown: 0,
    landed: null,
    known: new Set(),
    change: null,
    fix: null,
    renewing: null,
  }
}

/** The conversation's next round, from its first step. */
export function newRun(
  store: Store,
  conversation: Conversation,
  status: Run['status'],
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
  }
}
