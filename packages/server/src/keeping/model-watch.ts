import type { Store } from '../store/db.js'
import type { ModelOutage } from '../store/model-outage.js'
import { trySending, type Mailer } from './mail.js'
import { mailWords } from './words.js'

/**
 * TELL SOMEBODY WHO CAN FIX IT (the slower model, Task 4). Every call our server makes of a model is
 * heard here, by its gateway's headers alone: never guessed from slowness.
 * - **It begins** at the third fallback in ten minutes with no usual answer between, and **ends** at
 *   the first usual answer after: each one line to the operator's output.
 * - **The Manifest team is emailed** when it begins, and once each 24 hours while calls still fall
 *   back; kept in the store, so a restart sends no other. No address, no email: the lines stay.
 * - **A model is its own**: an app on the on-campus model by choice is answered by the one it asked
 *   for, which says nothing of whether the usual one is back.
 */
const BEGINS_AT = 3
const WITHIN_MS = 10 * 60_000
const AGAIN_MS = 24 * 60 * 60_000

export interface ModelWatch {
  /** The model asked for, and whether the fallback answered. Never throws into the call. */
  heard(asked: string, fallback: boolean): void
  /** At a boot: an email a stop cut short is sent. */
  start(): void
}

export function createModelWatch({
  store,
  mailer,
  to,
  now,
  wait,
  write = (line) => console.warn(line),
}: {
  store: Pick<Store, 'modelOutage' | 'keepModelOutage' | 'endModelOutage'>
  mailer: Mailer
  /** The team's address; undefined: no email. */
  to: string | undefined
  now: () => Date
  wait?: (ms: number) => Promise<void>
  write?: (line: string) => void
}): ModelWatch {
  /** Each model's fallbacks since its last usual answer, before there are enough to say so. */
  const recent = new Map<string, number[]>()

  /** The outage this email is about, if it is still the one under way. */
  const still = (outage: ModelOutage) => {
    const current = store.modelOutage()
    return current?.since === outage.since ? current : undefined
  }

  async function send(address: string, outage: ModelOutage) {
    try {
      const sent = await trySending(
        {
          // Over before it could go: there is nothing left to say.
          send: async (message) =>
            still(outage) === undefined ? undefined : mailer.send(message),
        },
        {
          to: address,
          subject: mailWords.smallerModel.subject,
          text: mailWords.smallerModel.body(outage.since),
        },
        wait,
      )
      const current = still(outage)
      if (current === undefined) return
      store.keepModelOutage({
        ...current,
        sending: false,
        emailedAt: sent.sent ? current.emailedAt : null,
      })
      if (!sent.sent)
        write(
          `The Manifest team could not be emailed about the model in ${sent.tries} tries. We try again at the next fallback.`,
        )
    } catch {
      // The store is closing (a stop, a test's end): what was being sent is a restart's to finish.
    }
  }

  /** Claimed before it is sent, so fifty calls, or a restart, never send two. */
  function email(outage: ModelOutage) {
    if (to === undefined) return
    const at = now().getTime()
    if (outage.emailedAt !== null && at - Date.parse(outage.emailedAt) < AGAIN_MS) return
    const claimed = { ...outage, emailedAt: new Date(at).toISOString(), sending: true }
    store.keepModelOutage(claimed)
    void send(to, claimed)
  }

  function hear(asked: string, fallback: boolean) {
    const outage = store.modelOutage()
    if (!fallback) {
      recent.delete(asked)
      if (outage?.model !== asked) return
      store.endModelOutage()
      write(
        `${asked} answers again: the smaller model had answered for it since ${outage.since}.`,
      )
      return
    }
    if (outage !== undefined) return email(outage)
    const at = now().getTime()
    const times = [...(recent.get(asked) ?? []), at].filter((t) => at - t <= WITHIN_MS)
    recent.set(asked, times)
    if (times.length < BEGINS_AT) return
    recent.delete(asked)
    const begun: ModelOutage = {
      model: asked,
      since: new Date(times[0]!).toISOString(),
      emailedAt: null,
      sending: false,
    }
    store.keepModelOutage(begun)
    write(
      `${asked} is not answering: the smaller model has answered for it since ${begun.since}. The platform's make doctor says why.`,
    )
    email(begun)
  }

  return {
    heard(asked, fallback) {
      try {
        hear(asked, fallback)
      } catch (error) {
        write(`The model watch could not keep what it heard: ${(error as Error).message}`)
      }
    },
    start() {
      const outage = store.modelOutage()
      if (outage?.sending === true && to !== undefined) void send(to, outage)
    },
  }
}
