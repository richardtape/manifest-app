import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import { scripted } from '../../model/scripted.js'
import type { Change } from '../../platform/source.js'
import { askAgent } from '../../runtime/agent.js'
import { cwl, type CwlBrief } from './cwl.js'
import { FILES } from './ours.testing.js'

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
