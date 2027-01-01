import { tellOf } from '../build/model-heard.js'
import { heardEntry } from '../runtime/trace.js'
import { packed, type Wish } from '../store/drawings.js'
import type { DrawDeps } from './deps.js'
import type { DrawEvents, Drawn } from './drawer.js'
import { comingOf, loseOf } from './left.js'
import { remember, type Draw, type Live } from './live.js'

/** What the course of a drawing (course.ts) knows, and its hearing asks. */
export interface Hearing {
  isGone(live: Live): boolean
  isOver(live: Live): boolean
  /** What was waited for has come. */
  atWork(live: Live): void
  /** What an answer cost. */
  told(live: Live, costUsd: number): void
}

/** WHAT WE ARE TOLD AS IT DRAWS, by one `draw`. Each is kept before anybody else is told. */
export function drawingHeard(deps: DrawDeps, { isGone, isOver, atWork, told }: Hearing) {
  const { store, change, changed } = deps

  return function events(
    live: Live,
    draw: Draw,
    planVersion: number | null,
    wish: Wish | null,
  ) {
    /** The designs that were looked at in this `draw`; true: its room was empty, where something had counted before. */
    const looked = new Map<string, boolean>()
    const counts = () => !draw.over && !live.isAnew && !isOver(live)
    /** Packed first, which takes a while: in that time it may have been stopped, or begun again. Told once it is kept. */
    async function keep(design: Drawn) {
      if (!counts()) return
      const ready = await packed(design)
      if (!counts()) return
      store.keepMockup(live.id, ready, {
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
    }
    /** Waited for at the end of the `draw`, which hears then that it failed: till then nobody else does. */
    function keeps(keeping: Promise<void>) {
      keeping.catch(() => undefined)
      draw.keeping.push(keeping)
    }
    const on: DrawEvents = {
      stopped: () => !counts(),
      ideas(ideas) {
        if (!counts()) return
        change(live.id, (drawing) => {
          drawing.ideas = ideas
          // They are kept here, whatever becomes of the room: each design's count begins again.
          drawing.goes = {}
        })
        changed(live.id)
      },
      session(id, session) {
        if (counts()) change(live.id, (drawing) => void (drawing.sessions[id] = session))
      },
      written(pages) {
        const drawing = store.drawing(live.id)
        if (!counts() || drawing === undefined) return
        const coming = comingOf(store, drawing)
        const news = pages.filter(({ id, ready, of }) => {
          const last = live.written.get(id)
          return coming.includes(id) && (last?.ready !== ready || last.of !== of)
        })
        if (news.length === 0) return
        for (const { id, ready, of } of news) live.written.set(id, { ready, of })
        // Once for all of them: it is a whole frame to the page.
        changed(live.id)
      },
      sign(id, sign) {
        if (!counts()) return
        const seen = live.signs.get(id)
        // Only what its files have never been: not what is made again in another room, nor what goes to and fro.
        const isNew = seen !== undefined && sign !== null && !seen.has(sign)
        const isEmptied = looked.get(id)
        if (isEmptied !== undefined) {
          // In a room that was empty again it is done over, and may be lost again: it counts once it still stands.
          if (isNew && isEmptied) draw.unsure.add(id)
          else if (isNew) draw.moved.set(id, [...(draw.moved.get(id) ?? []), sign])
          return
        }
        looked.set(id, sign === null && seen !== undefined && seen.size > 0)
        remember(live, id, sign === null ? [] : [sign])
        // The last asking ended before anybody could look; but the room stands, and so does what was done in it.
        // Not after one in which nobody could read them: that they are there is no answer yet, and each room has others.
        if (isNew && live.silent === 0)
          change(live.id, ({ goes }) => void delete goes[id])
      },
      stuck(many) {
        if (counts()) change(live.id, (drawing) => void (drawing.stuck += many))
      },
      drawn: (design) => void keeps(keep(design)),
      lost(id, why) {
        if (!counts()) return
        change(live.id, (drawing) => loseOf(drawing, id, why))
        changed(live.id)
      },
      heard(answer) {
        tellOf(deps.onModel, answer)
        if (live.closing || isGone(live)) return
        // Paid for, whoever still wants it.
        if (answer.costUsd !== null) told(live, answer.costUsd)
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
}
