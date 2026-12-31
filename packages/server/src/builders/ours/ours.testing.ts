import { desks } from '../../build/desk.js'
import type { Rounding } from '../../build/round/context.js'
import { detail, liveOf, newRun } from '../../build/round/live.js'
import type { Members } from '../../platform/members.js'
import type { Change, Source } from '../../platform/source.js'
import type { AskedQuestion, Conversation, Store } from '../../store/db.js'
import type { Desk } from '../builder.js'
import type { CwlBrief } from './cwl.js'
import { ours } from './index.js'
import type { RoundContext } from './moves/context.js'
import { leadMoves } from './moves/index.js'

/**
 * F3 TASK 7: THE LEAD, THE CWL SPECIALIST AND THE EXPLAINING AGENT, and the lead's five moves
 * as runtime tools over the round's desk. Scripted answers; the real desk over a fake platform, and
 * a context that records what each move did.
 */
export const SHA = '169f00cf5aeb43689077cc56ec7c3e5f524ed95a'
export const NEXT = '23ed148f924ee0d410ad552938cd902d3c037a98'
export const PACKAGE = {
  name: 'app',
  type: 'module',
  dependencies: { express: '4.22.2', passport: '0.7.0', 'passport-ubcshib': '0.1.6' },
}
export const FILES: Record<string, string> = {
  'server.js': "import express from 'express'\nconst app = express()\n",
  'auth/ubcshib.js': 'export function configureCwl() {}\n',
  'auth/attributes.js': 'export function bridge(profile) { return profile }\n',
  'manifest.yaml':
    'manifest: 1\nauth:\n  provider: cwl\n  attributes: [ubcEduCwlPuid, mail]\n',
  // Round 1's page, there for a change round to read (F4 Task 8).
  'public/weeks.html': '<!doctype html>\n<h1>This week’s reading</h1>\n',
}

export interface Over extends Partial<Omit<RoundContext, 'desk'>> {
  personId?: string
  commit?: Source['commit']
  members?: Members
  packageJson?: unknown
  paths?: string[]
}

export function roundContext(over: Over = {}) {
  const { personId = 'person-1', commit, members, packageJson, paths, ...context } = over
  const did: string[] = []
  const kept: { path: string; content: string }[] = []
  const written: Change[][] = []
  const questions: { ask: string; fallback: string | null; secret: string | null }[] = []
  const cannot: string[] = []
  const accounts: string[] = []
  const proposals: { changes: Change[]; summary: string }[] = []
  const briefs: CwlBrief[] = []
  const commits: { baseCommit: string; message: string; changes: Change[] }[] = []
  const files: Record<string, string> = { ...FILES }
  const source: Source = {
    tree: () => Promise.reject(new Error('the moves never read the tree')),
    file: async (_token, _project, path, ref) => {
      did.push(`file ${path}@${ref.slice(0, 7)}`)
      if (path === 'big.bin') return { unreadable: 'too-large' }
      const content = files[path]
      return content === undefined ? { unreadable: 'not-found' } : { content }
    },
    commit:
      commit ??
      (async (_token, _project, body) => {
        commits.push(body)
        return {
          commitSha: NEXT,
          changed: body.changes.map((c) => ({
            path: c.path,
            status: c.op === 'delete' ? ('deleted' as const) : ('added' as const),
          })),
          sensitive: [],
          sinceApproved: null,
          warnings: [
            {
              code: 'SPEC_FIELD_NOT_ENFORCED',
              path: 'ai.budget.per_user_monthly_usd',
              hint: 'Nothing to fix.',
            },
          ],
        }
      }),
  }
  const store = {
    latestRun: () => undefined,
    addQuestion({ ask, fallback, secret }: AskedQuestion) {
      questions.push({ ask, fallback, secret })
    },
    listQuestions: () =>
      questions.map((q) => ({ ...q, answer: q.fallback, answered: false })),
  } as unknown as Store
  const conversation = { id: 'c-1', projectId: 'p-1', personId } as Conversation
  const live = liveOf(
    newRun(store, conversation, 'working', 'ours'),
    conversation,
    'mft_test_x',
  )
  live.base = SHA
  live.paths = paths ?? [...Object.keys(FILES), 'package.json', 'package-lock.json']
  live.packageJson = packageJson ?? PACKAGE
  live.slug = 'reading-responses'
  // A commit landed before, so `done` is not sent back for want of one.
  detail(live).landed = true
  const round = {
    deps: {
      store,
      members: members ?? {
        instructor: async (_t: string, _p: string, id: string) =>
          id === 'person-1'
            ? { puid: 'ins000001', email: 'instructor@ubc.ca' }
            : undefined,
      },
    },
    source,
    publish: () => undefined,
    save: () => undefined,
    record: () => undefined,
    tracing: () => ({ record: () => undefined, list: () => [] }),
    builderOf: () => ours,
  } as unknown as Rounding
  const desk: Desk = desks(round, {
    piece: {
      theirWords: () => [
        'A page where students post. My TA, sam.lee@ubc.ca, sees everything.',
      ],
    },
    sessions: { modelAnswered: () => undefined },
    waits: { asks: () => {}, inLine: () => {}, hasRoom: () => {} },
  }).deskFor(live)
  return {
    files,
    context: {
      desk,
      wrote: (changes) => void written.push(changes),
      keep: (read) => void kept.push(...read),
      done(said) {
        if (said.cannot !== null) cannot.push(said.cannot)
        accounts.push(said.account)
      },
      propose: (proposal) => void proposals.push(proposal),
      settle: () => undefined,
      // Every file read as it is now, unless a test says otherwise (F4's `unread`).
      known: () => true,
      askCwl: async (brief) => {
        briefs.push(brief)
        return {
          changes: [
            {
              op: 'write',
              path: 'config/staff.json',
              content: '{"puids":["ins000001"],"emails":[]}',
            },
          ],
          summary: 'Only you can see every response.',
        }
      },
      ...context,
    } satisfies RoundContext as RoundContext,
    proposals,
    did,
    kept,
    written,
    questions,
    cannot,
    accounts,
    briefs,
    commits,
    base: () => desk.base(),
  }
}

export const tool = (kind: string) => leadMoves.find((t) => t.kind === kind)!
export const guardOf = (kind: string, input: unknown, context: RoundContext) =>
  tool(kind).guard?.(input as never, context as never) ?? null
export const runOf = (kind: string, input: unknown, context: RoundContext) =>
  tool(kind).run(input as never, context as never)

/** The round's one sentence: What changed (Rich, 2026-09-28). */
export const ACCOUNT = 'Word counts appear as students write, and beside each response.'
export const commitMove = (over: object = {}) => ({
  message: 'Two pages',
  changes: [
    { op: 'write', path: 'routes/posts.js', content: 'export const posts = []\n' },
  ],
  line: 'Writing the page students post on.',
  account: 'Two pages, and the rule about who sees what',
  ...over,
})
