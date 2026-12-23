import type { Desk } from '../../builders/builder.js'
import { startedRound, until, untilStatus, type H, type Options } from './harness.js'
import { pretend } from './pretend.js'

/** A round whose builder does `work` with its desk, once, and stops there. */
export async function atTheDesk(
  work: (desk: Desk, h: () => H) => unknown,
  options: Partial<Options> = {},
  is: NonNullable<Parameters<typeof pretend>[1]>['is'] = {},
) {
  const made: { h?: H } = {}
  let failed: unknown
  const { builder } = pretend(
    async ({ desk }) => {
      // The round's first turn comes before the test has the harness.
      await until(
        () => made.h !== undefined,
        () => 'no harness',
      )
      try {
        await work(desk, () => made.h!)
      } catch (error) {
        failed = error
      }
      return { kind: 'limit', reason: null }
    },
    { is },
  )
  const { h, id } = await startedRound({ script: {}, builder, ...options })
  made.h = h
  await untilStatus(h, id, 'needs-you')
  if (failed !== undefined) throw failed
  return { h, id }
}
