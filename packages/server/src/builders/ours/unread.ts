import type { Change } from '../../platform/source.js'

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
