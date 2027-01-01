import { isDeepStrictEqual } from 'node:util'
import { JOB, WORKSPACE, type Place, type PlaceFor } from '../builders/index.js'
import type { ModelHeard } from '../builders/builder.js'
import { RoomWait, type Rooms } from '../builders/rooms.js'
import { ModelError } from '../model/client.js'
import { asking, isSession, type AskTiming, type Ended } from './asking.js'
import { designGoOn, ideasGoOn, lastly, neverBegan, unbegunOnes } from './go-on.js'
import { filesFor, inRoom, mustBeOurs } from './in-room.js'
import {
  DESIGNS,
  ideasFile,
  ideasIn,
  redrawnIn,
  type DesignIs,
  type Ideas,
  type PageIs,
  type PageKey,
} from './ideas.js'
import { drawKit } from './kit.js'
import { looking } from './looking.js'
import { madeOf, PRINTED_MOST } from './made.js'
import { programsIn } from './programs.js'

/** A design, whole. Each keeps what it is and its own pages, for a redraw may have others. */
export interface Drawn {
  id: string
  design: Omit<DesignIs, 'id'>
  is: PageIs[]
  /** As `cleanPage` left them: every page of `is`, at both sizes. */
  pages: { key: PageKey; size: 'laptop' | 'phone'; html: string }[]
  /** What they were made from, and pictures of them, by their paths in the design's folder. A stranger's, as it came. */
  files: { path: string; base64: string }[]
}
export interface DrawOrders {
  /** The room's name on the platform (`roomsFor`): the same one is the same room, with what was left in it. */
  work: string
  model: string
  key: string
  baseUrl: string
  rooms: Rooms
  /** `drawBrief`. */
  brief: string
  /** The version of `ubc-web-components` in the app's own package.json. */
  components: string
  /** From before a restart: what need not be done again. */
  ideas: Ideas | null
  sessions: Record<string, string>
  done: string[]
  /** A redraw: every design is put in its room, for their words may speak of another. */
  from?: { designs: Drawn[]; from: string; id: string; words: string }
}
export interface DrawEvents {
  ideas(ideas: Ideas): void
  /** A design's conversation, once there is one that can be gone on with. Another for the same id takes its place. */
  session(id: string, session: string): void
  /** How many pages of a design that is being drawn are there, of those it will have: now and then, and maybe never. */
  written(id: string, pages: { ready: number; of: number }): void
  drawn(design: Drawn): void
  /** In words of ours, for our records. */
  lost(id: string, why: string): void
  /** Each answer of the model's, and each failure to answer. */
  heard(answer: ModelHeard): void
  stopped(): boolean
}
/**
 * `done`: each design was `drawn` or `lost`. `stopped`: they pressed Stop. Thrown: what a builder throws (`RoomWait`,
 * `ModelError`, `PlatformRefusal`), for the same waits; what was `drawn` before that stands, and the same orders with what
 * was kept since go on from there.
 *
 * When it has answered or thrown, no pi runs and nothing more is told. THE ROOM IS STILL THERE, stopped, with all that is
 * in it. Whoever asked takes it away (`orders.rooms.remove`), once nothing is to be gone on with.
 */
export interface Drawer {
  draw(orders: DrawOrders, on: DrawEvents): Promise<'done' | 'stopped'>
}

/**
 * `stepMs`: how long a small program of ours may take in there. `installMs`: the same of npm. `againMs`: before pi is
 * asked again when it ended before it had begun. `pagesMs`: between two looks at how far the designs are.
 */
export interface DrawTiming extends AskTiming {
  stepMs: number
  installMs: number
  againMs: number
  pagesMs: number
}
const TIMING: DrawTiming = {
  ...{ lookMs: 250, quietMs: 10 * 60_000, stuckMs: 5 * 60_000 },
  ...{ stepMs: 60_000, installMs: 5 * 60_000, againMs: 5_000, pagesMs: 15_000 },
}
/** How often a design, or the ideas, is gone on with. */
const MOST_AGAIN = 3
/** How often the ideas may be refused. */
const MOST_REFUSED = 2
/** The conversation that has the ideas, by the name we give it; and its file. */
const IDEAS = 'ideas'
const IDEAS_FILE = 'ideas.json'

const STOPPED = Symbol('they pressed Stop')
const OVER = Symbol('it is over')

/** A drawing, over a place for each (`roomPlace()`), or one for all of them. */
export function roomDrawer(placeFor: PlaceFor, timing: Partial<DrawTiming> = {}): Drawer {
  /** Two at once in one room would end each other's pis, and then write in one conversation. */
  const underWay = new Set<string>()
  return {
    async draw(orders, on) {
      mustBeOurs(orders)
      if (underWay.has(orders.work)) throw new Error('this drawing is under way')
      underWay.add(orders.work)
      const place = typeof placeFor === 'function' ? placeFor(orders.rooms) : placeFor
      try {
        return await drawing(place, orders, on, { ...TIMING, ...timing })
      } finally {
        underWay.delete(orders.work)
      }
    },
  }
}

async function drawing(
  place: Place,
  orders: DrawOrders,
  on: DrawEvents,
  timing: DrawTiming,
): Promise<'done' | 'stopped'> {
  const { work, key, baseUrl, model, from } = orders
  const kit = drawKit()

  /** Ends all of it, whoever finds that it must: whatever waits for something in there hears why. */
  let halt: (why: unknown) => void = () => {}
  const halted = new Promise<never>((_, no) => (halt = no))
  halted.catch(() => undefined)
  const during = <T>(what: Promise<T>) => Promise.race([halted, what])
  /** For what others call, and which has nobody to throw to. */
  const orHalt = (what: () => void) => {
    try {
      what()
    } catch (error) {
      halt(error)
    }
  }
  /** Once this has answered, nobody is told anything more. */
  let isOver = false
  const tell = (what: () => void) => {
    if (!isOver) what()
  }
  const stops = setInterval(
    () => orHalt(() => void (on.stopped() && halt(STOPPED))),
    timing.lookMs,
  )

  const programs = programsIn(place, work, during)
  const room = inRoom(place, programs, timing)
  const pi = asking({
    ...{ place, work, model, programs, during, timing },
    system: kit.system,
    heard: (answer) => orHalt(() => tell(() => on.heard(answer))),
  })

  const looks = looking({
    ...{ run: (command) => place.run(work, command), everyMs: timing.pagesMs },
    told: (id, pages) => tell(() => on.written(id, pages)),
  })
  const shortly = () =>
    during(new Promise<void>((done) => setTimeout(done, timing.againMs)))

  /** The room, running, with all that pi needs in it. What ran there before has been ended. */
  async function ready() {
    const stopped = () => on.stopped()
    // No app is tried in here, so none has a level.
    const given = { key, baseUrl, model, stopped, level: null }
    const is = await during(place.up(work, given))
    if (is === 'stopped') throw STOPPED
    if (typeof is === 'object') throw new RoomWait({ kind: 'line', place: is.waiting })
    // Also in a room that is as it was: it may have been lost, or cut off, before it had any.
    await during(place.put(work, filesFor(orders)))
    await room.install(orders.components)
  }

  /**
   * The ideas: those we kept, those that pi had written before we were cut off, or new ones; else why there
   * are none to be had. One conversation has them all, by a name of ours, so that it is the same after a restart.
   */
  async function ideas(): Promise<Ideas | { refused: string }> {
    let text = await room.file(IDEAS_FILE)
    const read = () => (text === null ? null : ideasIn(text))
    let its = read()
    if (orders.ideas !== null) {
      // pi draws from its own file, which a room that was lost has no more.
      if (!isDeepStrictEqual(its, orders.ideas))
        await during(
          place.put(work, [
            {
              path: `${WORKSPACE}/${IDEAS_FILE}`,
              bytes: Buffer.from(ideasFile(orders.ideas)),
            },
          ]),
        )
      return orders.ideas
    }
    const unbegun = unbegunOnes(shortly)
    let last: Ended | null = null
    for (let asked = 0, refused = 0; its === null || 'refused' in its; asked += 1) {
      if (last !== null && (await unbegun.isOften(last)))
        return { refused: neverBegan(last) }
      if (refused === MOST_REFUSED || asked > MOST_AGAIN) {
        const why = its?.refused ?? 'pi did not write them'
        return { refused: why + (last === null ? '' : lastly(last)) }
      }
      const isGoingOn = (await room.conversations()).has(IDEAS)
      last = await pi.ask(
        IDEAS,
        isGoingOn ? ideasGoOn(its?.refused ?? null, last) : kit.ideas,
        ['--session-id', IDEAS],
        () => undefined,
      )
      const before = text
      text = await room.file(IDEAS_FILE)
      its = read()
      // Whatever became of its last answer, what it wrote is what we asked for.
      if (last.error !== null && (its === null || 'refused' in its)) throw last.error
      // One that it wrote before, and has not touched since, was refused once.
      if (its !== null && text !== before) refused += 1
    }
    const made = its
    tell(() => on.ideas(made))
    return made
  }

  /** The conversations of now, each by its design: one that two claimed would have two pis at work in it. */
  const sessions = new Map<string, string>()
  const claim = (id: string, session: string): boolean => {
    const others = [...sessions].filter(([one]) => one !== id).map(([, its]) => its)
    if (session === IDEAS || others.includes(session)) return false
    sessions.set(id, session)
    return true
  }
  for (const [id, session] of Object.entries(orders.sessions))
    if (isSession(session)) claim(id, session)

  interface ToDraw {
    id: string
    prompt: string
    /** Whether it begins with a copy of the conversation that had the ideas. */
    forks: boolean
    /** What it is, and its pages; or what it lacks before we can say. */
    is(): Promise<Pick<Drawn, 'design' | 'is'> | { lacks: string }>
    /** The design that it is drawn from: one with all of its pages, as they were, is no new one. */
    from?: Drawn
  }

  /** The design, when all of it is there; else what is missing, for pi, and the same for our records. */
  async function whole(
    draw: ToDraw,
  ): Promise<{ design: Drawn } | { lacks: string[]; why: string }> {
    const its = await draw.is()
    if ('lacks' in its) return { lacks: [its.lacks], why: 'it did not say what it is' }
    const { code, lines } = await programs.ran(
      ['node', `${JOB}/read-out.mjs`, `${WORKSPACE}/${draw.id}`],
      PRINTED_MOST,
      timing.stepMs,
    )
    // 3: all but what it had no room for, or could not read.
    const made = await during(madeOf(code === 0 || code === 3 ? lines : [], its.is))
    const { pages, files, lacks } = made
    if (pages.length > 0 && isDeepStrictEqual(pages, draw.from?.pages))
      return {
        lacks: [
          `nothing has changed: every frozen page is the same as in ${WORKSPACE}/${draw.from!.id}. Make the change they ask for, and freeze the pages again`,
          ...lacks,
        ],
        why: 'it was the same as the one that it was drawn from,',
      }
    if (lacks.length === 0) return { design: { id: draw.id, ...its, pages, files } }
    const all = 2 * its.is.length
    return { lacks, why: `${all - pages.length} of its ${all} pages were not there` }
  }

  /** One design, until it is `drawn` or `lost`. Each pi has gone before the next of the same conversation begins. */
  async function one(draw: ToDraw): Promise<void> {
    const { id, prompt, forks } = draw
    const isThere = (session: string | undefined, all: Set<string>): session is string =>
      session !== undefined && all.has(session)
    let all = await room.conversations()
    let goneOn = 0
    const unbegun = unbegunOnes(shortly)
    let last: Ended | null = null
    let is: Awaited<ReturnType<typeof whole>> | null = null
    // It may have been whole already when we were cut off.
    if (isThere(sessions.get(id), all)) is = await whole(draw)
    for (;;) {
      if (is !== null && 'design' in is) {
        const { design } = is
        return tell(() => on.drawn(design))
      }
      if (last !== null && (await unbegun.isOften(last))) {
        const why = neverBegan(last)
        return tell(() => on.lost(id, why))
      }
      // It would end so again: the next begins as if there had been none.
      if (last?.hasBegun === false) sessions.delete(id)
      const session = sessions.get(id)
      const goesOn = isThere(session, all)
      if (goesOn || is !== null) goneOn += 1
      if (goneOn > MOST_AGAIN) break
      last = await pi.ask(
        id,
        goesOn ? designGoOn(id, is?.lacks ?? [], last) : prompt,
        goesOn
          ? ['--session', session]
          : forks && all.has(IDEAS)
            ? ['--fork', IDEAS]
            : [],
        (its) => {
          if (sessions.get(id) !== its && claim(id, its)) tell(() => on.session(id, its))
        },
      )
      is = await whole(draw)
      if ('design' in is) continue
      if (last.error !== null) throw last.error
      all = await room.conversations()
    }
    const how = last === null ? '' : lastly(last)
    tell(() => on.lost(id, `${is?.why} after it had gone on ${MOST_AGAIN} times${how}`))
  }

  /** The three, at once; only those that are not done. */
  async function three() {
    const left = DESIGNS.filter((id) => !orders.done.includes(id))
    if (left.length === 0) return
    const its = await ideas()
    if ('refused' in its) {
      const why = `there were no ideas to draw: ${its.refused}`
      return tell(() => left.forEach((id) => on.lost(id, why)))
    }
    const refused: ModelError[] = []
    looks.at(left, its.pages)
    await Promise.all(
      left.map(async (id) => {
        const { name, say, organised, look } = its.designs.find((one) => one.id === id)!
        const is = async () => ({ design: { name, say, organised, look }, is: its.pages })
        try {
          await one({ id, prompt: kit.draw(id), forks: true, is })
        } catch (error) {
          // The others go on to their own end: what they are at is paid for, and may be whole. Anything else ends all.
          if (!(error instanceof ModelError)) throw error
          refused.push(error)
        } finally {
          looks.done(id)
        }
      }),
    )
    if (refused[0] !== undefined) throw refused[0]
  }

  async function again({ from: begins, id, designs }: NonNullable<DrawOrders['from']>) {
    if (orders.done.includes(id)) return
    const names = designs.map(({ design }) => design.name)
    const first = designs.find((one) => one.id === begins)!
    await room.unfreeze(designs.map((one) => one.id))
    looks.at([id], first.is, begins)
    await one({
      from: first,
      ...{ id, prompt: kit.redraw(begins, id), forks: false },
      async is() {
        const text = await room.file(`${id}/design.json`)
        const its =
          text === null ? { refused: 'it is not there' } : redrawnIn(text, names)
        return 'refused' in its
          ? { lacks: `design.json: ${its.refused}` }
          : { design: its.design, is: its.pages }
      },
    })
  }

  try {
    await ready()
    await (from === undefined ? three() : again(from))
    return 'done'
  } catch (error) {
    if (error === STOPPED) return 'stopped'
    throw error
  } finally {
    clearInterval(stops)
    looks.over()
    // Whatever is still at something in there stops at its next step, and tells nobody anything.
    halt(OVER)
    await programs.end()
    isOver = true
    pi.unheard()
    // Asked for at once, so that it is over before whatever is asked of this room next; and nobody need wait for it.
    void place
      .rest(work)
      .catch(() => console.warn('What a drawing was made in could not be stopped.'))
  }
}
