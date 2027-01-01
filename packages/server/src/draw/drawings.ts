import { Refused } from '../api/work.js'
import { pieceOf } from '../api/piece-state.js'
import type { Conversation, ConversationState } from '../store/db.js'
import type { Drawing } from '../store/drawings.js'
import { cameTo } from './came-to.js'
import { drawingCourse } from './course.js'
import type { DrawDeps, DrawingsDeps } from './deps.js'
import { comingOf, leftOf, loseWish, STOPPED_BY_US } from './left.js'
import { wake, type Live } from './live.js'
import { redrawsLeft } from './money.js'
import { canBegin, planVersionOf } from './orders.js'

export { DRAWING_MOST_USD, redrawsLeft } from './money.js'

/**
 * THE DRAWING OF AN APP'S MOCK-UPS, AS A PIECE OF WORK ON OUR SERVER: what starts it, goes on with it, begins it again and
 * stops it. It goes on beside the plan, so it never claims the conversation (`Hub.claim`), and it outlives a closed tab.
 * One conversation has one at most. Nothing here waits: each is taken at once, and what follows is heard by `changed`.
 */
export interface Drawings {
  /**
   * Whether this conversation has mock-ups at all: before its app is made, whether it will. Those of a server in the other
   * mode are none here: mock mode's own pages are of no app, and a real drawing could not be gone on with there.
   */
  draws(conversation: Conversation): boolean
  /** How many pages there are of each design still to come, where anybody has looked: of a drawing at work, in its order. */
  howFar(conversationId: string): { id: string; ready: number; of: number }[]
  /**
   * At the tie, and again as a plan is saved: it begins as soon as there is an agreed list or a plan. Once begun it does
   * nothing, so it may be called twice.
   */
  start(conversation: Conversation, token: string): void
  /**
   * Goes on after a restart, or with a new token for one that was refused: with what is not drawn yet. After `failed` or
   * `stopped` it tries again what did not come. In any other state it does nothing.
   */
  resume(conversation: Conversation, token: string): void
  /**
   * The plan has changed, and is saved: all is drawn anew, by it. Once an app, and only while the three are still being
   * drawn; else it does nothing.
   */
  again(conversation: Conversation, token: string): void
  /** Whether `again` would do anything now. */
  mayBeginAgain(conversation: Conversation): boolean
  /**
   * One new design, from one there is: next, while others are drawn, in the same room. Its id, which is in the row's `lost`
   * when it comes to nothing. Throws `Refused`: `NO_REDRAWS`, or `MOCKUP_UNKNOWN` for a `from` that is not kept.
   */
  redraw(
    conversation: Conversation,
    token: string,
    wish: { from: string; words: string },
  ): string
  /**
   * Ends it and removes its room; resolves once the platform has said so, and not before. Rejects when it never will: its
   * token is refused, or a restart forgot it. What is drawn stays. It wins over whatever is under way.
   */
  stop(conversation: Conversation): Promise<void>
  /**
   * A token is held again. A room that a restart left behind, of a drawing that is over, is taken away: it would be their one
   * room until the platform stops it. Nobody waits for that; while it is under way a build stands in line, and what cannot be
   * done is said in our log, and tried again at the next token.
   */
  clear(conversation: Conversation, token: string): void
  /**
   * It may be over: they chose, or built without them, or it was set aside. Then what the mock-ups came to is put in our
   * trace (came-to.ts), once nothing is at work on them. At any other time this does nothing, and it never throws.
   */
  record(conversationId: string): void
  /** What was under way when our server ended waits for a token. What was over, and is not in our trace yet, is put there. */
  interruptedOnBoot(): void
  /** Our server ends: nothing more is asked, and the rows are left for the next start. */
  close(): Promise<void>
}

/** Where a conversation may have its mock-ups drawn: from the tie to its choice. */
const DRAWS_IN: ReadonlySet<ConversationState> = new Set([
  ...(['making', 'planning', 'plan-ready', 'choosing'] as const),
])
const isOpen = (state: ConversationState | undefined) =>
  state !== undefined && DRAWS_IN.has(state)
/** Where something is at it, or would be had our server not begun again. */
const UNDER_WAY = ['drawing', 'line', 'away'] as const
const isUnderWay = ({ status }: Drawing) => UNDER_WAY.some((one) => one === status)
/** Once an app, and only while the three are being drawn. */
const isToBeginAgain = (drawing: Drawing) =>
  !drawing.begunAgain &&
  drawing.redraws === 0 &&
  (isUnderWay(drawing) || drawing.status === 'interrupted')

export function createDrawings(given: DrawingsDeps): Drawings {
  const { store, tokens } = given
  const deps: DrawDeps = {
    ...given,
    now: given.now ?? (() => new Date()),
    change(id, how) {
      const drawing = store.drawing(id)
      if (drawing === undefined) return
      how(drawing)
      store.keepDrawing(drawing)
    },
    isOurs: (baseUrl) => trimmed(baseUrl) === trimmed(given.gateway),
  }
  const { change, changed } = deps
  const course = drawingCourse(deps)
  /** One for each conversation, until all of it is over. A second begins only then. */
  const lives = new Map<string, Live>()
  /** Those too that another has followed already, until each has let go of its room. */
  const all = new Set<Live>()
  let isClosed = false
  const mockups = cameTo(
    deps,
    (id) => lives.has(id),
    (id) => isOpen(store.conversationById(id)?.state),
  )

  function begin(
    conversation: Conversation,
    token: string,
    { stopped = false, isAnew = false } = {},
  ): Live {
    const { id } = conversation
    const { work, hasRoom } = store.drawing(id)!
    const old = lives.get(id)
    const before = old?.over ?? Promise.resolve()
    if (old !== undefined) {
      old.followed = true
      wake(old)
    }
    let resolve = () => {}
    let reject: (why: unknown) => void = () => {}
    const promise = new Promise<void>((is, cannot) => {
      resolve = is
      reject = cannot
    })
    const live: Live = {
      ...{ id, conversation, projectId: conversation.projectId!, token, work, hasRoom },
      ...{ session: null, begun: [], spent: null, from: null, written: new Map() },
      signs: new Map(),
      ...{ stopped, isAnew, closing: isClosed, followed: false },
      ...{ settled: false, renewed: false, wait: null, askedAt: 0, components: null },
      ...{ wakers: new Set(), gone: promise, over: Promise.resolve() },
    }
    // Most of them nobody waits for. What could not be taken away is said once, here.
    promise.catch((error: unknown) =>
      console.warn(
        `The room of a drawing could not be taken away (${error instanceof Error ? error.name : 'unknown'}).`,
      ),
    )
    live.over = before
      .then(() => {
        // Whatever was before it may have taken the room away since.
        live.hasRoom = store.drawing(id)?.hasRoom ?? live.hasRoom
        return course.run(live, { is: resolve, cannot: reject })
      })
      .catch((error: unknown) => {
        reject(error)
        console.error('A drawing ended by a fault of ours.')
      })
      .finally(() => {
        all.delete(live)
        if (lives.get(id) === live) lives.delete(id)
        mockups.record(id)
      })
    all.add(live)
    lives.set(id, live)
    return live
  }

  /** The row says that it is at work, and it is. */
  function goOn(conversation: Conversation, token: string, isAnew = false) {
    change(conversation.id, (drawing) => {
      drawing.status = 'drawing'
      drawing.failure = null
    })
    begin(conversation, token, { isAnew })
    changed(conversation.id)
  }

  /**
   * It was made in this server's own mode. Mock mode and the edge may have one store: pages of the one must never pass for
   * the other's, and the room of the one is unknown to the other's platform.
   */
  const isOwn = ({ readyMade }: Drawing) => readyMade === given.readyMade

  /** Its row, when there is something that may be asked of it: never for work that is over, or set aside. */
  function open({ id }: Conversation): Drawing | null {
    const state = store.conversationById(id)?.state
    const drawing = store.drawing(id)
    return drawing === undefined || !isOpen(state) || !isOwn(drawing) ? null : drawing
  }

  const drawings: Drawings = {
    draws(conversation) {
      const drawing = store.drawing(conversation.id)
      if (drawing !== undefined) return isOwn(drawing)
      return conversation.projectId === null && given.mayDraw(conversation.personId)
    },

    howFar(id) {
      const live = lives.get(id)
      const drawing = store.drawing(id)
      if (live === undefined || drawing === undefined) return []
      return comingOf(store, drawing).flatMap((one) => {
        const its = live.written.get(one)
        return its === undefined ? [] : [{ id: one, ...its }]
      })
    },

    start(conversation, token) {
      const { id, projectId, personId } = conversation
      const drawing = store.drawing(id)
      if (drawing !== undefined) {
        if (open(conversation)?.status === 'waiting-for-plan' && canBegin(store, id))
          goOn(conversation, token)
        return
      }
      // One that has a plan already is from before there were mock-ups, or its builder drew none then.
      const isFirst = pieceOf(store, id).kind === 'first' && projectId !== null
      if (!isFirst || store.latestPlan(id) !== undefined || !given.mayDraw(personId))
        return
      store.keepDrawing({
        ...{ conversationId: id, work: `drawing-${id}`, status: 'waiting-for-plan' },
        ...{ ideas: null, sessions: {}, agentSessions: {}, caps: {}, redraws: 0 },
        ...{ begunAgain: false, planVersion: null, chosen: null, planChanged: false },
        times: { asked: deps.now().toISOString(), first: null, last: null },
        ...{ wishes: [], goes: {}, lost: {}, stuck: 0, failure: null },
        hasRoom: false,
        readyMade: given.readyMade,
      })
      if (canBegin(store, id)) goOn(conversation, token)
      else changed(id)
    },

    resume(conversation, token) {
      const drawing = open(conversation)
      if (drawing === null) return
      const { status, ideas, begunAgain } = drawing
      if (status === 'failed' || status === 'stopped')
        change(conversation.id, (its) => {
          // Of the three alone: a redraw that came to nothing was given back.
          its.lost = Object.fromEntries(
            Object.entries(its.lost).filter(([id]) => id.startsWith('redraw-')),
          )
          its.goes = {}
        })
      else if (status !== 'interrupted') return
      // Begun again, and cut off before it had new ideas: the old ones may be in its room still.
      goOn(conversation, token, begunAgain && ideas === null)
    },

    again(conversation, token) {
      const drawing = open(conversation)
      if (drawing === null || !isToBeginAgain(drawing)) return
      const isActive = isUnderWay(drawing)
      const { id } = conversation
      store.forgetMockups(id)
      change(id, (its) => {
        its.ideas = null
        its.sessions = {}
        its.goes = {}
        its.lost = {}
        its.begunAgain = true
        its.status = 'drawing'
        its.planVersion = planVersionOf(store, id)
        its.times = { ...its.times, first: null, last: null }
      })
      const live = lives.get(id)
      if (isActive && live !== undefined && !live.settled) {
        live.isAnew = true
        live.written.clear()
        live.signs.clear()
        wake(live)
        changed(id)
      } else goOn(conversation, token, true)
    },

    mayBeginAgain(conversation) {
      const drawing = open(conversation)
      return drawing !== null && isToBeginAgain(drawing)
    },

    redraw(conversation, token, { from, words }) {
      const { id } = conversation
      const drawing = open(conversation)
      const kept = store.mockups(id).map((one) => one.id)
      if (drawing === null || !kept.includes(from)) throw new Refused('MOCKUP_UNKNOWN')
      const asked = [...kept, ...drawing.wishes.map((one) => one.id)]
        .concat(Object.keys(drawing.lost))
        .filter((one) => one.startsWith('redraw-')).length
      if (redrawsLeft(drawing) === 0) throw new Refused('NO_REDRAWS')
      const redraw = `redraw-${asked + 1}`
      change(id, (its) => {
        its.redraws += 1
        its.wishes.push({ id: redraw, from, words })
      })
      const live = lives.get(id)
      // It is drawn next, in the same room.
      if (live !== undefined && !live.settled && !live.stopped) changed(id)
      else goOn(conversation, token)
      return redraw
    },

    stop(conversation) {
      const { id } = conversation
      const live = lives.get(id)
      const drawing = store.drawing(id)
      if (drawing !== undefined) {
        const left = leftOf(store, drawing)
        if (left.length > 0 || drawing.wishes.length > 0 || isUnderWay(drawing)) {
          change(id, (its) => {
            for (const one of left) its.lost[one] = STOPPED_BY_US
            for (const wish of its.wishes) loseWish(its, wish.id, STOPPED_BY_US)
            its.status = 'stopped'
          })
          changed(id)
        }
      }
      // One that waits for a token has let go of its room, and has not taken it away.
      const isKept = live?.settled === true && drawing?.status === 'interrupted'
      if (live !== undefined && !isKept) {
        live.stopped = true
        wake(live)
        return live.gone
      }
      if (drawing?.hasRoom !== true || !isOwn(drawing)) return Promise.resolve()
      const token = tokens.get(id)
      if (token === undefined)
        return Promise.reject(new Error('we hold no token to take the room away with'))
      return begin(conversation, token, { stopped: true }).gone
    },

    clear(conversation, token) {
      const { id } = conversation
      const drawing = store.drawing(id)
      if (drawing?.hasRoom !== true || !isOwn(drawing) || lives.has(id)) return
      const state = store.conversationById(id)?.state
      const isOver =
        ['done', 'failed', 'stopped'].includes(drawing.status) || !isOpen(state)
      if (isOver) begin(conversation, token, { stopped: true })
    },

    record: mockups.record,

    interruptedOnBoot() {
      for (const drawing of store.drawingsIn([...UNDER_WAY, 'waiting-for-plan'])) {
        const id = drawing.conversationId
        // Its plan may have come as we ended: it would wait for ever. With none yet, the plan starts it.
        if (drawing.status === 'waiting-for-plan' && !canBegin(store, id)) continue
        const state = store.conversationById(id)?.state
        change(id, (its) => {
          its.status = isOpen(state) ? 'interrupted' : 'stopped'
        })
      }
      mockups.recordAll()
    },

    async close() {
      isClosed = true
      const theirs = [...all]
      for (const live of theirs) {
        live.closing = true
        wake(live)
      }
      await Promise.all(theirs.map(({ over }) => over))
    },
  }
  return drawings
}

const trimmed = (url: string) => url.replace(/\/+$/, '')
