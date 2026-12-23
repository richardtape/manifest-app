import { z } from 'zod/v4'
import { MOST } from '../../../build/checks/words.js'
import type { Change } from '../../../platform/source.js'
import type { Desk } from '../../builder.js'
import type { CwlBrief } from '../cwl.js'

/**
 * THE LEAD'S FIVE MOVES (F3 Decision 2), as runtime tools over the desk and what the lead keeps in
 * mind, which the model never sees. Every write is a commit, dry-run first by the desk's `save`. Each
 * move is guarded before it runs (Task 6), and a refusal the lead can answer is its next reason.
 */
export interface RoundContext {
  desk: Desk
  /** A commit landed: what it wrote is in the lead's view, as it is now. */
  wrote(changes: Change[]): void
  /** The files a read answered, kept for the lead's view, newest first (Decision 3). */
  keep(files: { path: string; content: string }[]): void
  /**
   * `done`'s: `account` is the round's one sentence (Rich), What changed. `cannot`, FE-32: what the
   * plan asked for that needs a piece we cannot install, in the lead's words.
   */
  done(said: { account: string; cannot: string | null }): void
  askCwl(brief: CwlBrief): Promise<{ changes: Change[]; summary: string }>
  /**
   * The specialist's proposal, kept for the lead's view until it is committed (Task 12's walk: a
   * lead that read a file after asking lost the proposal, and asked again, 15 times).
   */
  propose(proposal: { changes: Change[]; summary: string }): void
  /** A commit refused as leaving every file as it was: those files are already as proposed. */
  settle(changes: Change[]): void
  /**
   * F4 Decision 9: whether the lead knows this file as it is now: read at the current tree,
   * written this round, or the specialist's proposal for it, committed exactly as proposed.
   */
  known(change: Change): boolean
}

/** A ceiling that should never bind: strict mode cuts a line at it, mid-word (Task 12's walk). */
export const LINE = z.string().min(1).max(MOST.line)
export const ACCOUNT = z.string().min(1).max(MOST.account)
