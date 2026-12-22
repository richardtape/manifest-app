/**
 * What a verdict's evidence quotes, and whether it was shown. A model has said a page showed
 * words it never did. Each quotation is looked for in every page read and answer given, as
 * whole words, with case, spacing and quote style folded, and the numbers and joining marks
 * of our own telling left out. What the model typed itself proves nothing where it stands in
 * the field it was typed into.
 */
const MARKS = '"\'“”‘’«»`'
/** The marks that open a quotation even when nothing closes it: no apostrophe is one. */
const OPENS = '"“«`'

/** What stands between quotation marks. A quotation inside another is part of it. */
export function quotations(said: string): string[] {
  // Its quote marks are often escaped a second time: `\\"Book\\"`.
  const evidence = said.replace(/\\+(?=["'])/g, '')
  const open: number[] = []
  const pairs: [number, number][] = []
  const opening = new Set<number>()
  const letter = (one = '') => /[\p{L}\p{N}]/u.test(one)
  for (let at = 0; at < evidence.length; at++) {
    const mark = evidence[at]!
    if (!MARKS.includes(mark)) continue
    const before = evidence[at - 1] ?? ' '
    const after = evidence[at + 1] ?? ' '
    if ("'’".includes(mark) && letter(before) && letter(after)) continue
    // Not before a stop: the second mark of `"/",` closes.
    if (
      (/[\s([{—–\-/:,=>]/.test(before) || opening.has(at - 1)) &&
      !/[\s,.;:!?)\]]/.test(after)
    ) {
      open.push(at)
      opening.add(at)
    } else if (open.length) pairs.push([open.pop()!, at])
  }
  const unclosed = open.find((at) => OPENS.includes(evidence[at]!))
  if (unclosed !== undefined) pairs.push([unclosed, evidence.length])
  // The outermost, so that one stray mark hides nothing.
  return pairs
    .filter(([from, to]) => !pairs.some(([f, t]) => f < from && t > to))
    .map(([from, to]) => evidence.slice(from + 1, to))
    .filter(proves)
}

/** One letter, or none and no figure, proves nothing. */
function proves(quoted: string): boolean {
  const core = quoted.replace(/[^\p{L}\p{N}]/gu, '')
  return core.length > 1 || /\p{N}/u.test(core)
}

/** Folded, with a new line wherever two lines, cells or joined lines meet. */
function fold(words: string): string {
  return words
    .toLowerCase()
    .replace(/\[\d+\] /g, '')
    .replace(new RegExp(`[${MARKS}]`, 'g'), '')
    .replace(/#+ /g, ' ')
    .replace(/^- /gm, '')
    .replace(/\||[ \t]\/(?=\s)/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim()
}

const literal = (words: string) => words.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/** A piece of a quotation as what to look for; null when there is nothing in it. */
function sought(piece: string): RegExp | null {
  const words = fold(piece)
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:!?—–\-/|]+|[\s.,;:!?—–\-/|]+$/g, '')
  if (!words) return null
  let pattern = ''
  let gap = ''
  for (const word of words.split(' ')) {
    // A dash written where two lines meet stands for the meeting.
    if (/^[—–-]$/.test(word)) {
      gap = `(?:\\s+${word}\\s+|\\s*\\n\\s*)`
      continue
    }
    const colon = word.length > 1 && word.endsWith(':')
    pattern += `${gap}${literal(colon ? word.slice(0, -1) : word)}`
    gap = colon ? '(?::\\s+|:?\\s*\\n\\s*)' : '\\s+'
  }
  if (words.endsWith(':')) pattern += ':'
  const edge = '[\\p{L}\\p{N}]'
  const start = new RegExp(`^${edge}`, 'u').test(words) ? `(?<!${edge})` : ''
  const end = new RegExp(`${edge}$`, 'u').test(words) ? `(?!${edge})` : ''
  return new RegExp(`${start}${pattern}${end}`, 'gu')
}

/** Whether all of a quotation is on one page; what was left out with "…" may be. */
function on(page: string, pieces: RegExp[]): boolean {
  let from = 0
  return pieces.every((piece) => {
    piece.lastIndex = from
    const found = piece.exec(page)
    if (found) from = piece.lastIndex
    return found !== null
  })
}

/** `entry` without what was typed, where it stands in a field or in the tab's echo of it. */
function unfielded(entry: string, typed: string[]): string {
  return typed.reduce((left, text) => {
    const words = text.split(/\\n|\s+/).filter(Boolean)
    if (!words.length) return left
    const whole = words.map(literal).join('(?:\\s|\\\\n)+')
    const same = (one: string) => one.replace(/\\n|\s+/g, ' ').trim()
    return (
      left
        .replace(new RegExp(`((?:= |holds )")${whole}(?=")`, 'g'), '$1')
        // Cut short, in a long value or in what an action changed.
        .replace(/((?:= |holds )")([^"\n]*?)…/g, (all, marker: string, begun: string) =>
          same(words.join(' ')).startsWith(same(begun)) ? `${marker}…` : all,
        )
    )
  }, entry)
}

/** The quotations that nothing shown holds. */
export function unshown(quoted: string[], shown: string[], typed: string[]): string[] {
  const pages = shown.map((entry) => fold(unfielded(entry, typed)))
  return quoted.filter((one) => {
    const pieces = one
      .split(/…|\.\.\./)
      .map(sought)
      .filter((piece): piece is RegExp => piece !== null)
    return !pages.some((page) => on(page, pieces))
  })
}
