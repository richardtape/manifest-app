/**
 * What a verdict's evidence quotes, and whether it was shown. A model has said a page showed
 * words it never did. Each quotation is looked for in every page read and answer given, as
 * whole words, with case, spacing and quote style folded, and the numbers and joining marks
 * of our own telling left out. What the model typed itself proves nothing where it stands in
 * the field it was typed into.
 */
/** A quotation is closed by a mark of the kind that opened it. */
const KINDS = ['"“”', "'‘’", '«»', '`']
/** The kinds that open a quotation even when nothing closes it: no apostrophe is one. */
const OPENS = ['"“”', '«»', '`']

interface Mark {
  at: number
  kind: string
  /** It may open a quotation: there is room before it and words after. */
  opens: boolean
}

/** The quote marks of `evidence` that are not apostrophes inside a word. */
function marksOf(evidence: string): Mark[] {
  const marks: Mark[] = []
  const letter = (one = '') => /[\p{L}\p{N}]/u.test(one)
  const opening = new Set<number>()
  for (let at = 0; at < evidence.length; at++) {
    const mark = evidence[at]!
    const kind = KINDS.find((one) => one.includes(mark))
    if (!kind) continue
    const before = evidence[at - 1] ?? ' '
    const after = evidence[at + 1] ?? ' '
    if ("'’".includes(mark) && letter(before) && letter(after)) continue
    // Not before a stop: the second mark of `"/",` closes.
    const opens =
      (/[\s([{—–\-/:,=>]/.test(before) || opening.has(at - 1)) &&
      !/[\s,.;:!?)\]]/.test(after)
    if (opens) opening.add(at)
    marks.push({ at, kind, opens })
  }
  return marks
}

/**
 * The apostrophe of `students'` and the inch of `6"` stand before a space, as a closing mark
 * does: they are part of the words when a mark of their kind closes further on, with none
 * opening in between.
 */
function partOfWords(evidence: string, marks: Mark[], index: number): boolean {
  const { at, kind } = marks[index]!
  const before = evidence[at - 1] ?? ''
  const worded = kind === KINDS[1] ? /s/i : kind === KINDS[0] ? /\p{N}/u : null
  if (!worded?.test(before) || !/^ \p{Ll}/u.test(evidence.slice(at + 1))) return false
  const next = marks.slice(index + 1).find((one) => one.kind === kind)
  return next !== undefined && !next.opens
}

/** What stands between quotation marks. A quotation inside another is part of it. */
export function quotations(said: string): string[] {
  // Its quote marks are often escaped a second time: `\\"Book\\"`.
  const evidence = said.replace(/\\+(?=["'])/g, '')
  const marks = marksOf(evidence)
  const open: Mark[] = []
  const pairs: [number, number][] = []
  for (const [index, mark] of marks.entries()) {
    if (mark.opens) open.push(mark)
    else {
      const from = open.findLastIndex((one) => one.kind === mark.kind)
      if (from < 0 || partOfWords(evidence, marks, index)) continue
      pairs.push([open[from]!.at, mark.at])
      // What was opened inside it and never closed was part of its words.
      open.length = from
    }
  }
  const unclosed = open.find((one) => OPENS.includes(one.kind))
  if (unclosed) pairs.push([unclosed.at, evidence.length])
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
  return (
    words
      .toLowerCase()
      .replace(/\[\d+\] /g, '')
      .replace(/’/g, "'")
      // Every mark but an apostrophe inside a word: `can't` is not `can`.
      .replace(/(?<![\p{L}\p{N}])'|'(?![\p{L}\p{N}])|["“”‘«»`]/gu, '')
      .replace(/#+ /g, ' ')
      .replace(/^- /gm, '')
      .replace(/\||[ \t]\/(?=\s)/g, '\n')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ ?\n\s*/g, '\n')
      .trim()
  )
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
  // Whole words and whole numbers. `10:00am` holds "10:00" and `Priya's` holds "Priya";
  // `42` and `4,200` do not hold "4", nor `can't` "can".
  const start = /^\p{L}/u.test(words)
    ? "(?<![\\p{L}\\p{N}]|\\p{L}')"
    : /^\p{N}/u.test(words)
      ? '(?<!\\p{N}|\\p{N}[.,])'
      : ''
  const end = /\p{L}$/u.test(words)
    ? "(?![\\p{L}\\p{N}]|'(?!s(?!\\p{L}))\\p{L})"
    : /\p{N}$/u.test(words)
      ? '(?![.,]?\\p{N})'
      : ''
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
export function unfielded(entry: string, typed: string[]): string {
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
export function unshown(quoted: string[], shown: string[]): string[] {
  const pages = shown.map(fold)
  return quoted.filter((one) => {
    const pieces = one
      .split(/…|\.\.\./)
      .map(sought)
      .filter((piece): piece is RegExp => piece !== null)
    return !pages.some((page) => on(page, pieces))
  })
}
