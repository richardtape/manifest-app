/**
 * Two people's changes, held until both have one and then let go together: what makes a race
 * of two who each work at their own pace. It decides by itself whether there was one: a check
 * on a race that was not run is `unclear`.
 *
 * NOT SEEN, and so never a race: a change made by a GET, or by a message on a socket.
 */

/**
 * How long one side waits for the other. All the steps of a calibration's booking app together
 * took about 90 s, and the other has one to do: met only when they are stuck. One who is done
 * is not waited for at all.
 */
export const WAIT_MS = 90_000
/**
 * Two that left within this left together: measured, they leave 4 ms apart at most. More would
 * be longer than many an app leaves its slot open, and prove nothing.
 */
const NEAR_MS = 20

export interface Change {
  method: string
  url: string
  body: string | null
}
/**
 * Waits until the change may go. What it answers is told when it has left, in ms on one clock
 * for both. `gone`: the page gave it up.
 */
export type Hold = (change: Change, gone: AbortSignal) => Promise<(at: number) => void>

/** How a race went: `said` in words, for the check that comes next. */
export interface Raced {
  ran: boolean
  said: string
  /** For each pair let go together, how far apart they left. */
  apartMs: number[]
}

/** An address's path, whatever ids stand in it. */
export const blanked = (path: string) => path.replace(/\/(?=[^/]*\d)[\w-]+/g, '/*')

const pathOf = ({ url }: Change) => URL.parse(url)?.pathname ?? url
const nameOf = (change: Change) => `${change.method} ${pathOf(change)}`
/** The same step of the app, whoever takes it. */
const kindOf = (change: Change) => `${change.method} ${blanked(pathOf(change))}`
/** The very same request: a browser marks a form's parts anew each time. */
const wholeOf = ({ method, url, body }: Change) =>
  `${method} ${url} ${(body ?? '').replace(/WebKitFormBoundary\w+/g, '')}`

type Side = 0 | 1
interface Held {
  change: Change
  go(left: (at: number) => void): void
}
interface Pair {
  changes: [Change, Change]
  left: [number | null, number | null]
}

export class Together {
  #names: readonly [string, string]
  #waiting: [Held[], Held[]] = [[], []]
  #done = [false, false]
  #pairs: Pair[] = []
  #alone: { side: Side; change: Change }[] = []

  constructor(names: readonly [string, string]) {
    this.#names = names
  }

  hold(side: Side): Hold {
    return (change, gone) =>
      new Promise((resolve) => {
        const mine = this.#waiting[side]
        const leave = () => {
          const at = mine.indexOf(held)
          if (at >= 0) mine.splice(at, 1)
          return at >= 0
        }
        const giveUp = () => {
          if (leave()) held.go(() => undefined)
        }
        const timer = setTimeout(() => this.#release(side, held), WAIT_MS)
        const held: Held = {
          change,
          go(left) {
            clearTimeout(timer)
            gone.removeEventListener('abort', giveUp)
            resolve(left)
          },
        }
        gone.addEventListener('abort', giveUp)
        mine.push(held)
        this.#next()
      })
  }

  /** This side will send nothing more. */
  done(side: Side): void {
    this.#done[side] = true
    this.#next()
  }

  /** Nothing is held from now on. */
  over(): void {
    this.done(0)
    this.done(1)
  }

  outcome(): Raced {
    const same = this.#pairs.filter(({ changes: [a, b] }) => kindOf(a) === kindOf(b))
    const apart = same.map(({ left: [a, b] }) =>
      a === null || b === null ? null : Math.round(Math.abs(a - b) * 10) / 10,
    )
    const apartMs = apart.filter((one) => one !== null)
    const not = (said: string): Raced => ({ ran: false, said, apartMs })

    // One who was too late may try the very same again. Any other change made alone may be the
    // one that decides, and it was no race.
    const raced = ([0, 1] as const).map(
      (side) => new Set(same.map(({ changes }) => wholeOf(changes[side]))),
    )
    const alone = this.#alone.find(
      ({ side, change }) => !raced[side]!.has(wholeOf(change)),
    )
    if (alone) return not(`${this.#names[alone.side]} sent ${nameOf(alone.change)} alone`)
    const mixed = this.#pairs.find((pair) => !same.includes(pair))
    if (mixed)
      return not(
        `${this.#names[0]} sent ${nameOf(mixed.changes[0])} while ${this.#names[1]} sent ${nameOf(mixed.changes[1])}`,
      )
    if (!same.length) return not('neither sent a change that we saw')
    const said = same
      .map(({ changes }, at) => `${nameOf(changes[0])}, ${apart[at]} ms apart`)
      .join('; ')
    if (apart.includes(null)) return not('a change that was let go never left')
    return apartMs.some((ms) => ms > NEAR_MS)
      ? not(`the two left too far apart: ${said}`)
      : { ran: true, said: `both sent ${said}`, apartMs }
  }

  #release(side: Side, held: Held): void {
    const mine = this.#waiting[side]
    const at = mine.indexOf(held)
    if (at < 0) return
    mine.splice(at, 1)
    this.#alone.push({ side, change: held.change })
    held.go(() => undefined)
  }

  #next(): void {
    const [a, b] = this.#waiting
    while (a.length && b.length) {
      const both = [a.shift()!, b.shift()!] as const
      const pair: Pair = { changes: [both[0].change, both[1].change], left: [null, null] }
      this.#pairs.push(pair)
      for (const side of [0, 1] as const)
        both[side].go((at) => void (pair.left[side] = at))
    }
    for (const side of [0, 1] as const)
      if (this.#done[1 - side])
        for (const held of [...this.#waiting[side]]) this.#release(side, held)
  }
}
