import { partAsked } from '../../agents/parts.js'
import { PLAN_FILE } from '../../platform/authoring.js'
import type { Change } from '../../platform/source.js'
import type { Unfinished } from './loop.js'

/** What the lead has in mind, from one leg to the next (`Desk.memory`): what its view shows. */
export interface Memory {
  /** The files it last read or wrote, as they are now, newest first. */
  files: { path: string; content: string }[]
  /**
   * F4 Decision 9: the paths the lead knows as they are now: read at the current tree, or written
   * this round. Someone else's commit (the tree moved under us) forgets them all.
   */
  known: Set<string>
  /** The sign-in specialist's proposal, until each of its paths is committed (the lead's view). */
  proposal: { changes: Change[]; summary: string } | null
  /** Every path of the specialist's last proposal is committed, or was already so. */
  settled: boolean
  /** The move it was at as the platform went away, and how many of their words it had been shown for it. */
  unfinished: Unfinished & { shown: number }
}

export const nothingYet = (): Memory => ({
  files: [],
  known: new Set(),
  proposal: null,
  settled: false,
  unfinished: { move: null, shown: 0 },
})

/** The files a read answered, kept for the lead's view, newest first (Decision 3). */
export function keepFiles(memory: Memory, files: Memory['files']) {
  const paths = new Set(files.map((file) => file.path))
  memory.files = [...files, ...memory.files.filter((file) => !paths.has(file.path))]
  for (const path of paths) memory.known.add(path)
}

export function isKnown(memory: Memory, change: Change): boolean {
  if (memory.known.has(change.path)) return true
  // The specialist read the file for its proposal: committed exactly as proposed, it is known.
  return (memory.proposal?.changes ?? []).some(
    (proposed) =>
      proposed.path === change.path &&
      proposed.op === change.op &&
      (proposed.op === 'delete' ||
        (change.op === 'write' && proposed.content === change.content)),
  )
}

/** The proposal's paths a commit wrote, or found already so, leave it; none left is settled. */
export function settle(memory: Memory, changes: Change[]) {
  if (memory.proposal === null) return
  const done = new Set(changes.map((change) => change.path))
  const left = memory.proposal.changes.filter((change) => !done.has(change.path))
  memory.proposal = left.length === 0 ? null : { ...memory.proposal, changes: left }
  if (memory.proposal === null) memory.settled = true
}

export function wroteFiles(memory: Memory, changes: Change[]) {
  settle(memory, changes)
  const paths = new Set(changes.map((change) => change.path))
  // W8: what it wrote stays in its view, as it is now, newest first: dropped, the lead read
  // it again to see it, and with no memory of the commit made it again (office-hour-slots).
  const written = changes.flatMap((change) =>
    change.op === 'write' ? [{ path: change.path, content: change.content }] : [],
  )
  memory.files = [...written, ...memory.files.filter((file) => !paths.has(file.path))]
  for (const path of paths) memory.known.add(path)
}

/** The plan is not as the lead read it: neither it, nor a part of it. */
export function forgetPlan(memory: Memory) {
  memory.known.delete(PLAN_FILE)
  // W8 (the review's Minor 2): nor shown as it was.
  memory.files = memory.files.filter(
    (file) => (partAsked(file.path)?.path ?? file.path) !== PLAN_FILE,
  )
}

/** The app is not as the lead read it. What the specialist proposed still is what it proposed. */
export function forgetFiles(memory: Memory) {
  memory.known.clear()
  memory.files = []
  memory.unfinished.move = null
}
