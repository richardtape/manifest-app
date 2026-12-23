import { z } from 'zod/v4'
import { PlatformRefusal } from '../../../platform/refusal.js'
import { defineTool, type MoveResult } from '../tool.js'
import { unread } from '../unread.js'
import { ACCOUNT, LINE, type RoundContext } from './context.js'

/** One change of a commit: a whole file written, or one deleted. */
export const CHANGE = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('write'),
    path: z.string().min(1).max(1024),
    content: z.string(),
  }),
  z.object({ op: z.literal('delete'), path: z.string().min(1).max(1024) }),
])

export const commit = defineTool({
  kind: 'commit',
  describe:
    'commit { message, changes, line, account }: write or delete files as one commit, on the files as they are now.',
  input: z.object({
    message: z.string().min(1).max(200),
    changes: z.array(CHANGE).min(1).max(40),
    line: LINE,
    account: ACCOUNT,
  }),
  guard: ({ changes, line, account }, context: RoundContext) =>
    context.desk.check(changes, { line, account }, () =>
      unread(changes, { paths: context.desk.paths() }, (change) => context.known(change)),
    ),
  async run(
    { message, changes, line, account },
    context: RoundContext,
  ): Promise<MoveResult> {
    const saved = await context.desk.save(changes, { message, line, account })
    // SOURCE_CONFLICT is the round's to count (Decision 7): it ends the run, and is no move.
    if ('moved' in saved) throw new PlatformRefusal('SOURCE_CONFLICT', 409)
    if ('refused' in saved) {
      if (saved.code === 'SOURCE_NOTHING_TO_COMMIT') context.settle(changes)
      return { report: saved.refused, refused: saved.code }
    }
    context.wrote(changes)
    if ('already' in saved)
      return {
        report:
          'These files are already as this commit writes them: a commit of yours landed, though its answer never reached us. It counts as committed.',
      }
    const changed = saved.changed.map((c) => `${c.status} ${c.path}`).join(', ')
    const notes = saved.warnings.map(
      (w) => `${w.code} (${w.path})${w.hint ? `: ${w.hint}` : ''}`,
    )
    return {
      report: [
        `Committed ${saved.saved.slice(0, 7)}: ${changed}.`,
        ...(notes.length > 0
          ? ['The platform notes, which stop nothing:', ...notes]
          : []),
      ].join('\n'),
    }
  },
})
