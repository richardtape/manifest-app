import { STUCK, type Ended } from './asking.js'

/** WHAT pi IS TOLD WHEN IT IS ASKED TO GO ON, and what our records say of one that will not. Each is in words of ours. */

const STUCK_ROW =
  'Three commands in a row never returned, and nothing changed while each ran, so we ended them. Do not run that again: a server or a watcher is started in the background, with its output in a file in /tmp, and real work is run in smaller steps.'
const TOOL_HUNG = 'Your last step never came back, so we ended it. Do it in another way.'

/** What became of its last pi, when that is for it to know. */
const became = (last: Ended | null) =>
  last === null || last.end === null ? '' : last.end === 'stuck' ? STUCK_ROW : TOOL_HUNG

export const ideasGoOn = (why: string | null, last: Ended | null) =>
  [
    became(last),
    why === null
      ? 'There is no /workspace/ideas.json yet: your last answer was cut off. Think briefly, and write that file as you were asked, and nothing else.'
      : `We cannot use /workspace/ideas.json: ${why}. Put that right, and write the whole file again, and nothing else.`,
  ]
    .filter(Boolean)
    .join('\n\n')

export const designGoOn = (id: string, lacks: string[], last: Ended | null) =>
  `Go on with design "${id}", in /workspace/${id}/. ${became(last) || 'Your last answer was cut off, or something is not there yet.'} What is missing:

${lacks.map((one) => `- ${one}`).join('\n')}

Think briefly, and write one file at a time. Then freeze the pages, and look at them, as you were asked.`

/** How its last pi ended, for our records: nothing when it ended in order. */
export function lastly({ end, code }: Ended): string {
  if (end === 'stuck') return `; its last commands were stuck (code ${STUCK})`
  if (end === 'hung') return '; its last step never came back'
  return code === 0 ? '' : `; its last pi ended with code ${code}`
}
/** So often in a row pi may end before it has begun. */
export const MOST_UNBEGUN = 2
/** Counts how often in a row pi ended before it had begun, and waits a little after each but the last. */
export function unbegunOnes(wait: () => Promise<void>) {
  let row = 0
  return {
    async isOften({ hasBegun }: Ended): Promise<boolean> {
      row = hasBegun ? 0 : row + 1
      if (row > 0 && row < MOST_UNBEGUN) await wait()
      return row >= MOST_UNBEGUN
    },
  }
}
export const neverBegan = ({ code }: Ended) =>
  `pi ended with code ${code} before it had begun, ${MOST_UNBEGUN} times in a row`
