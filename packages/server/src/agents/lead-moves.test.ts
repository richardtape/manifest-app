import { describe, expect, it } from 'vitest'
import { ModelError } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { CommitRefused, PlatformRefusal } from '../platform/refusal.js'
import { packageWith } from '../platform/optional.testing.js'
import type { Change } from '../platform/source.js'
import { askAgent } from '../runtime/agent.js'
import { cwl, CWL_PROMPT } from './cwl.js'
import {
  SHA,
  NEXT,
  PACKAGE,
  FILES,
  roundContext,
  guardOf,
  runOf,
  ACCOUNT,
  commitMove,
} from './building.testing.js'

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
