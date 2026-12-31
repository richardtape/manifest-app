import type { Desk, ModelHeard } from '../builder.js'
import { RoomWait } from '../rooms.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { brokeOff, isFailed, refusedBy, stalled } from './heard.js'
import { SESSIONS } from './paths.js'
import type { Place } from './place.js'
import { inPisTerms } from './reports.js'
import { LOST, talk, type Ended, type Pipe } from './rpc.js'
import { GO_ON, HAS_THE_BRIEF, together, UNREAD } from './telling.js'
import type { Between } from './theirs.js'
import type { Remembering } from './where.js'

/** They pressed Stop: thrown from wherever we were, and answered once, at the end of the `go`. */
export const STOPPED = Symbol('they pressed Stop')

/**
 * `lookMs`: between two looks at Stop and at their messages. `quietMs`: how long pi may give no sign. `levelMs` and
 * `levelWaitMs`: level.ts.
 */
export interface Timing {
  lookMs: number
  quietMs: number
  levelMs: number
  levelWaitMs: number
}

const PI = [
  ...['pi', '--mode', 'rpc', '--no-approve', '-nc'],
  ...['--session-dir', SESSIONS],
]
/** How often one prompt is said again, when it was lost or broke off for no reason of the model's. */
const MOST_AGAIN = 3
/** The proxy's line comes by another way than pi's own words, and may be a moment later. */
const LOOKS_FOR_A_LINE = 4

/** An error that is no failure of the model's: a word between pi and us was lost, or came while it was at work. */
const isOurs = (error: string) =>
  error === LOST.prompt || error === LOST.dialog || /already processing/i.test(error)

/** What the round knows what to make of, so that nothing here tries again. */
const isTheRounds = (error: unknown) =>
  error instanceof ModelError || error instanceof RoomWait

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * pi AT WORK IN ONE LEG: its process, started when there is something to say to it, and each prompt to its end. While
 * we wait for anything of pi's we look at Stop, at their messages and at how long there was no sign of it.
 *
 * QUIET IS COUNTED IN LOOKS, not between two times on a clock: a laptop that slept looks once, not for hours.
 */
export function atWork({
  place,
  desk,
  where,
  between,
  ready,
  ended: hasEnded,
  conversationIsThere,
  fromTheBrief,
  meanwhile,
  timing: { lookMs, quietMs },
}: {
  place: Place
  desk: Desk
  where: Remembering
  between: Between
  /** Makes sure that its containers run: an `end` may have stopped them. */
  ready(): Promise<void>
  /** pi has been ended, or ended by itself. `sure`: it was seen to be gone. */
  ended(sure: boolean): void
  /** Whether the conversation we keep is there, with the brief in it: pi writes it once it has first answered. */
  conversationIsThere(): Promise<boolean>
  /** What a new conversation is told of the work, when the old one has gone in the middle of a `go`. */
  fromTheBrief(): string
  /** At each look while we wait for pi. It throws nothing. */
  meanwhile(): void
  timing: Pick<Timing, 'lookMs' | 'quietMs'>
}) {
  let at: { pi: ReturnType<typeof talk>; pipe: Pipe } | null = null
  /** A sign of pi, or of the model at work for it, since the last look. */
  let sign = false
  let quiet = 0
  /** The building model's last answer to the prompt under way, and to any. */
  let line: ModelHeard | null = null
  let lastLine: ModelHeard | null = null
  /** What the desk threw as pi spoke to it: the round knows what to say of it, and pi does not. */
  let fault: { error: unknown } | null = null
  let waits = false
  /** Only a sentence is wanted: nothing is shown or asked meanwhile. */
  let onlyWords = false
  let onSign = () => {}

  /** Kept at the first sign of a model's answer, by whichever way it comes: the proxy's line may be late, or lost. */
  const isAnswered = () => {
    if (!where.is.answered) where.set({ answered: true })
  }

  function look() {
    if (desk.stopped()) throw STOPPED
    if (fault !== null) throw fault.error
  }
  const guarded = <T>(work: () => T): T => {
    try {
      return work()
    } catch (error) {
      fault ??= { error }
      throw error
    }
  }

  /** Ends pi and what it started, which are gone when this is. What it had written stays. */
  async function end() {
    if (at === null) return
    const { pi, pipe } = at
    at = null
    // Told first, so that it ends its answer in order; what does not go is ended by the pipe.
    void pi.abort()
    pipe.end()
    // No code: whoever ended it had no answer, so it may still be at work in there.
    hasEnded((await pipe.closed) !== null)
  }

  /** One look, after a moment, or as soon as `until` is over. */
  async function tick(until?: Promise<unknown>) {
    const whole = pause(lookMs).then(() => true)
    const passed = await Promise.race([whole, ...(until === undefined ? [] : [until])])
    look()
    meanwhile()
    if (sign) quiet = 0
    else if (passed === true) quiet += 1
    sign = false
    if (quiet * lookMs < quietMs) return
    // Before anybody is told: nothing of pi's may go on, or be paid for, behind it.
    await end()
    throw stalled(lastLine)
  }
  /** Waits for something of pi's, looking all the while. */
  async function watched<T>(work: Promise<T>, each = () => {}): Promise<T> {
    let over = false
    const settled = work.then(
      () => void (over = true),
      () => void (over = true),
    )
    while (!over) {
      await tick(settled)
      if (!over) each()
    }
    return work
  }

  /**
   * False when pi would begin a new conversation where we keep an old one: asked to go on with a file that is not
   * there, pi 1.10.0 does so under the same name, and says nothing of it.
   */
  async function goesOn(): Promise<boolean> {
    if (at !== null || where.is.session === null) return true
    await ready()
    if (await conversationIsThere()) return true
    where.set({ session: null })
    return false
  }

  async function started() {
    if (at !== null) return at.pi
    await ready()
    look()
    const { session } = where.is
    const pipe = place.run(desk.run, [
      ...PI,
      // Each time: a conversation begun with another model would go on with that one, which the door now refuses.
      ...['--model', `manifest/${desk.model.name}`],
      ...(session === null ? [] : ['--session', session]),
    ])
    const pi = talk(pipe, {
      say: (words) => {
        if (onlyWords) return 'only the sentence is wanted now'
        const why = guarded(() => between.say(words))
        return why === null ? null : inPisTerms(why)
      },
      async ask(...question) {
        if (onlyWords) return { refused: 'only the sentence is wanted now' }
        const answer = guarded(() => between.ask(...question))
        if (answer === 'wait') waits = true
        return typeof answer === 'object' && 'refused' in answer
          ? { refused: inPisTerms(answer.refused) }
          : answer
      },
      busy() {
        guarded(isAnswered)
        sign = true
        onSign()
      },
    })
    at = { pi, pipe }
    if (session === null) where.set({ session: await watched(pi.session()) })
    return pi
  }

  /**
   * Until pi does nothing any more, by its own word: `settled` may be forged by the app it tries, and what it
   * is writing then would be read by half. `worked`: it was still at work. `unknown`: it gave no word, as when it
   * has gone, so nobody can say that what it wrote is whole.
   */
  async function idle(
    pi: ReturnType<typeof talk>,
  ): Promise<'idle' | 'worked' | 'unknown'> {
    let was: 'idle' | 'worked' = 'idle'
    for (let unsaid = 0; unsaid < MOST_AGAIN;) {
      const is = await watched(pi.idle())
      if (is === true) return was
      if (is === null) unsaid += 1
      else was = 'worked'
      await tick()
    }
    return 'unknown'
  }
  /** Waits a little for the proxy's line of the answer that has just ended: one that failed, or did not. */
  async function lineCame(failed: boolean) {
    for (let n = 0; n < LOOKS_FOR_A_LINE && isFailed(line) !== failed; n += 1)
      await tick()
  }

  /**
   * pi ended as often as it may. When what it runs in had stopped, that was no fault of ours or of the app's; but it had
   * answered, and each try is paid for: so it is theirs to ask again.
   */
  async function endedEachTime(): Promise<Error> {
    try {
      await place.there(desk.run)
    } catch (error) {
      return isTheRounds(error) ? brokeOff() : (error as Error)
    }
    return new Error('pi ended by itself, each time')
  }

  return {
    end,
    look,
    /** An answer the proxy told of: the building model's alone. */
    heard(answer: ModelHeard) {
      sign = true
      line = lastLine = answer
      try {
        guarded(() => {
          if (answer.firstWordMs !== null) isAnswered()
          desk.modelAnswered(answer)
        })
      } catch {
        // Kept for the next look: it is no fault of the proxy's, which goes on.
      }
    },

    /**
     * Says this to pi, in its own conversation, and waits until it has settled. `had`: pi has it, called once.
     * `wait` when it asked something that stops the work. Throws `STOPPED`, or a `ModelError` once pi's own
     * tries are over. `alone`: only a sentence is wanted, and their messages wait.
     */
    async tell(
      text: string,
      { had = () => {}, alone = false }: { had?: () => void; alone?: boolean } = {},
    ): Promise<{ last: string | null } | 'wait'> {
      let words = text
      let tries = 0
      let doubted = false
      /** The same words again, or others. False: it has been said often enough. */
      const again = (next = words) => {
        words = next
        tries += 1
        return tries <= MOST_AGAIN
      }
      let has = false
      const itHas = () => {
        if (has) return
        has = true
        had()
      }
      onlyWords = alone
      try {
        for (;;) {
          line = null
          waits = false
          quiet = 0
          let ended: Ended
          if (!(await goesOn())) {
            // It has nothing of the work to say a sentence of.
            if (alone) return { last: null }
            words = text.startsWith(HAS_THE_BRIEF)
              ? text
              : together([fromTheBrief(), text])
          }
          try {
            const pi = await started()
            onSign = itHas
            const tried = new Set<number>()
            const sent: Promise<void>[] = []
            const steer = () => {
              for (const n of alone ? [] : between.waiting()) {
                if (tried.has(n)) continue
                tried.add(n)
                const said = between.said([n], [])
                // Never waited for here: pi reads it once it has finished what its tools are at.
                if (said === null) between.gave([n])
                else
                  sent.push(
                    pi.steer(said).then((so) => (so ? between.gave([n]) : undefined)),
                  )
              }
            }
            ended = await watched(pi.prompt(words), steer)
            onSign = () => {}
            await Promise.all(sent)
          } catch (error) {
            onSign = () => {}
            if (error === STOPPED || isTheRounds(error) || fault !== null) throw error
            // Asked for again at once it would be no better, and may take minutes each time: the round knows it.
            if (error instanceof PlatformRefusal) throw error
            // It ended as it began, before it could say where its conversation is.
            if (!again()) throw error
            await end()
            continue
          }
          look()
          if (ended.ended === 'settled') itHas()
          if (waits) return 'wait'

          const said = ended.error ?? ''
          if (ended.ended === 'error' && !isOurs(said)) {
            await lineCame(true)
            const refused = refusedBy(line, said)
            if (refused !== null) throw refused
          }
          const is = ended.ended === 'closed' ? 'unknown' : await idle(at!.pi)
          const goOn = has && !alone ? GO_ON : words
          if (is === 'unknown') {
            await end()
            if (!again(goOn)) throw await endedEachTime()
            continue
          }
          if (ended.ended === 'settled') {
            if (isFailed(line)) await lineCame(false)
            if (!isFailed(line)) return { last: is === 'worked' ? null : ended.last }
            // Its last answer failed and we never read that it did: it says so itself when asked again.
            const failed = refusedBy(line, '')
            if (doubted) throw failed ?? brokeOff()
            doubted = true
            words = goOn
            continue
          }
          if (isOurs(said)) {
            // Its conversation is whole: it is told again, or told to ask again.
            if (!again(said === LOST.dialog ? UNREAD : words))
              throw new Error('pi did not take what we said to it')
            continue
          }
          if (!again(goOn)) throw brokeOff()
        }
      } finally {
        onlyWords = false
      }
    },
  }
}
