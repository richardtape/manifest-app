/**
 * WHAT WE AGREED, A PART AT A TIME. A plan has no working limit (Rich, 2026-12-22), and a smaller
 * model's view has no room for a long one: it is shown the first part of docs/plan.md and of
 * docs/stories.md, and reads the rest by its part (`docs/plan.md:2`).
 */
/** Characters: two parts fit the agreement's room in the smaller view, and one more beside the files. */
export const PART = 4_000

/** `text` in parts of at most PART characters, cut after a line, else a word: joined, they are `text`. */
export function partsOf(text: string): string[] {
  const parts: string[] = []
  for (let rest = text; rest !== '';) {
    const head = rest.slice(0, PART)
    const at =
      rest.length <= PART
        ? rest.length
        : head.lastIndexOf('\n') + 1 || head.lastIndexOf(' ') + 1 || PART
    parts.push(rest.slice(0, at))
    rest = rest.slice(at)
  }
  return parts
}

const NAMED = /^(docs\/(?:plan|stories)\.md):(\d+)$/

/** A path that names a part, or null: only the two files we agree with the person have any. */
export function partAsked(path: string): { path: string; part: number } | null {
  const found = NAMED.exec(path)
  return found === null ? null : { path: found[1]!, part: Number(found[2]) }
}
