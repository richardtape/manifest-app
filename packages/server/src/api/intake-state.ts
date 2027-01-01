import type { Chosen } from '../agents/blueprint.js'
import { Plan } from '../agents/plan.js'
import type { Named } from '../agents/naming.js'
import { applyEdits, type Edits, type Story } from '../agents/stories.js'
import type { Asked, Understood } from '../agents/understanding.js'
import type { Wish } from '../agents/wish.js'
import type { Sent } from '../platform/authoring.js'
import type { Made } from '../platform/project.js'
import type { Store } from '../store/db.js'
import type { Intake, PlanView } from './progress.js'

/**
 * THE INTAKE SO FAR, FROM WHAT WAS SAID (F2 Task 5). Each message's body is one of these;
 * the page's view of moments 3 and 4 is their fold, so a reconnect, or a restart, rebuilds
 * it from the database alone (Review Focus 5).
 */
/** What we store, as each message's body. Never a model's free text: its parsed answers. */
export type Said =
  | { kind: 'understood'; round: number; understood: Understood }
  /** `asked`: the round's questions, each with its answer or our guess; absent on one stored before it. */
  | {
      kind: 'answers'
      round: number
      answers: Record<string, string>
      skipped: string[]
      asked?: Asked[]
    }
  /** The list as we wrote it, or as their edits left it; `agreed` when their yes covers it already. */
  | {
      kind: 'stories'
      version: number
      stories: Story[]
      changed: string[]
      removed: string[]
      cannot: string[]
      /** Their lines that ask for it, which left the list: their words, to be shown. */
      couldNot: string[]
      agreed?: true
    }
  /** Yes to the list, with their edits: none is a plain yes. */
  | { kind: 'stories-answer'; version: number; edits: Edits }
  /** *That's not it*: what we got wrong, in their words, and their edits so far. */
  | { kind: 'stories-wrong'; version: number; words: string; edits: Edits }
  | { kind: 'skip' }
  | { kind: 'names'; names: Named['names']; taken: string[] }
  | { kind: 'blueprint'; chosen: Chosen }
  /** What they say of how it looks, where they name the app; null: nothing, whatever we had found. */
  | { kind: 'looks'; words: string | null }
  /** The project Make it made, as its token's `getProject` answered (Task 8). */
  | { kind: 'project'; project: Made }
  /** Their sentence, correcting the plan whose version it follows (Task 9). */
  | { kind: 'correction'; text: string; after: number }
  /** Yes to this plan, and on to the mock-ups: nothing is agreed until they choose. */
  | {
      kind: 'to-mockups'
      version: number
      answers: { id: string; ask: string; answer: string }[]
      /** As they chose one: the words of theirs that it stopped, which no mock-up shows, the oldest first (`api/unmade.ts`). */
      unmade?: Unmade[]
    }
  /**
   * What they ask to change at the mock-ups, and from which of them (`api/wishes.ts`). `known`: the redraws that had come to
   * nothing by then, which they have been told of.
   */
  | { kind: 'wish'; words: string; from: string; known?: string[] }
  /** The same, or a correction on the plan's own page, as we sorted it. */
  | { kind: 'wish-sorted'; sorted: Wish }
  /**
   * A wish, seen to. `did`: something came of it. `noneLeft`: it wanted another drawing, and there is none to be had.
   * `redraw`: the id of the one that is drawn for it.
   */
  | { kind: 'wish-done'; did: boolean; noneLeft: boolean; redraw?: string | null }
  /**
   * The plan agreed, with their answers, the commit that put it in the app, and every
   * `createCommit` made on the way, as it was sent (Tasks 9 and 10).
   */
  | {
      kind: 'agreed'
      version: number
      answers: Record<string, string>
      commitSha: string
      sent: Sent[]
    }

/** Words of theirs that nothing came of, and the mock-up that they were of. */
export interface Unmade {
  from: string
  words: string[]
}

/** What the messages say. Who is asked how it looks is not in them (`Hub.asksLooks`). */
export type IntakeSaid = Omit<Intake, 'asksLooks'>

export const NOTHING_YET: IntakeSaid = {
  round: null,
  understood: null,
  answers: {},
  skipped: [],
  asked: [],
  stories: null,
  names: null,
  namesAsked: 0,
  blueprint: null,
  project: null,
  looks: null,
}

const noEdits = ({ changed, removed, added }: Edits) =>
  Object.keys(changed).length === 0 && removed.length === 0 && added.length === 0

/** WHAT THEY HAVE SAID OF THE LIST, for our server's own work with it. */
export interface ListTalk {
  /** Each *That's not it*, in order. */
  wrong: string[]
  /** Every line they wrote themselves, as they wrote it. */
  kept: Story[]
  /** The words of every line they took out. */
  removed: string[]
  /** The list they are reading, with their edits to it; empty before there is one. */
  list: Story[]
}

/** Both folds at once, from the conversation's messages, oldest first. */
function folded(
  store: Store,
  conversationId: string,
): { intake: IntakeSaid; talk: ListTalk } {
  let intake = NOTHING_YET
  // By the version it was said of: said again after a failure, it is one word of theirs, not two.
  const wrong = new Map<number, string>()
  const removed: string[] = []
  /** Their edits to the list as it is now: a later version already holds them. */
  let edits: Edits | null = null
  const takenOut = () =>
    (intake.stories?.list ?? [])
      .filter((story) => edits?.removed.includes(story.id))
      .map((story) => story.text)
  for (const { body } of store.listMessages(conversationId)) {
    const said = body as Said
    switch (said.kind) {
      case 'understood':
        intake = {
          ...intake,
          ...{ round: said.round, understood: said.understood },
          // One stored before we looked for it has none.
          looks: said.understood.looks ?? null,
        }
        break
      case 'answers': {
        const asked = said.asked ?? [
          ...Object.entries(said.answers).map(([ask, answer]) => ({
            ask,
            answer,
            usual: '',
          })),
          ...said.skipped.map((ask) => ({ ask, answer: null, usual: '' })),
        ]
        // A round posted again after a failure counts the same questions once each, as last sent.
        intake = {
          ...intake,
          answers: Object.fromEntries(
            Object.entries({ ...intake.answers, ...said.answers }).filter(
              ([ask]) => !said.skipped.includes(ask),
            ),
          ),
          skipped: [...new Set([...intake.skipped, ...said.skipped])].filter(
            (ask) => !Object.hasOwn(said.answers, ask),
          ),
          asked: [
            ...new Map(
              [...intake.asked, ...asked].map((one) => [one.ask, one] as const),
            ).values(),
          ],
        }
        break
      }
      case 'stories':
        removed.push(...takenOut())
        edits = null
        intake = {
          ...intake,
          stories: {
            version: said.version,
            list: said.stories,
            changed: said.changed,
            removed: said.removed,
            cannot: said.cannot,
            couldNot: said.couldNot,
            agreed: said.agreed === true,
            again: wrong.size > 0,
            sent: null,
          },
        }
        break
      case 'stories-answer':
      case 'stories-wrong': {
        if (intake.stories?.version !== said.version) break
        const words = said.kind === 'stories-wrong' ? said.words : null
        if (words === null) wrong.delete(said.version)
        else wrong.set(said.version, words)
        edits = said.edits
        const yes = words === null && noEdits(said.edits)
        intake = {
          ...intake,
          stories: {
            ...intake.stories,
            agreed: yes,
            sent: yes ? null : { words, edits: said.edits },
          },
        }
        break
      }
      case 'names':
        intake = { ...intake, names: said.names, namesAsked: intake.namesAsked + 1 }
        break
      case 'blueprint':
        intake = { ...intake, blueprint: said.chosen }
        break
      case 'looks':
        intake = { ...intake, looks: said.words }
        break
      case 'project':
        intake = { ...intake, project: said.project }
        break
      case 'skip':
        break
    }
  }
  const list = intake.stories?.list ?? []
  const now = edits === null ? list : applyEdits(list, edits).stories
  return {
    intake,
    talk: {
      wrong: [...wrong.values()],
      kept: now.filter((story) => story.from === story.text),
      removed: [...removed, ...takenOut()],
      list: now,
    },
  }
}

/** The intake so far, folded from the conversation's messages, oldest first. */
export const intakeOf = (store: Store, conversationId: string): IntakeSaid =>
  folded(store, conversationId).intake

export const listTalkOf = (store: Store, conversationId: string): ListTalk =>
  folded(store, conversationId).talk

/** The lines they agreed to, or null: the list is work of ours until they say yes to it. */
export const agreedList = (intake: Pick<Intake, 'stories'>): Story[] | null =>
  intake.stories?.agreed === true ? intake.stories.list : null

/**
 * THE LATEST PLAN, PARSED ON THE WAY OUT (F2 Task 2's ruling): a stored plan that no longer
 * parses is no plan, never a crash.
 */
export function planOf(
  store: Pick<Store, 'latestPlan'>,
  conversationId: string,
): { version: number; plan: Plan; smaller: boolean } | null {
  const latest = store.latestPlan(conversationId)
  if (latest === undefined) return null
  const parsed = Plan.safeParse(latest.plan)
  return parsed.success
    ? { version: latest.version, plan: parsed.data, smaller: latest.by === 'smaller' }
    : null
}

/** The latest plan as the page is sent it: never the pieces it names, nor the lead's mark, which are our server's. */
export function shownPlanOf(
  store: Store,
  conversationId: string,
): { version: number; plan: PlanView; smaller: boolean } | null {
  const latest = planOf(store, conversationId)
  if (latest === null) return null
  const plan = { ...latest.plan }
  delete plan.pieces
  delete plan.detailChanged
  return { ...latest, plan }
}

/** A correction not yet written into a plan: the last one, if it follows the latest plan. */
export function pendingCorrection(
  store: Store,
  conversationId: string,
): string | undefined {
  const version = store.latestPlan(conversationId)?.version
  let pending: string | undefined
  for (const { body } of store.listMessages(conversationId)) {
    const said = body as Said
    if (said.kind === 'correction')
      pending = said.after === version ? said.text : undefined
    // They said yes without it: it is no part of what they ask for later.
    else if (said.kind === 'agreed') pending = undefined
  }
  return pending
}
