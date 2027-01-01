import type { Allowance } from './progress.js'

/**
 * THE MOCK-UPS, AS THE PAGE IS TOLD OF THEM, in every state frame (`progress.ts`). Their pages are not in it: each is asked
 * for by itself (`GET …/mockups/:design/:page/:size`). Nor is anything of how they are made, or of what was lost and why.
 */
export interface MockupsView {
  /** `DrawStatus` (store/drawings.ts). */
  status:
    | 'waiting-for-plan'
    | 'drawing'
    | 'line'
    | 'away'
    | 'interrupted'
    | 'done'
    | 'failed'
    | 'stopped'
  /** The pages of the three, the same in each; empty until they are thought of. */
  pages: MockupPage[]
  /** Those that are ready: the three in their order, then the redraws. */
  designs: MockupView[]
  /** How many there will be: those that are ready, and those to come. One that will not come is not among them. */
  expected: number
  /** The ids of those to come, in order: `one`, `two`, `three`, `redraw-1`. */
  coming: string[]
  /**
   * Of those to come, how many pages are written, and in a redraw how many are another than they were. One that nobody has
   * looked at yet is not here. They go up, and may go down: a page may be taken out.
   */
  drawing: { id: string; ready: number; of: number }[]
  redrawsLeft: number
  /** The one that they chose, once the plan is agreed with it: then it is the only one there is. */
  chosen: string | null
  /**
   * What they last asked to change, and from which one. `cannot`: what in it no app of ours can do, each as it ends a
   * sentence of ours; empty until it is sorted. `done` null: we are at it, or it failed and their words are still to be sent
   * again. `did`: something came of it. `noneLeft`: it wanted another drawing, and there is none to be had.
   */
  change: {
    from: string
    words: string
    cannot: string[]
    done: { did: boolean; noneLeft: boolean } | null
  } | null
  /**
   * A redraw that came to nothing, and what they had asked of it; null once they have asked for anything since. Of several
   * it is the last, with the words of them all, in order.
   */
  undrawn: { id: string; from: string; words: string } | null
  /**
   * The plan was corrected from here, so that they have not read it on its own page: what it asks that they have not
   * answered. Null while it is the one they said yes to.
   */
  corrected: { asks: { id: string; ask: string }[] } | null
  /** The one that we would pick, while it is ready or to come. `why` is a sentence to them. */
  pick: { id: string; why: string } | null
  /**
   * For `failed`: the reference they may quote; and of a spent month, whose allowance it is and when it comes back.
   * `isFinal`: to try again would come to the same, so nobody is asked to.
   */
  failure: { reference: string; allowance: Allowance | null; isFinal?: true } | null
}

export interface MockupPage {
  key: string
  title: string
  /** As it stands in *"Is everything here that … need to see and do?"* */
  who: string
}

export interface MockupView {
  id: string
  name: string
  say: string
  /** Its own: a redraw may have others than the three. */
  pages: MockupPage[]
  /** The design it was drawn from, and what they asked to change; null for the three. */
  from: string | null
  words: string | null
  planVersion: number | null
  at: string
  /** Drawn before the plan was last changed. */
  old: boolean
}
