import { z } from 'zod/v4'
import { MOST, wordsRefused } from '../../../build/checks/words.js'
import { defineTool, type MoveResult } from '../tool.js'
import { ACCOUNT, LINE, type RoundContext } from './context.js'

const NOTHING_COMMITTED =
  'Nothing is committed yet in this round: write the pages as commits first, then answer done.'
/** W8 (the review's I1): sent back by a failure, with commits before it. */
const NOTHING_SINCE =
  'Nothing is committed since it failed: fix it with a commit, then answer done.'

export const done = defineTool({
  kind: 'done',
  describe:
    'done { line, cannot, account }: what we agreed is committed. account is what changed this round, as one sentence the person reads ("Word counts appear as students write, and beside each response."). cannot is what they asked for that needs a piece we cannot install, in their words ("the formatted text box"), or null.',
  input: z.object({
    line: LINE,
    cannot: z.string().min(1).max(MOST.cannot).nullable(),
    account: ACCOUNT,
  }),
  /**
   * THE LEAD'S MOVES, AS THIS ROUND HOLDS THEM: `done` is sent back until a commit has landed
   * (Decision 5), and each landed commit's account goes with its files into the exact changes.
   * What changed is `done`'s one account (Rich).
   */
  guard: ({ line, cannot, account }, { desk }: RoundContext) => {
    const { landed, committed } = desk.standing()
    if (!landed) return committed.length > 0 ? NOTHING_SINCE : NOTHING_COMMITTED
    return (
      wordsRefused(line) ??
      wordsRefused(account) ??
      (cannot === null ? null : wordsRefused(cannot))
    )
  },
  async run({ line, cannot, account }, context: RoundContext): Promise<MoveResult> {
    context.done({ account, cannot })
    return { report: 'Done.', stop: { kind: 'done', line } }
  },
})
