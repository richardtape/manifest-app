import type { Story } from '../agents/stories.js'
import type { Asked } from '../agents/understanding.js'
import type { Changed, Fix } from '../build/round/piece.js'
import type { Guided } from '../platform/optional.js'

/** What is to be made, read once a leg. Nothing in it is a credential. */
export interface Job {
  kind: 'first' | 'change' | 'fix'
  /**
   * Theirs, in order: what this conversation began with; then, for a change, what they asked since.
   * For a fix, the one line is ours, and names it: see `fix`.
   */
  words: string[]
  /**
   * What we asked before the work, and what they said. `answer` null: left to us. `usual`: our
   * guess, or '' where none was kept.
   */
  answers: Asked[]
  /** What they agreed the app does, a line each. Empty for an app from before there was a list. */
  list: Story[]
  /**
   * For a first build: their own words on how it looks, which decide over our taste. Null when they gave none, and for
   * everybody we do not ask (`Intake.asksLooks`).
   */
  looks: string | null
  /** docs/plan.md, as the app holds it. */
  plan: string
  /** docs/stories.md, the same; null for an app that has none. */
  stories: string | null
  /** For a change: what was asked, and what it altered. */
  change: Changed | null
  /** For a fix: what went wrong. */
  fix: Fix | null
  /** `slug` is manifest.yaml's `name`. Neither ever changes. */
  app: { name: string; slug: string }
  /**
   * The blueprint's guide, and the guide of each piece an app may have. `withGuides`
   * (platform/optional.ts) keeps the pieces this app has.
   */
  guides: { pack: string; pieces: Guided[] }
}
