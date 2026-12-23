import { describe, expect, it } from 'vitest'
import { dumpAll } from '../../store/testing.js'
import type { Optional } from '../../platform/optional.js'
import {
  LIVE,
  LOCK_MARK,
  packageWith,
  PLAIN,
  SIGNIN,
} from '../../platform/optional.testing.js'
import {
  write,
  read,
  commit,
  done,
  viewOf,
  stateOf,
  said,
  leadPrompts,
  startedRound,
  untilStatus,
} from '../testing/harness.js'

describe('FE-32: a piece we cannot install', () => {
  it('a commit guarded for a dependency, then done with what cannot be added: the rest is built, and needs says what', async () => {
    const adds = JSON.stringify({
      name: 'app',
      type: 'module',
      dependencies: { express: '4.22.2', marked: '14.1.0' },
    })
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('package.json', adds)]),
          commit(),
          done('The rest is built.', 'the formatted text box'),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
    expect(leadPrompts(h)[1]).toMatch(/cannot add a package/i)
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'cannot',
      what: 'the formatted text box',
    })
    expect(stateOf(h, id)).toBe('built')
    expect(said(h, id).at(-1)).toMatchObject({
      kind: 'built',
      cannot: 'the formatted text box',
    })
  })
})

describe('a piece the app has only if it needs it (better apps, Task 7)', () => {
  const NEVER_READ =
    /Your last move \(read\): [^\n]*package-lock\.json is never read, and never needs to be/i
  const HAS = { 'package.json': LIVE.packageJson, 'package-lock.json': LIVE.lockfile }

  it("the lead reads the piece's guide after the pack when the app's package.json has it, and never its lockfile", async () => {
    const { h, id } = await startedRound({
      script: { lead: [commit(), done()] },
      autoBuild: true,
      optional: [LIVE],
      files: HAS,
    })
    await untilStatus(h, id, 'done')
    for (const prompt of leadPrompts(h))
      expect(prompt).toContain(
        `The stack is fixed.\n\n## optional/live/SKILL.md\n\n${LIVE.guide}`,
      )
    expect(leadPrompts(h)).toHaveLength(2)
    expect(JSON.stringify(h.model.calls)).not.toContain(LOCK_MARK)
    expect(JSON.stringify(h.frames)).not.toContain(LOCK_MARK)
    expect(JSON.stringify(dumpAll(h.file))).not.toContain(LOCK_MARK)
  })

  it.each([
    [[]],
    [['ubc-manifest-signin']],
    [['ubc-manifest-live']],
    [['ubc-manifest-signin', 'ubc-manifest-live']],
  ])(
    'an app with %j: all the lead is sent names those alone, by guide and by prompt (Task 8)',
    async (packages) => {
      const { h, id } = await startedRound({
        script: { lead: [commit(), done()] },
        autoBuild: true,
        optional: [LIVE],
        installed: [SIGNIN],
        files: { 'package.json': JSON.stringify(packageWith(...packages)) },
      })
      await untilStatus(h, id, 'done')
      const calls = h.model.calls.filter(({ agent }) => agent === 'lead')
      expect(calls).toHaveLength(2)
      for (const { messages } of calls) {
        const sent = messages.map(({ content }) => content).join('\n')
        const signin = packages.includes('ubc-manifest-signin')
        const live = packages.includes('ubc-manifest-live')
        expect(sent.includes('## pieces/signin/SKILL.md')).toBe(signin)
        expect(/roles are installed|requireStaff|manifest-signin/.test(sent)).toBe(signin)
        expect(sent.includes('## optional/live/SKILL.md')).toBe(live)
        expect(sent.includes('Use live updates: never')).toBe(live)
        expect(/live updates|manifest-live/i.test(sent)).toBe(live)
      }
    },
  )

  it.each([
    ['has sign-in installed', packageWith('ubc-manifest-signin'), ['config/staff.json']],
    ['is older', PLAIN, []],
  ])(
    'a helper already in the staff file, whom nobody named in this conversation: the lead may keep them when the app %s (Task 8)',
    async (_, packageJson, landed) => {
      const staff = (...emails: string[]) =>
        write('config/staff.json', JSON.stringify({ puids: ['ins000001'], emails }))
      const kept = staff('jo.park@ubc.ca')
      const { h, id } = await startedRound({
        script: {
          lead: [
            {
              move: {
                kind: 'ask_cwl',
                brief: {
                  whoGetsIn: 'Anyone.',
                  youSee: 'All.',
                  studentsSee: 'Theirs.',
                  namedEmails: [],
                },
              },
            },
            read('config/staff.json'),
            commit([staff('jo.park@ubc.ca', 'x@y.ca')]),
            commit([kept]),
            commit(),
            done(),
          ],
          cwl: [
            {
              changes: [landed.length > 0 ? kept : staff()],
              summary: 'Jo still helps.',
            },
          ],
        },
        autoBuild: true,
        files: {
          'package.json': JSON.stringify(packageJson),
          'config/staff.json': '{"puids":["ins000001"],"emails":["Jo.Park@ubc.ca"]}',
        },
      })
      await untilStatus(h, id, 'done')
      expect(leadPrompts(h)[3]).toMatch(
        landed.length > 0 ? /nobody wrote x@y\.ca/ : /nobody wrote jo\.park@ubc\.ca/,
      )
      expect(h.attempts.flatMap((a) => a.changes.map((c) => c.path))).toEqual([
        ...landed,
        'public/weeks.html',
      ])
    },
  )

  it('a helper our own commit took off is not there any more: a second commit with them is refused (Task 8)', async () => {
    const staff = (...emails: string[]) =>
      write('config/staff.json', JSON.stringify({ puids: ['ins000001'], emails }))
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('config/staff.json'),
          commit([staff()]),
          commit([staff('jo.park@ubc.ca')]),
          done(),
        ],
      },
      autoBuild: true,
      files: {
        'package.json': JSON.stringify(packageWith('ubc-manifest-signin')),
        'config/staff.json': '{"puids":["ins000001"],"emails":["jo.park@ubc.ca"]}',
      },
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[3]).toMatch(/nobody wrote jo\.park@ubc\.ca/)
    expect(h.attempts.map((a) => a.changes)).toEqual([[staff()]])
  })

  it('a co-instructor’s change keeps the first instructor and adds themselves; a commit that drops one is sent back (Task 8)', async () => {
    const staff = (...puids: string[]) =>
      write('config/staff.json', JSON.stringify({ puids, emails: [] }))
    const both = staff('ins000009', 'ins000001')
    const { h, id } = await startedRound({
      script: {
        lead: [
          {
            move: {
              kind: 'ask_cwl',
              brief: {
                whoGetsIn: 'Anyone.',
                youSee: 'All.',
                studentsSee: 'Theirs.',
                namedEmails: [],
              },
            },
          },
          read('config/staff.json'),
          commit([staff('ins000001')]),
          commit([both]),
          done(),
        ],
        // The first drops the first instructor, and is sent back to the specialist.
        cwl: [
          { changes: [staff('ins000001')], summary: 'You run it.' },
          { changes: [both], summary: 'You both run it.' },
        ],
      },
      autoBuild: true,
      files: {
        'package.json': JSON.stringify(packageWith('ubc-manifest-signin')),
        'config/staff.json': '{"puids":["ins000009"],"emails":[]}',
      },
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toContain('You both run it.')
    expect(leadPrompts(h)[3]).toMatch(/a change never takes an owner off/)
    expect(h.attempts.map((a) => a.changes)).toEqual([[both]])
  })

  it('a PUID nobody named never lands: sent back in the round, and the instructor’s own does (Task 8)', async () => {
    const staff = (...puids: string[]) =>
      write('config/staff.json', JSON.stringify({ puids, emails: [] }))
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([staff('ins000001', 'stu000009')]),
          commit([staff('ins000001')]),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toMatch(/only the instructor's own PUID/)
    expect(h.attempts.map((a) => a.changes)).toEqual([[staff('ins000001')]])
  })

  it('the lead asks to read a guide by its path: told it is already shown', async () => {
    const { h, id } = await startedRound({
      script: { lead: [read('optional/live/SKILL.md'), commit(), done()] },
      autoBuild: true,
      optional: [LIVE],
      files: HAS,
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toMatch(
      /Your last move \(read\): Read nothing\. The guide of each piece the app has is already shown/,
    )
  })

  it('an app without it: what the lead is sent is what it is sent when no piece exists', async () => {
    const sent = async (optional: Optional[]) => {
      const { h, id } = await startedRound({
        script: { lead: [commit(), done()] },
        autoBuild: true,
        optional,
      })
      await untilStatus(h, id, 'done')
      return leadPrompts(h)
    }
    const prompts = await sent([LIVE])
    expect(prompts).toEqual(await sent([]))
    expect(prompts.join()).not.toMatch(/ubc-manifest-live|Live updates/)
  })

  it('on an app that has it, the lead still may not write the lockfile, nor change or remove a dependency: each is sent back, and none is committed', async () => {
    const older = LIVE.packageJson.replace('"0.1.0"', '"0.0.9"')
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('package-lock.json', '{}')]),
          commit([write('package.json', older)]),
          commit(),
          commit([write('package.json', JSON.stringify(PLAIN))]),
          done(),
        ],
      },
      autoBuild: true,
      optional: [LIVE],
      files: HAS,
    })
    await untilStatus(h, id, 'done')
    for (const n of [1, 2, 4]) expect(leadPrompts(h)[n]).toMatch(/cannot add a package/i)
    expect(h.attempts.map((a) => a.changes.map((c) => c.path))).toEqual([
      ['public/weeks.html'],
    ])
  })

  it('the lead asks to read the lockfile, alone, beside another file, by a part, and from another folder: told in one line it is never read, nothing of it is fetched, and the other file is', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('package-lock.json'),
          read('package-lock.json', 'routes/weeks.js'),
          read('package-lock.json:1'),
          read('./Package-Lock.json'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
      optional: [LIVE],
      files: {
        ...HAS,
        'package-lock.json:1': LIVE.lockfile,
        './Package-Lock.json': LIVE.lockfile,
      },
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    // The one line reaches it: a read's report is cut to its first.
    for (const n of [1, 2, 3, 4]) expect(prompts[n]).toMatch(NEVER_READ)
    expect(prompts[2]).toContain('--- routes/weeks.js\nexport const weeks = []')
    expect(h.did.filter((did) => /^getFile .*lock/i.test(did))).toEqual([])
    expect(JSON.stringify(h.model.calls)).not.toContain(LOCK_MARK)
    expect(JSON.stringify(dumpAll(h.file))).not.toContain(LOCK_MARK)
  })
})
