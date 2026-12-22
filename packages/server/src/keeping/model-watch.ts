import type { OnModel } from '../model/client.js'
import type { Store } from '../store/db.js'
import type { ModelOutage } from '../store/model-outage.js'
import { trySending, type Mailer } from './mail.js'
import { mailWords } from './words.js'

/**
 * TELL SOMEBODY WHO CAN FIX IT (the slower model, Task 4). Every call our server makes of a model is
 * heard here, by its gateway's headers alone: never guessed from slowness.
 * - **It begins** at the third failure in ten minutes with no usual answer between (the fallback
 *   answered, or nobody did), and **ends** at the first usual answer after: each one line to the
 *   operator's output.
 * - **The Manifest team is emailed** when it begins, and once each 24 hours while calls still fall
 *   back; kept in the store, so a restart sends no other. No address, no email: the lines stay.
 * - **Never while nobody answers**: the approved email says a smaller model does, and from when. Other
 *   words for that are Rich's to give.
 * - **A model is its own**: an app on the on-campus model by choice is answered by the one it asked
 *   for, which says nothing of whether the usual one is back.
 */
const BEGINS_AT = 3
const WITHIN_MS = 10 * 60_000
const AGAIN_MS = 24 * 60 * 60_000

export interface ModelWatch {
  /** The model asked for, and whether the fallback answered; null: nobody. Never throws into the call. */
  heard: OnModel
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
  /** Each model's failures since its last usual answer, before there are enough to say so. */
  const recent = new Map<string, { at: number; smaller: boolean }[]>()

  /** The outage this email is about, if it is still the one under way and what it says still holds. */
  const still = (outage: ModelOutage) => {
    const current = store.modelOutage()
    return current?.since === outage.since && current.smallerSince === outage.smallerSince
      ? current
      : undefined
  }

  async function send(address: string, outage: ModelOutage, smallerSince: string) {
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
          text: mailWords.smallerModel.body(smallerSince),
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
    if (to === undefined || outage.smallerSince === null) return
    const at = now().getTime()
    if (outage.emailedAt !== null && at - Date.parse(outage.emailedAt) < AGAIN_MS) return
    const claimed = { ...outage, emailedAt: new Date(at).toISOString(), sending: true }
    store.keepModelOutage(claimed)
    void send(to, claimed, outage.smallerSince)
  }

  function hear(asked: string, fallback: boolean | null) {
    const outage = store.modelOutage()
    if (fallback === false) {
      recent.delete(asked)
      if (outage?.model !== asked) return
      store.endModelOutage()
      write(`${asked} answers again: it had not since ${outage.since}.`)
      return
    }
    const at = now().getTime()
    if (outage !== undefined) {
      if (fallback === true) {
        const smallerSince = outage.smallerSince ?? new Date(at).toISOString()
        return email({ ...outage, smallerSince })
      }
      // Nobody answers now. An email still on its way would no longer be true: the next fallback's is.
      if (outage.smallerSince !== null)
        store.keepModelOutage({
          ...outage,
          smallerSince: null,
          ...(outage.sending ? { sending: false, emailedAt: null } : {}),
        })
      return
    }
    const failures = [
      ...(recent.get(asked) ?? []),
      { at, smaller: fallback === true },
    ].filter((one) => at - one.at <= WITHIN_MS)
    recent.set(asked, failures)
    if (failures.length < BEGINS_AT) return
    /** The first of the latest run the smaller one answered, if the last was. */
    const run = failures.slice(failures.findLastIndex((one) => !one.smaller) + 1)
    recent.delete(asked)
    const begun: ModelOutage = {
      model: asked,
      since: new Date(failures[0]!.at).toISOString(),
      smallerSince: run[0] === undefined ? null : new Date(run[0].at).toISOString(),
      emailedAt: null,
      sending: false,
    }
    store.keepModelOutage(begun)
    write(
      begun.smallerSince === null
        ? `${asked} is not answering since ${begun.since}, and nothing answers for it: people's work waits, and tries again by itself. The platform's make doctor says why. The Manifest team is not emailed about this.`
        : `${asked} is not answering since ${begun.since}: the smaller model answers for it. The platform's make doctor says why.`,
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
      if (outage?.sending === true && outage.smallerSince !== null && to !== undefined)
        void send(to, outage, outage.smallerSince)
    },
  }
}
