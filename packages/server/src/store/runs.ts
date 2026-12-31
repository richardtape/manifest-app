import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { BuildStep, Needs } from '../api/progress.js'

/** Where a round's run is (F3 Task 8's RoundView keeps the same words). */
export type RunStatus =
  'working' | 'paused' | 'needs-you' | 'stopped' | 'interrupted' | 'done'

/**
 * A ROUND'S RUN, AS SAVED (F3 Decision 10): enough to resume it after a restart, and nothing
 * that is a credential. An agent session is its id alone: its key lives in memory only.
 */
export interface Run {
  id: string
  conversationId: string
  round: number
  step: string
  /** In this step (Decision 9's 40). */
  moves: number
  tries: Record<string, number>
  status: RunStatus
  sessionIds: string[]
  model: string | null
  last: { kind: string; report: string } | null
  sameRefusal: { reason: string; count: number } | null
  /** The round's own facts (F3 Task 8): null for a run saved before version 3. */
  detail: RunDetail | null
  /**
   * Who writes the app in it, by name: `ours` for a run kept from before there was another. Said once,
   * as the run is made: a later save leaves it as it was, and `giveToBuilder` alone changes it.
   */
  builder: string
  /** The builder's own: where it works. Null for ours. Never changed by a save: `keepPlace`, `forgetPlace`. */
  place: string | null
}

/**
 * WHAT A ROUND KNOWS BEYOND ITS RUN (F3 Task 8), so a reconnect and a restart rebuild the
 * page's `RoundView` from here alone. Ids and our own words: never a key or a token.
 */
export interface RunDetail {
  /** The lead's line now, in its words. */
  line: string | null
  needs: Needs | null
  /** The support reference of the problem behind `needs`. */
  reference: string | null
  /** Each step's note, what changed, and the exact words or files. */
  steps: Partial<
    Record<
      BuildStep,
      { note: string | null; changed: string | null; exact: string[] | null }
    >
  >
  draft: {
    address: string
    serving: boolean
    lastAttempt: 'healthy' | 'failed' | null
  } | null
  cost: {
    conversationUsd: number | null
    monthLeftUsd: number | null
    resetsAt: string | null
  }
  /** A commit of the lead's landed this round: `pages` ticks on `done` only after one (Decision 5). */
  landed: boolean
  /** The build `startBuild` answered: the only one whose signal ticks `build`. */
  buildId: string | null
  releaseId: string | null
  /**
   * How many builds in a row the platform's own restart has ended (steps/build.ts): no tries, and never without end. 0 once
   * one ended in any other way; absent before the first.
   */
  interrupted?: number
  /** The instance `deploy` answered: the only one whose signal ticks `draft`. */
  instanceId: string | null
  /** Decision 4: said once a round. */
  fallbackSaid: boolean
  /**
   * Since when our models have not answered this round, and how many times we have tried again by
   * ourselves: null once one gives a whole answer. Absent on a run that never waited for one.
   * `reference`: its problem's, while a wait for a room is what is shown. `since` is moved on by as long as such a
   * wait was.
   * `what`: it is the platform that was away under work, and no model of ours: null once a step is done, or a model
   * gives a whole answer. `reference` is then its problem's while we are at work again, too.
   */
  away?: {
    since: string
    tries: number
    reference?: string
    what?: 'platform'
  } | null
  /**
   * Since when this round has waited for a room, and which wait it is, as `needs` says it: null once there is a room.
   * Absent on a run that never waited for one.
   */
  waited?: { on: 'line' | 'rooms'; since: string } | null
  /**
   * The conversation's token was refused a room, and its person's page was to hand over another by itself: it is not
   * asked to a second time. Absent before that, and false again once there was a room, or a place in the line for one.
   */
  roomForbidden?: boolean
  /**
   * What this piece of work may cost in all, as the platform gave it to its first session, and the most that each session
   * since is known to have spent; null for one of which nobody has said (build/cap.ts). Null once they were asked, and
   * carried on: the next session has a whole cap. Absent before the first, and on a run saved before it.
   * `mostUsd`: the most that the platform gives one session, where that is less than was asked for, whatever the month has.
   */
  cap?: {
    wholeUsd: number
    mostUsd?: number
    spent: Record<string, number | null>
  } | null
  /**
   * What is left of the cap, from the end of a session until the next has started with it, however many tries that takes.
   * Absent or null: the next session has a whole one.
   */
  capLeftUsd?: number | null
  /** How many of their messages and answers the lead has been shown. */
  heard: number
  /** On Try a different way: what failed, for the lead's view. */
  failures: string[]
  /** Every failure this round, each in a few lines: what Try a different way hands the lead. */
  tried: { what: 'build' | 'draft'; text: string }[]
  /** FE-32, in the lead's words. */
  cannot: string | null
  /**
   * The round's one sentence, from the lead's `done` (Rich, 2026-09-28): What changed. Each
   * commit's own account is in `steps.pages.exact`, above its files. A round from before F4 has
   * none, and its joined accounts are `steps.pages.changed`.
   */
  account: string | null
  /**
   * F4 Decision 10: how many of their messages this round are already in docs/plan.md's Changes.
   * Absent on a run saved before F4.
   */
  noted?: number
  /**
   * F6b Decision 6: who stopped it (a person id) and why: a Stop, by its own person or an owner of
   * the app; or its person taken off the app (`removed`). The first stop is kept: a second is
   * none. Absent on a run saved before F6b.
   */
  stopped?: { by: string; why: 'stopped' | 'removed' } | null
  /**
   * F6b Decision 8: the sensitive fields this round's landed commits change, the union, in the
   * platform's order (each commit's `sensitiveDiff.fields`). Absent on a run saved before F6b.
   */
  sensitive?: string[]
  /**
   * FE-54 (minors m104): what the newest landed commit of this run changes against the release last
   * approved for production (`spec.sensitiveSinceApproved`), in the platform's order; null when the
   * platform did not say. Absent until a commit lands, and on a run saved before it.
   */
  sinceApproved?: string[] | null
  /**
   * F6b (the review's I1): whether the app had reached its students when this run began; absent
   * until read, and on a run saved before it. Only such a run's fields are a change after launch.
   */
  launched?: boolean
  /**
   * W8: each commit of the lead's that landed this round, in order — its sha, its account, and
   * what it wrote or deleted — for the lead's view, so it never makes a commit again for want of
   * remembering it (office-hour-slots' loop). Absent on a run saved before it.
   */
  committed?: {
    sha: string
    account: string
    changes: { op: 'write' | 'delete'; path: string }[]
  }[]
  /**
   * W8 (the review's I1): what failed after those commits (a build, the draft, our own check), kept
   * until a commit lands: the failure's report is one move's, and a lead told only what it committed
   * answered done. Absent on a run saved before it.
   */
  unfixed?: string | null
  /**
   * Minors m12: saved `interrupted` only because a restart forgot its token while it waited its
   * turn (`withoutToken`): no work was under way, so nothing of ours to report. False after a
   * restart under its work (`interruptedOnBoot`); absent on a run saved before it.
   */
  forgotten?: boolean
  /**
   * Minors m204: the head of main as this round last knew it — read at its first tree, and moved by
   * each commit of its own (the lead's, and their words noted in `docs/plan.md`). A commit refused as
   * leaving every file as it was, while the head has moved since, is one of the lead's that landed
   * with its answer lost (a restart, or the connection cut after the platform wrote it). Absent on a
   * run saved before it, until its next tree.
   */
  head?: string
  /**
   * Minors m54: the build, release and instance last seen answering on the draft address, and the
   * commit they were built from, kept when their words send the round back to the pages: a done
   * with nothing new committed checks it answers again, never builds the same commit twice. Absent
   * otherwise, and on a run saved before it.
   */
  answering?: {
    base: string
    buildId: string
    releaseId: string
    instanceId: string
  } | null
}

/** One question a round asked (F3 Decision 10). A secret's answer is never here. */
export interface AskedQuestion {
  id: string
  runId: string
  conversationId: string
  ask: string
  fallback: string | null
  /** The name the app reads it by; null for a question in words. */
  secret: string | null
  /** Their answer, or the default the work went on with; never a secret's. */
  answer: string | null
  answered: boolean
}

interface QuestionRow {
  id: string
  run_id: string
  conversation_id: string
  ask: string
  fallback: string | null
  secret: string | null
  answer: string | null
  answered_at: string | null
}

const questionOf = (row: QuestionRow): AskedQuestion => ({
  id: row.id,
  runId: row.run_id,
  conversationId: row.conversation_id,
  ask: row.ask,
  fallback: row.fallback,
  secret: row.secret,
  answer: row.answer,
  answered: row.answered_at !== null,
})

interface RunRow {
  id: string
  conversation_id: string
  round: number
  step: string
  moves: number
  tries: string
  status: RunStatus
  session_ids: string
  model: string | null
  last: string | null
  same_refusal: string | null
  detail: string | null
  builder: string
  place: string | null
}

const orNull = (json: string | null): unknown => (json === null ? null : JSON.parse(json))

function runOf(row: RunRow): Run {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    round: row.round,
    step: row.step,
    moves: row.moves,
    tries: JSON.parse(row.tries) as Record<string, number>,
    status: row.status,
    sessionIds: JSON.parse(row.session_ids) as string[],
    model: row.model,
    last: orNull(row.last) as Run['last'],
    sameRefusal: orNull(row.same_refusal) as Run['sameRefusal'],
    detail: orNull(row.detail) as Run['detail'],
    builder: row.builder,
    place: row.place,
  }
}

/**
 * NOTHING SHAPED LIKE A CREDENTIAL IS EVER A TRACE ROW (F3 Global Constraints). A token is
 * `mft_…`, a model key `sk-…`; each at a word's start, so `task-list` and `risk-free` pass.
 */
export const CREDENTIAL = /\bmft_[A-Za-z0-9]|\bsk-[A-Za-z0-9]/

/** The runs and trace tables' statements, over the store's one database (`db.ts`). */
export function runStatements(db: DatabaseSync, now: () => string) {
  return {
    saveRun(run: Run): void {
      const at = now()
      db.prepare(
        `insert into runs (id, conversation_id, round, step, moves, tries, status, session_ids, model,
                           last, same_refusal, created_at, updated_at, detail,
                           builder, place)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (id) do update set
           step = excluded.step, moves = excluded.moves, tries = excluded.tries,
           status = excluded.status, session_ids = excluded.session_ids, model = excluded.model,
           last = excluded.last, same_refusal = excluded.same_refusal, updated_at = excluded.updated_at,
           detail = excluded.detail`,
      ).run(
        run.id,
        run.conversationId,
        run.round,
        run.step,
        run.moves,
        JSON.stringify(run.tries),
        run.status,
        JSON.stringify(run.sessionIds),
        run.model,
        run.last === null ? null : JSON.stringify(run.last),
        run.sameRefusal === null ? null : JSON.stringify(run.sameRefusal),
        at,
        at,
        run.detail === null ? null : JSON.stringify(run.detail),
        run.builder,
        run.place,
      )
    },

    /** A conversation's runs, by round: the latest last. */
    listRuns(conversationId: string): Run[] {
      const rows = db
        .prepare(
          'select * from runs where conversation_id = ? order by round, created_at',
        )
        .all(conversationId) as unknown as RunRow[]
      return rows.map(runOf)
    },

    latestRun(conversationId: string): Run | undefined {
      const row = db
        .prepare(
          'select * from runs where conversation_id = ? order by round desc, created_at desc limit 1',
        )
        .get(conversationId) as RunRow | undefined
      return row === undefined ? undefined : runOf(row)
    },

    /** Every run in one of these states, whoever's: a restart's to mark (Review Focus 3). */
    runsIn(statuses: RunStatus[]): Run[] {
      const rows = db
        .prepare(
          `select * from runs where status in (${statuses.map(() => '?').join(', ')})`,
        )
        .all(...statuses) as unknown as RunRow[]
      return rows.map(runOf)
    },

    /**
     * Every run whose builder keeps a place for it, whoever's, and when each was last saved: which are
     * still wanted is for whoever clears them to say.
     */
    runsWithPlace(): (Run & { place: string; updatedAt: string })[] {
      const rows = db
        .prepare('select * from runs where place is not null order by updated_at')
        .all() as unknown as (RunRow & { place: string; updated_at: string })[]
      return rows.map((row) => ({
        ...runOf(row),
        place: row.place,
        updatedAt: row.updated_at,
      }))
    },

    ownId(): string {
      db.prepare('insert or ignore into own (only, id) values (1, ?)').run(randomUUID())
      return (db.prepare('select id from own').get() as { id: string }).id
    },

    /**
     * Where its builder works, said by this alone: a later save of the run leaves it as it is, or one still under way
     * could bring back a place that has gone.
     */
    keepPlace(id: string, place: string): void {
      db.prepare('update runs set place = ?, updated_at = ? where id = ?').run(
        place,
        now(),
        id,
      )
    },

    /** Its builder's place has gone. That is no use of the run: when it was last saved stays. */
    forgetPlace(id: string): void {
      db.prepare('update runs set place = null where id = ?').run(id)
    },

    /**
     * Another builder has the work from now on (build/round/hand-over.ts), and nothing of the first one's place: said by
     * this alone, so that no other save of a run can change whose it is.
     */
    giveToBuilder(id: string, builder: string): void {
      db.prepare('update runs set builder = ?, place = null where id = ?').run(
        builder,
        id,
      )
    },

    /** The default, if any, is its answer until they give one. */
    addQuestion(question: Omit<AskedQuestion, 'answer' | 'answered'>): void {
      db.prepare(
        `insert into questions (id, run_id, conversation_id, ask, fallback, secret, answer, answered_at, asked_at)
         values (?, ?, ?, ?, ?, ?, ?, null, ?)`,
      ).run(
        question.id,
        question.runId,
        question.conversationId,
        question.ask,
        question.fallback,
        question.secret,
        question.secret === null ? question.fallback : null,
        now(),
      )
    },

    /** Their answer; a secret's is null, and only its being answered is kept. */
    answerQuestion(id: string, answer: string | null): void {
      db.prepare('update questions set answer = ?, answered_at = ? where id = ?').run(
        answer,
        now(),
        id,
      )
    },

    getQuestion(id: string): AskedQuestion | undefined {
      const row = db.prepare('select * from questions where id = ?').get(id) as
        QuestionRow | undefined
      return row === undefined ? undefined : questionOf(row)
    },

    listQuestions(runId: string): AskedQuestion[] {
      const rows = db
        .prepare('select * from questions where run_id = ? order by asked_at, rowid')
        .all(runId) as unknown as QuestionRow[]
      return rows.map(questionOf)
    },

    secretsAskedOn(projectId: string, personId: string): { name: string; ask: string }[] {
      const rows = db
        .prepare(
          `select questions.secret as name, questions.ask as ask from questions
           join conversations on conversations.id = questions.conversation_id
           where conversations.project_id = ? and conversations.person_id = ?
             and questions.secret is not null
           order by questions.asked_at, questions.rowid`,
        )
        .all(projectId, personId) as { name: string; ask: string }[]
      // The latest question for each name names it.
      const latest = new Map(rows.map((row) => [row.name, row.ask]))
      return [...latest]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([name, ask]) => ({ name, ask }))
    },

    getRun(id: string): Run | undefined {
      const row = db.prepare('select * from runs where id = ?').get(id) as
        RunRow | undefined
      return row === undefined ? undefined : runOf(row)
    },

    recordTrace(runId: string, entry: unknown): void {
      const json = JSON.stringify(entry)
      if (CREDENTIAL.test(json))
        throw new Error('a trace entry may never carry a credential')
      db.prepare(
        `insert into trace (run_id, seq, at, entry)
         select ?, coalesce(max(seq), 0) + 1, ?, ? from trace where run_id = ?`,
      ).run(runId, now(), json, runId)
    },

    listTrace(runId: string): { at: string; entry: unknown }[] {
      const rows = db
        .prepare('select at, entry from trace where run_id = ? order by seq')
        .all(runId) as { at: string; entry: string }[]
      return rows.map((row) => ({ at: row.at, entry: JSON.parse(row.entry) }))
    },
  }
}
