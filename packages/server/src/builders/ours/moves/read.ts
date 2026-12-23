import { z } from 'zod/v4'
import { partAsked, partsOf } from '../../../agents/parts.js'
import { isPiece } from '../../../platform/optional.js'
import { defineTool } from '../tool.js'
import type { RoundContext } from './context.js'

const UNREADABLE = {
  'too-large': 'too large to read',
  'not-text': 'not text',
  'not-a-file': 'not a file',
  'not-found': 'there is no such file',
} as const

/**
 * The lockfile, by any path that names it: its text never reaches a model (better apps, Task 7). Said
 * in a read's first line, the only one of its report the lead's view keeps.
 */
const LOCKFILE = /(^|\/)package-lock\.json(:\d+)?\/*$/i
const NEVER_READ =
  'package-lock.json is never read, and never needs to be: package.json says what the app has.'

/** The pack's text points to a guide by its path, which is no file of the app's (Task 8). */
const GUIDES =
  'The guide of each piece the app has is already shown, after the knowledge pack.'

export const read = defineTool({
  kind: 'read',
  describe:
    "read { paths }: read up to 20 of the app's files, by their path in the tree. Never guess a path.",
  input: z.object({ paths: z.array(z.string().min(1).max(1024)).min(1).max(20) }),
  async run({ paths }, context: RoundContext) {
    const readable: { path: string; content: string }[] = []
    const lines: string[] = []
    const wanted = paths.filter((path) => !LOCKFILE.test(path))
    for (const path of wanted) {
      const asked = partAsked(path)
      const file = await context.desk.read(asked?.path ?? path)
      if ('content' in file) {
        const content =
          asked === null ? file.content : partsOf(file.content)[asked.part - 1]
        if (content === undefined) lines.push(`${path}: ${UNREADABLE['not-found']}`)
        else readable.push({ path, content })
      } else lines.push(`${path}: ${UNREADABLE[file.unreadable]}`)
    }
    context.keep(readable)
    const heading = [
      `Read ${readable.map((f) => f.path).join(', ') || 'nothing'}.`,
      ...(wanted.length === paths.length ? [] : [NEVER_READ]),
      ...(paths.some((p) => isPiece(p) && !readable.some((f) => f.path === p))
        ? [GUIDES]
        : []),
    ].join(' ')
    const body = readable.map((f) => `--- ${f.path}\n${f.content}`)
    return { report: [heading, ...lines, ...body].join('\n') }
  },
})
