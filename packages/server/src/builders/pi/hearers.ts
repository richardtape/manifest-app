import type { ModelHeard } from '../builder.js'

/** WHO LISTENS TO THE MODEL'S ANSWERS, by run: `Place.heard`, for either place. */
export function hearers() {
  const all = new Map<string, Set<(answer: ModelHeard) => void>>()
  return {
    heard(run: string, on: (answer: ModelHeard) => void): () => void {
      const its = all.get(run) ?? new Set()
      all.set(run, its.add(on))
      return () => {
        its.delete(on)
        if (its.size === 0 && all.get(run) === its) all.delete(run)
      }
    },
    tell(run: string, answer: ModelHeard) {
      for (const on of all.get(run) ?? []) on(answer)
    },
  }
}
