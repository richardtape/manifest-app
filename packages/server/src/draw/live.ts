import type { Limit } from '../model/client.js'
import type { Conversation } from '../store/db.js'
import type { DrawOrders } from './drawer.js'
import type { WaitsFor } from './what-next.js'

/** One `draw`, from our side: once it is `over`, nothing that it still tells us counts. */
export interface Draw {
  over: boolean
  /** A model began to answer in it, so it is paid for. */
  paid: boolean
  /** The designs that have got on in it, each with the words of its files that had never been heard (`Live.signs`). */
  moved: Map<string, string[]>
  /** Those that did in a room that was empty again: whether it stands is seen as they are next asked for. */
  unsure: Set<string>
  /** Its designs that are being packed, and then kept: it is not over before they are. */
  keeping: Promise<void>[]
}

/** WHAT WE HOLD IN MEMORY OF A DRAWING AT WORK: its token and its key are here alone. All else is its row's. */
export interface Live {
  id: string
  conversation: Conversation
  projectId: string
  token: string
  /** As in its row, which goes with its app. */
  work: string
  hasRoom: boolean
  session: {
    id: string
    key: string
    model: string
    startedAt: number
    /** What its answers were said to cost, where that was said. */
    toldUsd: number
  } | null
  /** Each session that it has begun itself, so that it may end it. */
  begun: string[]
  /** The gateway says that the money is used up, and nobody knows yet whose: the session's, or the month's. */
  spent: { limit: Limit | null; requestId: string | null } | null
  /** What the wish at hand is drawn from, read once for all its tries. */
  from: { wish: string; designs: NonNullable<DrawOrders['from']>['designs'] } | null
  /** How many pages of each design there are in its room, as last told: for the page alone, and in no table. */
  written: Map<string, { ready: number; of: number }>
  /** The words heard of each design's files that have counted: a stranger's, compared and nothing else (`remember`). */
  signs: Map<string, Set<string>>
  /** They stopped it. Nothing more is drawn, and its room goes. */
  stopped: boolean
  /** Our server stops: it is left as it is, for the next start to find. */
  closing: boolean
  /** The plan has changed: its room goes, and it begins again. */
  isAnew: boolean
  /** Another has begun after it, and waits until it has let go. */
  followed: boolean
  /** It is past its last design: whatever is asked now is for another. */
  settled: boolean
  /** Its session was ended for another, and no model has answered since. */
  renewed: boolean
  wait: { on: WaitsFor; tries: number } | null
  /** So many rounds in a row had no answer of a small program of ours (`Unanswered`). */
  silent: number
  /** When a room was last asked for. */
  askedAt: number
  components: string | null
  wakers: Set<() => void>
  /** Once its room has gone, as the platform says; rejects when that cannot be had. */
  gone: Promise<void>
  /** Once all of it is over. Never rejects. */
  over: Promise<void>
}

/** So many words of one design are kept: a few come with each asking, and a design has some dozen askings at most. */
const MOST_SIGNS = 200
/** These have counted, and count no second time. The oldest go first. */
export function remember({ signs }: Pick<Live, 'signs'>, id: string, words: string[]) {
  const seen = signs.get(id) ?? new Set()
  signs.set(id, seen)
  for (const word of words) seen.add(word)
  for (const word of [...seen].slice(0, -MOST_SIGNS)) seen.delete(word)
}

export const wake = (live: Live) => {
  for (const one of [...live.wakers]) one()
}

/** What it is at now is for nothing. */
const isHalted = (live: Live) => live.stopped || live.closing || live.isAnew

/** So long, or until `cut` holds: that is looked at now, and each time that somebody wakes it. */
export function pause(
  live: Live,
  ms: number,
  cut: (live: Live) => boolean = isHalted,
): Promise<void> {
  return new Promise((done) => {
    if (cut(live)) return done()
    const over = () => {
      clearTimeout(timer)
      live.wakers.delete(look)
      done()
    }
    const look = () => {
      if (cut(live)) over()
    }
    const timer = setTimeout(over, ms)
    timer.unref()
    live.wakers.add(look)
  })
}
