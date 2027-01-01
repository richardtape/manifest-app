import {
  ModelError,
  type Answered,
  type Hearing,
  type Model,
  type Received,
} from '../model/client.js'
import type { ModelHeard } from '../builders/builder.js'
import type { Store } from '../store/db.js'

/**
 * WHAT HAPPENED IN A RUN, NEVER WHAT WAS SAID (F3 Decision 10; OpenAI's spans with
 * `traceIncludeSensitiveData: false`): no prompt's text, no file's content, no report. Each
 * entry is an agent's model call, a move and its guard's verdict, a platform call and what it
 * named, a wait for a room, a change of builder, or what an app's mock-ups came to.
 */
export type TraceEntry =
  | {
      kind: 'model'
      agent: string
      /** The model asked for. */
      asked: string
      /** The model that answered, as the gateway named it (Decision 4). */
      answered: string | null
      /** Whether 9b's fallback answered (`x-litellm-attempted-fallbacks`, Decision 4). */
      fallback: boolean | null
      usage: { in: number; out: number } | null
      /**
       * How much of the answer came, and when (F5 Decision 14): counted, never its text. A builder that asks
       * through a proxy of ours is told neither its length nor its whole time (`ModelHeard`).
       */
      received: Received | Pick<Received, 'firstWordMs' | 'longestQuietMs'>
      /**
       * Why it ended before a whole answer came: its words stopped, went on too long, or the
       * stream broke mid-answer (minors m35).
       */
      stalled?: 'quiet' | 'ceiling' | 'broken'
    }
  /** Two answers our schema or a rule refused: why, in our words, never theirs (`ModelError.reason`). */
  | { kind: 'answer'; agent: string; refused: string }
  | { kind: 'move'; move: string; verdict: 'ran' | 'guarded'; reason?: string }
  | {
      kind: 'platform'
      operation: string
      code: string | null
      /** The commit, build, release, instance or environment kind it named. Never a token. */
      named: string | null
    }
  /**
   * How long a round waited for a room, when that wait ended: in line (`line`), or with none to be had (`rooms`).
   * `room`: there was one. `stopped`: they pressed Stop. `restart`: our server began again, and the time that it was away
   * is counted. `other`: it gave way to another wait, or to something that needs them.
   */
  | {
      kind: 'wait'
      on: 'line' | 'rooms'
      ms: number
      ended: 'room' | 'stopped' | 'restart' | 'other'
    }
  /**
   * The work went from one builder to another as it began, since the app's session did not offer the first one's model.
   * `offered`: the one that it is built with.
   */
  | { kind: 'builder'; from: string; to: string; offered: string }
  /**
   * What the mock-ups of an app came to, once they are over (draw/came-to.ts): one row an app, under its conversation.
   * The times are from when they were first asked for, to the first and to the last of the three; null: none came.
   */
  | {
      kind: 'mockups'
      firstMs: number | null
      lastMs: number | null
      /** All of it, in US dollars. A session that nobody could ever tell of counts as its whole cap. Null: not known. */
      costUsd: number | null
      /** By its place. `redraw`: one drawn again. `none`: they built without them. Null: set aside before they chose. */
      chose: 'one' | 'two' | 'three' | 'redraw' | 'none' | null
      /** How many were drawn again. */
      redraws: number
      /** Something that they asked for at the mock-ups changed the plan. */
      planChanged: boolean
      /** How many commands were stuck, and ended. */
      stuck: number
    }

/**
 * AN ENTRY AS IT IS READ BACK (m38): a model call's row written before F5 sitting 2 has no
 * `received`, so a reader is made to say what it does without one.
 */
export type ListedEntry =
  | (Omit<Extract<TraceEntry, { kind: 'model' }>, 'received'> & {
      received?: Extract<TraceEntry, { kind: 'model' }>['received']
    })
  | Exclude<TraceEntry, { kind: 'model' }>

export interface Trace {
  record(runId: string, entry: TraceEntry): void
  list(runId: string): (ListedEntry & { at: string })[]
}

/** Over the store's own trace table, which refuses anything shaped like a credential. */
export function storeTrace(store: Store): Trace {
  return {
    record: (runId, entry) => store.recordTrace(runId, entry),
    list: (runId) =>
      store.listTrace(runId).map(({ at, entry }) => ({ ...(entry as ListedEntry), at })),
  }
}

/** A whole answer, as the trace keeps it. */
export function answerEntry(
  agent: string,
  asked: string,
  answer: Answered,
): Extract<TraceEntry, { kind: 'model' }> {
  return {
    kind: 'model',
    agent,
    asked,
    answered: answer.model,
    fallback: answer.fallback,
    usage: answer.usage,
    received: answer.received,
  }
}

/** An answer a builder had through a proxy of ours: whole, broken off, or quiet too long. */
export function heardEntry(answer: ModelHeard): Extract<TraceEntry, { kind: 'model' }> {
  const { model, fallback, firstWordMs, longestQuietMs, status } = answer
  return {
    kind: 'model',
    agent: 'builder',
    asked: model,
    // The proxy says only whether another answered, and not which.
    answered: status === 200 && !fallback ? model : null,
    fallback,
    usage: null,
    received: { firstWordMs, longestQuietMs },
    ...(status === 200 ? {} : { stalled: status === 504 ? 'quiet' : 'broken' }),
  }
}

/** AN ANSWER CUT SHORT (F5 Decision 14): how much came and why it ended; null when it was not one. */
export function cutShortEntry(
  agent: string,
  asked: string,
  error: ModelError,
): Extract<TraceEntry, { kind: 'model' }> | null {
  if (error.received === null) return null
  return {
    kind: 'model',
    agent,
    asked,
    answered: null,
    fallback: error.fallback,
    usage: null,
    received: error.received,
    stalled:
      error.code === 'MODEL_TOO_LONG'
        ? 'ceiling'
        : error.code === 'MODEL_STALLED'
          ? 'quiet'
          : 'broken',
  }
}

/**
 * A MODEL WHOSE EVERY CALL IS TRACED (the slower model, Task 1), for the work that has no run: the
 * opening questions and the plan, kept under their conversation's id. `make` is given what to tell,
 * and `record` keeps it (or not: a conversation forgotten meanwhile).
 */
export function tracedModel(
  asked: string,
  record: (entry: TraceEntry) => void,
  make: (heard: Hearing) => Model,
  onHeaders: NonNullable<Hearing['onHeaders']> = () => undefined,
): Model {
  let asking = ''
  const model = make({
    onHeaders,
    onAnswer: (answer) => record(answerEntry(asking, asked, answer)),
  })
  return {
    async complete(agent, schema, messages, check) {
      asking = agent
      try {
        return await model.complete(agent, schema, messages, check)
      } catch (error) {
        if (error instanceof ModelError) {
          const cut = cutShortEntry(agent, asked, error)
          if (cut !== null) record(cut)
          if (error.reason !== null)
            record({ kind: 'answer', agent, refused: error.reason })
        }
        throw error
      }
    },
  }
}

/**
 * The trace of the work that has no run, by its conversation's id: never a row for a conversation
 * forgotten meanwhile (its app deleted: m144's rule).
 */
export function conversationTrace(
  store: Pick<Store, 'conversationById' | 'recordTrace'>,
): (conversationId: string, entry: TraceEntry) => void {
  return (conversationId, entry) => {
    if (store.conversationById(conversationId) !== undefined)
      store.recordTrace(conversationId, entry)
  }
}
