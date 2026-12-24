import { modelOrLevelNamed, wordsRefused } from '../build/checks/words.js'
import { alreadyKnown, gist } from './asking.js'
import type { Answer, ChangeInput } from './change.js'
import {
  changedRows,
  notWrittenDown,
  plainly,
  ROWS,
  type Plan,
  type Row,
} from './plan.js'

/**
 * WHETHER A CHANGE HAS NOTHING TO DO, when its planner says so: the page then offers no Yes, and the
 * agreed plan is kept in place of its answer. So it is believed only where nothing beside it could be
 * work, or where the planner was told what that costs and says it again. When in doubt, the Yes stays,
 * and the reason is said with what we assumed.
 */

/** Without what nobody can see: a planner that has no detail to write puts a space of no width. */
const seen = (text: string) => plainly(text.replace(/\p{Cf}/gu, ''))

/** The parts that differ from the agreement: all of one that no longer reads back, for it cannot be compared. */
export const alteredRows = (
  plan: Record<Row, string>,
  { current, currentText }: Pick<ChangeInput, 'current' | 'currentText'>,
): Row[] =>
  current !== null
    ? changedRows(plan, current)
    : ROWS.filter((key) => currentText.trim() !== '' || !notWrittenDown(plan[key]))

/** Only against a detail we agreed: where there was none, one is written because the schema wants it. */
export const altersDetail = (
  plan: Pick<Plan, 'detail'>,
  current: Plan | null,
): boolean => {
  const agreed = plainly(current?.detail ?? '')
  return agreed !== '' && plainly(plan.detail ?? '') !== agreed
}

/** A detail where we agreed none, and what it assumes that we had not. */
const newDetail = (plan: Pick<Plan, 'detail'>, current: Plan | null): boolean =>
  plainly(current?.detail ?? '') === '' && seen(plan.detail ?? '') !== ''
const newAssumed = (plan: Pick<Plan, 'assumed'>, current: Plan | null): boolean => {
  const agreed = (current?.assumed ?? []).map(plainly)
  return plan.assumed.some((one) => seen(one) !== '' && !agreed.includes(plainly(one)))
}

/** Work is set out in headings and lists. What only fills the place is a sentence or two. */
const setOut = (detail: string) => /\n|^\s*(?:#|[-*+] |\d+[.)] )/.test(detail.trim())

/** They corrected a change that had something to do, which their correction may not have taken back. */
const hadWork = ({ previous, correction }: ChangeInput): boolean =>
  previous !== undefined && correction !== undefined && previous.nothing === undefined

const reasonOf = (nothing: string | null | undefined) => nothing?.trim() ?? ''

/** A reason, beside anything that may be work or asks something: worth asking once more. */
export const doubted = (answer: Answer, was: ChangeInput): boolean =>
  was.fix !== true &&
  reasonOf(answer.nothing) !== '' &&
  (hadWork(was) ||
    alteredRows(answer, was).length > 0 ||
    altersDetail(answer, was.current) ||
    newDetail(answer, was.current) ||
    newAssumed(answer, was.current) ||
    answer.onlyYouKnow.some(({ ask }) => !alreadyKnown(ask)) ||
    (answer.storyChanges ?? []).length > 0 ||
    (answer.pieces ?? []).length > 0)

/** What it must be told before a "nothing" of its second answer is believed beside anything else. */
export const WEIGH =
  'If any part of what they still ask for, now or in the change so far, is to be done, answer null in "nothing", keep all of that work in the plan, and put the reason in "assumed". Leave out what they have taken back. Only if there is nothing at all to do, keep the reason in "nothing", keep every part, "assumed" and "detail" word for word as we agreed them, and ask nothing. Where we agreed no detail, say in it only that nothing changes.'
export const DOUBTED = `That answer gives a reason in "nothing", but there may be something to do or to ask in it, or in the change so far. ${WEIGH}`

/** The reason in words of ours, where the planner's own name a model or a level even when asked again. */
export const NOTHING_FOR_US =
  "We looked at what you asked for, and there is nothing in this app for us to change. If we've misread it, correct us."
export const CANNOT_ALL =
  "Part of what you asked for is something we can't do in this app."

const names = (reason: string) =>
  modelOrLevelNamed(reason) || /\bvery-high\b/i.test(reason)
export const badlySaid = (nothing: string | null | undefined): boolean =>
  wordsRefused(reasonOf(nothing)) !== null || names(reasonOf(nothing))

/** Whether the planner was told to weigh other work (`WEIGH`); and whether it was in doubt, and never answered. */
export interface Weighed {
  told: boolean
  failed: boolean
}

/** The reason to show in place of a Yes, or null. `plan` is as it would be kept, its lines altered or not. */
export function nothingToDo(
  nothing: string | null | undefined,
  plan: Plan,
  altersLines: boolean,
  was: ChangeInput,
  { told, failed }: Weighed,
): string | null {
  const reason = reasonOf(nothing)
  if (reason === '' || was.fix === true || failed) return null
  const alters =
    plan.changed.length > 0 ||
    altersLines ||
    altersDetail(plan, was.current) ||
    (plan.pieces ?? []).length > 0 ||
    plan.onlyYouKnow.length > 0
  if (alters) return null
  const detail = newDetail(plan, was.current)
  const more = detail || newAssumed(plan, was.current)
  // Told, and said again: what is beside it only fills the place, unless it may be what we had planned.
  if ((more || hadWork(was)) && !told) return null
  if (more && (hadWork(was) || (detail && setOut(plan.detail ?? '')))) return null
  return names(reason) ? NOTHING_FOR_US : reason
}

/** What we assumed, with a reason that was not believed: they are always told it, and never twice. */
export function assumedWith(
  assumed: string[],
  nothing: string | null | undefined,
): string[] {
  const reason = reasonOf(nothing)
  if (reason === '' || assumed.some((one) => gist(one).includes(gist(reason))))
    return assumed
  return [...assumed, names(reason) ? CANNOT_ALL : reason]
}
