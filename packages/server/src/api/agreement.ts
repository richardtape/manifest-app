import type { Drawings } from '../draw/drawings.js'
import type { Conversation, Store } from '../store/db.js'
import type { Said } from './intake-state.js'
import { LIMITS, type PlanView } from './progress.js'

/** THEIR YES TO A PLAN: what the page sends of it, what we keep of it on the way to the mock-ups, and what it waits for. */

type Answers = Record<string, string>
type Asks = { version: number; plan: Pick<PlanView, 'onlyYouKnow'> }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * YES TO THE PLAN THE WINDOW SHOWS: `{ version, answers }` and nothing else. The version is
 * the one on screen, so a window behind never agrees to a plan it has not shown (a deferred
 * Minor, Rich's word).
 */
export function agreementOf(
  body: unknown,
  latest: Asks,
): { answers: Answers } | 'changed' | undefined {
  if (!isObject(body) || Object.keys(body).length !== 2 || !isObject(body['answers']))
    return undefined
  const version = body['version']
  if (typeof version !== 'number' || !Number.isInteger(version)) return undefined
  // Before the answers: a window behind answers questions the latest may no longer ask.
  if (version !== latest.version) return 'changed'
  const asked = latest.plan.onlyYouKnow.map((q) => q.id)
  const answers: Answers = {}
  for (const [id, answer] of Object.entries(body['answers'])) {
    if (
      !asked.includes(id) ||
      typeof answer !== 'string' ||
      answer.length > LIMITS.sentence
    )
      return undefined
    answers[id] = answer
  }
  return { answers }
}

/** Yes to one of the mock-ups too: `{ version, design, answers }` and nothing else. The rest of it is `agreementOf`'s to read. */
export function choiceOf(
  body: unknown,
): { design: string; agreement: unknown } | undefined {
  if (!isObject(body) || typeof body['design'] !== 'string') return undefined
  const { design, ...agreement } = body
  return { design, agreement }
}

/** What we keep as they go on to the mock-ups: each answer with the question that it was typed for. */
export const toMockups = (
  { version, plan }: Asks,
  answers: Answers,
): Extract<Said, { kind: 'to-mockups' }> => ({
  ...{ kind: 'to-mockups', version },
  answers: plan.onlyYouKnow.flatMap(({ id, ask }) =>
    answers[id] === undefined ? [] : [{ id, ask, answer: answers[id] }],
  ),
})

const wentOn = (store: Pick<Store, 'listMessages'>, conversationId: string) =>
  store
    .listMessages(conversationId)
    .map(({ body }) => body as Said)
    .filter((said) => said.kind === 'to-mockups')

/** Whether they have been to the mock-ups: a plan written after that is read there. */
export const hasSeenMockups = (
  store: Pick<Store, 'listMessages'>,
  conversationId: string,
): boolean => wentOn(store, conversationId).length > 0

/** The plan that they said yes to as they went on to the mock-ups; null before that. */
export const yesVersion = (
  store: Pick<Store, 'listMessages'>,
  conversationId: string,
): number | null => wentOn(store, conversationId).at(-1)?.version ?? null

/**
 * What they answered before they went on, of the questions that this plan still asks. A corrected one may ask another under
 * the same id, and that has no answer yet.
 */
export function keptAnswers(
  store: Pick<Store, 'listMessages'>,
  conversationId: string,
  { onlyYouKnow }: Asks['plan'],
): Answers {
  const kept = wentOn(store, conversationId).flatMap(({ answers }) => answers)
  const still = kept.filter((one) =>
    onlyYouKnow.some(({ id, ask }) => id === one.id && ask === one.ask),
  )
  return Object.fromEntries(still.map(({ id, answer }) => [id, answer]))
}

/** The build asks for the one room that they may have. Past this it stands in line for it, as for anybody's. */
const GOES_MS = 10_000

/** The drawing, stopped, and its room gone: before the build begins. What cannot be taken away is said where it is tried. */
export async function drawingOver(
  drawings: Pick<Drawings, 'draws' | 'stop'>,
  conversation: Conversation,
): Promise<void> {
  if (!drawings.draws(conversation)) return
  let late: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    drawings.stop(conversation).catch(() => undefined),
    new Promise((done) => (late = setTimeout(done, GOES_MS))),
  ])
  clearTimeout(late)
}
