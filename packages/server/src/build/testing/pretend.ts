import type {
  Builder,
  Desk,
  Instruction,
  Job,
  Saved,
  Went,
  Working,
} from '../../builders/builder.js'
import type { Change } from '../../platform/source.js'

/** What a pretend builder's `go` is given: its `turn` is 1 at its first, over every leg. */
export interface Turn {
  turn: number
  instruction: Instruction
  job: Job
  desk: Desk
}

/** A builder that does what the test says, and keeps what the round did with it, in order. */
export function pretend(
  go: (turn: Turn) => Promise<Went> | Went,
  /** What its `open` and its `close` do besides: wait, or throw. */
  over: {
    open?: () => Promise<void>
    close?: () => Promise<void>
    /** Its name, and what it is given, where they are not these. */
    is?: Partial<Pick<Builder, 'name' | 'limits' | 'wantsDetail' | 'mayAddPackages'>>
  } = {},
) {
  const did: string[] = []
  const turns: Turn[] = []
  let legs = 0
  const builder: Builder = {
    name: 'pretend',
    limits: { capUsd: 2, durationMinutes: 240 },
    wantsDetail: true,
    mayAddPackages: false,
    ...over.is,
    open(job, desk) {
      const leg = ++legs
      did.push(`open ${leg}`)
      const working: Working = {
        async go(instruction) {
          did.push(`go ${leg}`)
          const turn = { turn: turns.length + 1, instruction, job, desk }
          turns.push(turn)
          return go(turn)
        },
        forget: () => void did.push(`forget ${leg}`),
        agreed: (plan) => void did.push(`agreed ${leg} ${plan.split('\n')[0]}`),
        async close() {
          did.push(`close ${leg}`)
          await over.close?.()
        },
      }
      return over.open === undefined ? working : over.open().then(() => working)
    },
  }
  return { builder, did, turns }
}

export const SAID = {
  message: 'The page students post on',
  line: 'Writing the page students post on.',
  account: 'One page listing the weeks',
}
export const saves = (desk: Desk, ...changes: Change[]): Promise<Saved> =>
  desk.save(changes, SAID)
export const finished = (over: Partial<Extract<Went, { kind: 'done' }>> = {}): Went => ({
  kind: 'done',
  line: 'The pages are written.',
  account: 'One page listing the weeks, where students post.',
  cannot: null,
  heard: 0,
  ...over,
})
