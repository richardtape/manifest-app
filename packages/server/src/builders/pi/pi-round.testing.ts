import { vi } from 'vitest'
import {
  ALICE,
  BASE,
  NEW_TOKEN,
  TOKEN,
  harness,
  startedRound,
  until,
  viewOf,
  type H,
  type Options,
} from '../../build/testing/harness.js'
import { buildersOf } from '../index.js'
import { pi, type PlaceFor } from './index.js'
import { pretendPlace, type Pretended, type Step } from './pretend-place.testing.js'
import type { Timing } from './work.js'

/** WHAT THE TESTS OF pi AS A BUILDER SHARE: real rounds, with the pretend pi in a pretend place. */

/** Each round starts a few processes: on a busy machine that takes longer than a test usually may. */
vi.setConfig({ testTimeout: 40_000 })
const PATIENCE_MS = 30_000
const ourBuilders = buildersOf('tests', 'rooms')

export const DONE_WORDS = 'Students can now post a response to each week.'
export const LINE = 'Writing the page students open first.'
export const say = (line: string): Step => ({
  ask: { title: 'manifest:say', placeholder: JSON.stringify({ line }) },
})
export const asks = (
  question: string,
  fallback: string | null,
  secret: string | null = null,
): Step => ({
  ask: {
    title: 'manifest:ask',
    placeholder: JSON.stringify({ question, default: fallback, secret }),
  },
})
/** A piece of work of pi's: a line, a page, and what it says at the end. */
export const made = (text = '<h1>Weeks</h1>\n', words = DONE_WORDS): Step[] => [
  say(LINE),
  { write: 'public/weeks.html', text },
  { say: words },
]
/** It waits, as at a long answer: until it is told to stop, or something is written to it. */
export const works: Step = { until: 'steer' }

/** The round, as whoever watches it sees it. */
export const watching = (h: H, id: string, its: Pretended) => {
  const seen = () => ({ view: viewOf(h, id), did: its.did, told: its.prompts() })
  return {
    /** Waits for the round to be so, and for nothing of it to be under way. */
    reaches: (status: string, needs?: string) =>
      until(
        () =>
          viewOf(h, id)?.status === status &&
          (needs === undefined || viewOf(h, id)?.needs?.kind === needs) &&
          !h.hub.busy(id),
        seen,
        PATIENCE_MS,
      ),
    /** Waits until pi has been told so much, over all of its processes. */
    told: (count: number) =>
      until(() => its.prompts().length >= count, seen, PATIENCE_MS),
    carryOn: (token = TOKEN) =>
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, token),
  }
}

/** Our server started again on the same rows and the same place, and carried on. `options`: the app as it is. */
export function restarted(
  { h, id, its, builder }: Awaited<ReturnType<typeof piRound>>,
  options: Partial<Options> = {},
) {
  const head = headOf(h)
  const after = harness(
    {
      script: {},
      builder,
      autoBuild: true,
      sessionIds: 'after',
      tree: () => ({
        commitSha:
          after.commits.length === 0 ? head : `e${after.commits.length}`.padEnd(40, '0'),
      }),
      ...options,
    },
    h.file,
  )
  after.rounds.interruptedOnBoot()
  const watch = watching(after, id, its)
  watch.carryOn(NEW_TOKEN)
  return { h: after, ...watch }
}

/** The app's head is our own newest commit, unless `heads` says otherwise. */
export async function piRound(
  turns: Step[][],
  options: Partial<Options> = {},
  {
    onPlace,
    placeFor,
    ...timing
  }: Partial<Timing> & {
    onPlace?: (its: Pretended) => void
    /** What pi works in, over the pretend place: that itself, unless said. */
    placeFor?: (its: Pretended) => PlaceFor
  } = {},
) {
  const its = pretendPlace(turns)
  onPlace?.(its)
  const builder = pi(placeFor?.(its) ?? its.place, { lookMs: 5, ...timing })
  const made: { h?: H } = {}
  const begun = await startedRound({
    script: {},
    builder,
    // Named for everybody, it has ours beside it, for an app that is to change hands.
    ...(options.choice?.everybody === 'pi'
      ? { builderNamed: (name) => (name === 'pi' ? builder : ourBuilders(name)) }
      : {}),
    autoBuild: true,
    tree: () => ({ commitSha: headOf(made.h) }),
    ...options,
  })
  made.h = begun.h
  const { h, id, conversation } = begun
  const run = () => h.store.latestRun(id)!.id
  return {
    ...begun,
    its,
    builder,
    run,
    stop: () => h.rounds.stop(conversation),
    ...watching(h, id, its),
  }
}
export const headOf = (h: H | undefined) =>
  h === undefined || h.commits.length === 0
    ? BASE
    : `c${h.commits.length}`.padEnd(40, '0')
