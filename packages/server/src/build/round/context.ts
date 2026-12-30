import { publishState } from '../../api/events.js'
import { problem } from '../../api/problems.js'
import type { RoundSaid } from '../../api/round-state.js'
import type { Builder } from '../../builders/builder.js'
import type { Source } from '../../platform/source.js'
import type { Trace, TraceEntry } from '../../runtime/trace.js'
import type { Conversation } from '../../store/db.js'
import { WAITS, type RoundDeps } from '../rounds.js'
import { codeOf } from './endings.js'
import { isQuiet, type Live } from './live.js'

/**
 * THE PLATFORM'S PASSING GIT FAILURE, ON A READ (m19): `SOURCE_GIT_FAILED`'s remedy is the
 * platform's own, *"Retry once"*. The tree and a file are asked once more; a commit never (it has
 * its own dry run and Idempotency-Key). Failing again is the round's refusal, as before.
 */
function gitRetried(source: Source): Source {
  const once = async <T>(read: () => Promise<T>): Promise<T> => {
    try {
      return await read()
    } catch (error) {
      if (codeOf(error) !== 'SOURCE_GIT_FAILED') throw error
      return read()
    }
  }
  return {
    ...source,
    tree: (token, projectId) => once(() => source.tree(token, projectId)),
    file: (token, projectId, path, ref, encoding) =>
      once(() => source.file(token, projectId, path, ref, encoding)),
  }
}

/** What every part of a round works with: made once, by `createRounds`. */
export interface Rounding {
  deps: RoundDeps
  /** `gitRetried`. */
  source: Source
  waits: NonNullable<RoundDeps['waits']>
  lives: Map<string, Live>
  /** The builder of this round: its run's, whatever the setting is now. */
  builderOf(live: Live): Builder
  current(live: Live): Conversation
  gone(live: Live): boolean
  publish(live: Live): void
  save(live: Live): void
  say(live: Live, from: 'person' | 'we', said: RoundSaid): void
  tracing(live: Live): Trace
  traced(live: Live, entry: TraceEntry): void
  /** Now, whatever is held back (`isQuiet`): that first, and then these. */
  tell(live: Live, ...entries: TraceEntry[]): void
  record(live: Live, operation: string, named: string | null, code: string | null): void
  call<T>(
    live: Live,
    operation: string,
    named: string | null,
    made: () => Promise<T>,
  ): Promise<T>
  reference(
    live: Live,
    code: string,
    requestId?: string | null,
    reason?: string | null,
  ): string
}

export function rounding(deps: RoundDeps): Rounding {
  const { store, hub } = deps
  const source = gitRetried(deps.source)
  const waits = deps.waits ?? WAITS
  const lives = new Map<string, Live>()

  const builderOf = (live: Live) => deps.builderNamed(live.run.builder)
  const current = (live: Live) =>
    store.getConversation(live.conversation.id, live.conversation.personId) ??
    live.conversation
  /**
   * MINORS m144: its conversation forgotten (its app deleted: our `DELETE` stops the round, then
   * forgets its rows while whatever was in flight finishes). Nothing of it can be kept, nor needs
   * saying: the round ends quietly, as `Keeper.deleting` quiets the keeper's.
   */
  const gone = (live: Live) =>
    store.getConversation(live.conversation.id, live.conversation.personId) === undefined
  const publish = (live: Live) => publishState(hub, store, current(live))
  const save = (live: Live) => {
    store.saveRun(live.run)
    publish(live)
  }
  const say = (live: Live, from: 'person' | 'we', said: RoundSaid) =>
    store.addMessage(live.conversation.id, from, said)
  /**
   * The run's trace; none once stopped and forgotten (m144: never a row for a run that is gone),
   * the moves' included (the review's Minor 2: a move under way as the app was deleted).
   */
  const tell = (live: Live, ...entries: TraceEntry[]) => {
    const all = [...live.held.splice(0), ...entries]
    if (all.length === 0 || (live.stopped && gone(live))) return
    for (const entry of all) deps.trace.record(live.run.id, entry)
  }
  const tracing = (live: Live): Trace => ({
    ...deps.trace,
    record: (_runId, entry) => {
      if (isQuiet(live)) live.held.push(entry)
      else tell(live, entry)
    },
  })
  const traced = (live: Live, entry: TraceEntry) =>
    tracing(live).record(live.run.id, entry)
  const record = (
    live: Live,
    operation: string,
    named: string | null,
    code: string | null,
  ) => traced(live, { kind: 'platform', operation, code, named })

  /** A platform call, traced by what it named, and its refusal's code. */
  async function call<T>(
    live: Live,
    operation: string,
    named: string | null,
    made: () => Promise<T>,
  ): Promise<T> {
    try {
      const value = await made()
      record(live, operation, named, null)
      return value
    } catch (error) {
      record(live, operation, named, codeOf(error))
      throw error
    }
  }

  function reference(
    live: Live,
    code: string,
    requestId: string | null = null,
    reason: string | null = null,
  ): string {
    return problem(store, {
      code,
      operation: 'conversation round',
      status: null,
      personId: live.conversation.personId,
      conversationId: live.conversation.id,
      platformRequestId: requestId,
      reason,
    })
  }

  return {
    deps,
    source,
    waits,
    lives,
    builderOf,
    current,
    gone,
    publish,
    save,
    say,
    tracing,
    traced,
    tell,
    record,
    call,
    reference,
  }
}
