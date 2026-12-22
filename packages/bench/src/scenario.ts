/**
 * One request's steps, in order, on one app. What a person's tab or the gateway throws is
 * thrown on: it is ours, and voids the run. It is never a verdict on the app.
 */
import { work } from './checker.ts'
import type { Gateway } from './gateway.ts'
import type { Tab } from './tab.ts'
import { Together, type Raced } from './together.ts'
import type {
  CheckResult,
  Context,
  LeftOut,
  Request,
  SetUp,
  Step,
  Verdict,
  Who,
} from './types.ts'

type Judged = Extract<Step, { says: string }>
type Worked = Verdict & { shots: string[] }

/** The app never started again after a new version: the app's own failure. */
export class AppGone extends Error {}
/** How the evidence of a check begins that was failed and never judged: `score.ts` reads both. */
export const NOT_REACHED = 'not reached:'
export const NOT_BACK = 'the app did not come back after a new version'

/** What an assert answers when there is nothing in this app that it is about: it is not recorded. */
export const LEFT_OUT: Verdict = {
  result: 'unclear',
  evidence: 'does not apply: we saw the instructor send no change',
}

/** What `work` itself noted on a set-up that it let pass, for want of proof; else null. */
export function unproved({ result, evidence }: Verdict): string | null {
  const note =
    / \(((?:not on any page read|found only where it was typed): .*?)\)(?: \(No screenshot: .*\))?$/s
  return (result === 'pass' && note.exec(evidence)?.[1]) || null
}
/** Each set-up that was let pass so, in words: a good app may fail a later check for it. */
export function withoutProof(setUps: SetUp[]): string[] {
  // How a side of a race ended was asked by nobody, and accepted by nobody.
  const races = setUps.filter((one) => one.apartMs).map((one) => one.id)
  return setUps.flatMap((one) => {
    const note = races.includes(one.id) ? null : unproved(one)
    return note ? [`the set-up "${one.id}" was accepted without proof: ${note}`] : []
  })
}

export async function runSteps(o: {
  request: Request
  context: Context
  gateway: Gateway
  redeploy(): Promise<void>
}): Promise<{ checks: CheckResult[]; leftOut: LeftOut[]; setUps: SetUp[] }> {
  const { request, context, gateway } = o
  const results: CheckResult[] = []
  const leftOut: LeftOut[] = []
  const setUps: SetUp[] = []
  /** The `do` that did not pass: nothing after it can be judged. */
  let stopped: { id: string; came: Worked } | null = null
  let gone = false
  /** The race just run, for the check that comes next. */
  let raced: { id: string; came: Raced } | null = null
  /** The last page looked at: what an assert, which has no page, is shown beside. */
  let shots: string[] = []

  async function use(
    step: { id: string; stays?: true },
    who: Who,
    goal: string,
    says?: string,
  ) {
    const tab = context.tab(who)
    const missing = step.stays ? null : await tab.first()
    const came = await work({
      gateway,
      // Its pictures are named for the step.
      tab: named(tab, step.id, missing),
      goal,
      ...(says === undefined ? {} : { says }),
    })
    shots = came.shots
    return came
  }

  async function setUp(step: { id: string; stays?: true; goal: string }, who: Who) {
    const came = await use(step, who, step.goal)
    setUps.push({ id: step.id, who: [who], ...came })
    return came
  }
  /** The set-ups that did not pass and stopped nothing (`goesOn`). */
  const missed: string[] = []
  /** `evidence`, and beside it every set-up that may be to blame for what it says. */
  const doubted = (evidence: string) =>
    [evidence, ...[...withoutProof(setUps), ...missed].map((one) => `(${one})`)].join(' ')

  /** Both do it at once, each at their own pace; their changes wait and leave together. */
  async function race(step: Extract<Step, { kind: 'race' }>): Promise<Raced> {
    const together = new Together(step.as)
    const side = async (at: 0 | 1) => {
      await context.tab(step.as[at]).holdChanges(together.hold(at))
      await setUp(step, step.as[at])
      together.done(at)
    }
    try {
      await Promise.all([side(0), side(1)])
    } finally {
      together.over()
      await Promise.all(step.as.map((who) => context.tab(who).holdChanges(null)))
    }
    const came = together.outcome()
    const { ran, said, apartMs } = came
    const result = ran ? 'pass' : 'unclear'
    setUps.push({ id: step.id, who: step.as, result, evidence: said, shots, apartMs })
    return came
  }

  async function judge(step: Judged): Promise<Worked | { leftOut: string }> {
    if (gone) return { result: 'fail', evidence: NOT_BACK, shots }
    if (stopped) {
      const { id, came } = stopped
      return {
        result: 'fail',
        evidence: `${NOT_REACHED} ${id} (it ended ${came.result}: ${doubted(came.evidence)})`,
        shots: came.shots,
      }
    }
    const { id = '', came = null } = raced ?? {}
    raced = null
    if (came && !came.ran)
      return {
        result: 'unclear',
        evidence: `the race "${id}" was not run: ${came.said}`,
        shots,
      }
    if (step.kind === 'check') {
      const verdict = await use(step, step.as, step.goal, step.asks ?? step.says)
      if (came) verdict.evidence += ` (the race "${id}": ${came.said})`
      return verdict
    }
    const verdict = await step.run(context)
    return verdict === LEFT_OUT ? { leftOut: verdict.evidence } : { ...verdict, shots }
  }

  for (const step of request.steps) {
    if (step.kind === 'check' || step.kind === 'assert') {
      const judged = await judge(step)
      if ('leftOut' in judged) {
        leftOut.push({ id: step.id, why: judged.leftOut })
        continue
      }
      const { result, shots } = judged
      const clean = result === 'pass' || gone || stopped
      const evidence = clean ? judged.evidence : doubted(judged.evidence)
      const { id, says, must, safety = false } = step
      results.push({ id, says, must, safety, result, evidence, shots })
      continue
    }
    if (stopped || gone) continue
    if (step.kind === 'mark') context.mark(step.name)
    else if (step.kind === 'redeploy')
      await o.redeploy().catch((error: unknown) => {
        if (!(error instanceof AppGone)) throw error
        gone = true
      })
    else if (step.kind === 'race') raced = { id: step.id, came: await race(step) }
    else {
      const came = await setUp(step, step.as)
      if (came.result === 'pass') continue
      if (step.goesOn)
        missed.push(`the set-up "${step.id}" ended ${came.result}: ${came.evidence}`)
      else stopped = { id: step.id, came }
    }
  }
  return { checks: results, leftOut, setUps }
}

const named = (
  tab: Tab,
  id: string,
  /** Why the first page did not come: what the first look then shows. */
  missing: string | null,
): Pick<Tab, 'read' | 'do' | 'shot'> => ({
  read: async () => {
    const page = `${await tab.read()}${missing ? `\n${missing}` : ''}`
    missing = null
    return page
  },
  do: (act) => tab.do(act),
  shot: () => tab.shot(id),
})
