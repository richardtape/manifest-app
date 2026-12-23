import { describe, expect, it } from 'vitest'
import type { Builder, Desk, Saved } from '../builders/builder.js'
import { ModelError } from '../model/client.js'
import { packageWith } from '../platform/optional.testing.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Change } from '../platform/source.js'
import { dumpAll } from '../store/testing.js'
import {
  ALICE,
  BASE,
  GATEWAY,
  NEW_TOKEN,
  PAGE,
  TOKEN,
  startedRound,
  held,
  until,
  untilStatus,
  viewOf,
  write,
  type H,
  type Options,
} from './testing/harness.js'
import { finished, pretend, SAID, saves } from './testing/pretend.js'

/** A round whose builder does `work` with its desk, once, and stops there. */
async function atTheDesk(
  work: (desk: Desk, h: () => H) => unknown,
  options: Partial<Options> = {},
  is: NonNullable<Parameters<typeof pretend>[1]>['is'] = {},
) {
  const made: { h?: H } = {}
  let failed: unknown
  const { builder } = pretend(
    async ({ desk }) => {
      // The round's first turn comes before the test has the harness.
      await until(
        () => made.h !== undefined,
        () => 'no harness',
      )
      try {
        await work(desk, () => made.h!)
      } catch (error) {
        failed = error
      }
      return { kind: 'limit', reason: null }
    },
    { is },
  )
  const { h, id } = await startedRound({ script: {}, builder, ...options })
  made.h = h
  await untilStatus(h, id, 'needs-you')
  if (failed !== undefined) throw failed
  return { h, id }
}
const PAGES = write('public/weeks.html', PAGE)

describe('save: the only way out, checked by us for every builder', () => {
  it('refuses a secret, a Dockerfile, a changed name, an unnamed helper and a dropped owner, whoever the builder is', async () => {
    const SECRET = `mft_${'a'.repeat(24)}`
    const staff = (puids: string[], emails: string[]) =>
      write('config/staff.json', JSON.stringify({ puids, emails }))
    const refused: [Change, RegExp][] = [
      [write('server.js', `const key = '${SECRET}'\n`), /shaped like a secret/],
      [write('Dockerfile', 'FROM node\n'), /never a Dockerfile/],
      [write('manifest.yaml', 'name: another-name\n'), /must be exactly reading-/],
      [staff(['ins000001'], ['nobody@else.ca']), /nobody wrote nobody@else\.ca/],
      [staff([], []), /a change never takes an owner off/],
      [staff(['ins000001', 'stu000009'], []), /only the instructor's own PUID/],
    ]
    const answers: Saved[] = []
    const { h, id } = await atTheDesk(
      async (desk) => {
        for (const [change] of refused) answers.push(await saves(desk, change))
        expect(desk.standing()).toMatchObject({ landed: false, committed: [] })
        expect(desk.base()).toBe(BASE)
      },
      {
        files: {
          'package.json': JSON.stringify(packageWith('ubc-manifest-signin')),
          'config/staff.json': '{"puids":["ins000001"],"emails":[]}',
        },
      },
    )
    refused.forEach(([, why], i) => {
      const answer = answers[i] as { refused: string; code: string }
      expect(answer.refused).toMatch(why)
      // The same refusal is known again by its code.
      expect(answer.code).toBe(answer.refused)
      expect(answer.refused).not.toContain(SECRET)
    })
    expect(h.attempts).toEqual([])
    expect(h.store.latestRun(id)?.detail?.landed).toBe(false)
  })

  it('and words the person would not understand, in what it says of a commit', async () => {
    await atTheDesk(async (desk, h) => {
      expect(
        await desk.save([PAGES], { ...SAID, line: 'Running npm ci.' }),
      ).toHaveProperty('refused')
      expect(
        await desk.save([PAGES], { ...SAID, account: 'Edited server.js' }),
      ).toHaveProperty('refused')
      expect(h().attempts).toEqual([])
    })
  })

  it('says moved on SOURCE_CONFLICT, and writes nothing', async () => {
    const { h, id } = await atTheDesk(
      async (desk) => {
        expect(await saves(desk, PAGES)).toEqual({ moved: true })
        expect(desk.base()).toBe(BASE)
        expect(desk.paths()).not.toContain('public/weeks.html')
        expect(desk.standing()).toEqual({
          landed: false,
          committed: [],
          tries: { build: 0, draft: 0, conflict: 0 },
        })
      },
      {
        commit: () => {
          throw new PlatformRefusal('SOURCE_CONFLICT', 409)
        },
      },
    )
    expect(h.commits).toEqual([])
    expect(h.store.latestRun(id)?.moves).toBe(0)
  })

  it('answers already when the head moved and every file is as it was', async () => {
    const answers: Saved[] = []
    const { builder } = pretend(async ({ desk }) => {
      answers.push(await saves(desk, PAGES))
      return finished()
    })
    const { h, id } = await startedRound({
      script: {},
      builder,
      tree: (n) => ({ commitSha: (n === 1 ? 'a' : 'b').repeat(40) }),
      commit: (n) => {
        // The platform wrote the first; its answer never reached us.
        throw n === 1
          ? new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
          : new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(answers).toEqual([{ already: true }])
    expect(h.store.latestRun(id)?.detail).toMatchObject({
      landed: true,
      committed: [
        {
          sha: 'b'.repeat(40),
          account: SAID.account,
          changes: [{ op: 'write', path: 'public/weeks.html' }],
        },
      ],
    })
  })

  it('refused so where the head is as we knew it, nothing landed; and any other refusal of the platform’s has its code', async () => {
    const codes = ['SOURCE_NOTHING_TO_COMMIT', 'SOURCE_PATH_CONFLICT']
    await atTheDesk(
      async (desk) => {
        for (const code of codes)
          expect(await saves(desk, PAGES)).toEqual({
            refused: expect.stringContaining(`nothing was written (${code})`),
            code,
          })
        expect(desk.standing().landed).toBe(false)
      },
      {
        commit: (n) => {
          throw new PlatformRefusal(codes[n - 1]!, 409)
        },
      },
    )
  })

  it('its line is with the person before the commit is made; what it changed, once it landed', async () => {
    const seen: unknown[] = []
    let round: H | undefined
    const { h, id } = await atTheDesk(
      async (desk, h) => {
        round = h()
        expect(await saves(desk, PAGES)).toMatchObject({ saved: desk.base() })
        expect(desk.base()).not.toBe(BASE)
        expect(desk.paths()).toContain('public/weeks.html')
      },
      {
        commit: () => {
          const [run] = round!.store.runsIn(['working'])
          seen.push([run?.detail?.line, run?.detail?.steps.pages])
        },
      },
    )
    expect(seen).toEqual([[SAID.line, undefined]])
    expect(h.store.latestRun(id)?.detail?.steps.pages?.exact).toEqual([
      SAID.account,
      'public/weeks.html',
    ])
  })
})

describe('check: the same, before anything is sent', () => {
  it('asks a builder’s own after the files and the name, and before the words', async () => {
    await atTheDesk((desk) => {
      const own = () => 'our own'
      const wrong = { line: 'It works', account: SAID.account }
      expect(desk.check([PAGES], wrong, own)).toBe('our own')
      expect(desk.check([PAGES], wrong, () => null)).toMatch(/never say "it works"/)
      expect(desk.check([write('manifest.yaml', 'name: x\n')], wrong, own)).toMatch(
        /must be exactly/,
      )
      expect(desk.check([write('Dockerfile', '')], wrong, own)).toMatch(/Dockerfile/)
      expect(desk.check([PAGES], SAID)).toBeNull()
    })
  })
})

describe('what a commit may carry', () => {
  const FONT = Buffer.from('wOF2\0\0\0\0')
  const font: Change = {
    op: 'write',
    path: 'public/a.woff2',
    content: FONT.toString('base64'),
    encoding: 'base64',
  }
  const dependencies = { express: '4.22.2', marked: '14.1.0' }
  const added = [
    write('package.json', JSON.stringify({ type: 'module', dependencies })),
    write(
      'package-lock.json',
      JSON.stringify({
        lockfileVersion: 3,
        packages: {
          '': { dependencies },
          ...Object.fromEntries(
            Object.entries(dependencies).map(([name, version]) => [
              `node_modules/${name}`,
              {
                version,
                resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`,
                integrity: 'sha512-x',
              },
            ]),
          ),
        },
      }),
    ),
  ]

  it('a package and its lockfile land for a builder that may add one, and no other', async () => {
    await atTheDesk(
      async (desk) => {
        expect(await desk.save(added, SAID)).toHaveProperty('saved')
        expect(desk.packageJson()).toMatchObject({ dependencies })
      },
      {},
      { mayAddPackages: true },
    )
    await atTheDesk(async (desk) => {
      expect(await desk.save(added, SAID)).toMatchObject({
        refused: expect.stringContaining('cannot add a package'),
      })
    })
  })

  it('a file is read whole, as its bytes, the text it has and a font alike', async () => {
    const { h } = await atTheDesk(async (desk) => {
      expect(await desk.bytes('routes/weeks.js')).toEqual({
        bytes: Buffer.from('export const weeks = []\n'),
      })
      await desk.save([font], SAID)
      expect(await desk.bytes('public/a.woff2')).toEqual({ bytes: FONT })
      expect(await desk.bytes('nothing.js')).toEqual({ unreadable: 'not-found' })
    })
    expect(h.commits[0]?.changes).toEqual([font])
  })
})

describe('what a builder says and asks', () => {
  it('a line is said, or not, and why', async () => {
    const { h, id } = await atTheDesk((desk) => {
      expect(desk.say('Making the page your students see.')).toBeNull()
      expect(desk.say('Editing server.js')).toMatch(/never a file or a path/)
    })
    expect(viewOf(h, id)?.line).toBe('Making the page your students see.')
  })

  it('a question its words check refuses is never asked', async () => {
    const { h, id } = await atTheDesk((desk) => {
      for (const [ask, fallback, secret] of [
        ['Should we deploy to the sandbox?', 'No.', null],
        ['Is a late post still a post?', 'Yes, in the api.', null],
        ['Which CWL account should see everything?', null, null],
        ['What is the SIS key?', null, 'sis key'],
      ] as const)
        expect(desk.ask(ask, fallback, secret)).toEqual({ refused: expect.any(String) })
      expect(desk.asked()).toEqual([])
    })
    expect(viewOf(h, id)?.questions).toEqual([])
  })

  it('with a guess it goes on; with none, or for a secret, it waits', async () => {
    await atTheDesk((desk) => {
      expect(desk.ask('Is a late post still a post?', 'Yes.', null)).toEqual({
        goOnWith: 'Yes.',
      })
      expect(desk.ask('Who marks them?', null, null)).toBe('wait')
      expect(desk.ask('What is the SIS key?', 'none', 'SIS_KEY')).toBe('wait')
      expect(desk.asked()).toEqual([
        { ask: 'Is a late post still a post?', wentWith: 'Yes.' },
        { ask: 'Who marks them?', wentWith: null },
        { ask: 'What is the SIS key?', wentWith: null },
      ])
    })
  })

  it('who may be staff, and who the instructor is', async () => {
    await atTheDesk(async (desk) => {
      expect(desk.mayBeStaff(['sam.lee@ubc.ca'])).toBeNull()
      expect(desk.mayBeStaff(['nobody@else.ca'])).toMatch(/nobody wrote/)
      expect(await desk.instructor()).toEqual({
        puid: 'ins000001',
        email: 'alice@ubc.ca',
      })
    })
  })
})

describe('what a builder keeps', () => {
  it('its last move and what it says of the work are saved at once', async () => {
    const { h, id } = await atTheDesk(async (desk, h) => {
      await saves(desk, PAGES)
      const before = h().frames.length
      const kept = {
        moves: 3,
        last: { kind: 'done', report: 'Done.' },
        sameRefusal: null,
        heard: 0,
      }
      desk.keep(kept, { account: 'Two pages.', cannot: 'the text box' })
      expect(desk.kept()).toEqual(kept)
      expect(h().frames).toHaveLength(before + 1)
    })
    expect(h.store.latestRun(id)).toMatchObject({
      moves: 3,
      last: { kind: 'done', report: 'Done.' },
      detail: { account: 'Two pages.', cannot: 'the text box' },
    })
  })

  it('how much of theirs it read is never more than there is, nor less than it was', async () => {
    const heard: number[] = []
    const written = held<void>()
    const { builder } = pretend(async ({ desk }) => {
      const keeps = (n: number) => {
        desk.keep({ ...desk.kept(), heard: n })
        heard.push(desk.kept().heard)
      }
      keeps(5)
      await written.promise
      for (const n of [1, 0, 5, 1]) keeps(n)
      return { kind: 'limit', reason: null }
    })
    const { h, id, conversation } = await startedRound({ script: {}, builder })
    await until(
      () => heard.length === 1,
      () => heard,
    )
    for (const words of ['And the count.', 'And the week.'])
      h.rounds.message(conversation, words)
    written.resolve()
    await untilStatus(h, id, 'needs-you')
    expect(heard).toEqual([0, 1, 1, 2, 2])
    expect(h.store.latestRun(id)?.detail?.heard).toBe(2)
  })

  it('what it remembers is there after a pause and a Carry on, is gone after a Stop, and is never stored', async () => {
    const found: unknown[] = []
    const { builder } = pretend(({ turn, desk }) => {
      found.push(desk.memory())
      desk.remember(`remembered-${turn}`)
      if (turn === 1) {
        desk.ask('Who marks them?', null, null)
        return { kind: 'waiting' }
      }
      return { kind: 'limit', reason: null }
    })
    const { h, id, conversation } = await startedRound({ script: {}, builder })
    const carryOn = () =>
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await untilStatus(h, id, 'paused')
    h.rounds.answer(conversation, viewOf(h, id)!.questions[0]!.id, 'I do.')
    await untilStatus(h, id, 'needs-you')
    carryOn()
    await until(
      () => found.length === 3 && viewOf(h, id)?.status === 'needs-you',
      () => found,
    )
    h.rounds.stop(conversation)
    carryOn()
    await until(
      () => found.length === 4,
      () => found,
    )
    expect(found).toEqual([undefined, 'remembered-1', 'remembered-2', undefined])
    expect(JSON.stringify(dumpAll(h.file))).not.toContain('remembered-')
  })
})

describe('the model', () => {
  it('is the session’s, with its key; no row and no frame holds it, and after Stop there is none', async () => {
    let desk: Desk | undefined
    const { h, id } = await atTheDesk(async (its) => {
      desk = its
      expect(its.model).toMatchObject({
        name: 'default-chat-large',
        key: 'sk-test-key-1',
        baseUrl: GATEWAY,
      })
      await saves(its, PAGES)
    })
    const all = JSON.stringify([dumpAll(h.file), h.frames])
    expect(all).toContain(SAID.line)
    expect(all).not.toContain('sk-test-key')
    expect(all).not.toContain(TOKEN)
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    expect(desk!.stopped()).toBe(true)
    expect(() => desk!.model).toThrow('the model session has ended')
  })

  it('and it is the only credential on the desk, whatever a builder calls', async () => {
    await atTheDesk(async (desk) => {
      const { model, ...rest } = desk
      expect(Object.keys(model).sort()).toEqual(['baseUrl', 'client', 'key', 'name'])
      const row = { kind: 'move', move: 'read', verdict: 'ran' } as const
      // One line a member, so that a new one cannot be left out.
      const reached: Record<keyof typeof rest, unknown> = {
        run: desk.run,
        base: desk.base(),
        paths: desk.paths(),
        packageJson: desk.packageJson(),
        read: await desk.read('server.js'),
        bytes: await desk.bytes('server.js'),
        check: desk.check([PAGES], SAID),
        save: await saves(desk, PAGES),
        say: desk.say(SAID.line),
        ask: desk.ask('Is a late post still a post?', 'Yes.', null),
        messages: desk.messages(),
        asked: desk.asked(),
        mayBeStaff: desk.mayBeStaff([]),
        instructor: await desk.instructor(),
        standing: desk.standing(),
        kept: desk.kept(),
        keep: desk.keep(desk.kept()),
        memory: desk.memory(),
        remember: desk.remember('mine'),
        trace: desk.trace(row),
        stopped: desk.stopped(),
      }
      expect(Object.keys(rest).sort()).toEqual(Object.keys(reached).sort())
      // And what hangs from a member, called with the one id a builder has.
      const hanging = Object.values(rest).flatMap((member) =>
        Object.values(Object(member) as object)
          .filter((one) => typeof one === 'function')
          .map((one) => (one as (run: string) => unknown)(desk.run)),
      )
      const shown = JSON.stringify([reached, hanging])
      expect(shown).not.toContain(TOKEN)
      expect(shown).not.toContain('session-1')
      expect(shown).not.toContain('sk-test-key')
    })
  })
})

describe('after Stop', () => {
  it('a save writes nothing, a question is not asked, a line is not shown', async () => {
    const answers: unknown[] = []
    const { builder, did } = pretend(async ({ desk }) => {
      await until(
        () => desk.stopped(),
        () => 'not stopped',
      )
      answers.push(await saves(desk, PAGES))
      answers.push(desk.ask('Who marks them?', null, null), desk.asked())
      answers.push(desk.say('Making the page your students see.'), desk.say('npm'))
      return { kind: 'stopped' }
    })
    const { h, id, conversation } = await startedRound({ script: {}, builder })
    await until(
      () => did.includes('go 1'),
      () => did,
    )
    h.rounds.stop(conversation)
    await until(
      () => did.includes('close 1'),
      () => did,
    )
    expect(answers).toEqual([
      { refused: expect.stringContaining('stopped'), code: 'STOPPED' },
      { refused: expect.stringContaining('stopped') },
      [],
      null,
      null,
    ])
    expect(h.attempts).toEqual([])
    expect(viewOf(h, id)).toMatchObject({ status: 'stopped', line: null, questions: [] })
  })

  it.each(['after Stop', 'while it closes'])(
    'what it says of the work is not taken %s; what it keeps is',
    async (when) => {
      const keeps = (desk: Desk) =>
        desk.keep(
          { moves: 7, last: null, sameRefusal: null, heard: 0 },
          { account: 'Two pages.', cannot: 'the text box' },
        )
      let desk: Desk | undefined
      const { builder, did } = pretend(
        async (turn) => {
          desk = turn.desk
          await saves(desk, PAGES)
          if (when === 'while it closes') return { kind: 'limit', reason: null }
          await until(
            () => desk!.stopped(),
            () => 'not stopped',
          )
          keeps(desk)
          return { kind: 'stopped' }
        },
        {
          close: async () => {
            if (when === 'while it closes') keeps(desk!)
          },
        },
      )
      const { h, id, conversation } = await startedRound({ script: {}, builder })
      await until(
        () => h.commits.length === 1,
        () => did,
      )
      if (when === 'after Stop') h.rounds.stop(conversation)
      await until(
        () => did.includes('close 1') && !h.hub.busy(id),
        () => did,
      )
      expect(h.store.latestRun(id)).toMatchObject({
        moves: 7,
        detail: { landed: true, account: null, cannot: null },
      })
      expect(JSON.stringify([dumpAll(h.file), h.frames])).not.toMatch(
        /Two pages\.|the text box/,
      )
    },
  )

  it('a save already under way finishes', async () => {
    const round: { h?: H } = {}
    const answers: Saved[] = []
    const { builder, did } = pretend(async ({ desk }) => {
      await until(
        () => round.h !== undefined,
        () => 'no round',
      )
      answers.push(await saves(desk, PAGES))
      return { kind: 'stopped' }
    })
    const { h, id, conversation } = await startedRound({
      script: {},
      builder,
      commit: () => round.h!.rounds.stop(conversation),
    })
    round.h = h
    await until(
      () => did.includes('close 1'),
      () => did,
    )
    expect(answers).toEqual([expect.objectContaining({ saved: expect.any(String) })])
    expect(h.store.latestRun(id)).toMatchObject({
      status: 'stopped',
      detail: { landed: true },
    })
  })
})

describe('once the leg closes', () => {
  const CLOSED = expect.stringContaining('closed')
  const KEPT = { moves: 7, last: null, sameRefusal: null, heard: 0 }

  it('from the moment close is called nothing is saved, asked or said; what it keeps and remembers is taken', async () => {
    const answers: unknown[] = []
    let desk: Desk | undefined
    const { builder } = pretend(
      (turn) => {
        desk = turn.desk
        return { kind: 'limit', reason: null }
      },
      {
        close: async () => {
          answers.push(await saves(desk!, PAGES))
          answers.push(desk!.ask('Who marks them?', null, null), desk!.asked())
          answers.push(desk!.say('Making the page your students see.'))
          desk!.keep(KEPT)
          desk!.remember('mine')
        },
      },
    )
    const { h, id } = await startedRound({ script: {}, builder })
    await untilStatus(h, id, 'needs-you')
    expect(answers).toEqual([
      { refused: CLOSED, code: 'CLOSED' },
      { refused: CLOSED },
      [],
      null,
    ])
    expect(h.attempts).toEqual([])
    expect(viewOf(h, id)).toMatchObject({ line: null, questions: [] })
    expect(h.store.latestRun(id)?.moves).toBe(7)
    expect(desk!.memory()).toBe('mine')
  })

  it.each([
    ['closed', false],
    ['would not open', true],
  ])(
    'after a leg that %s, nothing of its desk is written, stored or sent, in the next leg too',
    async (_, throws) => {
      const desks: Desk[] = []
      const going = held<void>()
      const builder: Builder = {
        name: 'late',
        limits: { capUsd: 2, durationMinutes: 240 },
        wantsDetail: true,
        mayAddPackages: false,
        open(_job, desk) {
          desks.push(desk)
          if (desks.length === 1) desk.remember('mine')
          if (throws && desks.length === 1) throw new ModelError('MODEL_STALLED')
          return {
            async go() {
              if (desks.length === 2) await going.promise
              return { kind: 'limit', reason: null }
            },
            forget: () => undefined,
            agreed: () => undefined,
            close: async () => undefined,
          }
        },
      }
      const { h, id } = await startedRound({ script: {}, builder })
      const late = async () => {
        const before = [dumpAll(h.file), h.frames.length]
        const [desk] = desks
        expect(await saves(desk!, PAGES)).toEqual({ refused: CLOSED, code: 'CLOSED' })
        expect(desk!.ask('Who marks them?', null, null)).toEqual({ refused: CLOSED })
        expect(desk!.say('Making the page your students see.')).toBeNull()
        desk!.keep(KEPT)
        desk!.remember('theirs')
        desk!.trace({ kind: 'move', move: 'read', verdict: 'ran' })
        expect(desk!.memory()).toBe('mine')
        expect(desk!.kept().moves).toBe(0)
        expect([dumpAll(h.file), h.frames.length]).toEqual(before)
        expect(h.attempts).toEqual([])
      }
      await untilStatus(h, id, 'needs-you')
      await late()
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
      await until(
        () => desks.length === 2,
        () => desks.length,
      )
      await late()
      expect(desks[1]!.say('Making the page your students see.')).toBeNull()
      expect(viewOf(h, id)?.line).toBe('Making the page your students see.')
      going.resolve()
      await untilStatus(h, id, 'needs-you')
    },
  )

  it('a save still being checked as the leg closes is never sent', async () => {
    const reading = held<void>()
    let late: Promise<Saved> | undefined
    const { builder } = pretend(({ desk }) => {
      const read = desk.instructor
      desk.instructor = async () => {
        await reading.promise
        return read()
      }
      late = saves(
        desk,
        write('config/staff.json', '{"puids":["ins000001"],"emails":[]}'),
      )
      return { kind: 'limit', reason: null }
    })
    const { h, id } = await startedRound({ script: {}, builder })
    await untilStatus(h, id, 'needs-you')
    reading.resolve()
    expect(await late).toEqual({ refused: CLOSED, code: 'CLOSED' })
    expect(h.attempts).toEqual([])
  })
})

describe('how long what the person reads may be', () => {
  it('never empty, but for what we would go on with; only spaces are let through', async () => {
    await atTheDesk((desk) => {
      const empty = expect.stringContaining('empty')
      expect(desk.check([PAGES], { ...SAID, line: '' })).toEqual(empty)
      expect(desk.check([PAGES], { ...SAID, account: '' })).toEqual(empty)
      expect(desk.say('')).toEqual(empty)
      expect(desk.ask('', null, null)).toEqual({ refused: empty })
      expect(desk.ask('Who marks them?', '', null)).toEqual({ goOnWith: '' })
      expect(desk.check([PAGES], { line: ' ', account: ' ' })).toBeNull()
      expect(desk.say(' ')).toBeNull()
      expect(desk.ask(' ', null, null)).toBe('wait')
    })
  })

  it('no longer than the most, wherever it is said, and the refusal says the most', async () => {
    const long = (most: number) => 'a'.repeat(most + 1)
    await atTheDesk((desk, h) => {
      const most = (n: number) => expect.stringContaining(`at most ${n} characters`)
      expect(desk.check([PAGES], { ...SAID, line: long(200) })).toEqual(most(200))
      expect(desk.check([PAGES], { ...SAID, account: long(200) })).toEqual(most(200))
      expect(desk.say(long(200))).toEqual(most(200))
      expect(desk.ask(long(300), null, null)).toEqual({ refused: most(300) })
      expect(desk.ask('Who marks them?', long(300), null)).toEqual({ refused: most(300) })
      expect(
        desk.check([PAGES], { line: 'a'.repeat(200), account: 'a'.repeat(200) }),
      ).toBe(null)
      expect(desk.say('a'.repeat(200))).toBeNull()
      expect(desk.ask('a'.repeat(300), 'a'.repeat(300), null)).toEqual({
        goOnWith: 'a'.repeat(300),
      })
      expect(h().attempts).toEqual([])
    })
  })
})
