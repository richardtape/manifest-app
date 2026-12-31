import { createHash } from 'node:crypto'
import { z } from 'zod/v4'
import { CREDENTIAL } from '../../store/runs.js'
import type { Desk } from '../builder.js'

/**
 * WHAT WE KEEP OF pi's WORK ON A RUN BETWEEN TWO GOES, in the run's row (`Desk.keepPlace`), so that it is there
 * after a pause, a Stop and a restart: which conversation is pi's, and what it has been told. Never a report's
 * words, a question's or a key: a report and a question are known by their hash.
 */
export interface Where {
  /** The file pi keeps the conversation in; null before there is one. */
  session: string | null
  /** A model has answered pi, or begun to: from then on the workspace may hold work of its own. */
  answered: boolean
  /** The last report the round gave, by its hash, until a save lands; and whether pi has had it. */
  report: string | null
  told: boolean
  /** How many times in a row our own check failed, with no build between. */
  holds: number
  /** The last `go` ended done. */
  done: boolean
  /** A save was sent, and we do not know whether it landed: what it changed, and in whose words. */
  saving: Sent | null
  /** The last line of pi's the person was shown. */
  line: string | null
  /** The secrets pi asked for: each name, its question by its hash, and whether pi knows that it is set. */
  secrets: { name: string; ask: string; told: boolean }[]
  /** Files of the app that could not be read whole, so are not in the workspace. */
  untouched: string[]
  /** Where somebody else's commit and pi's work met, until a save lands; and whether pi has been told. */
  overlaps: string[]
  met: boolean
}
/** `paths`: those it wrote. `account`: what the person was to read of it; null when we do not know. */
export interface Sent {
  paths: string[]
  deleted: string[]
  account: string | null
}

const HASH = z.string().regex(/^[0-9a-f]{64}$/)
/**
 * pi's own folder of conversations, and nowhere else: it is given to a command. In its home, where it was before, there
 * is none any more; but a run may still have such a one kept, and it is looked for, and not found, as any that has gone.
 */
const SESSION = z.string().regex(/^(?:\/home\/agent)?\/sessions\/[\w.-]{1,200}\.jsonl$/)
const PATHS = z.array(z.string().min(1).max(4096)).max(20_000)

const SENT = z.object({
  paths: PATHS,
  deleted: PATHS.catch([]),
  account: z.string().max(200).nullable(),
})

/** Each part by itself: one that cannot be read is as at the beginning, but for a save, which we do not know of. */
const WHERE = z.object({
  session: SESSION.nullable().catch(null),
  answered: z.boolean().catch(false),
  report: HASH.nullable().catch(null),
  told: z.boolean().catch(false),
  holds: z.number().int().min(0).max(100).catch(0),
  done: z.boolean().catch(false),
  saving: SENT.nullable().catch({ paths: [], deleted: [], account: null }),
  line: z.string().max(200).nullable().catch(null),
  secrets: z
    .array(z.object({ name: z.string().max(128), ask: HASH, told: z.boolean() }))
    .max(1_000)
    .catch([]),
  untouched: PATHS.catch([]),
  overlaps: PATHS.catch([]),
  met: z.boolean().catch(false),
})

export const hashOfWords = (words: string) =>
  createHash('sha256').update(words).digest('hex')

/** What was kept, read as anything stored is: never trusted to be whole. */
export function whereFrom(place: string | null): Where {
  if (place === null) return { ...WHERE.parse({}), saving: null }
  let value: unknown
  try {
    value = JSON.parse(place)
  } catch {
    value = null
  }
  const parts = typeof value === 'object' && !Array.isArray(value) ? value : null
  return WHERE.parse(parts ?? {})
}

/** Kept as it changes. What is only shaped like a credential, as a path may be, is left out of the row. */
export function remembering(desk: Pick<Desk, 'place' | 'keepPlace'>) {
  const is = whereFrom(desk.place())
  /** Not at each try in line for a room, when nothing has changed since the last. */
  const keep = (place: string) => {
    if (desk.place() !== place) desk.keepPlace(place)
  }
  const plain = (words: string) => !CREDENTIAL.test(words)
  return {
    is: is as Readonly<Where>,
    set(change: Partial<Where>) {
      Object.assign(is, change)
      keep(
        JSON.stringify({
          ...is,
          session: is.session !== null && plain(is.session) ? is.session : null,
          line: is.line !== null && plain(is.line) ? is.line : null,
          untouched: is.untouched.filter(plain),
          overlaps: is.overlaps.filter(plain),
          saving: is.saving && {
            paths: is.saving.paths.filter(plain),
            deleted: is.saving.deleted.filter(plain),
            account:
              is.saving.account !== null && plain(is.saving.account)
                ? is.saving.account
                : null,
          },
        } satisfies Where),
      )
    },
  }
}
export type Remembering = ReturnType<typeof remembering>
