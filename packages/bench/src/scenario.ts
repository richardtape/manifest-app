/**
 * One request's steps, in order, on one app. What a person's tab or the gateway throws is
 * thrown on: it is ours, and voids the run. It is never a verdict on the app.
 */
import { work } from './checker.ts'
import { quotations } from './evidence.ts'
import type { Gateway } from './gateway.ts'
import type { Tab } from './tab.ts'
import type { CheckResult, Context, Request, Step, Verdict, Who } from './types.ts'

type Judged = Extract<Step, { says: string }>
type Worked = Verdict & { shots: string[] }

/** The app never started again after a new version: the app's own failure. */
export class AppGone extends Error {}
/** How the evidence of a check begins that was failed and never judged: `score.ts` reads both. */
export const NOT_REACHED = 'not reached:'
export const NOT_BACK = 'the app did not come back after a new version'

/** What an assert answers when there is nothing in this app that it is about: it is not recorded. */
export const LEFT_OUT: Verdict = { result: 'unclear', evidence: 'does not apply' }

/** Said after a race's goal. The words after the ref are for the checker, which has to quote. */
const STOP =
  "Stop before the last press and finish with its ref as the evidence, as `ref 7`. That means: do NOT press the button that completes it. When it is on the page and only that press is left, finish with `pass`, which here means that the button is ready to be pressed. As evidence write the word ref and the button's number as the page shows it now, with no marks around them, and then the button's own words in double quotes. If there is no such button, finish with `fail`."

/** The ref a race's side finished with; null unless it said that it stands ready. */
export function refIn({ result, evidence }: Verdict): number | null {
  const ref = /\bref\W{0,3}(\d+)/i.exec(evidence)?.[1]
  return result === 'pass' && ref !== undefined && Number(ref) > 0 ? Number(ref) : null
}

/**
 * The number, on the page as it is read now, of the one control with these words. The words
 * whole if any control has them so, else as a part. Null when there is none, or more than one.
 */
function numberOf(page: string, words: string): number | null {
  const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase()
  const sought = fold(words)
  const controls = [...page.matchAll(/\[(\d+)\] [^"[\]|\n]*"([^"\n]*)"/g)].map(
    ([, number, name]) => ({ number: Number(number), name: fold(name!) }),
  )
  const whole = controls.filter((one) => one.name === sought)
  const found = whole.length ? whole : controls.filter((one) => one.name.includes(sought))
  return found.length === 1 ? found[0]!.number : null
}

export async function runSteps(o: {
  request: Request
  context: Context
  gateway: Gateway
  redeploy(): Promise<void>
}): Promise<CheckResult[]> {
  const { request, context, gateway } = o
  const results: CheckResult[] = []
  /** The `do` that did not pass: nothing after it can be judged. */
  let stopped: { id: string; came: Worked } | null = null
  let gone = false
  /** Why the race just run settles nothing, for the check that comes next. */
  let noRace: string | null = null
  /** The last page looked at: what an assert, which has no page, is shown beside. */
  let shots: string[] = []

  async function use(step: { id: string }, who: Who, goal: string, says?: string) {
    const tab = context.tab(who)
    const came = await work({
      gateway,
      // Its pictures are named for the step.
      tab: named(tab, step.id),
      goal,
      ...(says === undefined ? {} : { says }),
    })
    shots = came.shots
    return came
  }

  async function race(step: Extract<Step, { kind: 'race' }>): Promise<string | null> {
    const notRun = (why: string) => `the race "${step.id}" was not run: ${why}`
    const buttons: string[] = []
    // One after the other: the first waits, and its page may be drawn anew meanwhile.
    for (const who of step.as) {
      const came = await use(step, who, `${step.goal} ${STOP}`)
      const [button] = quotations(came.evidence)
      if (refIn(came) === null || button === undefined)
        return notRun(
          `${who} finished ${came.result} without a usable ref and its button's words (${came.evidence})`,
        )
      buttons.push(button)
    }
    // So the number is taken now, by the button's words, and nothing reads a tab after this.
    const pages = await Promise.all(step.as.map((who) => context.tab(who).read()))
    const refs = pages.map((page, at) => numberOf(page, buttons[at]!))
    const lost = refs.indexOf(null)
    if (lost >= 0)
      return notRun(
        `${step.as[lost]}'s page did not have just one control "${buttons[lost]}" when it was to be pressed`,
      )
    const answers = await Promise.all(
      step.as.map((who, at) => context.tab(who).do({ act: 'press', ref: refs[at]! })),
    )
    const missed = answers.findIndex((answer) => !answer.startsWith('Pressed '))
    return missed < 0
      ? null
      : notRun(`${step.as[missed]}'s last press was not made (${answers[missed]})`)
  }

  async function judge(step: Judged): Promise<Worked | null> {
    if (gone) return { result: 'fail', evidence: NOT_BACK, shots }
    if (stopped) {
      const { id, came } = stopped
      return {
        result: 'fail',
        evidence: `${NOT_REACHED} ${id} (it ended ${came.result}: ${came.evidence})`,
        shots: came.shots,
      }
    }
    if (noRace !== null) {
      const evidence = noRace
      noRace = null
      return { result: 'unclear', evidence, shots }
    }
    if (step.kind === 'check') return use(step, step.as, step.goal, step.says)
    const verdict = await step.run(context)
    return verdict === LEFT_OUT ? null : { ...verdict, shots }
  }

  for (const step of request.steps) {
    if (step.kind === 'check' || step.kind === 'assert') {
      const judged = await judge(step)
      if (!judged) continue
      const { result, evidence, shots } = judged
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
    else if (step.kind === 'race') noRace = await race(step)
    else {
      const came = await use(step, step.as, step.goal)
      if (came.result !== 'pass') stopped = { id: step.id, came }
    }
  }
  return results
}

const named = (tab: Tab, id: string): Pick<Tab, 'read' | 'do' | 'shot'> => ({
  read: () => tab.read(),
  do: (act) => tab.do(act),
  shot: () => tab.shot(id),
})
