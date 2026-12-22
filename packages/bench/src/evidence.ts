/**
 * A verdict may quote only what was shown. A model has said a page showed words it never
 * did, so each quotation is looked for in every page read and answer given, with case,
 * spacing and quote style folded, and the numbers and joining marks of our own telling
 * left out.
 */
const MARKS = '"\'“”‘’«»`'

/** What stands between quotation marks. A quotation inside another is part of it. */
export function quotations(said: string): string[] {
  // Its quote marks are often escaped a second time: `\\"Book\\"`.
  const evidence = said.replace(/\\+(?=["'])/g, '')
  const open: number[] = []
  const pairs: [number, number][] = []
  const letter = (one = '') => /[\p{L}\p{N}]/u.test(one)
  for (let at = 0; at < evidence.length; at++) {
    if (!MARKS.includes(evidence[at]!)) continue
    const before = evidence[at - 1] ?? ' '
    const after = evidence[at + 1] ?? ' '
    // An apostrophe.
    if (letter(before) && letter(after)) continue
    // Not before a stop: the second mark of `"/",` closes.
    if (/[\s([{—–\-/:,=>]/.test(before) && !/[\s,.;:!?)\]]/.test(after)) open.push(at)
    else if (open.length) pairs.push([open.pop()!, at])
  }
  // The outermost of those that close, so that one stray mark hides nothing.
  return pairs
    .filter(([from, to]) => !pairs.some(([f, t]) => f < from && t > to))
    .map(([from, to]) => evidence.slice(from + 1, to))
    .filter((one) => fold(one) !== '')
}

function fold(words: string): string {
  return words
    .toLowerCase()
    .replace(/\[\d+\] /g, '')
    .replace(new RegExp(`[${MARKS}]`, 'g'), '')
    .replace(/#+ /g, ' ')
    .replace(/\||\s\/(?=\s)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Whether every quotation is in something shown; what was left out with "…" may be. */
export function wasShown(quoted: string[], shown: string[]): boolean {
  const all = shown.map(fold)
  return quoted
    .flatMap((one) => one.split(/…|\.\.\./))
    .map((one) => fold(one).replace(/^[\s.,;:!?]+|[\s.,;:!?]+$/g, ''))
    .every((one) => all.some((page) => page.includes(one)))
}
