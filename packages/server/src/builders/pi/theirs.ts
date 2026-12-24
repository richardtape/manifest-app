import type { Desk } from '../builder.js'
import { hashOfWords, type Remembering } from './where.js'
import { isSet, theyWrote, together } from './telling.js'

/**
 * WHAT THE INSTRUCTOR SAYS TO pi, AND pi TO THEM, through the desk. `Kept.heard` counts from the first, so it stands
 * at the first of their messages that pi has not had, though it may have had a later one.
 */
export function betweenThem(desk: Desk, where: Remembering) {
  const given = new Set<number>()
  const heard = () => {
    let count = desk.kept().heard
    while (given.has(count)) count += 1
    return count
  }
  /** The messages pi has not had, by their place. */
  const waiting = () => {
    const from = desk.kept().heard
    return desk
      .messages()
      .map((_, n) => n)
      .filter((n) => n >= from && !given.has(n))
  }

  const answeredTo = (name: string) => {
    const its = where.is.secrets.find((one) => one.name === name)
    return desk.asked().findLast(({ ask }) => hashOfWords(ask) === its?.ask)
  }
  /** The secrets that are set, which pi does not know. */
  const nowSet = () =>
    where.is.secrets
      .filter(({ name, told }) => !told && answeredTo(name)?.wentWith != null)
      .map(({ name }) => name)

  /**
   * One message, as pi is told it. That a secret was given comes as a message too, which holds the question:
   * pi is told of that by the secret's name alone, so null.
   */
  function wordsAt(n: number): string | null {
    const text = desk.messages()[n]!.text
    const ofASecret = where.is.secrets.some(({ name }) => {
      const ask = answeredTo(name)?.ask
      return (
        ask !== undefined &&
        text.startsWith(`They gave the value we asked for ("${ask}")`)
      )
    })
    return ofASecret ? null : text
  }

  return {
    heard,
    waiting,
    nowSet,
    /** pi has these. `heard` is kept at once: a restart would give them again. */
    gave(places: number[]) {
      for (const n of places) given.add(n)
      const now = heard()
      if (now !== desk.kept().heard) desk.keep({ ...desk.kept(), heard: now })
    },
    toldOf(names: string[]) {
      if (names.length === 0) return
      where.set({
        secrets: where.is.secrets.map((one) =>
          names.includes(one.name) ? { ...one, told: true } : one,
        ),
      })
    },
    /** These messages and secrets, as one text for pi; null when there is nothing to say. */
    said(places: number[], names: string[]): string | null {
      const words = places.flatMap((n) => wordsAt(n) ?? [])
      const parts = [
        ...(words.length === 0 ? [] : [theyWrote(words)]),
        ...names.map(isSet),
      ]
      return parts.length === 0 ? null : together(parts)
    },

    /** pi's line for the person. */
    say(line: string): string | null {
      const why = desk.say(line)
      if (why === null && !desk.stopped()) where.set({ line })
      return why
    },
    /** pi's question. One asked before is not asked again: it has its answer, or is still waited for. */
    ask(
      question: string,
      fallback: string | null,
      secret: string | null,
    ): ReturnType<Desk['ask']> {
      const before =
        (secret === null ? undefined : answeredTo(secret)) ??
        desk.asked().findLast(({ ask }) => ask === question)
      if (before !== undefined) {
        if (before.wentWith === null) return 'wait'
        if (secret === null) return { goOnWith: before.wentWith }
        this.toldOf([secret])
        return { goOnWith: `${secret} is set where the app reads it` }
      }
      const answer = desk.ask(question, fallback, secret)
      if (answer === 'wait' && secret !== null)
        where.set({
          secrets: [
            ...where.is.secrets.filter(({ name }) => name !== secret),
            { name: secret, ask: hashOfWords(question), told: false },
          ],
        })
      return answer
    },
  }
}
export type Between = ReturnType<typeof betweenThem>
