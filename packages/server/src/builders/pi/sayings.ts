import { MOST, saidRefused } from '../../build/checks/words.js'
import type { Job } from '../builder.js'
import { OUR_OWN, sayAgain, sayCannotAgain } from './telling.js'

/** What the person reads when a piece of work is done, each already fit to be shown. */
export interface Sayings {
  line: string
  account: string
  cannot: string | null
}

const CANNOT = /^\W*we can(?:['’]t|not)\W*:\W*(.*)$/i
/** What cannot be done, when that is nothing: pi may say so in a word. */
const NONE = /^\W*(?:none|nothing)?\W*$/i
const oneLine = (words: string) => words.replace(/\s+/g, ' ').trim()

/** pi's last message: what it says changed, and apart, what it says we can't do (SYSTEM.md, *Done*). */
export function partsOf(last: string | null): { account: string; cannot: string | null } {
  const lines = (last ?? '').split('\n')
  const at = lines.findIndex((line) => CANNOT.test(line))
  const cannot = at === -1 ? '' : oneLine(CANNOT.exec(lines[at]!)![1]!)
  return {
    account: oneLine(lines.filter((_, n) => n !== at).join('\n')),
    cannot: NONE.test(cannot) ? null : cannot,
  }
}

/**
 * pi's words for the person, or ours. One that our check sends back is asked for once more, and then done
 * without: what pi says never stops the work. `ask` puts a question to pi and answers what it said, or null, as when
 * nobody would read the answer; `of` is which of the two it is about.
 */
export async function sayingsOf(
  last: string | null,
  {
    kind,
    shown,
    ask,
  }: {
    kind: Job['kind']
    /** The last line of pi's they were shown; null when there was none. */
    shown: () => string | null
    ask: (question: string, of: 'account' | 'cannot') => Promise<string | null>
  },
): Promise<Sayings> {
  const first = partsOf(last)
  const ourOwn = OUR_OWN[kind]

  let account = first.account
  const why = saidRefused('account', account)
  if (why !== null) {
    account = partsOf(await ask(sayAgain(why, MOST.account), 'account')).account
    if (saidRefused('account', account) !== null) account = shown() ?? ourOwn
  }

  let { cannot } = first
  const whyNot = cannot === null ? null : saidRefused('cannot', cannot)
  if (whyNot !== null) {
    const again = await ask(sayCannotAgain(whyNot, MOST.cannot), 'cannot')
    const its = partsOf(again)
    cannot = its.cannot ?? its.account
    if (NONE.test(cannot) || saidRefused('cannot', cannot) !== null) cannot = null
  }
  return { line: shown() ?? ourOwn, account, cannot }
}
