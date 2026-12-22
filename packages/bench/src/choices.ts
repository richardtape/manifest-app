/**
 * What is chosen on a page that shows a choice only by how it draws it: a card, a slot or a
 * star that gains a class, an inline style or an aria state when it is pressed.
 *
 * A mark says that a control has GAINED something since it was first seen in this document.
 * What a page draws from the start (stripes, a primary button) is no choice, and neither is
 * paint, which may be the mouse's. When it cannot be told, nothing is said: no mark is better
 * than a wrong one.
 */

/** One control as the page shows it now. */
export interface Drawn {
  /** Chrome's id of its element. */
  id: number
  tag: string
  /** Its own words, and what an answer calls it. */
  words: string
  said: string
  /** The box and tag it shares with others like it. */
  group: string
  /** Its classes, its inline style and its aria states. */
  marks: string[]
}

interface Known {
  now: Drawn
  /** As it was first seen in this document. */
  first: string[]
  /** What it already had, when first seen, of what a press adds on this page; null: not yet asked. */
  carried: string[] | null
  /** What an answer or a read last said it gained. */
  gained: string[]
  /** The look at the page it was last seen in. */
  seen: number
}

const isStyle = (mark: string) => mark.startsWith('style=')
/** What stays the same when a card's count or time changes. */
const plainWords = (one: Drawn) => `${one.tag}|${one.words.replace(/\d+/g, '')}`

export class Choices {
  #known = new Map<number, Known>()
  /** What a press has been seen to add, or to take away: this is how the page shows a choice. */
  #learned = new Map<string, Set<string>>()
  #looks = 0

  /**
   * Takes in a look at the page. `pressed`: the person has pressed something since they last
   * read the page, `by` being its element. Answers each control's mark, and what changed since
   * the look before, in words.
   */
  see(
    all: Drawn[],
    pressed: boolean,
    by: number,
  ): { marks: Map<number, string[]>; changes: string[] } {
    const before = this.#match(all)
    const groups = new Map<string, Known[]>()
    for (const { id, group } of all)
      groups.set(group, [...(groups.get(group) ?? []), this.#known.get(id) as Known])
    if (pressed) for (const [group, ones] of groups) this.#learn(group, ones, before, by)
    else for (const ones of groups.values()) this.#absorb(ones)

    for (const one of this.#known.values())
      one.carried ??= one.now.marks.filter((mark) => this.#learned.has(mark))

    const marks = new Map<number, string[]>()
    const changes: string[] = []
    for (const [group, ones] of groups)
      for (const one of ones) {
        const { id, said, marks: now } = one.now
        const was = before.get(id)
        const gained = this.#gained(one, group, ones)
        if (gained.length) marks.set(id, gained)
        const fresh = gained.filter((mark) => !was?.marks.includes(mark))
        const lost = (was?.marks ?? []).filter(
          (mark) =>
            !now.includes(mark) &&
            (was?.gained.includes(mark) || this.#learned.get(mark)?.has(group)),
        )
        if (fresh.length)
          changes.push(`${said} now looks different: ${fresh.slice(0, 3).join(' ')}`)
        if (lost.length) changes.push(`${said} no longer: ${lost.slice(0, 3).join(' ')}`)
        one.gained = gained
      }
    return { marks, changes }
  }

  /** Finds each control among those known, by its element, or by its words if it was drawn anew. */
  #match(all: Drawn[]): Map<number, { marks: string[]; gained: string[] }> {
    const look = ++this.#looks
    const before = new Map<number, { marks: string[]; gained: string[] }>()
    const keep = (known: Known, now: Drawn) => {
      before.set(now.id, { marks: known.now.marks, gained: known.gained })
      this.#known.delete(known.now.id)
      this.#known.set(now.id, { ...known, now, seen: look })
    }
    const anew: Drawn[] = []
    for (const now of all) {
      const known = this.#known.get(now.id)
      if (known) keep(known, now)
      else anew.push(now)
    }
    if (anew.length === 0) return before

    const left = [...this.#known.values()].filter((one) => one.seen !== look)
    for (const key of new Set(anew.map(plainWords))) {
      let news = anew.filter((one) => plainWords(one) === key)
      const alike = left.filter((one) => plainWords(one.now) === key)
      const recent = alike.filter((one) => one.seen === look - 1)
      let olds = recent.length ? recent : alike
      // Its very words, when only one has them.
      for (const now of [...news]) {
        const same = olds.filter((one) => one.now.words === now.words)
        if (
          same.length !== 1 ||
          news.filter((one) => one.words === now.words).length !== 1
        )
          continue
        keep(same[0] as Known, now)
        olds = olds.filter((one) => one !== same[0])
        news = news.filter((one) => one !== now)
      }
      // Then its place, when none came or went.
      const placed = olds.length === news.length
      const firsts = new Set(olds.map((one) => JSON.stringify([...one.first].sort())))
      news.forEach((now, at) => {
        if (placed) return keep(olds[at] as Known, now)
        // Which it was cannot be told; if all were drawn alike at first, it need not be.
        const first = firsts.size === 1 ? (olds[0] as Known).first : now.marks
        this.#known.set(now.id, { now, first, carried: null, gained: [], seen: look })
      })
    }
    return before
  }

  /** What a press did to a group: by what it added, or if nothing was, by what it took away. */
  #learn(
    group: string,
    ones: Known[],
    before: Map<number, { marks: string[] }>,
    by: number,
  ): void {
    const plain = this.#plain(ones)
    const added = (one: Known) => {
      const was = before.get(one.now.id)?.marks
      if (!was) return []
      return one.now.marks.filter(
        (mark) => !was.includes(mark) && !one.first.includes(mark) && !plain(mark, one),
      )
    }
    const itself = ones.find((one) => one.now.id === by)
    // What the pressed one gained is the choice; the others may have gained the plain look.
    let learned = itself ? added(itself) : []
    if (learned.length === 0) learned = ones.flatMap(added)
    if (learned.length === 0 && itself)
      learned = ones.flatMap((one) =>
        (before.get(one.now.id)?.marks ?? []).filter(
          (mark) => !one.now.marks.includes(mark) && !plain(mark, one),
        ),
      )
    for (const mark of learned)
      if (!isStyle(mark))
        this.#learned.set(mark, (this.#learned.get(mark) ?? new Set()).add(group))
  }

  /** With no press, what a whole group gained is the page's doing (a fade-in). */
  #absorb(ones: Known[]): void {
    for (const mark of ones[0]?.now.marks ?? [])
      if (
        !this.#learned.has(mark) &&
        ones.every((one) => one.now.marks.includes(mark) && !one.gained.includes(mark))
      )
        for (const one of ones)
          if (!one.first.includes(mark)) one.first = [...one.first, mark]
  }

  #gained(one: Known, group: string, ones: Known[]): string[] {
    const plain = this.#plain(ones)
    const here = (mark: string) => this.#learned.get(mark)?.has(group) ?? false
    const learnedHere = [...this.#learned.values()].some((groups) => groups.has(group))
    return one.now.marks.filter((mark) => {
      if (here(mark) || one.carried?.includes(mark)) return true
      if (one.first.includes(mark) || plain(mark, one)) return false
      // Where we know how a choice is shown, another class is not one.
      return isStyle(mark) || !learnedHere
    })
  }

  /** What most of the others had from the start is the plain look, which one may come back to. */
  #plain(ones: Known[]): (mark: string, one: Known) => boolean {
    return (mark, one) =>
      ones.length > 2 &&
      ones.filter((other) => other !== one && other.first.includes(mark)).length >
        (ones.length - 1) / 2
  }
}
