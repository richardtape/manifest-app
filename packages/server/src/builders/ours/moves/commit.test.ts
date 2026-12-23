import { describe, expect, it } from 'vitest'
import { packageWith } from '../../../platform/optional.testing.js'
import { CommitRefused, PlatformRefusal } from '../../../platform/refusal.js'
import type { Change } from '../../../platform/source.js'
import {
  SHA,
  NEXT,
  PACKAGE,
  roundContext,
  guardOf,
  runOf,
  commitMove,
} from '../ours.testing.js'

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
        commit: () => Promise.reject(new PlatformRefusal(code, 409)),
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
      const r = roundContext({ personId, members: BOTH, packageJson: has })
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
          packageJson: signin ? packageWith('ubc-manifest-signin') : PACKAGE,
          paths: ['config/staff.json'],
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
