import { machineryIn } from '../../../web/src/screens/machinery.js'
import { ModelError, type Message } from '../model/client.js'
import type { Answer, ChangeInput } from './change.js'
import type { Larger } from './larger.js'
import {
  altersDetail,
  badlySaid,
  doubted,
  DOUBTED,
  WEIGH,
  type Weighed,
} from './nothing.js'
import { changedRows, ROWS, type Plan, type Row } from './plan.js'

/**
 * MINORS m123 (Rich, 2026-10-03: *"Re-ask once"*), WIDENED BY m143 (Rich, 2026-10-08: *"(b) Every
 * part + names"*): machinery in any part of a change's plan (C3; on 7100 the plan model wrote
 * *"…the environment variables provided by the platform"* into what we assumed), or a name that
 * looks like code copied from what the draft printed (A1: `COURSE_CODE`, `server.js`), is asked
 * once more, the same words, as a refused answer is re-asked. Only what is new to a part counts:
 * a word the agreement already held there, kept word for word, asks nothing (a theatre app's
 * *production*). The lines of the list it alters are a part too. That answer is kept as it wrote it,
 * never asked a third time; one the model refuses keeps the first, never lost to it.
 * Three more are asked about in that same one call, and it is told of them, after its own answer: a
 * larger model promised where there is none; "nothing", beside what may be work; and "nothing" in words
 * they would not use.
 */
export async function askAgainForSlips(
  first: Answer,
  ask: (more: Message[]) => Promise<Answer>,
  was: ChangeInput,
  named: string[],
): Promise<{ answer: Answer } & Weighed> {
  const promised = promisesLarger(first, was)
  const doubt = doubted(first, was)
  const slips = slipsIn(first, was, named).length > 0
  const why = [
    ...(promised ? [NO_LARGER] : []),
    ...(doubt ? [DOUBTED] : []),
    ...(was.fix !== true && badlySaid(first.nothing) ? [PLAIN_REASON] : []),
  ]
  if (why.length === 0 && !slips) return { answer: first, told: false, failed: false }
  // One message for every reason there is, after its own answer; words alone are asked for as they were.
  if (why.length > 0 && slips) why.push(PLAIN_WORDS)
  const more: Message[] =
    why.length === 0
      ? []
      : [
          { role: 'assistant', content: JSON.stringify(first) },
          { role: 'user', content: [...why, 'Answer again, whole.'].join('\n') },
        ]
  try {
    return { answer: await ask(more), told: promised || doubt, failed: false }
  } catch (error) {
    // Not in doubt, only its reason's words were wrong: it stands.
    if (error instanceof ModelError) return { answer: first, told: false, failed: doubt }
    throw error
  }
}

/** Of an input that does not say: nothing is promised. */
export const largerOf = ({ largerModel = false, ownModel }: ChangeInput): Larger => ({
  largerModel,
  ...(ownModel === undefined ? {} : { ownModel }),
})

const NO_LARGER = `Only "AI" reads differently in that answer, and there is no larger AI model for this app. If "AI" promises neither one nor another in place of the one it has, answer as you did. If it does, put "AI" back as we agreed it, and give the reason there is none. ${WEIGH}`

const PLAIN_REASON =
  'Say "nothing" in words they would use: never the name of a model or of a level of data, nor how the app is built.'
const PLAIN_WORDS =
  'Some of that answer is in technical words, or names something in the code: say what people see and do.'

/** What an answer alters of the agreement, by name. */
const alteredIn = (answer: Answer, current: Plan): string[] => [
  ...changedRows(answer, current),
  ...(altersDetail(answer, current) ? ['detail'] : []),
  ...((answer.storyChanges ?? []).length > 0 ? ['lines'] : []),
  ...((answer.pieces ?? []).length > 0 ? ['pieces'] : []),
]

/** "AI" alone altered, where there is no larger model: most likely one promised all the same. */
const promisesLarger = (answer: Answer, was: ChangeInput): boolean =>
  !largerOf(was).largerModel &&
  was.fix !== true &&
  was.current !== null &&
  answer.nothing === null &&
  alteredIn(answer, was.current).join() === 'ai'

/** Each part of a plan as the person reads it: its five rows, what we assumed, its questions, its detail. */
const textsOf = (
  plan: Pick<Plan, Row | 'assumed' | 'onlyYouKnow' | 'detail'>,
): Record<string, string> => ({
  ...Object.fromEntries(ROWS.map((key) => [key, plan[key]])),
  assumed: plan.assumed.join('\n'),
  onlyYouKnow: plan.onlyYouKnow.map((q) => q.ask).join('\n'),
  // Read behind its button, so held out as the rest is; a plan from before there was one has none.
  detail: plan.detail ?? '',
})

/**
 * m143: THE NAMES IN WHAT THE DRAFT PRINTED THAT LOOK LIKE CODE: four characters or more, with an
 * underscore (`COURSE_CODE`), a dot between letters (`server.js`) or camelCase (`getCourseCode`).
 */
function namesIn(lines: string[]): string[] {
  const words = lines
    .join('\n')
    .split(/[^A-Za-z0-9_.]+/)
    .map((word) => word.replace(/^\.+|\.+$/g, ''))
  return [
    ...new Set(
      words.filter(
        (word) =>
          word.length >= 4 &&
          /[A-Za-z]/.test(word) &&
          (word.includes('_') ||
            /[A-Za-z0-9]\.[A-Za-z]/.test(word) ||
            /[a-z][A-Z]/.test(word)),
      ),
    ),
  ]
}

/** `name` in `text` as a word of its own, not inside a longer name. */
const holds = (text: string, name: string) =>
  new RegExp(
    `(?<![A-Za-z0-9_.])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`,
  ).test(text)

/**
 * THE MACHINERY OF A DETAIL: only what can be no ordinary English there, for a detail is long, and
 * *for instance*, *a calm environment* or *a production of the play* would ask for the plan again.
 * The rows, a sentence or two each, keep `machineryIn`.
 */
const NEVER_ORDINARY =
  /\b(?:yaml|sha256|exit code|provisioning|environment variables?|staging (?:server|environment|database)|production (?:server|database))\b/gi
const machineryOf = (part: string, text: string): string[] =>
  part === 'detail'
    ? [...text.matchAll(NEVER_ORDINARY)].map(([word]) => word.toLowerCase())
    : machineryIn(text)

/**
 * m143: what in a change's answer is machinery, or a name like code in what the draft printed, new
 * to its part; m167: or the attribute's name, handed in among those lines.
 */
function slipsIn(
  answer: Answer,
  { current, stories }: Pick<ChangeInput, 'current' | 'stories'>,
  named: string[],
): string[] {
  const before: Record<string, string> = {
    ...(current === null ? {} : textsOf(current)),
    lines: (stories ?? []).map(({ text }) => text).join('\n'),
  }
  const names = namesIn(named)
  const found: string[] = []
  const lines = (answer.storyChanges ?? []).map(({ text }) => text ?? '').join('\n')
  const parts = { ...textsOf(answer), lines, nothing: answer.nothing ?? '' }
  for (const [part, text] of Object.entries(parts)) {
    const was = before[part] ?? ''
    const held = machineryOf(part, was)
    for (const word of machineryOf(part, text)) if (!held.includes(word)) found.push(word)
    for (const name of names) if (holds(text, name) && !holds(was, name)) found.push(name)
  }
  return found
}
