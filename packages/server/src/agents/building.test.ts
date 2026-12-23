import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { guards } from '../build/guards.js'
import { leadMoves, type RoundContext } from '../build/moves.js'
import { ModelError } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { walkthroughModel } from '../model/walkthrough.js'
import { CommitRefused, PlatformRefusal } from '../platform/refusal.js'
import { packageWith } from '../platform/optional.testing.js'
import type { Change, Source } from '../platform/source.js'
import { askAgent } from '../runtime/agent.js'
import { run, type RunState } from '../runtime/run.js'
import { movesOf } from '../runtime/tool.js'
import { storeTrace } from '../runtime/trace.js'
import { openStore } from '../store/db.js'
import { cwl, CWL_PROMPT, type CwlBrief } from './cwl.js'
import { explaining } from './explaining.js'
import {
  CAPABLE_VIEW_CAP,
  CHANGE_PARAGRAPH,
  LEAD_PROMPT,
  VIEW_CAP,
  lead,
  type LeadView,
} from './lead.js'
import { partsOf } from './parts.js'

/**
 * F3 TASK 7: THE LEAD, THE CWL SPECIALIST AND THE EXPLAINING AGENT, and the lead's five moves
 * as runtime tools over the round's context. Scripted answers; a fake context that records
 * what each move did.
 */
const SHA = '169f00cf5aeb43689077cc56ec7c3e5f524ed95a'
const NEXT = '23ed148f924ee0d410ad552938cd902d3c037a98'
const PACKAGE = {
  name: 'app',
  type: 'module',
  dependencies: { express: '4.22.2', passport: '0.7.0', 'passport-ubcshib': '0.1.6' },
}
const FILES: Record<string, string> = {
  'server.js': "import express from 'express'\nconst app = express()\n",
  'auth/ubcshib.js': 'export function configureCwl() {}\n',
  'auth/attributes.js': 'export function bridge(profile) { return profile }\n',
  'manifest.yaml':
    'manifest: 1\nauth:\n  provider: cwl\n  attributes: [ubcEduCwlPuid, mail]\n',
  // Round 1's page, there for a change round to read (F4 Task 8).
  'public/weeks.html': '<!doctype html>\n<h1>This week’s reading</h1>\n',
}

function roundContext(over: Partial<RoundContext> = {}) {
  let base = SHA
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
    commit: async (_token, _project, body) => {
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
    },
  }
  const context: RoundContext = {
    token: 'mft_test_x',
    projectId: 'p-1',
    personId: 'person-1',
    source,
    members: {
      instructor: async (_t, _p, personId) =>
        personId === 'person-1'
          ? { puid: 'ins000001', email: 'instructor@ubc.ca' }
          : undefined,
    },
    guards: guards(),
    base: { get: () => base, set: (sha) => (base = sha) },
    paths: () => [...Object.keys(FILES), 'package.json', 'package-lock.json'],
    packageJson: () => PACKAGE,
    slug: () => 'reading-responses',
    staffFile: () => null,
    wrote: (changes) => written.push(changes),
    keep: (files) => kept.push(...files),
    question: (ask, fallback, secret) => {
      questions.push({ ask, fallback, secret })
      return {
        id: `q-${questions.length}`,
        answeredWith: secret === null ? fallback : null,
      }
    },
    cannot: (what) => void cannot.push(what),
    account: (sentence) => void accounts.push(sentence),
    propose: (proposal) => void proposals.push(proposal),
    unchanged: () => false,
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
    theirWords: () => [
      'A page where students post. My TA, sam.lee@ubc.ca, sees everything.',
    ],
    ...over,
  }
  return {
    files,
    context,
    proposals,
    did,
    kept,
    written,
    questions,
    cannot,
    accounts,
    briefs,
    commits,
    base: () => base,
  }
}

const tool = (kind: string) => leadMoves.find((t) => t.kind === kind)!
const guardOf = (kind: string, input: unknown, context: RoundContext) =>
  tool(kind).guard?.(input as never, context as never) ?? null
const runOf = (kind: string, input: unknown, context: RoundContext) =>
  tool(kind).run(input as never, context as never)

/** The round's one sentence: What changed (Rich, 2026-09-28). */
const ACCOUNT = 'Word counts appear as students write, and beside each response.'
const commitMove = (over: object = {}) => ({
  message: 'Two pages',
  changes: [
    { op: 'write', path: 'routes/posts.js', content: 'export const posts = []\n' },
  ],
  line: 'Writing the page students post on.',
  account: 'Two pages, and the rule about who sees what',
  ...over,
})

describe("the lead's prompt", () => {
  it('says we; the stack is fixed; no dependency; no Dockerfile; plain words in line and account; ask only what only they know, with a default', () => {
    expect(LEAD_PROMPT).toMatch(/\bwe\b/i)
    expect(LEAD_PROMPT).toMatch(/stack is fixed/i)
    expect(LEAD_PROMPT).toMatch(/never add a (package|dependency)/i)
    expect(LEAD_PROMPT).toMatch(/Dockerfile/)
    expect(LEAD_PROMPT).toMatch(/\.npmrc/)
    expect(LEAD_PROMPT).toMatch(/line.*account|account.*line/is)
    expect(LEAD_PROMPT).toMatch(/what (the person|they) will see/i)
    expect(LEAD_PROMPT).toMatch(/only (the person|they) can answer/i)
    expect(LEAD_PROMPT).toMatch(/default/i)
    // Task 12's walk: strict mode cuts a line at the schema's ceiling, mid-word ("…the full-in-").
    expect(LEAD_PROMPT).toMatch(/one short sentence, under 100 characters/)
    for (const move of leadMoves) expect(LEAD_PROMPT).toContain(move.describe)
  })

  it('reads a file before it rewrites it (F4 Decision 9)', () => {
    expect(LEAD_PROMPT).toMatch(/read a file before you rewrite it/i)
  })

  it("declares the app's data every time in UBC's U1 levels, any personal information high; an app at high or above asks the on-campus model for its own AI, and has no embedding model (the U1 adoption; the platform's S2)", () => {
    expect(LEAD_PROMPT).toMatch(/data\.classification[^.]*every time/i)
    expect(LEAD_PROMPT).toMatch(
      /low \([^)]*\), medium \([^)]*\), high \(any personal information[^)]*\) or very-high \([^)]*\)/,
    )
    // S2: default-chat and default-embed stay medium, so the knowledge pack's own example
    // (`ai.models: [default-chat, default-embed]`) is refused for a high app at validation.
    expect(LEAD_PROMPT).toMatch(/high or very-high[^.]*default-chat-onprem/)
    expect(LEAD_PROMPT).toMatch(/no embedding model/)
    expect(LEAD_PROMPT).toMatch(
      /default-chat and default-embed are approved only to medium/,
    )
    expect(LEAD_PROMPT).toMatch(/refuses a model approved below the app's level/)
    // The three old names stay valid on the platform, as aliases; we never offer one.
    expect(LEAD_PROMPT).not.toMatch(/confidential/i)
  })

  it('the change paragraph holds its three rules: an app that already works, read before rewriting, only what the change needs', () => {
    expect(CHANGE_PARAGRAPH).toMatch(/already works/)
    expect(CHANGE_PARAGRAPH).toMatch(/read .* before you (re)?write/i)
    expect(CHANGE_PARAGRAPH).toMatch(/only what the (agreed )?change needs/i)
    expect(machineryIn(CHANGE_PARAGRAPH)).toEqual([])
  })
})

describe('what an app has installed (better apps, Task 8)', () => {
  const sha = (text: string) => createHash('sha256').update(text).digest('hex')
  const SIGN_IN =
    'Sign-in and roles are installed: use them, and never write your own staff check.'
  const LIVE = 'Use live updates: never write a page that asks again every few seconds.'
  const told = (packages: string[]) => lead.told!({ packages } as LeadView)

  it('an app without any of it: both prompts are what they were, byte for byte', () => {
    expect(sha(LEAD_PROMPT)).toBe(
      'f690780cbe72b0460a3556c12549e067c8b17cf9e49899645b9d997671a49766',
    )
    expect(sha(CWL_PROMPT)).toBe(
      '17375760de7abc2cdf9f8a7b9abf3c43d5131d1e6889c00d4f92e1508e3fc0a0',
    )
    expect(told(['express', 'passport-ubcshib'])).toBe(LEAD_PROMPT)
    expect(cwl.told!({ signin: false } as CwlBrief)).toBe(CWL_PROMPT)
  })

  it.each([
    [['ubc-manifest-signin'], [SIGN_IN]],
    [['ubc-manifest-live'], [LIVE]],
    [
      ['express', 'ubc-manifest-live', 'ubc-manifest-signin'],
      [SIGN_IN, LIVE],
    ],
  ])('the lead of an app with %j is told of those alone', (packages, lines) => {
    expect(told(packages)).toBe([LEAD_PROMPT, ...lines].join('\n'))
  })
})

describe('the moves the lead may answer (Decision 2)', () => {
  const moves = movesOf(leadMoves)
  it('accepts each of the five, wrapped', () => {
    for (const move of [
      { kind: 'read', paths: ['server.js'] },
      { kind: 'commit', ...commitMove() },
      {
        kind: 'ask_cwl',
        brief: { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c', namedEmails: [] },
      },
      { kind: 'ask_person', ask: 'Late posts?', default: 'They count.', secret: null },
      { kind: 'ask_person', ask: 'Your SIS key?', default: null, secret: 'SIS_KEY' },
      { kind: 'done', line: 'The pages are written.', cannot: null, account: ACCOUNT },
      {
        kind: 'done',
        line: 'The rest is built.',
        cannot: 'the formatted text box',
        account: ACCOUNT,
      },
    ])
      expect(moves.safeParse({ move }).success).toBe(true)
  })

  it('refuses a sixth kind, a read of 21 paths, and a line over 200 characters; takes one of 200', () => {
    expect(moves.safeParse({ move: { kind: 'deploy' } }).success).toBe(false)
    const paths = Array.from({ length: 21 }, (_, i) => `f${i}.js`)
    expect(moves.safeParse({ move: { kind: 'read', paths } }).success).toBe(false)
    expect(
      moves.safeParse({
        move: { kind: 'done', line: 'x'.repeat(201), cannot: null, account: ACCOUNT },
      }).success,
    ).toBe(false)
    expect(
      moves.safeParse({
        move: { kind: 'done', line: 'x'.repeat(200), cannot: null, account: ACCOUNT },
      }).success,
    ).toBe(true)
    // Strict mode asks for every field (M1): a done that leaves out `cannot` is not a move.
    expect(
      moves.safeParse({ move: { kind: 'done', line: 'Built.', account: ACCOUNT } })
        .success,
    ).toBe(false)
  })

  it("refuses a done without the round's one account (Rich: one account a round)", () => {
    expect(
      moves.safeParse({ move: { kind: 'done', line: 'Built.', cannot: null } }).success,
    ).toBe(false)
    expect(
      moves.safeParse({
        move: { kind: 'done', line: 'Built.', cannot: null, account: '' },
      }).success,
    ).toBe(false)
  })

  it("is the lead's own answer, and its root is an object (M1)", () => {
    expect(lead.answer).toBe(lead.answer)
    expect((z.toJSONSchema(lead.answer) as { type?: string }).type).toBe('object')
  })
})

describe('read', () => {
  it("answers the files' contents at the base, keeps them for the view, and a file it cannot read is one line", async () => {
    const r = roundContext()
    const result = await runOf(
      'read',
      { paths: ['server.js', 'big.bin', 'nowhere.js'] },
      r.context,
    )
    expect(result.report).toContain("import express from 'express'")
    expect(result.report).toMatch(/big\.bin: too large to read/)
    expect(result.report).toMatch(/nowhere\.js: there is no such file/)
    expect(r.did).toEqual([
      'file server.js@169f00c',
      'file big.bin@169f00c',
      'file nowhere.js@169f00c',
    ])
    expect(r.kept).toEqual([{ path: 'server.js', content: FILES['server.js'] }])
    expect(result.stop).toBeUndefined()
  })
})

describe('read, a part of what we agreed (when it is too long to be shown whole)', () => {
  const LONG = Array.from({ length: 200 }, (_, n) => `Rule ${n}, and why it is.`).join(
    '\n',
  )

  it('answers that part of the file, under the path it was asked by; a part that is not there is one line', async () => {
    const r = roundContext()
    r.files['docs/plan.md'] = LONG
    const result = await runOf(
      'read',
      { paths: ['docs/plan.md:2', 'docs/plan.md:99', 'docs/plan.md:0'] },
      r.context,
    )
    expect(r.kept).toEqual([{ path: 'docs/plan.md:2', content: partsOf(LONG)[1] }])
    expect(result.report).toMatch(/docs\/plan\.md:99: there is no such file/)
    expect(result.report).toMatch(/docs\/plan\.md:0: there is no such file/)
    expect(r.did[0]).toBe('file docs/plan.md@169f00c')
  })

  it('and only of those two files: any other path is a path', async () => {
    const r = roundContext()
    await runOf('read', { paths: ['server.js:2'] }, r.context)
    expect(r.did).toEqual(['file server.js:2@169f00c'])
  })
})

describe('what the sign-in specialist is told', () => {
  it('has no most: the plan’s words are the lead’s to pass on whole', () => {
    const long = 'Only you can see it. '.repeat(400)
    const brief = { whoGetsIn: long, youSee: long, studentsSee: long, namedEmails: [] }
    const move = { kind: 'ask_cwl', brief }
    expect(movesOf(leadMoves).safeParse({ move }).success).toBe(true)
  })
})

describe('commit', () => {
  it('commits on the base, moves the base, tells the round what changed, and reports the paths and warnings', async () => {
    const r = roundContext()
    const result = await runOf('commit', commitMove(), r.context)
    expect(r.commits).toEqual([
      {
        baseCommit: SHA,
        message: 'Two pages',
        changes: [
          { op: 'write', path: 'routes/posts.js', content: 'export const posts = []\n' },
        ],
      },
    ])
    expect(r.base()).toBe(NEXT)
    expect(r.written).toEqual([commitMove().changes])
    expect(result.report).toContain('routes/posts.js')
    expect(result.report).toContain('SPEC_FIELD_NOT_ENFORCED')
    expect(result.refused).toBeUndefined()
  })

  it('a manifest.yaml with another name never reaches the platform, and is told the name to use', () => {
    const r = roundContext()
    const rename = commitMove({
      changes: [
        {
          op: 'write',
          path: 'manifest.yaml',
          content: 'manifest: 1\nname: another-name\n',
        },
      ],
    })
    expect(guardOf('commit', rename, r.context)).toMatch(
      /must be exactly reading-responses/,
    )
  })

  it("refused SPEC_INVALID: each detail's path, code and hint reach the lead; the base stays; not a try, but counted", async () => {
    const r = roundContext({
      source: {
        ...roundContext().context.source,
        commit: () =>
          Promise.reject(
            new CommitRefused('SPEC_INVALID', 422, [
              {
                path: 'runtime.build',
                code: 'SPEC_BUILD_BLOCK_FORBIDDEN',
                hint: 'Remove the build block.',
              },
            ]),
          ),
      },
    })
    const result = await runOf('commit', commitMove(), r.context)
    expect(result.report).toContain('runtime.build')
    expect(result.report).toContain('SPEC_BUILD_BLOCK_FORBIDDEN')
    expect(result.report).toContain('Remove the build block.')
    expect(result.refused).toBe('SPEC_INVALID')
    expect(result.stop).toBeUndefined()
    expect(r.base()).toBe(SHA)
    expect(r.written).toEqual([])
  })

  it('a refusal the lead can answer is reported and counted; SOURCE_CONFLICT is thrown for the round to count', async () => {
    const refusing = (code: string) =>
      roundContext({
        source: {
          ...roundContext().context.source,
          commit: () => Promise.reject(new PlatformRefusal(code, 409)),
        },
      }).context
    const secret = await runOf('commit', commitMove(), refusing('SOURCE_SECRET_DETECTED'))
    expect(secret.refused).toBe('SOURCE_SECRET_DETECTED')
    await expect(
      runOf('commit', commitMove(), refusing('SOURCE_CONFLICT')),
    ).rejects.toMatchObject({
      code: 'SOURCE_CONFLICT',
    })
  })

  it('is guarded: a file already in the app that it never read as it is now is sent back, read it first (F4 Decision 9)', () => {
    const { context } = roundContext({
      known: (change: Change) => change.path !== 'server.js',
    })
    const rewrite = commitMove({
      changes: [{ op: 'write', path: 'server.js', content: 'console.log(1)\n' }],
    })
    expect(guardOf('commit', rewrite, context)).toMatch(/server\.js.*read it first/)
    expect(guardOf('commit', commitMove(), context)).toBeNull()
  })

  it('is guarded: a Dockerfile, a line of machinery, an account with a path, and a staff email nobody wrote', () => {
    const { context } = roundContext()
    expect(guardOf('commit', commitMove(), context)).toBeNull()
    expect(
      guardOf(
        'commit',
        commitMove({ changes: [{ op: 'write', path: 'Dockerfile', content: 'FROM x' }] }),
        context,
      ),
    ).not.toBeNull()
    expect(
      guardOf('commit', commitMove({ line: 'Running npm ci' }), context),
    ).not.toBeNull()
    expect(
      guardOf('commit', commitMove({ account: 'Edited routes/posts.js' }), context),
    ).not.toBeNull()
    const staff = (emails: string[]) =>
      commitMove({
        changes: [
          {
            op: 'write',
            path: 'config/staff.json',
            content: JSON.stringify({ puids: ['ins000001'], emails }),
          },
        ],
      })
    expect(guardOf('commit', staff(['sam.lee@ubc.ca']), context)).toBeNull()
    expect(guardOf('commit', staff(['attacker@example.com']), context)).toMatch(
      /attacker@example\.com/,
    )
  })
})

describe('commit: nobody becomes staff by a PUID the instructor did not name (Task 8)', () => {
  const OWN = 'ins000001'
  const CO = 'ins000002'
  const STRANGER = 'stu000009'
  const staffMove = (staff: unknown) =>
    commitMove({
      changes: [
        { op: 'write', path: 'config/staff.json', content: JSON.stringify(staff) },
      ],
    })
  const members = (byPerson: Record<string, string>) => ({
    instructor: async (_t: string, _p: string, personId: string) => {
      const puid = byPerson[personId]
      return puid === undefined ? undefined : { puid, email: 'x@ubc.ca' }
    },
  })
  const BOTH = members({ 'person-1': OWN, 'person-2': CO })

  it.each<[string, string, string | null, string[], boolean]>([
    ['the instructor alone, on a first build', 'person-1', '{"puids":[]}', [OWN], true],
    ['the instructor, with no file yet', 'person-1', null, [OWN], true],
    [
      'the instructor again, on a change',
      'person-1',
      `{"puids":["${OWN}"]}`,
      [OWN],
      true,
    ],
    ['nobody', 'person-1', null, [], true],
    ['a co-instructor making the change', 'person-2', null, [CO], true],
    [
      'them, and the owner already there',
      'person-2',
      `{"puids":["${OWN}"]}`,
      [OWN, CO],
      true,
    ],
    ['a stranger', 'person-1', null, [STRANGER], false],
    [
      'the instructor and a stranger',
      'person-1',
      `{"puids":["${OWN}"]}`,
      [OWN, STRANGER],
      false,
    ],
    ['another member, whom the file does not have', 'person-1', null, [OWN, CO], false],
    ['a stranger beside a file we cannot read', 'person-1', '{', [STRANGER], false],
    ['one there, when we cannot', 'person-9', `{"puids":["${OWN}"]}`, [OWN], true],
  ])('%s', async (_, personId, present, puids, passes) => {
    // An older app and one with sign-in installed alike.
    for (const has of [PACKAGE, packageWith('ubc-manifest-signin')]) {
      const r = roundContext({ personId, members: BOTH, packageJson: () => has })
      if (present !== null) r.files['config/staff.json'] = present
      const move = staffMove({ puids, emails: [] })
      expect(guardOf('commit', move, r.context)).toBeNull()
      const result = await runOf('commit', move, r.context)
      expect(r.commits).toHaveLength(passes ? 1 : 0)
      expect(r.written).toHaveLength(passes ? 1 : 0)
      if (passes) expect(result.refused).toBeUndefined()
      else {
        expect(result.refused).toMatch(/only the instructor's own PUID/)
        expect(result.report).not.toMatch(/ins0|stu0/)
      }
    }
  })

  it.each([
    ['no puids', { emails: [] }],
    ['one that is not a list', { puids: OWN, emails: [] }],
    ['one that is not a string', { puids: [OWN, 7], emails: [] }],
    ['one inside another', { puids: [[STRANGER]], emails: [] }],
  ])('a file with %s is sent back with its reason', (_, staff) => {
    expect(guardOf('commit', staffMove(staff), roundContext().context)).toMatch(
      /puids must be a list of strings/,
    )
  })

  it('somebody who asks and is not one of the app’s people: both ways end, told to leave the owners as they are and go on', async () => {
    const r = roundContext({ personId: 'person-9', members: BOTH })
    r.files['config/staff.json'] = `{"puids":["${OWN}"]}`
    const move = staffMove({ puids: [OWN, CO], emails: [] })
    const brief = { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c', namedEmails: [] }
    for (const result of [
      await runOf('commit', move, r.context),
      await runOf('ask_cwl', { brief }, r.context),
    ]) {
      expect(result.refused).toBeDefined()
      expect(result.report).toMatch(
        /Leave the owners in config\/staff\.json as they are, and go on with the rest: do not ask the sign-in specialist/,
      )
      expect(result.report).not.toMatch(/\(ask_cwl\)|ins0/)
    }
    expect(r.commits).toEqual([])
    expect(r.briefs).toEqual([])
  })

  const TWO = `{"puids":["${OWN}","${CO}"],"emails":[]}`
  const DROPS = [
    [
      'the owner, for a co-instructor',
      'person-2',
      staffMove({ puids: [CO], emails: [] }),
    ],
    ['another owner', 'person-1', staffMove({ puids: [OWN], emails: [] })],
    ['every owner', 'person-1', staffMove({ puids: [], emails: [] })],
    [
      'the file itself',
      'person-1',
      commitMove({ changes: [{ op: 'delete', path: 'config/staff.json' }] }),
    ],
  ] as const

  it.each(DROPS)(
    'a commit that takes off %s is refused with sign-in installed, and says a change never does that; an older app’s is as today',
    async (_, personId, move) => {
      for (const signin of [true, false]) {
        const r = roundContext({
          personId,
          members: BOTH,
          packageJson: () => (signin ? packageWith('ubc-manifest-signin') : PACKAGE),
        })
        r.files['config/staff.json'] = TWO
        const result = await runOf('commit', move, r.context)
        expect(r.commits).toHaveLength(signin ? 0 : 1)
        if (!signin) continue
        expect(result.refused).toMatch(/a change never takes an owner off/)
        // `cannot` is said as a piece we can't install, which this is not.
        expect(result.refused).toMatch(
          /say so plainly in your line and your account, never in cannot/,
        )
        expect(result.report).not.toMatch(/ins0/)
      }
    },
  )

  it('a commit that writes no staff file asks nobody', async () => {
    const r = roundContext({
      members: { instructor: () => Promise.reject(new Error('not asked')) },
    })
    await runOf('commit', commitMove(), r.context)
    expect(r.commits).toHaveLength(1)
    expect(r.did).toEqual([])
  })
})

describe('ask_cwl: the specialist proposes, the lead commits (agents.md rule 2)', () => {
  it("asks with the brief, the instructor's PUID, and the app's sign-in files; reports the proposal, commits nothing", async () => {
    const r = roundContext()
    const brief = {
      whoGetsIn: 'Anyone with a CWL.',
      youSee: 'Every response.',
      studentsSee: 'Their own, then everyone’s.',
      namedEmails: ['sam.lee@ubc.ca'],
    }
    const result = await runOf('ask_cwl', { brief }, r.context)
    expect(r.briefs).toEqual([
      {
        plan: {
          whoGetsIn: brief.whoGetsIn,
          youSee: brief.youSee,
          studentsSee: brief.studentsSee,
        },
        staff: { instructorPuid: 'ins000001', emails: ['sam.lee@ubc.ca'] },
        signin: false,
        files: [
          'auth/ubcshib.js',
          'auth/attributes.js',
          'server.js',
          'manifest.yaml',
        ].map((path) => ({
          path,
          content: FILES[path],
        })),
      },
    ])
    expect(result.report).toContain('config/staff.json')
    expect(result.report).toMatch(/not committed/i)
    expect(r.commits).toEqual([])
    // The proposal is kept for the lead's view, where it stays across its other moves (the real
    // platform: a lead that read a file after asking lost the proposal, and asked again, 15 times).
    expect(r.proposals).toEqual([
      {
        changes: [
          {
            op: 'write',
            path: 'config/staff.json',
            content: '{"puids":["ins000001"],"emails":[]}',
          },
        ],
        summary: 'Only you can see every response.',
      },
    ])
    expect(result.report).not.toContain('"puids"')
  })

  it('an app without sign-in installed: all its specialist is sent is what it was, whatever its staff file says (Task 8)', async () => {
    const r = roundContext()
    r.files['config/staff.json'] = '{"puids":["ins000001"],"emails":["jo.park@ubc.ca"]}'
    const brief = {
      whoGetsIn: 'Anyone.',
      youSee: 'All.',
      studentsSee: 'Theirs.',
      namedEmails: ['sam.lee@ubc.ca'],
    }
    await runOf('ask_cwl', { brief }, r.context)
    const content = '{"puids":["ins000001"],"emails":["sam.lee@ubc.ca"]}'
    const proposed = {
      changes: [{ op: 'write', path: 'config/staff.json', content }],
      summary: 's',
    }
    const model = scripted({ cwl: [proposed] })
    await askAgent(cwl, model, r.briefs[0]!)
    expect(model.calls[0]!.messages).toEqual([
      { role: 'system', content: CWL_PROMPT },
      {
        role: 'user',
        content: [
          'The plan says:',
          'Who gets in: Anyone.',
          'What the instructor sees: All.',
          'What students see: Theirs.',
          '',
          'Staff: {"instructorPuid":"ins000001","emails":["sam.lee@ubc.ca"]}',
          '',
          "The app's sign-in files as they are:",
          `--- auth/ubcshib.js\n${FILES['auth/ubcshib.js']}`,
          `--- auth/attributes.js\n${FILES['auth/attributes.js']}`,
          `--- server.js\n${FILES['server.js']}`,
          `--- manifest.yaml\n${FILES['manifest.yaml']}`,
        ].join('\n'),
      },
    ])
  })

  it('an app with it: its specialist is shown its staff as they are, and never auth/ (Task 8)', async () => {
    const r = roundContext({ packageJson: () => packageWith('ubc-manifest-signin') })
    r.files['config/staff.json'] = '{"puids":[],"emails":[]}'
    const brief = { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c', namedEmails: [] }
    await runOf('ask_cwl', { brief }, r.context)
    expect(r.briefs[0]!.signin).toBe(true)
    expect(r.briefs[0]!.files.map(({ path }) => path)).toEqual([
      'server.js',
      'manifest.yaml',
      'config/staff.json',
    ])
  })

  it.each([
    [PACKAGE, 'Ask it again, or write it yourself.'],
    [
      packageWith('ubc-manifest-signin'),
      'Ask it again, or do it yourself with the sign-in that is installed.',
    ],
  ])(
    'a specialist that could not: what to do instead is true of the app (Task 8)',
    async (has, said) => {
      const { context } = roundContext({
        packageJson: () => has,
        askCwl: () => Promise.reject(new ModelError('MODEL_ANSWER_INVALID')),
      })
      const brief = { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c', namedEmails: [] }
      const { report } = await runOf('ask_cwl', { brief }, context)
      expect(report).toBe(
        `The sign-in specialist could not propose a change that held. ${said}`,
      )
    },
  )

  it('is guarded: an email the person never wrote is sent back before the specialist is asked', () => {
    const { context } = roundContext()
    const brief = (namedEmails: string[]) => ({
      brief: { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c', namedEmails },
    })
    expect(guardOf('ask_cwl', brief(['sam.lee@ubc.ca']), context)).toBeNull()
    expect(guardOf('ask_cwl', brief(['someone@else.ca']), context)).toMatch(
      /someone@else\.ca/,
    )
  })
})

describe('ask_person', () => {
  it('with a default: answers at once with it, and the question is recorded', async () => {
    const r = roundContext()
    const result = await runOf(
      'ask_person',
      {
        ask: 'Should a TA see everything you see?',
        default: "We've built it so only you can.",
        secret: null,
      },
      r.context,
    )
    expect(r.questions).toEqual([
      {
        ask: 'Should a TA see everything you see?',
        fallback: "We've built it so only you can.",
        secret: null,
      },
    ])
    expect(result.report).toContain("We've built it so only you can.")
    expect(result.stop).toBeUndefined()
  })

  it('without a default, or a secret: the run pauses on the question', async () => {
    const r = roundContext()
    expect(
      (
        await runOf(
          'ask_person',
          { ask: 'Is a late post still a post?', default: null, secret: null },
          r.context,
        )
      ).stop,
    ).toEqual({
      kind: 'paused',
      questionId: 'q-1',
    })
    expect(
      (
        await runOf(
          'ask_person',
          { ask: 'What is the SIS key?', default: null, secret: 'SIS_KEY' },
          r.context,
        )
      ).stop,
    ).toEqual({
      kind: 'paused',
      questionId: 'q-2',
    })
    // The name the app reads it by is recorded with the question; the value never is.
    expect(r.questions[1]).toEqual({
      ask: 'What is the SIS key?',
      fallback: null,
      secret: 'SIS_KEY',
    })
  })

  it("a secret's name is one the platform takes (upper case, digits and underscores), or the move is sent back", () => {
    const { context } = roundContext()
    for (const secret of ['sis key', 'SIS-KEY', '9LIVES', 'x'.repeat(129).toUpperCase()])
      expect(
        guardOf(
          'ask_person',
          { ask: 'What is the SIS key?', default: null, secret },
          context,
        ),
      ).not.toBeNull()
    expect(
      guardOf(
        'ask_person',
        { ask: 'What is the SIS key?', default: null, secret: 'SIS_KEY' },
        context,
      ),
    ).toBeNull()
  })

  it('is guarded: never what we know already, unless it is for a value only they hold', () => {
    const { context } = roundContext()
    const ask = 'Which CWL account should see everything?'
    expect(guardOf('ask_person', { ask, default: null, secret: null }, context)).toMatch(
      /we already know that/,
    )
    expect(
      guardOf('ask_person', { ask, default: null, secret: 'ACCOUNT_KEY' }, context),
    ).toBeNull()
  })

  it('is guarded: the question and its default are words the person reads', () => {
    const { context } = roundContext()
    expect(
      guardOf(
        'ask_person',
        { ask: 'Should we deploy to the sandbox?', default: null, secret: null },
        context,
      ),
    ).not.toBeNull()
  })
})

describe('done', () => {
  it('ends the run with its line, guarded for plain words', async () => {
    const r = roundContext()
    expect(
      await runOf(
        'done',
        { line: 'The pages are written.', cannot: null, account: ACCOUNT },
        r.context,
      ),
    ).toMatchObject({
      stop: { kind: 'done', line: 'The pages are written.' },
    })
    expect(r.cannot).toEqual([])
    expect(
      guardOf('done', { line: 'It works', cannot: null, account: ACCOUNT }, r.context),
    ).not.toBeNull()
  })

  it('hands the round its one account, What changed (Rich), guarded like the line', async () => {
    const r = roundContext()
    await runOf(
      'done',
      { line: 'The pages are written.', cannot: null, account: ACCOUNT },
      r.context,
    )
    expect(r.accounts).toEqual([ACCOUNT])
    expect(
      guardOf(
        'done',
        {
          line: 'The pages are written.',
          cannot: null,
          account: 'We changed server.js and the routes.',
        },
        r.context,
      ),
    ).toMatch(/never a file or a path/)
    expect(
      guardOf(
        'done',
        { line: 'The pages are written.', cannot: null, account: 'It works now.' },
        r.context,
      ),
    ).toMatch(/it works/)
  })

  it('FE-32: what cannot be added is handed to the round in its plain words, guarded like the line', async () => {
    const r = roundContext()
    expect(
      await runOf(
        'done',
        {
          line: 'The rest is built.',
          cannot: 'the formatted text box',
          account: ACCOUNT,
        },
        r.context,
      ),
    ).toMatchObject({ stop: { kind: 'done', line: 'The rest is built.' } })
    expect(r.cannot).toEqual(['the formatted text box'])
    expect(
      guardOf(
        'done',
        {
          line: 'The rest is built.',
          cannot: 'the npm package marked',
          account: ACCOUNT,
        },
        r.context,
      ),
    ).not.toBeNull()
  })
})

describe("the lead's view (Decision 3)", () => {
  const view = (files: { path: string; content: string }[]): LeadView => ({
    slug: 'reading-responses',
    plan: '# Reading responses\n\n## Who gets in\nAnyone with a CWL.\n',
    stories: null,
    pack: `# node-ts-mongo@1 — knowledge pack\n${'The stack is fixed. '.repeat(575)}`,
    paths: ['server.js', 'routes/a.js', 'routes/b.js', 'routes/c.js'],
    files,
    packages: [],
    cap: VIEW_CAP,
    step: 'pages',
    tries: { build: 0, draft: 0, conflict: 0 },
    last: { kind: 'commit', report: 'Committed 23ed148: added routes/posts.js.' },
    committed: [],
    unfixed: null,
    messages: ['Can a late post still count?'],
    failures: [],
    proposal: null,
    settled: false,
    asked: [],
    change: null,
    fix: null,
    description: null,
  })

  it('holds what it must do, a line each, straight after the plan; without a list, nothing is said of one', () => {
    const sent = (input: LeadView) => lead.brief(input).map((m) => m.content)[0]!
    const list = '# X: what we agreed it does\n\n- S1. Post one response a week.\n'
    expect(sent({ ...view([]), stories: list })).toContain(
      [
        'Anyone with a CWL.\n',
        "What it must do, a line each (docs/stories.md). Before you answer done, check that the code does each one. Where the person's later words differ, the later words win.",
        list,
      ].join('\n'),
    )
    expect(sent(view([]))).not.toContain('docs/stories.md')
  })

  it('gives up a file, and never the list, when room is short', () => {
    const line = '- S1. Post one response a week.'
    const stories = Array(60).fill(line).join('\n')
    const user = lead
      .brief({
        ...view([{ path: 'routes/a.js', content: 'x'.repeat(33_000) }]),
        stories,
      })
      .map((m) => m.content)
      .join('')
    expect(user).toContain(stories)
    expect(user).toContain('not shown for want of room: routes/a.js.')
  })

  describe('a long plan (Rich, 2026-12-22: no working limit on one)', () => {
    const LONG = Array.from(
      { length: 400 },
      (_, n) => `Rule ${n}: ${'a student sees why. '.repeat(5)}`,
    ).join('\n')
    const stories = Array.from(
      { length: 90 },
      (_, n) => `- S${n + 1}. ${'Somebody can see it happen. '.repeat(4)}`,
    ).join('\n')
    const sent = (input: LeadView) => lead.brief(input).map((m) => m.content)[0]!
    /** Files as a real app's working set (sitting 6): about 65,000 characters. */
    const files = Array.from({ length: 5 }, (_, n) => ({
      path: `routes/${n}.js`,
      content: String(n).repeat(13_000),
    }))

    it('is whole on the capable model, and takes no room from the app’s own files', () => {
      expect(LONG.length).toBeGreaterThan(40_000)
      const input = { ...view(files), plan: LONG, stories, cap: CAPABLE_VIEW_CAP }
      const user = sent(input)
      expect(user).toContain(LONG)
      expect(user).toContain(stories)
      for (const file of files) expect(user).toContain(file.content)
      expect(user).not.toContain('not shown for want of room')
    })

    it('on a smaller model shows the first part of each, says it is not all, and how to read the rest', () => {
      const user = sent({ ...view(files.slice(0, 1)), plan: LONG, stories })
      const [plans, lists] = [partsOf(LONG), partsOf(stories)]
      expect(user).toContain(plans[0]!)
      expect(user).not.toContain(plans[1]!)
      expect(user).toContain(lists[0]!)
      expect(user).toContain(
        `That is part 1 of ${plans.length} of docs/plan.md, which is too long to show whole here. Read the rest before you build what it covers: docs/plan.md:2 to docs/plan.md:${plans.length}, each a path you can read.`,
      )
      expect(user).toContain('docs/stories.md:2')
      expect(user.length + lead.instructions.length).toBeLessThanOrEqual(VIEW_CAP)
    })

    it('and leaves room for a part it read, which is shown', () => {
      const part = { path: 'docs/plan.md:2', content: partsOf(LONG)[1]! }
      expect(sent({ ...view([part]), plan: LONG, stories })).toContain(part.content)
    })

    it('its parts are the whole of it, none longer than a view has room for, cut between lines', () => {
      const parts = partsOf(LONG)
      expect(parts.join('')).toBe(LONG)
      expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(4_000)
      expect(parts.slice(0, -1).every((p) => p.endsWith('\n'))).toBe(true)
      // One line longer than a part is cut between words.
      const one = 'word '.repeat(3_000)
      expect(partsOf(one).join('')).toBe(one)
      expect(partsOf(one)[0]!.endsWith(' ')).toBe(true)
      expect(partsOf('x'.repeat(9_000)).join('')).toBe('x'.repeat(9_000))
    })

    it('a change’s long part is named, and read where the plan is: never said cut', () => {
      const user = sent({
        ...view([]),
        plan: LONG,
        cap: CAPABLE_VIEW_CAP,
        change: {
          asked: ['Also a count.'],
          parts: [`What you see: ${'z'.repeat(5_000)}`, 'AI: None.'],
          lines: [`S2. ${'w'.repeat(5_000)}`],
          attribute: null,
        },
      })
      expect(user).toContain(
        '- What you see: it is long, and is in docs/plan.md as it now reads',
      )
      expect(user).toContain('- AI: None.')
      expect(user).toContain(
        '- S2. it is long, and is in docs/stories.md as it now reads',
      )
      expect(user).not.toContain('zzz')
    })
  })

  describe('what they first wrote, on a first build', () => {
    const HEADING =
      'What they first wrote, in their words. Where the plan differs, the plan wins, and what the plan leaves out was left out on purpose:'
    const NOT_ALL =
      'That is not all of what they wrote: the rest is not shown here, and the plan holds what was agreed.'
    const list = '# X: what we agreed it does\n\n- S1. Post one response a week.\n'
    const SHORT =
      'A page where my students post a response each week.\nIt closes on Fridays.'
    /** As long as a first description may be: 40,000 characters. */
    const WHOLE = 'every week '.repeat(4_000).slice(0, 40_000)
    const sent = (input: LeadView) => lead.brief(input).map((m) => m.content)[0]!
    const size = (input: LeadView) => lead.instructions.length + sent(input).length
    const files = Array.from({ length: 5 }, (_, n) => ({
      path: `routes/${n}.js`,
      content: String(n).repeat(13_000),
    }))

    it('is put just after the plan and the list, whole, before the pack', () => {
      const input = { ...view([]), stories: list, description: SHORT }
      expect(sent(input)).toContain(
        [list, '', HEADING, SHORT, '', 'How an app on this blueprint'].join('\n'),
      )
      expect(sent({ ...view([]), description: SHORT })).toContain(
        [view([]).plan, '', HEADING, SHORT, ''].join('\n'),
      )
    })

    it('says nothing when there is none', () => {
      for (const description of [null, '', '  \n '])
        expect(sent({ ...view([]), description })).not.toContain(HEADING)
    })

    it('is whole on the capable model at 40,000 characters, and takes no room from the app’s own files', () => {
      expect(WHOLE.length).toBe(40_000)
      // Files that nearly fill the view: were theirs taken from their room, one would be left out.
      const without = { ...view(files), cap: CAPABLE_VIEW_CAP }
      const spare = CAPABLE_VIEW_CAP - size(without)
      const full = [
        ...files,
        { path: 'routes/last.js', content: 'y'.repeat(spare - 400) },
      ]
      for (const description of [null, WHOLE]) {
        const user = sent({ ...without, files: full, description })
        for (const file of full) expect(user).toContain(file.content)
        expect(user).not.toContain('not shown for want of room')
        if (description !== null) {
          expect(user).toContain(`${HEADING}\n${WHOLE}\n`)
          expect(user).not.toContain(NOT_ALL)
        }
      }
    })

    it('on a smaller model is whole when it fits its small room', () => {
      const description = 'word '.repeat(800)
      expect(description.length).toBe(4_000)
      const user = sent({ ...view([]), description })
      expect(user).toContain(`${HEADING}\n${description}\n`)
      expect(user).not.toContain(NOT_ALL)
    })

    it('on a smaller model else shows its first part, cut at the end of a word, and says it is not all', () => {
      const plan = 'A rule of the plan. '.repeat(3_000)
      const stories = '- S1. Somebody can see it happen.\n'.repeat(400)
      const part = { path: 'docs/plan.md:2', content: partsOf(plan)[1]! }
      const input = { ...view([part]), plan, stories, description: WHOLE }
      const user = sent(input)
      const shown = user.split(`${HEADING}\n`)[1]!.split(`\n${NOT_ALL}\n`)[0]!
      expect(shown.length).toBeGreaterThan(3_900)
      expect(shown.length).toBeLessThanOrEqual(4_000)
      expect(WHOLE.startsWith(shown)).toBe(true)
      // A word ends where it is cut: what follows in theirs is a space.
      expect(WHOLE[shown.length]).toBe(' ')
      expect(shown.endsWith(' ')).toBe(false)
      // Never read by a path: it is no file of the app's.
      expect(user).not.toMatch(/description[^\n]*:2/)
      expect(user).toContain(partsOf(plan)[0]!)
      expect(user).toContain(partsOf(stories)[0]!)
      expect(user).toContain(input.pack)
      expect(user).toContain(part.content)
      expect(size(input)).toBeLessThanOrEqual(VIEW_CAP)
    })

    /** A smaller model's brief with a big proposal, a long last report and a file just read. */
    const crowded = (proposal: number, description: string | null): LeadView => ({
      ...view([{ path: 'routes/a.js', content: 'a'.repeat(6_000) }]),
      last: { kind: 'commit', report: 'r'.repeat(12_000) },
      proposal: {
        summary: 'Only you can see every response.',
        changes: [{ op: 'write', path: 'auth/staff.js', content: 'p'.repeat(proposal) }],
      },
      description,
    })
    const theirs = (user: string) =>
      user.split(`${HEADING}\n`)[1]?.split(/\n(?:That is not all|\nHow an app)/)[0]

    it('on a smaller model takes only what is left: never past the cap, never the file just read', () => {
      const rooms: number[] = []
      for (let proposal = 0; proposal <= 23_000; proposal += 50) {
        const [without, input] = [crowded(proposal, null), crowded(proposal, WHOLE)]
        const user = sent(input)
        if (size(without) <= VIEW_CAP) expect(size(input)).toBeLessThanOrEqual(VIEW_CAP)
        if (sent(without).includes(without.files[0]!.content))
          expect(user).toContain(without.files[0]!.content)
        const shown = theirs(user)
        if (shown === undefined) expect(user).not.toContain(NOT_ALL)
        else expect(user).toContain(NOT_ALL)
        rooms.push(shown?.length ?? 0)
      }
      // All of its room, then less of it, then none: never a scrap too short to use.
      expect(rooms[0]).toBeGreaterThan(3_900)
      expect(rooms.some((n) => n > 0 && n < 3_000)).toBe(true)
      expect(rooms.at(-1)).toBe(0)
      expect(rooms.filter((n) => n > 0 && n < 150)).toEqual([])
    })

    it('on a smaller model with no room left says nothing of theirs, short as it is or long', () => {
      for (const description of [SHORT, WHOLE])
        expect(sent(crowded(23_000, description))).not.toContain(HEADING)
    })

    it('never cuts a character in two', () => {
      const description = `x${'\u{1F600}'.repeat(3_000)}`
      const shown = theirs(sent({ ...view([]), description }))!
      expect(shown.length).toBe(3_999)
      expect(shown).not.toMatch(/\p{Surrogate}/u)
    })

    it('is said on no change and no fix', () => {
      const change = { asked: ['Also a count.'], parts: [], lines: [], attribute: null }
      const fix = {
        environment: 'staging' as const,
        incident: null,
        unread: 'missing' as const,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      }
      for (const piece of [{ change }, { fix }]) {
        const user = sent({ ...view([]), ...piece, description: SHORT })
        expect(user).not.toContain(HEADING)
        expect(user).not.toContain(SHORT)
      }
    })
  })

  it("is told the app's fixed name, which manifest.yaml must keep", () => {
    const user = lead
      .brief(view([]))
      .map((m) => m.content)
      .join('\n')
    expect(user).toContain(
      "The app's name in manifest.yaml is reading-responses. It is its address: never change it.",
    )
  })

  it("W8 (the review's Minor 4): what this round committed is said within its own room, the newest kept and the oldest counted, so it never pushes every file out", () => {
    const committed = Array.from({ length: 120 }, (_, i) => ({
      sha: `${String(i).padStart(3, '0')}`.padEnd(40, 'a'),
      account: `Commit number ${i}, ${'a long account of what changed '.repeat(5)}`,
      changes: [{ op: 'write' as const, path: `routes/r${i}.js` }],
    }))
    const user = lead
      .brief({ ...view([{ path: 'server.js', content: '// the server' }]), committed })
      .map((m) => m.content)
      .join('\n')
    const section = user.slice(
      user.indexOf('What you have committed this round'),
      user.indexOf('Files you have read'),
    )
    expect(section.length).toBeLessThanOrEqual(4_200)
    expect(section).toContain('- 119aaaa: Commit number 119,')
    expect(section).not.toContain('Commit number 0,')
    expect(section).toMatch(/^- and \d+ earlier commits$/m)
    expect(user).toContain('--- server.js\n// the server')
  })

  it('what it asked and what we went on with, and a settled proposal, are said; neither when there is none', () => {
    const user = lead
      .brief({
        ...view([]),
        settled: true,
        asked: [
          { ask: 'When do posts close?', wentWith: 'No deadline until you give one.' },
          { ask: 'The key for the library catalogue', wentWith: null },
        ],
      })
      .map((m) => m.content)
      .join('\n')
    expect(user).toMatch(/What you have asked this round/)
    expect(user).toContain(
      'When do posts close? We went on with: No deadline until you give one.',
    )
    expect(user).toContain('The key for the library catalogue (waiting for their answer)')
    expect(user).toMatch(/specialist's proposal is committed/i)
    const none = lead
      .brief(view([]))
      .map((m) => m.content)
      .join('\n')
    expect(none).not.toMatch(/What you have asked this round|proposal is committed/)
  })

  it("the specialist's proposal has its own section, whole, beside a read; the files give way first; none, no section", () => {
    const proposal = {
      summary: 'Only you and your TA see every response.',
      changes: [
        {
          op: 'write' as const,
          path: 'config/staff.json',
          content: '{"puids":["ins000001"],"emails":["sam.lee@ubc.ca"]}',
        },
        {
          op: 'write' as const,
          path: 'server.js',
          content: `// server.js\n${'s'.repeat(9_000)}\n`,
        },
      ],
    }
    const files = ['routes/c.js', 'routes/b.js'].map((path, i) => ({
      path,
      content: `// ${path}\n${String(i).repeat(15_000)}\n`,
    }))
    const input: LeadView = {
      ...view(files),
      last: { kind: 'read', report: 'Read routes/c.js, routes/b.js.' },
      proposal,
    }
    const messages = [
      { role: 'system', content: lead.instructions },
      ...lead.brief(input),
    ]
    expect(messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(
      VIEW_CAP,
    )
    const user = lead
      .brief(input)
      .map((m) => m.content)
      .join('\n')
    expect(user).toMatch(/proposal, not yet committed/i)
    expect(user).toContain(proposal.summary)
    for (const change of proposal.changes) expect(user).toContain(change.content)
    expect(user).toContain(
      'Read or written, and not shown for want of room: routes/b.js.',
    )
    const none = lead
      .brief(view(files))
      .map((m) => m.content)
      .join('\n')
    expect(none).not.toMatch(/not yet committed/i)
  })

  it('keeps everything the lead is sent to VIEW_CAP; the plan and the pack whole; the file left out is one line', () => {
    const files = ['routes/c.js', 'routes/b.js', 'routes/a.js'].map((path, i) => ({
      path,
      content: `// ${path}\n${String(i).repeat(15_000)}\n`,
    }))
    const input = view(files)
    const messages = [
      { role: 'system', content: lead.instructions },
      ...lead.brief(input),
    ]
    const size = messages.reduce((n, m) => n + m.content.length, 0)
    expect(VIEW_CAP).toBe(48_000)
    expect(size).toBeLessThanOrEqual(VIEW_CAP)
    const user = lead
      .brief(input)
      .map((m) => m.content)
      .join('\n')
    expect(user).toContain(input.plan)
    expect(user).toContain(input.pack)
    expect(user).toContain(files[0]!.content)
    expect(user).toContain(
      'Read or written, and not shown for want of room: routes/a.js.',
    )
    expect(user).not.toMatch(/read it alone/)
    expect(user).toContain('Can a late post still count?')
    expect(user).toContain('Committed 23ed148')
  })

  it('what an app has installed is counted: a file has that much less room, to the character (Task 8)', () => {
    /** The longest file shown whole. */
    const room = (packages: string[]) => {
      const shown = (size: number) => {
        const input = { ...view([{ path: 'a.js', content: 'y'.repeat(size) }]), packages }
        return lead.brief(input)[0]!.content.includes('--- a.js')
      }
      let [least, most] = [0, VIEW_CAP]
      while (least < most) {
        const size = Math.ceil((least + most) / 2)
        if (shown(size)) least = size
        else most = size - 1
      }
      return least
    }
    const packages = ['ubc-manifest-signin', 'ubc-manifest-live']
    const told = lead.told!({ ...view([]), packages })
    expect(room([])).toBeGreaterThan(0)
    expect(room([]) - room(packages)).toBe(told.length - LEAD_PROMPT.length)
  })

  it('the capable model’s view holds an app’s working set whole (sitting 6’s real walk: ~65,000 characters of files); 48,000 names what it leaves out, every one (Rich)', () => {
    const files = [
      'server.js',
      'auth/ubcshib.js',
      'public/index.html',
      'public/app.js',
      'ai/llm.js',
    ].map((path, i) => ({ path, content: `// ${path}\n${String(i).repeat(13_000)}\n` }))
    const sent = (input: LeadView) =>
      [{ role: 'system', content: lead.instructions }, ...lead.brief(input)].reduce(
        (n, m) => n + m.content.length,
        0,
      )
    const capable = { ...view(files), cap: CAPABLE_VIEW_CAP }
    const whole = lead
      .brief(capable)
      .map((m) => m.content)
      .join('\n')
    expect(CAPABLE_VIEW_CAP).toBe(120_000)
    for (const file of files) expect(whole).toContain(file.content)
    expect(whole).not.toMatch(/not shown for want of room/)
    expect(sent(capable)).toBeLessThanOrEqual(CAPABLE_VIEW_CAP)
    const small = lead
      .brief(view(files))
      .map((m) => m.content)
      .join('\n')
    expect(sent(view(files))).toBeLessThanOrEqual(VIEW_CAP)
    const left =
      /Read or written, and not shown for want of room: ([^.]+(?:\.[a-z]+)?(?:, [^,.]+\.[a-z]+)*)\./.exec(
        small,
      )?.[1]
    const shownWhole = files.filter((f) => small.includes(f.content)).map((f) => f.path)
    expect(shownWhole.length).toBeGreaterThan(0)
    expect(left?.split(', ')).toEqual(
      files.map((f) => f.path).filter((p) => !shownWhole.includes(p)),
    )
  })

  const INCIDENT = {
    exitReason: 'the process exited with code 1',
    failedCheck: 'readiness: GET /healthz, no answer after 87 attempts',
    logTail: "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/count.js'",
    prompt: 'The app could not start: a module it imports is missing.',
    diffSinceHealthy: '+ import ./count.js',
  }
  const said = (input: LeadView) =>
    lead
      .brief(input)
      .map((m) => m.content)
      .join('\n')

  it('a change round: their words, the parts it changed as they now read, and the change paragraph (F4 Decision 9)', () => {
    const user = said({
      ...view([]),
      change: {
        asked: ['Also show a word count on each response.'],
        parts: [
          'What students see: One page listing the weeks. Each response shows its words.',
        ],
        attribute: null,
        lines: [],
      },
    })
    expect(user).toMatch(/The change we agreed/)
    expect(user).toContain('- "Also show a word count on each response."')
    expect(user).toContain(
      '- What students see: One page listing the weeks. Each response shows its words.',
    )
    expect(user).toContain(CHANGE_PARAGRAPH)
    // m167: a change from anywhere but [Take it out] names no detail.
    expect(user).not.toMatch(/auth\.attributes/)
  })

  it("m167: a change from [Take it out] names the detail it stops asking UBC for, as manifest.yaml's auth.attributes names it", () => {
    const user = said({
      ...view([]),
      change: {
        asked: ['Stop asking UBC for their first name: nothing in the app uses it.'],
        parts: [],
        attribute: 'givenName',
        lines: [],
      },
    })
    expect(user).toMatch(/stops asking UBC for[^\n]*auth\.attributes[^\n]*: givenName$/im)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it('a fix round: what the platform recorded where it did not start, and the change paragraph', () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'staging',
        incident: INCIDENT,
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/did not start on the trying-out address/)
    for (const value of Object.values(INCIDENT)) expect(user).toContain(value)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it('a fix of a start on the live address says the live address, never trying-out (F5 Decision 13)', () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: INCIDENT,
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/did not start on the live address/)
    expect(user).not.toMatch(/trying-out/)
    for (const value of Object.values(INCIDENT)) expect(user).toContain(value)
    expect(user).toContain(CHANGE_PARAGRAPH)
    const unread = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: 'high',
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(unread).toMatch(/did not start on the live address/)
    expect(unread).toMatch(/cannot read why/i)
    expect(unread).not.toMatch(/trying-out/)
  })

  it("a fix whose record the platform keeps to the person (a high or very-high app's): only that it did not start, and why we cannot read it, in U1's names", () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'staging',
        incident: null,
        unread: 'high',
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/did not start on the trying-out address/)
    expect(user).toMatch(/cannot read why/i)
    expect(user).toMatch(/whose data is high or very-high/)
    expect(user).not.toMatch(/confidential/i)
    expect(user).not.toMatch(/exited|readiness/)
  })

  it("a dry run's fix: what the sign-in answered, the details asked for and carried, and never that it did not start (F5 Task 7)", () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: null,
        dryRun: {
          signInStatus: null,
          attributesReleased: [],
          attributesAsked: ['ubcEduCwlPuid', 'mail'],
        },
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/dry run on the live setup did not sign anyone in/)
    expect(user).toMatch(/No sign-in was completed/)
    // Nothing says the sign-in is at fault: the app may never have started (the review's I-A).
    expect(user).toMatch(/may not have started, or its sign-in may have failed/)
    expect(user).not.toMatch(/Look for what in the app's sign-in would cause that/)
    expect(user).toContain('The details the sign-in carried: none')
    expect(user).toContain('Asked for and never carried: ubcEduCwlPuid, mail')
    expect(user).not.toMatch(/did not start|cannot read why/)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it("a dry run's fix also names the details carried and never asked for (minors m40), and says nothing of either kind it does not have", () => {
    const dryRun = (attributesReleased: string[], attributesAsked: string[]) =>
      said({
        ...view([]),
        fix: {
          environment: 'production',
          incident: null,
          unread: null,
          dryRun: { signInStatus: 302, attributesReleased, attributesAsked },
          outage: null,
          loadRehearsal: null,
        },
      })
    const both = dryRun(['mail', 'givenName'], ['mail', 'ubcEduCwlPuid'])
    expect(both).toContain('Asked for and never carried: ubcEduCwlPuid')
    expect(both).toContain('Carried and never asked for: givenName')
    const same = dryRun(['mail'], ['mail'])
    expect(same).not.toMatch(/never carried|never asked for/)
  })

  it("m280: a load rehearsal's fix: the test with everyone at once didn't keep up on the trying-out address, the platform's reason, and where to look; never that it did not start", () => {
    const reason = '66.6% of requests were answered (12990 of 19500); the mark is 99%'
    const user = said({
      ...view([]),
      fix: {
        environment: 'staging',
        incident: null,
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: { reason },
      },
    })
    expect(user).toMatch(/test with everyone at once did not keep up/)
    expect(user).toMatch(/trying-out address/)
    expect(user).toContain(`What Manifest measured, in its words: ${reason}`)
    expect(user).toMatch(/many people arrive at once/)
    expect(user).toMatch(/If nothing in the code does, change nothing/)
    expect(user).not.toMatch(/did not start|cannot read why|dry run|live address/)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it("an outage's fix: the live address stopped answering, when, that nothing records why and nothing it wrote can be read; look in the code (F6 Decision 9)", () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: null,
        dryRun: null,
        outage: { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' },
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/stopped answering on its live address/)
    expect(user).toContain(
      'between 2026-10-01T17:03:00.000Z and 2026-10-01T17:07:00.000Z',
    )
    expect(user).toMatch(/no record of why/)
    expect(user).toMatch(/nothing it wrote while it ran can be read/)
    expect(user).toMatch(/Look in the code/)
    expect(user).not.toMatch(/did not start|cannot read why|dry run/)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it('m198: an outage’s fix with its exit’s record: what Manifest recorded, never "no record"; unread at high, said so', () => {
    const outage = { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' }
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: {
          exitReason: 'the process exited with code 137',
          failedCheck: 'liveness: GET /healthz',
          logTail: 'FATAL ERROR: JavaScript heap out of memory',
          prompt: 'The application ran out of memory.',
          diffSinceHealthy: 'nothing',
        },
        unread: null,
        dryRun: null,
        outage,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/stopped answering on its live address/)
    expect(user).toMatch(/Manifest saw it stop, and recorded this:/)
    expect(user).toContain('FATAL ERROR: JavaScript heap out of memory')
    expect(user).not.toMatch(/no record of why|did not start/)
    const unread = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: 'high',
        dryRun: null,
        outage,
        loadRehearsal: null,
      },
    })
    expect(unread).toMatch(/Manifest saw it stop, but we cannot read its record/)
    expect(unread).not.toMatch(/no record of why/)
  })

  it('a first round has no change and no fix, and no change paragraph', () => {
    const user = said(view([]))
    expect(user).not.toMatch(
      /The change we agreed|did not start on the trying-out address/,
    )
    expect(user).not.toContain(CHANGE_PARAGRAPH)
  })

  it('a change and a fix of any size keep everything the lead is sent to VIEW_CAP', () => {
    const huge = 'x'.repeat(30_000)
    const input: LeadView = {
      ...view([{ path: 'server.js', content: 's'.repeat(10_000) }]),
      change: { asked: [huge], parts: [huge], attribute: null, lines: [] },
      fix: {
        environment: 'production',
        incident: { ...INCIDENT, logTail: huge, prompt: huge, diffSinceHealthy: huge },
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    }
    const messages = [
      { role: 'system', content: lead.instructions },
      ...lead.brief(input),
    ]
    expect(messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(
      VIEW_CAP,
    )
    expect(said(input)).toContain(input.plan)
  })

  it('never carries a token or a key, whatever the context holds', () => {
    const user = JSON.stringify(
      lead.brief(view([{ path: 'server.js', content: FILES['server.js']! }])),
    )
    expect(user).not.toMatch(/mft_|sk-/)
  })
})

describe('the CWL specialist (Decision 13)', () => {
  const brief: CwlBrief = {
    plan: {
      whoGetsIn: 'Anyone with a CWL.',
      youSee: 'Every response.',
      studentsSee: 'Their own.',
    },
    staff: { instructorPuid: 'ins000001', emails: ['sam.lee@ubc.ca'] },
    files: [{ path: 'server.js', content: FILES['server.js']! }],
    signin: false,
  }
  const answer = (staff: unknown) => ({
    changes: [
      { op: 'write', path: 'config/staff.json', content: JSON.stringify(staff) },
      { op: 'write', path: 'auth/staff.js', content: 'export function staffOnly() {}\n' },
    ],
    summary: 'Only you and the people you named can see every response.',
  })

  it("writes config/staff.json with exactly the instructor's PUID and the brief's emails", async () => {
    const good = answer({ puids: ['ins000001'], emails: ['sam.lee@ubc.ca'] })
    expect(await askAgent(cwl, scripted({ cwl: [good] }), brief)).toEqual(good)
  })

  it.each([
    ['another PUID', { puids: ['ins000001', 'stu000009'], emails: ['sam.lee@ubc.ca'] }],
    [
      'an email nobody named',
      { puids: ['ins000001'], emails: ['sam.lee@ubc.ca', 'x@y.ca'] },
    ],
    ['a named email left out', { puids: ['ins000001'], emails: [] }],
    [
      'a PUID that is a number',
      { puids: [12345678], emails: ['sam.lee@ubc.ca'] },
      '12345678',
    ],
  ])('refuses an answer with %s', async (_, staff, own = 'ins000001') => {
    const error = await askAgent(cwl, scripted({ cwl: [answer(staff), answer(staff)] }), {
      ...brief,
      staff: { ...brief.staff, instructorPuid: own },
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ModelError)
    expect((error as ModelError).code).toBe('MODEL_ANSWER_INVALID')
  })

  it('refuses an answer with no config/staff.json at all', async () => {
    const none = {
      changes: [{ op: 'write', path: 'auth/staff.js', content: 'x' }],
      summary: 's',
    }
    const error = await askAgent(cwl, scripted({ cwl: [none, none] }), brief).catch(
      (e: unknown) => e,
    )
    expect((error as ModelError).code).toBe('MODEL_ANSWER_INVALID')
  })

  it("is briefed with the plan, the staff, and the app's files, and knows what the blueprint gives", async () => {
    const model = scripted({
      cwl: [answer({ puids: ['ins000001'], emails: ['sam.lee@ubc.ca'] })],
    })
    await askAgent(cwl, model, brief)
    const [system, user] = model.calls[0]!.messages
    expect(system?.content).toMatch(/req\.user\.user/)
    expect(system?.content).toMatch(/ubcEduCwlPuid/)
    expect(system?.content).toMatch(/\/healthz/)
    expect(user?.content).toContain('ins000001')
    expect(user?.content).toContain('sam.lee@ubc.ca')
    expect(user?.content).toContain(FILES['server.js'])
  })
})

describe('the CWL specialist, for an app with sign-in installed (Task 8)', () => {
  const SERVER = [
    "import { createSignin } from 'ubc-manifest-signin'",
    'const signin = createSignin({ client, staff })',
    'signin.mount(app)',
    '',
  ].join('\n')
  const brief: CwlBrief = {
    plan: { whoGetsIn: 'Anyone with a CWL.', youSee: 'All.', studentsSee: 'Theirs.' },
    staff: { instructorPuid: 'ins000001', emails: ['sam.lee@ubc.ca'] },
    files: [{ path: 'server.js', content: SERVER }],
    signin: true,
  }
  const STAFF = {
    op: 'write' as const,
    path: 'config/staff.json',
    content: '{"puids":["ins000001"],"emails":["sam.lee@ubc.ca"]}',
  }
  const write = (path: string, content: string) => ({
    op: 'write' as const,
    path,
    content,
  })
  const answer = (...changes: Change[]) => ({
    changes: [STAFF, ...changes],
    summary: 's',
  })
  const GUARDED = answer(
    write('server.js', `${SERVER}app.get('/all', signin.requireStaff, all)\n`),
  )

  it('is told to use it, and nothing of how an app without it signs people in', async () => {
    const model = scripted({ cwl: [GUARDED] })
    expect(await askAgent(cwl, model, brief)).toEqual(GUARDED)
    const system = model.calls[0]!.messages[0]!.content
    for (const said of [
      'createSignin',
      'signin.mount(app)',
      'signin.requireStaff',
      'signin.requireOwner',
      'signin.helpers',
      'config/staff.json',
      'ubcEduCwlPuid and mail',
      'lower-case',
      '/healthz',
    ])
      expect(system).toContain(said)
    expect(system).toMatch(/never write a staff check, a session or a sign-in route/i)
    expect(system).toMatch(/never compare emails/i)
    expect(system).not.toMatch(/req\.user|passport|bridge|readFileSync|middleware/)
    expect(system).not.toContain('ubc-manifest-live')
  })

  it.each<[string, Change, RegExp]>([
    ['writes under auth/', write('auth/staff.js', 'x'), /auth\//],
    [
      'no longer mounts sign-in',
      write('server.js', SERVER.replace('signin.mount(app)', '')),
      /signin\.mount\(app\)/,
    ],
    [
      'comments it out',
      write('server.js', SERVER.replace('signin.mount', '// signin.mount')),
      /signin\.mount\(app\)/,
    ],
    [
      'puts it in a block comment',
      write(
        'server.js',
        SERVER.replace('signin.mount(app)', '/*\nsignin.mount(app)\n*/'),
      ),
      /signin\.mount\(app\)/,
    ],
    ['deletes server.js', { op: 'delete', path: 'server.js' }, /signin\.mount\(app\)/],
  ])('one that %s is sent back once, with the reason', async (_, change, reason) => {
    const model = scripted({ cwl: [answer(change), GUARDED] })
    // The first is refused, and the second is what is answered.
    expect(await askAgent(cwl, model, brief)).toEqual(GUARDED)
    expect(cwl.check!(brief)(answer(change))).toMatch(reason)
    // An app without it is held to neither.
    expect(cwl.check!({ ...brief, signin: false })(answer(change))).toBeNull()
  })

  it('a server.js that never mounted it by that name is not judged', () => {
    const other = SERVER.replaceAll('signin.mount', 'who.mount')
    expect(
      cwl.check!({ ...brief, files: [{ path: 'server.js', content: other }] })(
        answer(write('server.js', `${other}// more\n`)),
      ),
    ).toBeNull()
  })

  const staffed = (emails: string[], puids = ['ins000001']) => ({
    changes: [{ ...STAFF, content: JSON.stringify({ puids, emails }) }],
    summary: 's',
  })
  const SAM = 'sam.lee@ubc.ca'
  const JO = 'jo.park@ubc.ca'
  const present = (content: string): CwlBrief => ({
    ...brief,
    files: [...brief.files, { path: 'config/staff.json', content }],
  })
  const WITH_JO = present('{"puids":["ins000001"],"emails":["Jo.Park@ubc.ca"]}')

  it.each<[string, CwlBrief, ReturnType<typeof staffed>, RegExp | null]>([
    ['keeps a helper already there', WITH_JO, staffed([SAM, JO]), null],
    ['takes one off', WITH_JO, staffed([SAM]), null],
    ['leaves out one they named', WITH_JO, staffed([JO]), /named/],
    ['adds one nobody named', WITH_JO, staffed([SAM, 'x@y.ca']), /neither named/],
    ['keeps one who is not there', brief, staffed([SAM, JO]), /neither named/],
    ['has a present file it cannot read', present('{'), staffed([SAM, JO]), /neither/],
    [
      'changes the PUID',
      WITH_JO,
      staffed([SAM, JO], ['stu000009']),
      /takes an owner off/,
    ],
    ['is of an older app', { ...WITH_JO, signin: false }, staffed([SAM, JO]), /emails/],
  ])('staff: one that %s', (_, its, answered, reason) => {
    const said = cwl.check!(its)(answered as never)
    if (reason === null) expect(said).toBeNull()
    else expect(said).toMatch(reason)
  })

  const OWNER = 'ins000009'
  const OWNED = present(`{"puids":["${OWNER}"],"emails":[]}`)
  it.each<[string, CwlBrief, unknown, RegExp | null]>([
    ['keeps the first instructor and adds who asks', OWNED, [OWNER, 'ins000001'], null],
    ['drops an owner', OWNED, ['ins000001'], /a change never takes an owner off/],
    ['leaves out who asks', OWNED, [OWNER], /the instructor's PUID/],
    ['adds a stranger', OWNED, [OWNER, 'ins000001', 'stu000009'], /PUIDs other than/],
    ['hides one in a list', OWNED, [[OWNER], 'ins000001'], /list of strings/],
    ['is a first build', present('{"puids":[],"emails":[]}'), ['ins000001'], null],
    [
      'is a first build, with a stranger',
      brief,
      ['ins000001', OWNER],
      /PUIDs other than/,
    ],
    [
      'is of an older app, and keeps one',
      { ...OWNED, signin: false },
      [OWNER, 'ins000001'],
      /PUIDs other than the instructor's alone/,
    ],
    ['is of an older app', { ...OWNED, signin: false }, ['ins000001'], null],
  ])('owners: one that %s', (_, its, puids, reason) => {
    const said = cwl.check!(its)(staffed([SAM], puids as string[]) as never)
    if (reason === null) expect(said).toBeNull()
    else {
      expect(said).toMatch(reason)
      expect(said).not.toMatch(/ins0|stu0/)
    }
  })

  it('is told to keep the owners already there', () => {
    expect(cwl.told!(brief)).toContain(
      "in puids, the instructor's PUID and every one already there, since a change never takes an owner off;",
    )
  })

  it('is told what the staff file cannot do, and to say who the owner must add or remove in the app', () => {
    const system = cwl.told!(brief)
    for (const said of [
      'and those already there unless what we agreed takes them off',
      'Taking an email out of the file ends the access of somebody named only there: somebody the owner added in the app stays.',
      'Putting one in lets nobody back in whom the owner removed in the app.',
      'Whenever you take somebody off or put them back, the summary also says that the owner must remove or add them in the app too, if that is where it was done.',
    ])
      expect(system).toContain(said)
  })

  it('one wrong in both ways is told both reasons', () => {
    const both = { ...answer(write('auth/staff.js', 'x')), summary: 's' }
    both.changes[0] = staffed([]).changes[0]!
    const said = cwl.check!(brief)(both)
    expect(said).toMatch(/named/)
    expect(said).toMatch(/auth\//)
  })
})

describe('the explaining agent: a failure in one plain sentence (Decision 8, FE-8)', () => {
  const BUILD_WORDS = [
    'BUILD_FAILED: build failed (exit 1): #9 1.076 npm error Options:',
    'npm error `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync. Please update your lock file with `npm install` before continuing',
    'npm error Missing: marked@14.1.0 from lock file',
  ]
  const DRAFT_WORDS = [
    'the process exited with code 1',
    'readiness: GET /healthz on mf-i-c9e0a517:3000 from the edge — the edge last answered 0 after 87 attempt(s)',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/missing.js' imported from /app/server.js",
  ]
  const PLAIN = {
    note: 'A piece it depends on was missing',
    sentence:
      'We asked for a piece the app does not have yet, so it could not be put together.',
  }

  it.each([
    ['a build', 'build' as const, BUILD_WORDS],
    ['a draft', 'draft' as const, DRAFT_WORDS],
  ])(
    'for %s, answers a note and a sentence from the platform’s own words',
    async (_, what, words) => {
      const model = scripted({ explaining: [PLAIN] })
      expect(await askAgent(explaining, model, { what, words })).toEqual(PLAIN)
      const user = model.calls[0]!.messages.at(-1)!.content
      for (const line of words) expect(user).toContain(line)
    },
  )

  it.each([
    [
      'a module name',
      {
        note: 'A piece was missing',
        sentence: 'The app needs marked, which it does not have.',
      },
    ],
    [
      'a path',
      {
        note: 'A file was missing',
        sentence: 'It looked for /app/missing.js and did not find it.',
      },
    ],
    [
      'a code',
      { note: 'ERR_MODULE_NOT_FOUND', sentence: 'Something it loads was not there.' },
    ],
    [
      'machinery',
      { note: 'The container stopped', sentence: 'The container exited with code 1.' },
    ],
    [
      'a package tool',
      { note: 'The install failed', sentence: 'npm could not install everything.' },
    ],
  ])('refuses an answer with %s, and asks again', async (_, bad) => {
    const model = scripted({ explaining: [bad, PLAIN] })
    // The first answer is refused and the model asked again: the second, plain one, is what came back.
    expect(
      await askAgent(explaining, model, { what: 'build', words: BUILD_WORDS }),
    ).toEqual(PLAIN)
    const twice = scripted({ explaining: [bad, bad] })
    const error = await askAgent(explaining, twice, {
      what: 'build',
      words: BUILD_WORDS,
    }).catch((e: unknown) => e)
    expect((error as ModelError).code).toBe('MODEL_ANSWER_INVALID')
    expect(machineryIn(`${PLAIN.note} ${PLAIN.sentence}`)).toEqual([])
  })
})

describe('mock mode: the walk-through answers the three (F2 Decision 7)', () => {
  it('its lead reads, commits and is done, through the same schema and guards, in one run', async () => {
    const r = roundContext()
    const saved: RunState[] = []
    const stop = await run({
      agent: lead,
      tools: leadMoves,
      context: r.context,
      view: (state) => ({
        slug: 'reading-responses',
        plan: '# Reading responses\n',
        stories: null,
        pack: '# pack\n',
        paths: r.context.paths(),
        files: r.kept,
        packages: [],
        cap: VIEW_CAP,
        step: 'pages' as const,
        tries: { build: 0, draft: 0, conflict: 0 },
        last: state.last,
        committed: [],
        unfixed: null,
        messages: [],
        failures: [],
        proposal: null,
        settled: false,
        asked: [],
        change: null,
        fix: null,
        description: null,
      }),
      state: {
        runId: 'run-walk',
        step: 'pages',
        moves: 0,
        last: null,
        sameRefusal: null,
      },
      model: walkthroughModel(),
      maxMoves: 40,
      stopped: () => false,
      save: (s) => saved.push(s),
      trace: storeTrace(openStore(':memory:')),
    })
    expect(stop).toMatchObject({ kind: 'done' })
    expect(saved.map((s) => s.last?.kind)).toEqual(['read', 'commit', 'done'])
    expect(r.commits).toHaveLength(1)
    // Its done carries the round's one account, as the real lead's must.
    expect(r.accounts).toHaveLength(1)
  })

  it('on an app that already has its page (a change), its lead reads the page before it rewrites it (F4 Task 8)', async () => {
    const kept: { path: string; content: string }[] = []
    const r = roundContext({
      paths: () => ['server.js', 'public/weeks.html', 'package.json'],
      keep: (files) => void kept.push(...files),
      known: (change) => kept.some((file) => file.path === change.path),
    })
    const saved: RunState[] = []
    await run({
      agent: lead,
      tools: leadMoves,
      context: r.context,
      view: (state) => ({
        slug: 'reading-responses',
        plan: '# Reading responses\n',
        stories: null,
        pack: '# pack\n',
        paths: r.context.paths(),
        files: kept,
        packages: [],
        cap: VIEW_CAP,
        step: 'pages' as const,
        tries: { build: 0, draft: 0, conflict: 0 },
        last: state.last,
        committed: [],
        unfixed: null,
        messages: [],
        failures: [],
        proposal: null,
        settled: false,
        asked: [],
        change: {
          asked: ['Also show a word count.'],
          parts: [],
          attribute: null,
          lines: [],
        },
        fix: null,
        description: null,
      }),
      state: {
        runId: 'run-walk',
        step: 'pages',
        moves: 0,
        last: null,
        sameRefusal: null,
      },
      model: walkthroughModel(),
      maxMoves: 40,
      stopped: () => false,
      save: (s) => saved.push(s),
      trace: storeTrace(openStore(':memory:')),
    })
    expect(kept.map((f) => f.path)).toContain('public/weeks.html')
    expect(r.commits).toHaveLength(1)
    expect(saved.map((s) => s.last?.kind)).toEqual(['read', 'commit', 'done'])
  })

  it('its CWL specialist writes the brief’s own staff, and its explaining agent is plain', async () => {
    const brief: CwlBrief = {
      plan: { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c' },
      staff: { instructorPuid: 'ins000001', emails: ['sam.lee@ubc.ca'] },
      files: [],
      signin: false,
    }
    const proposed = await askAgent(cwl, walkthroughModel(), brief)
    const staff = proposed.changes.find((c) => c.path === 'config/staff.json')
    expect(JSON.parse((staff as { content: string }).content)).toEqual({
      puids: ['ins000001'],
      emails: ['sam.lee@ubc.ca'],
    })
    // And for an app with sign-in installed, the staff alone (Task 8).
    const installed = await askAgent(cwl, walkthroughModel(), { ...brief, signin: true })
    expect(installed.changes).toEqual([staff])
    // With every owner already there kept, as its check asks.
    const owned = await askAgent(cwl, walkthroughModel(), {
      ...brief,
      signin: true,
      files: [
        {
          path: 'config/staff.json',
          content: '{\n  "puids": ["ins000009"],\n  "emails": []\n}\n',
        },
        { path: 'manifest.yaml', content: 'manifest: 1\n' },
      ],
    })
    expect(JSON.parse((owned.changes[0] as { content: string }).content).puids).toEqual([
      'ins000009',
      'ins000001',
    ])
    const said = await askAgent(explaining, walkthroughModel(), {
      what: 'build',
      words: ['x'],
    })
    expect(guards().words(`${said.note} ${said.sentence}`)).toBeNull()
  })
})
