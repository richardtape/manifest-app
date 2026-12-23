import { inTime } from './in-time.js'

interface Steered {
  words: string
  /** pi has answered the command, or never will. */
  answered: Promise<unknown>
  given(so: boolean): void
}

/**
 * THE MESSAGES SENT TO pi AS IT WORKS, until it is known whether pi has each.
 *
 * WHAT pi DOES WITH ONE THAT COMES AS IT FINISHES: it always answers `queued`, even when it is idle, or
 * between its last look at the queue and `agent_settled`; and keeps it for its next prompt. So `queued`
 * tells us nothing. A message was given when pi's conversation has it: a `message_start` with those
 * words, from the person. One without that by the time pi settles is taken back, and only then answered
 * false: else the caller's next prompt would bring it a second time.
 *
 * `ask` sends pi a command, and gives whether it was taken; false too when pi has gone.
 */
export function steering(ask: (type: string, more?: object) => Promise<boolean>) {
  let sent: Steered[] = []
  const none = () => {
    for (const one of sent) one.given(false)
  }
  return {
    /** True once pi has read it, false when it never will. */
    send: (words: string) =>
      new Promise<boolean>((done) => {
        const one: Steered = {
          words,
          answered: Promise.resolve(),
          given(so) {
            sent = sent.filter((other) => other !== one)
            done(so)
          },
        }
        sent.push(one)
        one.answered = ask('steer', { message: words }).then((taken) => {
          if (!taken) one.given(false)
        })
      }),
    /** pi's conversation has these words, from the person. */
    read: (words: string) => sent.find((one) => one.words === words)?.given(true),
    waiting: () => sent.length > 0,
    /**
     * We wait first for pi's answers to `steer`: a `clear_queue` right behind one can be done before it
     * is in the queue.
     */
    async takeBack(patience: number) {
      const answers = Promise.all(sent.map(({ answered }) => answered))
      // An answer may be lost: then the message is taken back all the same.
      await inTime(answers, patience)
      if (sent.length > 0) await inTime(ask('clear_queue'), patience)
      none()
    },
    /** pi has gone, and they with it. */
    lost: none,
  }
}
