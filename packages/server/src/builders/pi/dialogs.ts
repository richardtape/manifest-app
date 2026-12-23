import type { AskAnswer, SayAnswer } from './kit/agent/lib/asks.js'
import { idIn, requestIn, type Fields } from './records.js'
import type { PiEvents } from './rpc.js'

/** pi waits for an answer to these, for ever; to its other requests it wants none. */
const DIALOGS = ['select', 'confirm', 'input', 'editor']
/** Past so many requests, more are a stranger's: not remembered, and called off. */
const MANY_REQUESTS = 10_000

/** WHAT pi ASKS OF US: our two tools' requests, answered by `events`, and any other dialog called off. */
export function dialogs<Prompt>(
  events: PiEvents,
  on: {
    send(record: object): void
    /** The prompt pi works at; null when there is none, or it was told to stop. */
    working(): Prompt | null
    /** A request was read. */
    read(): void
    /** pi was told that the person is asked, in this prompt, and that it waits for them. */
    waits(prompt: Prompt): void
  },
) {
  const requests = new Set<string>()

  /** pi asks something of us. Each id once; a dialog is always answered, or pi would wait for ever. */
  return async function requested(record: Fields) {
    const id = idIn(record['id'])
    if (id === null || requests.has(id) || !DIALOGS.includes(record['method'] as string))
      return
    const answer = (value: SayAnswer | AskAnswer | null) =>
      on.send({
        type: 'extension_ui_response',
        id,
        ...(value === null ? { cancelled: true } : { value: JSON.stringify(value) }),
      })
    on.read()
    const many = requests.size >= MANY_REQUESTS
    if (!many) requests.add(id)
    const request = requestIn(record)
    const prompt = on.working()
    // After a stop pi may go on for a moment: nothing it says then is shown, and nothing asked.
    if (many || request === null || prompt === null) return answer(null)
    try {
      if ('line' in request) {
        const why = events.say(request.line)
        return answer(why === null ? { shown: true } : { shown: false, why })
      }
      const { question, default: fallback, secret } = request
      const answered = await events.ask(question, fallback, secret)
      if (answered !== 'wait') return answer(answered)
    } catch {
      return answer(null)
    }
    answer({ wait: true })
    // pi stops by itself only when every tool of the same message says so: `say` beside it does not.
    on.waits(prompt)
  }
}
