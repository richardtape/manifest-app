import { plainly, type Plan } from '../agents/plan.js'
import { isToDraw, type sortWish, type Wish } from '../agents/wish.js'
import type { Drawings } from '../draw/drawings.js'
import { ModelError } from '../model/client.js'
import type { Conversation, Store } from '../store/db.js'
import type { Drawing } from '../store/drawings.js'
import { intakeOf, shownPlanOf, type Said } from './intake-state.js'
import { LIMITS, type PlanView } from './progress.js'
import { Refused } from './work.js'

/**
 * SOMETHING TO CHANGE, FROM THEIR WORDS TO WHAT COMES OF THEM. What writes the plan is `api/plan.ts`'s, and what draws is
 * draw/drawings.ts's: here is what is asked of each, and in which order.
 * - **At the mock-ups**: their words are kept, sorted, and the plan corrected and saved if they change what the app does.
 *   Only then is one drawn, if a page would show it.
 * - **On the plan's own page**, a correction is as it was. While we draw, and may still begin again, it is sorted too, to
 *   know whether we must.
 * Each step is a message of the conversation, so one that is tried again pays for none of them twice.
 */

/** `{ version, from, words }` and nothing else, or undefined. */
export function wishIn(
  body: unknown,
): { version: number; from: string; words: string } | undefined {
  if (typeof body !== 'object' || body === null || Object.keys(body).length !== 3)
    return undefined
  const { version, from, words } = body as Record<string, unknown>
  if (typeof version !== 'number' || !Number.isInteger(version)) return undefined
  if (typeof from !== 'string' || typeof words !== 'string') return undefined
  if (words.trim() === '' || words.length > LIMITS.sentence) return undefined
  return { version, from, words: words.trim() }
}

type Done = Omit<Extract<Said, { kind: 'wish-done' }>, 'kind' | 'redraw'>
/** What they last asked to change at the mock-ups, and how far that is. */
export interface Asked {
  from: string
  words: string
  sorted: Wish | null
  /** Null while it is not seen to: we are at it, or it failed, and may be sent again. */
  done: Done | null
}

const saidIn = (store: Pick<Store, 'listMessages'>, conversationId: string) =>
  store.listMessages(conversationId).map(({ body }) => body as Said)

export function askedOf(
  store: Pick<Store, 'listMessages'>,
  conversationId: string,
): Asked | null {
  let asked: Asked | null = null
  for (const said of saidIn(store, conversationId))
    if (said.kind === 'wish')
      asked = { from: said.from, words: said.words, sorted: null, done: null }
    else if (said.kind === 'wish-sorted' && asked !== null) asked.sorted = said.sorted
    else if (said.kind === 'wish-done' && asked !== null)
      asked.done = { did: said.did, noneLeft: said.noneLeft }
  return asked
}

interface Undrawn {
  /** Of the redraw. */
  id: string
  from: string
  words: string
  sorted: Wish | null
}
/** Those of theirs whose redraw came to nothing, in order, but for what they knew of as they asked for another. */
function undrawnIn(
  store: Pick<Store, 'listMessages'>,
  { conversationId, lost }: Pick<Drawing, 'conversationId' | 'lost'>,
): Undrawn[] {
  let asked: Omit<Undrawn, 'id'> = { from: '', words: '', sorted: null }
  let its: Undrawn[] = []
  for (const said of saidIn(store, conversationId))
    if (said.kind === 'wish') {
      asked = { from: said.from, words: said.words, sorted: null }
      its = its.filter(({ id }) => said.known?.includes(id) !== true)
    } else if (said.kind === 'wish-sorted') asked = { ...asked, sorted: said.sorted }
    else if (said.kind === 'wish-done' && said.redraw && Object.hasOwn(lost, said.redraw))
      its.push({ id: said.redraw, ...asked })
  return its
}

/** What goes back into their box: all of it as one text, each on a line of its own, and from the one that the last was of. */
export function undrawnOf(
  store: Pick<Store, 'listMessages'>,
  drawing: Pick<Drawing, 'conversationId' | 'lost'>,
): { id: string; from: string; words: string } | null {
  const its = undrawnIn(store, drawing)
  const last = its.at(-1)
  if (last === undefined) return null
  const words = [...new Set(its.map((one) => one.words))].join('\n')
  return { id: last.id, from: last.from, words }
}

/** Several that were sorted, as one: what each asked of the plan is in it already. */
function asOne(its: Undrawn[]): Wish | null {
  const sorted = its.flatMap((one) => (one.sorted === null ? [] : [one.sorted]))
  if (sorted.length < its.length) return null
  const looks = sorted.flatMap((one) => (one.looks === null ? [] : [one.looks]))
  return {
    looks: looks.length === 0 ? null : looks.join('\n'),
    does: null,
    cannot: [...new Set(sorted.flatMap(({ cannot }) => cannot))],
    redraw: true,
  }
}

/**
 * THE SAME WISH, SENT AGAIN: how it was sorted, when all that it lacks is its drawing; else null. Its part of the plan was
 * saved then, and a plan that is corrected by it a second time would say it twice: "one more item each" made two more.
 */
export function sortedAlready(
  store: Pick<Store, 'listMessages' | 'latestPlan'>,
  drawing: Pick<Drawing, 'conversationId' | 'lost'>,
  { from, words }: { from: string; words: string },
): Wish | null {
  const { conversationId } = drawing
  const version = store.latestPlan(conversationId)?.version ?? 0
  const undrawn = undrawnIn(store, drawing)
  const all = undrawnOf(store, drawing)
  if (undrawn.length > 1 && all?.from === from && all.words === words)
    return asOne(undrawn)
  const isUndrawn = (redraw: string) => undrawn.some(({ id }) => id === redraw)
  let isIt = false
  let sorted: Wish | null = null
  /** The plan that it corrects; null when it corrects none. */
  let after: number | null = null
  let already: Wish | null = null
  for (const said of saidIn(store, conversationId))
    if (said.kind === 'wish') {
      isIt = said.from === from && said.words === words
      sorted = null
      after = null
    } else if (said.kind === 'wish-sorted') sorted = said.sorted
    else if (said.kind === 'correction') after = said.after
    else if (said.kind === 'wish-done') {
      if (isIt && said.redraw != null && isUndrawn(said.redraw)) already = sorted
      isIt = false
    }
  // The last of them, cut off after the plan was saved.
  if (isIt && after !== null && version > after) already = sorted
  // Or one sent again like this already, that failed before it was asked to be drawn.
  if (isIt && sorted !== null && sorted.does === null) already = sorted
  return already === null ? null : { ...already, does: null }
}

/** How the correction last made on the plan's page was sorted; null when it was not. */
function sortedSince(store: Store, conversationId: string): Wish | null {
  let sorted: Wish | null = null
  for (const said of saidIn(store, conversationId))
    if (said.kind === 'correction') sorted = null
    else if (said.kind === 'wish-sorted') sorted = said.sorted
  return sorted
}

/** A text whatever its form: how it is spaced, its capitals, its kind of quote, and a last stop. */
const plain = (text: string) =>
  plainly(text)
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\.$/, '')

/**
 * Whether a corrected plan says anything that the one before it did not. The planner writes what we assumed, the questions
 * and the detail anew each time: in another form, or order, they are the same.
 */
export function isAltered(plan: Plan, before: Plan): boolean {
  const { changed, storyMarks } = plan
  const rest = ({ assumed, onlyYouKnow, detail }: Plan) =>
    JSON.stringify([
      assumed.map(plain).toSorted(),
      onlyYouKnow.map(({ ask }) => plain(ask)).toSorted(),
      plain(detail ?? ''),
    ])
  return (
    changed.length > 0 ||
    (storyMarks?.changed.length ?? 0) > 0 ||
    (storyMarks?.removed.length ?? 0) > 0 ||
    rest(plan) !== rest(before)
  )
}

type Sorting = (input: Parameters<typeof sortWish>[1]) => Promise<Wish>

export function createWishes(
  store: Store,
  drawings: Pick<Drawings, 'again' | 'mayBeginAgain' | 'redraw'>,
) {
  const say = ({ id }: Conversation, from: 'person' | 'we', said: Said) =>
    store.addMessage(id, from, said)

  async function atTheMockups(
    conversation: Conversation,
    plan: { version: number; plan: PlanView },
    sort: Sorting,
  ): Promise<Wish | null> {
    const { id } = conversation
    const asked = askedOf(store, id)
    if (asked === null || asked.done !== null) return null
    if (asked.sorted !== null) return asked.sorted
    const from = store.mockups(id).find((one) => one.id === asked.from)
    const sorted = await sort({
      ...{ words: asked.words, plan: plan.plan },
      ...{ pages: from?.pages ?? [], from: from?.name ?? null },
    })
    say(conversation, 'we', { kind: 'wish-sorted', sorted })
    // Theirs, and from here on a correction as any other.
    if (sorted.does !== null)
      say(conversation, 'person', {
        ...{ kind: 'correction', text: sorted.does, after: plan.version },
      })
    return sorted
  }

  async function onThePlan(
    conversation: Conversation,
    plan: { plan: PlanView },
    words: string,
    sort: Sorting,
  ): Promise<Wish | null> {
    const { id } = conversation
    const before = sortedSince(store, id)
    if (before !== null || !drawings.mayBeginAgain(conversation)) return before
    const pages = store.drawing(id)?.ideas?.pages ?? []
    const sorted = await sort({ words, plan: plan.plan, pages, from: null }).catch(
      (error: unknown) => {
        if (!(error instanceof ModelError || error instanceof Refused)) throw error
        // The correction is theirs all the same, and whatever stands in its way the planner meets too.
        console.warn(`A correction could not be sorted (${error.code}): we draw on.`)
        return null
      },
    )
    if (sorted === null) return null
    say(conversation, 'we', { kind: 'wish-sorted', sorted })
    // The drawing that begins again reads what they say of looks there, and not in the plan.
    if (sorted.looks !== null) {
      const { looks } = intakeOf(store, id)
      const words = looks === null ? sorted.looks : `${looks}\n${sorted.looks}`
      say(conversation, 'person', { kind: 'looks', words })
    }
    return sorted
  }

  return {
    /** Whether their words at the mock-ups are still to be sorted. */
    isToSort: ({ id, state }: Conversation): boolean =>
      state === 'choosing' && askedOf(store, id)?.sorted === null,

    /** Whether what is left of it is for the planner: then that is what it begins with. */
    isToWrite: ({ id, state }: Conversation): boolean =>
      state !== 'choosing' || (askedOf(store, id)?.sorted?.does ?? null) !== null,

    /** What they ask for, sorted once; null when there is nothing to sort. `correction`: the plan page's, if one waits. */
    async sorted(
      conversation: Conversation,
      correction: string | undefined,
      sort: Sorting,
    ): Promise<Wish | null> {
      const plan = shownPlanOf(store, conversation.id)
      if (plan === null) return null
      if (conversation.state === 'choosing') return atTheMockups(conversation, plan, sort)
      return correction === undefined
        ? null
        : onThePlan(conversation, plan, correction, sort)
    },

    /** A plan corrected from the mock-ups, that says what the last one did, is not kept: nothing has changed. */
    isToKeep: ({ state }: Conversation, plan: Plan, before: Plan | undefined): boolean =>
      state !== 'choosing' || before === undefined || isAltered(plan, before),

    /** The plan is saved, or stays as it was: now what is to be drawn. */
    seenTo(
      conversation: Conversation,
      token: string,
      wish: Wish | null,
      isPlanChanged: boolean,
    ): void {
      if (wish === null) return
      if (conversation.state !== 'choosing') {
        if (isToDraw(wish)) drawings.again(conversation, token)
        return
      }
      const { id } = conversation
      const asked = askedOf(store, id)!
      // Cut off between the two, one would be drawn of which nobody knows that it was asked for: and so asked for again.
      store.atOnce(() => {
        const drawing = store.drawing(id)
        if (isPlanChanged && drawing !== undefined)
          store.keepDrawing({ ...drawing, planChanged: true })
        const redraw = isToDraw(wish) ? drawn(conversation, token, asked) : null
        say(conversation, 'we', {
          ...{ kind: 'wish-done', did: isPlanChanged || redraw !== null, redraw },
          noneLeft: isToDraw(wish) && redraw === null,
        })
      })
    },
  }

  /** The id of the one that will be drawn; null when they have had as many as we draw. */
  function drawn(
    conversation: Conversation,
    token: string,
    { from, words }: Asked,
  ): string | null {
    try {
      return drawings.redraw(conversation, token, { from, words })
    } catch (error) {
      if (error instanceof Refused && error.code === 'NO_REDRAWS') return null
      throw error
    }
  }
}
