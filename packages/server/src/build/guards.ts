import type { Change } from '../platform/source.js'
import { filesRefused, nameRefused } from './checks/files.js'
import { staffRefused } from './checks/staff.js'
import { questionRefused, wordsRefused } from './checks/words.js'

/**
 * F4 Decision 9: a file already in the app is written or deleted only when the lead knows it as
 * it is now (read at the current tree, written this round, or the specialist's proposal for it
 * committed as proposed). The lead writes whole files: one it never saw would be its guess.
 */
export function unread(
  changes: Change[],
  tree: { paths: readonly string[] },
  known: (change: Change) => boolean,
): string | null {
  const unread = changes.find(
    (change) => tree.paths.includes(change.path) && !known(change),
  )
  return unread === undefined
    ? null
    : `${unread.path} is already in the app, and you have not read it as it is now: read it first, then write it whole on what is there`
}

/**
 * THE LEAD'S GUARDS (F3 Task 6; Review Focus 1), OpenAI's tool input guardrails: a reason to
 * send a move back, or null. Each runs before any request, and its reason is what the lead is
 * told. A reason never repeats a secret it found.
 */
export const guards = () => ({
  commit: filesRefused,
  name: nameRefused,
  words: wordsRefused,
  question: questionRefused,
  staff: staffRefused,
  unread,
})
