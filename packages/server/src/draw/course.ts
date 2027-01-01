import { roomsFor } from '../build/desk-rooms.js'
import { tellOf } from '../build/model-heard.js'
import { LINE_MS } from '../build/rounds.js'
import type { Rooms } from '../builders/rooms.js'
import { AGAIN_MS, SOON_MS, waitFor } from '../model/again.js'
import { heardEntry } from '../runtime/trace.js'
import type { DrawStatus, Wish } from '../store/drawings.js'
import type { DrawDeps } from './deps.js'
import type { DrawEvents, DrawOrders } from './drawer.js'
import { leftOf, loseWish, nextJob, type Job } from './left.js'
import { pause, type Draw, type Live } from './live.js'
import { drawingMoney, type NoMoney } from './money.js'
import { briefOf, componentsOf } from './orders.js'
import { whatNext, type Next } from './what-next.js'

/**
 * HOW OFTEN A DESIGN IS ASKED FOR AGAIN BY US, when what was paid for came to nothing: so often, and it will not come. The
 * drawer goes on with each three times by itself, and counts from none at every `draw`. Not counted: a wait, a restart of
 * ours, another token, a session at its end, or the money.
 */
const MOST_GOES = 4
/** What an answer cost is known to the platform a few seconds after it. */
const LANDS_MS = 5_000

/** How it ended. `interrupted`: it goes on with another token. `over`: stopped, or its app has gone, or our server stops. */
type Ending =
  | { kind: 'done' | 'interrupted' | 'over' }
  | { kind: 'failed'; code: string; requestId: string | null; money?: NoMoney }

/** ONE DRAWING, FROM ITS FIRST DESIGN TO ITS LAST, with every wait on the way; and then its room and its session go. */
export function drawingCourse(deps: DrawDeps) {
  const { store, drawer, change, changed } = deps
  const waits = {
    ...{ lineMs: LINE_MS, soonMs: SOON_MS, againMs: AGAIN_MS, landsMs: LANDS_MS },
    ...deps.waits,
  }
  const money = drawingMoney(deps, waits)
  /** Whose last token was refused before it had opened anything. */
  const refused = new Set<string>()

  const isGone = (live: Live) => store.conversationById(live.id) === undefined
  const isOver = (live: Live) => live.stopped || live.closing || isGone(live)

  function setStatus(live: Live, status: DrawStatus) {
    if (isOver(live) || store.drawing(live.id)?.status === status) return
    change(live.id, (drawing) => void (drawing.status = status))
    changed(live.id)
  }

  /** What was waited for has come. */
  function atWork(live: Live) {
    live.wait = null
    setStatus(live, 'drawing')
  }

  /** As the platform lends them to this drawing, and we hear of a room as it comes. */
  function roomsOf(live: Live, draw: Draw | null): Rooms {
    const rooms = roomsFor(deps.rooms, {
      token: () => live.token,
      projectId: live.projectId,
      work: live.work,
      session: () =>
        draw === null || draw.over || live.isAnew || isOver(live) ? null : live.session,
    })
    return {
      ...rooms,
      async open(ask) {
        live.askedAt = deps.now().getTime()
        // Before it is asked for: the answer may be lost, and the room be there.
        live.hasRoom = true
        change(live.id, (its) => void (its.hasRoom = true))
        const opened = await rooms.open(ask)
        // A place in the line too: this token may open rooms.
        refused.delete(live.id)
        // A room says nothing of our models, whose own wait goes on.
        if (opened.state !== 'waiting' && live.wait?.on !== 'model') atWork(live)
        return opened
      },
    }
  }

  /** What we are told as it draws. Each is kept at once. */
  function events(live: Live, draw: Draw, planVersion: number | null, wish: Wish | null) {
    const counts = () => !draw.over && !live.isAnew && !isOver(live)
    const on: DrawEvents = {
      stopped: () => !counts(),
      ideas(ideas) {
        if (!counts()) return
        change(live.id, (drawing) => void (drawing.ideas = ideas))
        changed(live.id)
      },
      session(id, session) {
        if (counts()) change(live.id, (drawing) => void (drawing.sessions[id] = session))
      },
      drawn(design) {
        if (!counts()) return
        store.keepMockup(live.id, design, {
          from: wish?.from ?? null,
          words: wish?.words ?? null,
          planVersion,
        })
        const at = deps.now().toISOString()
        change(live.id, (drawing) => {
          drawing.wishes = drawing.wishes.filter(({ id }) => id !== design.id)
          // How long the three took: a redraw is no part of that.
          if (wish === null)
            drawing.times = {
              ...drawing.times,
              first: drawing.times.first ?? at,
              last: at,
            }
          drawing.status = 'drawing'
        })
        live.wait = null
        live.renewed = false
        changed(live.id)
      },
      lost(id, why) {
        if (!counts()) return
        lose(live, id, why)
        changed(live.id)
      },
      heard(answer) {
        tellOf(deps.onModel, answer)
        if (live.closing || isGone(live)) return
        // Paid for, whoever still wants it.
        if (answer.costUsd !== null) money.told(live, answer.costUsd)
        if (answer.status !== 200 && answer.firstWordMs === null) return
        draw.paid = true
        deps.trace(live.id, { ...heardEntry(answer), agent: 'drawing' })
        if (!counts()) return
        if (answer.status === 200) live.renewed = false
        atWork(live)
      },
    }
    return on
  }

  const lose = (live: Live, id: string, why: string) =>
    change(live.id, (drawing) => {
      if (drawing.wishes.some((wish) => wish.id === id)) loseWish(drawing, id, why)
      else drawing.lost[id] = why
    })

  /** Draws what is next. What it throws is `whatNext`'s to read. */
  async function one(
    live: Live,
    { ids, wish }: Job,
    draw: Draw,
  ): Promise<NoMoney | null> {
    live.components ??= await componentsOf(deps.authoring, live.token, live.projectId)
    const none = await money.session(live)
    if (none !== null) return none
    const { session } = live
    const drawing = store.drawing(live.id)
    if (session === null || drawing === undefined || live.isAnew || isOver(live))
      return null
    const its = briefOf(store, live.id, live.conversation.description)
    // The ideas that are still to come are of the plan as it is now. Those there are stay of theirs.
    if (wish === null && drawing.ideas === null)
      change(live.id, (one) => void (one.planVersion = its.planVersion))
    const planVersion =
      wish === null && drawing.ideas !== null ? drawing.planVersion : its.planVersion
    const kept = store.mockups(live.id).map(({ id }) => id)
    const orders: DrawOrders = {
      ...{ work: live.work, model: session.model, key: session.key },
      ...{ baseUrl: deps.gateway, rooms: roomsOf(live, draw) },
      ...{ brief: its.brief, components: live.components },
      ...{ ideas: drawing.ideas, sessions: drawing.sessions },
      // Those that will not come, too: nobody asks for them again.
      done: [...new Set([...kept, ...Object.keys(drawing.lost)])],
      ...(wish === null
        ? {}
        : {
            from: {
              designs: kept.map((id) => store.drawnMockup(live.id, id)!),
              ...{ from: wish.from, id: wish.id, words: wish.words },
            },
          }),
    }
    await drawer.draw(orders, events(live, draw, planVersion, wish))
    // By its own word each was drawn, or lost. One of which it said nothing would be asked for again for ever.
    if (!live.isAnew && !isOver(live)) {
      const left = nextJob(store, store.drawing(live.id)!)?.ids ?? []
      for (const id of ids)
        if (left.includes(id)) lose(live, id, 'nobody said what became of it')
    }
    return null
  }

  /** What was paid for came to nothing: for each that is still to come, once more. */
  function count(live: Live, { ids }: Job, code: string) {
    const drawing = store.drawing(live.id)
    const left = drawing === undefined ? [] : (nextJob(store, drawing)?.ids ?? [])
    const still = ids.filter((id) => left.includes(id))
    change(live.id, ({ goes }) => {
      for (const id of still) goes[id] = (goes[id] ?? 0) + 1
    })
    for (const id of still)
      if ((store.drawing(live.id)?.goes[id] ?? 0) >= MOST_GOES)
        lose(
          live,
          id,
          `we had asked for it ${MOST_GOES} times, the last ended by ${code}`,
        )
  }

  /** How long until the next asking, by what is waited for. A place in the line is soon lost, so it is counted from the last. */
  function nextIn(live: Live, { on, tries }: NonNullable<Live['wait']>): number {
    const { lineMs, soonMs, againMs } = waits
    if (on === 'line') return Math.max(0, lineMs - (deps.now().getTime() - live.askedAt))
    if (on === 'rooms') return waitFor(tries, [lineMs, ...againMs])
    return waitFor(tries, on === 'platform' ? [...soonMs, ...againMs] : againMs)
  }

  /** What is done about an error: null when it goes on. */
  async function answer(
    live: Live,
    job: Job,
    draw: Draw,
    next: Next,
  ): Promise<Ending | null> {
    const { code, requestId } = next
    const failed: Ending = { kind: 'failed', code, requestId }
    switch (next.kind) {
      case 'wait': {
        // The room stopped, or went, with a design half drawn: that may be the design's doing.
        if (next.on === 'rooms' && draw.paid) count(live, job, code)
        const wait = {
          on: next.on,
          tries: live.wait?.on === next.on ? live.wait.tries + 1 : 1,
        }
        live.wait = wait
        setStatus(live, next.on === 'line' ? 'line' : 'away')
        await pause(live, nextIn(live, wait))
        return null
      }
      case 'again':
        count(live, job, code)
        await pause(live, waitFor(1, waits.soonMs))
        return null
      case 'session':
        if (live.renewed) return failed
        live.renewed = true
        await money.close(live)
        return null
      case 'room':
        count(live, job, code)
        return cleared(live)
      case 'spent': {
        const none = await money.usedUp(live, next.limit)
        return none === null ? null : { ...failed, money: none }
      }
      case 'token':
        if (deps.tokens.get(live.id) === live.token) deps.tokens.drop(live.id)
        // The one that a page brought for it is refused too: no other would be taken.
        if (refused.has(live.id)) return failed
        refused.add(live.id)
        return { kind: 'interrupted' }
      case 'failed':
        return failed
    }
  }

  async function drawn(live: Live): Promise<Ending> {
    for (;;) {
      if (isOver(live)) return { kind: 'over' }
      if (live.isAnew) {
        live.isAnew = false
        live.wait = null
        // Its old ideas are in there, and would be used.
        const ending = await cleared(live)
        if (ending !== null && !isOver(live)) return ending
        continue
      }
      const job = nextJob(store, store.drawing(live.id)!)
      if (job === null) return { kind: 'done' }
      const draw: Draw = { over: false, paid: false }
      let none: NoMoney | null = null
      let next: Next | null = null
      try {
        none = await one(live, job, draw)
      } catch (error) {
        // Nobody asks what stopped it, when it was we.
        if (!live.isAnew && !isOver(live)) next = whatNext(error)
      } finally {
        draw.over = true
      }
      if (live.isAnew || isOver(live)) continue
      if (none !== null)
        return {
          ...{ kind: 'failed', requestId: null, money: none },
          code: none.none === 'month' ? 'MODEL_BUDGET_EXHAUSTED' : 'DRAWING_MONEY_SPENT',
        }
      const ending = next === null ? null : await answer(live, job, draw, next)
      if (ending !== null && !live.isAnew && !isOver(live)) return ending
    }
  }

  /**
   * Its room, taken away: again and again while the platform cannot be reached. Throws when it refuses, as it does a token
   * that has ended: then the room is the platform's to clear.
   */
  async function takeAway(live: Live): Promise<void> {
    for (let tries = 1; live.hasRoom; tries += 1)
      try {
        await roomsOf(live, null).remove()
        live.hasRoom = false
      } catch (error) {
        const next = whatNext(error)
        // No such app any more, and so no room of it.
        if (next.code === 'NOT_FOUND') live.hasRoom = false
        else if (next.kind !== 'wait' || live.closing) throw error
        else
          await pause(
            live,
            waitFor(tries, [...waits.soonMs, ...waits.againMs]),
            ({ closing }) => closing,
          )
      }
    change(live.id, (drawing) => {
      drawing.hasRoom = false
      // They were in it.
      drawing.sessions = {}
    })
  }

  /** The same, in the middle of a drawing: null when it is done. */
  async function cleared(live: Live): Promise<Ending | null> {
    try {
      await takeAway(live)
      return null
    } catch (error) {
      const { kind, code, requestId } = whatNext(error)
      if (kind === 'token') deps.tokens.drop(live.id)
      return kind === 'token'
        ? { kind: 'interrupted' }
        : { kind: 'failed', code, requestId }
    }
  }

  /** What is kept of how it ended. */
  function settle(live: Live, ending: Ending) {
    if (ending.kind === 'over') return
    if (ending.kind === 'interrupted') return setStatus(live, 'interrupted')
    const isMade = store.mockups(live.id).length > 0
    const code = ending.kind === 'failed' ? ending.code : 'NOTHING_DRAWN'
    const requestId = ending.kind === 'failed' ? ending.requestId : null
    const month = ending.kind === 'failed' ? ending.money : undefined
    // With one to choose, nobody is told of a failure, and there is none to record but why each is not there.
    const reference = isMade ? '' : deps.problem(live.conversation, code, requestId)
    change(live.id, (drawing) => {
      for (const id of leftOf(store, drawing)) drawing.lost[id] = `it ended by ${code}`
      for (const { id } of drawing.wishes) loseWish(drawing, id, `it ended by ${code}`)
      drawing.status = isMade ? 'done' : 'failed'
      drawing.failure = isMade
        ? null
        : { code, reference, allowance: month?.none === 'month' ? month.allowance : null }
    })
    changed(live.id)
  }

  /**
   * All of it. `gone` is told once its room is no more, or why that cannot be had: what the platform is asked for next, a
   * room for the build, would else wait for ours.
   */
  async function run(live: Live, gone: { is(): void; cannot(why: unknown): void }) {
    let ending: Ending
    try {
      ending = await drawn(live)
      settle(live, ending)
    } catch (error) {
      const { code, requestId } = whatNext(error)
      ending = { kind: 'failed', code, requestId }
      if (!isOver(live)) settle(live, ending)
    }
    live.settled = true
    // Left as it is: for our next start, or for the token that their page brings.
    if (live.closing) return gone.is()
    const isKept = ending.kind === 'interrupted' && !isOver(live)
    await Promise.all([
      isKept ? gone.is() : takeAway(live).then(gone.is, gone.cannot),
      // A token that is refused can end none either. It ends by itself.
      money.close(live, { lands: !live.stopped && !isKept }),
    ])
  }

  return { run, setStatus, takeAway }
}
