import { z } from 'zod/v4'
import type { CwlBrief } from '../agents/cwl.js'
import { partAsked, partsOf } from '../agents/parts.js'
import type { Desk } from '../builders/builder.js'
import { ModelError } from '../model/client.js'
import { isPiece, packagesOf, SIGNIN_PACKAGE } from '../platform/optional.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Change } from '../platform/source.js'
import { defineTool, type MoveResult, type ToolDef } from '../runtime/tool.js'
import { OWNERS_AS_THEY_ARE, STAFF_FILE } from './checks/staff.js'
import { askRefused, MOST, wordsRefused } from './checks/words.js'
import { unread } from './guards.js'

/**
 * THE LEAD'S FIVE MOVES (F3 Decision 2), as runtime tools over the desk and what the lead keeps in
 * mind, which the model never sees. Every write is a commit, dry-run first by the desk's `save`. Each
 * move is guarded before it runs (Task 6), and a refusal the lead can answer is its next reason.
 */
export interface RoundContext {
  desk: Desk
  /** A commit landed: what it wrote is in the lead's view, as it is now. */
  wrote(changes: Change[]): void
  /** The files a read answered, kept for the lead's view, newest first (Decision 3). */
  keep(files: { path: string; content: string }[]): void
  /**
   * `done`'s: `account` is the round's one sentence (Rich), What changed. `cannot`, FE-32: what the
   * plan asked for that needs a piece we cannot install, in the lead's words.
   */
  done(said: { account: string; cannot: string | null }): void
  askCwl(brief: CwlBrief): Promise<{ changes: Change[]; summary: string }>
  /**
   * The specialist's proposal, kept for the lead's view until it is committed (Task 12's walk: a
   * lead that read a file after asking lost the proposal, and asked again, 15 times).
   */
  propose(proposal: { changes: Change[]; summary: string }): void
  /** A commit refused as leaving every file as it was: those files are already as proposed. */
  settle(changes: Change[]): void
  /**
   * F4 Decision 9: whether the lead knows this file as it is now: read at the current tree,
   * written this round, or the specialist's proposal for it, committed exactly as proposed.
   */
  known(change: Change): boolean
}

const NOTHING_COMMITTED =
  'Nothing is committed yet in this round: write the pages as commits first, then answer done.'
/** W8 (the review's I1): sent back by a failure, with commits before it. */
const NOTHING_SINCE =
  'Nothing is committed since it failed: fix it with a commit, then answer done.'

/** One change of a commit: a whole file written, or one deleted. */
export const CHANGE = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('write'),
    path: z.string().min(1).max(1024),
    content: z.string(),
  }),
  z.object({ op: z.literal('delete'), path: z.string().min(1).max(1024) }),
])

/** A ceiling that should never bind: strict mode cuts a line at it, mid-word (Task 12's walk). */
const LINE = z.string().min(1).max(MOST.line)
const ACCOUNT = z.string().min(1).max(MOST.account)

const UNREADABLE = {
  'too-large': 'too large to read',
  'not-text': 'not text',
  'not-a-file': 'not a file',
  'not-found': 'there is no such file',
} as const

/** The files the CWL specialist is shown: the blueprint's sign-in, and where the app mounts it (M6). */
const SIGN_IN_FILES = [
  'auth/ubcshib.js',
  'auth/attributes.js',
  'server.js',
  'manifest.yaml',
]
/** The same, for an app with sign-in installed (Task 8): never auth/, and its staff as they are. */
const INSTALLED_FILES = ['server.js', 'manifest.yaml', STAFF_FILE]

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

const read = defineTool({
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

const commit = defineTool({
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

const askCwl = defineTool({
  kind: 'ask_cwl',
  describe:
    'ask_cwl { brief }: ask the sign-in specialist to set up who gets in and who is staff; it proposes changes for you to commit.',
  input: z.object({
    brief: z.object({
      // No most (Rich, 2026-12-22): these are the plan's words, and a `max` cut them for the specialist.
      whoGetsIn: z.string().min(1),
      youSee: z.string().min(1),
      studentsSee: z.string().min(1),
      namedEmails: z.array(z.string().max(254)).max(20),
    }),
  }),
  guard: ({ brief }, context: RoundContext) => context.desk.mayBeStaff(brief.namedEmails),
  async run({ brief }, context: RoundContext): Promise<MoveResult> {
    const instructor = await context.desk.instructor()
    if (instructor === undefined)
      return {
        report: `We could not find the instructor among the app's people, so the specialist was not asked. ${OWNERS_AS_THEY_ARE}.`,
        refused: 'INSTRUCTOR_NOT_FOUND',
      }
    const files: { path: string; content: string }[] = []
    const signin = packagesOf(context.desk.packageJson()).includes(SIGNIN_PACKAGE)
    for (const path of signin ? INSTALLED_FILES : SIGN_IN_FILES) {
      const file = await context.desk.read(path)
      if ('content' in file) files.push({ path, content: file.content })
    }
    let proposed: { changes: Change[]; summary: string }
    try {
      proposed = await context.askCwl({
        plan: {
          whoGetsIn: brief.whoGetsIn,
          youSee: brief.youSee,
          studentsSee: brief.studentsSee,
        },
        staff: { instructorPuid: instructor.puid, emails: brief.namedEmails },
        files,
        signin,
      })
    } catch (error) {
      // FE-34: a request the provider refused (422) is the round's refusal, never "ask it again".
      if (
        error instanceof ModelError &&
        error.code === 'MODEL_ANSWER_INVALID' &&
        error.status !== 422
      )
        return {
          report: `The sign-in specialist could not propose a change that held. Ask it again, or ${
            signin
              ? 'do it yourself with the sign-in that is installed'
              : 'write it yourself'
          }.`,
          refused: 'CWL_ANSWER_INVALID',
        }
      if (error instanceof ModelError)
        return {
          report: 'The model could not be asked.',
          stop: { kind: 'refused', error },
        }
      throw error
    }
    context.propose(proposed)
    return {
      report: `The sign-in specialist proposes changes to ${proposed.changes.map((c) => c.path).join(', ')}. They are NOT committed: the proposal is in its own section below, and stays there until you commit it, if it is right.`,
    }
  },
})

const askPerson = defineTool({
  kind: 'ask_person',
  describe:
    'ask_person { ask, default, secret }: ask the person something only they can answer, with a default when there is a sensible one. For a value that must never be shown (a key), secret is the name the app reads it by, in capitals (SIS_KEY), and the default is null; otherwise secret is null.',
  input: z.object({
    ask: z.string().min(1).max(MOST.ask),
    default: z.string().max(MOST.fallback).nullable(),
    secret: z.string().max(128).nullable(),
  }),
  guard: ({ ask, default: fallback, secret }) => askRefused(ask, fallback, secret),
  async run(
    { ask, default: fallback, secret },
    context: RoundContext,
  ): Promise<MoveResult> {
    const answer = context.desk.ask(ask, fallback, secret)
    if (answer === 'wait')
      return {
        report: `We asked: "${ask}", and wait for their answer.`,
        // By its number this round: the desk alone knows its id.
        stop: { kind: 'paused', questionId: `q-${context.desk.asked().length}` },
      }
    if ('refused' in answer) return { report: answer.refused, refused: answer.refused }
    return {
      report: `We asked: "${ask}", and went on with: "${answer.goOnWith}". They can change it.`,
    }
  },
})

const done = defineTool({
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
    context.done({ account: account.trim(), cannot })
    return { report: 'Done.', stop: { kind: 'done', line } }
  },
})

export const leadMoves = [read, commit, askCwl, askPerson, done] as unknown as ToolDef<
  RoundContext,
  never
>[]
