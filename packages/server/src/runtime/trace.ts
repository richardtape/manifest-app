import type { Received } from '../model/client.js'
import type { Store } from '../store/db.js'

/**
 * WHAT HAPPENED IN A RUN, NEVER WHAT WAS SAID (F3 Decision 10; OpenAI's spans with
 * `traceIncludeSensitiveData: false`): no prompt's text, no file's content, no report. Each
 * entry is an agent's model call, a move and its guard's verdict, or a platform call and what
 * it named.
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
      /** How much of the answer came, and when (F5 Decision 14): counted, never its text. */
      received: Received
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
 * AN ENTRY AS IT IS READ BACK (m38): a model call's row written before F5 sitting 2 has no
 * `received`, so a reader is made to say what it does without one.
 */
export type ListedEntry =
  | (Omit<Extract<TraceEntry, { kind: 'model' }>, 'received'> & { received?: Received })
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
