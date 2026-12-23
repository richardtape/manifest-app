import { describe, expect, it } from 'vitest'
import { ModelError } from '../../../model/client.js'
import { scripted } from '../../../model/scripted.js'
import { packageWith } from '../../../platform/optional.testing.js'
import { askAgent } from '../../../runtime/agent.js'
import { cwl, CWL_PROMPT } from '../cwl.js'
import { PACKAGE, FILES, roundContext, guardOf, runOf } from '../ours.testing.js'
import { movesOf } from '../tool.js'
import { leadMoves } from './index.js'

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
    const r = roundContext({ packageJson: packageWith('ubc-manifest-signin') })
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
        packageJson: has,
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

describe('what the sign-in specialist is told', () => {
  it('has no most: the plan’s words are the lead’s to pass on whole', () => {
    const long = 'Only you can see it. '.repeat(400)
    const brief = { whoGetsIn: long, youSee: long, studentsSee: long, namedEmails: [] }
    const move = { kind: 'ask_cwl', brief }
    expect(movesOf(leadMoves).safeParse({ move }).success).toBe(true)
  })
})
