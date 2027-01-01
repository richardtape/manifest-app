import { LIMITS } from '../api/progress.js'

/** One sign for all that mean the same: a model often copies a text with others than the person typed. */
const SAME: [RegExp, string][] = [
  [/\s+/g, ' '],
  [/[‘’‚‛]/g, "'"],
  [/[“”„‟«»]/g, '"'],
  [/[‐‑‒–—―−]/g, '-'],
  [/…/g, '...'],
]
const characters = new Intl.Segmenter('en', { granularity: 'grapheme' })

/** A text as it is compared, and where in the text itself each sign of that begins and ends. */
function flat(text: string) {
  const begins: number[] = []
  const ends: number[] = []
  let words = ''
  for (const { segment, index } of characters.segment(text)) {
    let sign = segment.normalize('NFC').toLowerCase()
    for (const [typed, same] of SAME) sign = sign.replace(typed, same)
    const end = index + segment.length
    if (sign === ' ' && words.endsWith(' ')) {
      ends[ends.length - 1] = end
      continue
    }
    words += sign
    // For each unit of it, since that is how `indexOf` counts.
    for (let n = 0; n < sign.length; n += 1) {
      begins.push(index)
      ends.push(end)
    }
  }
  return { words, begins, ends }
}

/** A mark is a part of its word too: in Hindi a vowel is one, and may stand at the end of half a word. */
const ENDS_IN_WORD = /[\p{L}\p{N}\p{M}]$/u
const BEGINS_WITH_WORD = /^[\p{L}\p{N}\p{M}]/u
/** Of what a model copied, in characters: the box takes 500, so a longer one is no answer, and looking for it takes time. */
const COPY_MOST = 2000

/**
 * WHAT A MODEL SAYS THEY WROTE, AS THEY WROTE IT; null for anything that is not in their words, so that nothing a model made
 * up is shown as theirs. Capitals, spaces, and the ways to type a quote, a dash, an accent or three stops may differ; but
 * whole words alone, and within one of their texts.
 */
export function theirOwn(said: string | null, theirs: string[]): string | null {
  if (said !== null && said.length > COPY_MOST) return null
  const copied = flat(said ?? '').words.trim()
  const texts = theirs.map((text) => ({ text, ...flat(text) }))
  // As it was copied; else without the quotes that a model puts around it; else without its last stop too.
  for (const words of [
    copied,
    copied.replace(/^(["'])(.*)\1$/, '$2').trim(),
    copied
      .replace(/^["']+/, '')
      .replace(/["'.,;:!?]+$/, '')
      .trim(),
  ]) {
    if (words === '') return null
    for (const { text, words: all, begins, ends } of texts)
      for (let at = all.indexOf(words); at !== -1; at = all.indexOf(words, at + 1)) {
        const to = at + words.length
        // Two units: a letter may be made of both.
        if (ENDS_IN_WORD.test(all.slice(Math.max(0, at - 2), at))) continue
        if (BEGINS_WITH_WORD.test(all.slice(to, to + 2))) continue
        const found = text.slice(begins[at], ends[to - 1])
        // More than the box takes is none: cut, it could say the opposite.
        return found.length > LIMITS.sentence ? null : found
      }
  }
  return null
}
