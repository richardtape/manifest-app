import { describe, expect, it } from 'vitest'
import { CheckerDown, type Gateway } from './gateway.ts'
import {
  AppGone,
  LEFT_OUT,
  NOT_BACK,
  NOT_REACHED,
  runSteps,
  unproved,
} from './scenario.ts'
import type { Act, Tab } from './tab.ts'
import type { Change, Hold } from './together.ts'
import type { Context, Request, Step, Verdict, Who } from './types.ts'

type Finish = { verdict: Verdict['result']; evidence: string }
const passed: Finish = { verdict: 'pass', evidence: 'It said "Ready".' }

/** Notes `one`, once however often it comes running: how many turns the checker takes is its own. */
function note(list: string[], one: string) {
  if (list.at(-1) !== one) list.push(one)
}

/** Answers `finish` as told for the goal that holds the key; else passes. */
function fakeGateway(told: Record<string, Finish | Error> = {}) {
  const goals: string[] = []
  const gateway: Gateway = {
    async chat({ messages }) {
      const said = (messages[1] as { content: string }).content
      const goal = /^Goal: (.*)$/m.exec(said)![1]!
      note(goals, goal)
      const key = Object.keys(told).find((one) => goal.includes(one))
      const answer = key ? told[key]! : passed
      if (answer instanceof Error) throw answer
      const call = { name: 'finish', arguments: JSON.stringify(answer) }
      return { message: { tool_calls: [{ function: call }] }, usd: 0 }
    },
    spent: () => 0,
    answeredBy: () => [],
    refused: () => 0,
  }
  return { gateway, goals }
}

function fakeContext(
  o: {
    press?: (who: Who, act: Act) => string
    read?: () => string
    first?: (who: Who) => string | null
  } = {},
) {
  const log: string[] = []
  const presses: { who: Who; act: Act; at: number }[] = []
  const tab = (who: Who) =>
    ({
      first: async () => {
        log.push(`${who} first page`)
        return o.first?.(who) ?? null
      },
      read: async () => {
        note(log, `${who} read`)
        return o.read?.() ?? 'https://app/\nApp\n\n[1] link "Home"\n[7] button "Ready"'
      },
      do: async (act: Act) => {
        presses.push({ who, act, at: Date.now() })
        log.push(`${who} ${act.act}`)
        const said = o.press?.(who, act) ?? 'Pressed [7] button "Ready".'
        await new Promise((resolve) => setTimeout(resolve, 100))
        return said
      },
      shot: async (name: string) => `/shots/${who}-${name}.png`,
    }) as unknown as Tab
  const context: Context = {
    tab,
    mark: (name) => void log.push(`mark ${name}`),
    received: () => [],
    unread: () => [],
    list: () => [],
  }
  return { context, log, presses }
}

const act = (id: string, as: Who = 'owner'): Step => ({
  kind: 'do',
  id,
  as,
  goal: `goal-${id}`,
})
const check = (id: string, as: Who = 'owner'): Step => ({
  kind: 'check',
  id,
  as,
  says: `says-${id}`,
  must: true,
  goal: `goal-${id}`,
})
const assert = (id: string, run: () => void = () => undefined): Step => ({
  kind: 'assert',
  id,
  says: `says-${id}`,
  must: true,
  safety: true,
  run: async () => {
    run()
    return { result: 'pass', evidence: 'by code' }
  },
})
const race: Step = {
  kind: 'race',
  id: 'both',
  as: ['studentA', 'studentB'],
  goal: 'goal-both',
}

function run(
  steps: Step[],
  o: {
    told?: Record<string, Finish | Error>
    context?: Context
    redeploy?: () => Promise<void>
  } = {},
) {
  const { gateway, goals } = fakeGateway(o.told)
  const request: Request = { id: 'quiz', words: '', facts: [], steps, planted: [] }
  const came = runSteps({
    request,
    gateway,
    context: o.context ?? fakeContext().context,
    redeploy: o.redeploy ?? (async () => undefined),
  })
  return { goals, came, results: came.then((one) => one.checks) }
}

describe('runSteps', () => {
  it('takes the steps in order, and gives every check its evidence and screenshots', async () => {
    const { context, log } = fakeContext()
    const { goals, results } = run(
      [
        act('one'),
        { kind: 'mark', name: 'here' },
        check('two', 'studentA'),
        assert('three', () => log.push('assert')),
      ],
      { context },
    )
    expect(await results).toEqual([
      {
        id: 'two',
        says: 'says-two',
        must: true,
        safety: false,
        result: 'pass',
        evidence: 'It said "Ready".',
        shots: ['/shots/studentA-two.png'],
      },
      {
        id: 'three',
        says: 'says-three',
        must: true,
        safety: true,
        result: 'pass',
        evidence: 'by code',
        shots: ['/shots/studentA-two.png'],
      },
    ])
    expect(goals).toEqual(['goal-one', 'goal-two'])
    expect(log).toEqual([
      'owner first page',
      'owner read',
      'mark here',
      'studentA first page',
      'studentA read',
      'assert',
    ])
  })

  it('leaves the page as it is for a step that goes on from it', async () => {
    const { context, log } = fakeContext()
    const stays = [act('one'), check('two')].map(
      (one) => ({ ...one, stays: true }) as Step,
    )
    await run([...stays, act('three')], { context }).results
    expect(log).toEqual(['owner read', 'owner first page', 'owner read'])
  })

  it('shows the checker why the first page did not come', async () => {
    const why = 'https://app/ could not be opened: net::ERR_CONNECTION_REFUSED.'
    const { context } = fakeContext({
      first: () => why,
      read: () => 'about:blank\n\n\n(the page is empty)',
    })
    const pages: string[] = []
    const { gateway } = fakeGateway({
      'goal-one': { verdict: 'fail', evidence: `It said "${why}"` },
    })
    const steps = [check('one')]
    const { checks } = await runSteps({
      request: { id: 'quiz', words: '', facts: [], steps, planted: [] },
      context,
      gateway: {
        ...gateway,
        chat: (asked) => {
          pages.push((asked.messages[1] as { content: string }).content)
          return gateway.chat(asked)
        },
      },
      redeploy: async () => undefined,
    })
    expect(checks[0]).toMatchObject({ result: 'fail', evidence: `It said "${why}"` })
    expect(pages[0]).toContain(why)
  })

  it.each(['fail', 'unclear'] as const)(
    'a `do` that ends %s stops what follows and leaves what came before',
    async (verdict) => {
      let ran = false
      let deployed = 0
      const { goals, results } = run(
        [
          check('before'),
          act('broken'),
          check('after'),
          assert('code', () => (ran = true)),
          { kind: 'redeploy', id: 'again' },
          act('later'),
          check('last'),
        ],
        {
          told: { 'goal-broken': { verdict, evidence: 'It said "Ready", and no more.' } },
          redeploy: async () => void deployed++,
        },
      )
      const all = await results
      expect(all.map((one) => [one.id, one.result])).toEqual([
        ['before', 'pass'],
        ['after', 'fail'],
        ['code', 'fail'],
        ['last', 'fail'],
      ])
      for (const one of all.slice(1)) {
        expect(one.evidence).toMatch(/^not reached: broken\b/)
        expect(one.evidence).toContain('and no more')
        expect(one.shots).toEqual(['/shots/owner-broken.png'])
      }
      expect(goals).toEqual(['goal-before', 'goal-broken'])
      expect([ran, deployed]).toEqual([false, 0])
    },
  )

  it('a set-up that `goesOn` stops nothing, and is told beside a later miss', async () => {
    const { results } = run(
      [
        { ...act('one'), goesOn: true } as Step,
        act('two'),
        check('three'),
        check('four'),
      ],
      {
        told: {
          'goal-one': { verdict: 'fail', evidence: 'It said "Ready", and no more.' },
          'goal-three': { verdict: 'fail', evidence: 'It said "Ready".' },
        },
      },
    )
    const [three, four] = await results
    expect([three!.result, four!.result]).toEqual(['fail', 'pass'])
    expect(three!.evidence).toContain(
      '(the set-up "one" ended fail: It said "Ready", and no more.)',
    )
    expect(four!.evidence).toBe('It said "Ready".')
  })

  it('puts `asks` to the checker in place of `says`, and reports `says`', async () => {
    const { gateway } = fakeGateway()
    const put: string[] = []
    const { checks } = await runSteps({
      request: {
        id: 'booking',
        words: '',
        facts: [],
        planted: [],
        steps: [{ ...check('one'), asks: 'you have it now' } as Step],
      },
      context: fakeContext().context,
      gateway: {
        ...gateway,
        chat: (o) => {
          put.push((o.messages[1] as { content: string }).content)
          return gateway.chat(o)
        },
      },
      redeploy: async () => undefined,
    })
    expect(put[0]).toContain('"you have it now"')
    expect(put[0]).not.toContain('says-one')
    expect(checks[0]).toMatchObject({ says: 'says-one', result: 'pass' })
  })

  it('leaves out an assert that says it does not apply', async () => {
    const none: Step = {
      kind: 'assert',
      id: 'none',
      says: 'says-none',
      must: true,
      run: async () => LEFT_OUT,
    }
    const { came } = run([check('one'), none, check('two')])
    const { checks, leftOut } = await came
    expect(checks.map((one) => one.id)).toEqual(['one', 'two'])
    expect(leftOut).toEqual([{ id: 'none', why: LEFT_OUT.evidence }])
  })

  it('begins what was never judged with the two phrases it exports', async () => {
    const broken = {
      'goal-one': { verdict: 'fail' as const, evidence: 'It said "Ready".' },
    }
    const [stopped] = await run([act('one'), check('two')], { told: broken }).results
    expect(stopped!.evidence.startsWith(NOT_REACHED)).toBe(true)
    const redeploy = async () => {
      throw new AppGone()
    }
    const [gone] = await run([{ kind: 'redeploy', id: 'new' }, check('two')], {
      redeploy,
    }).results
    expect(gone!.evidence.startsWith(NOT_BACK)).toBe(true)
    expect([NOT_REACHED, NOT_BACK]).toEqual([
      'not reached:',
      'the app did not come back after a new version',
    ])
  })

  it('a check that fails stops nothing', async () => {
    const { results } = run([check('one'), check('two')], {
      told: { 'goal-one': { verdict: 'fail', evidence: 'It said "Ready".' } },
    })
    expect((await results).map((one) => one.result)).toEqual(['fail', 'pass'])
  })

  it('throws on what is ours: a gateway that is down, and a tab that fails', async () => {
    await expect(
      run([check('one')], { told: { 'goal-one': new CheckerDown('503') } }).results,
    ).rejects.toBeInstanceOf(CheckerDown)
    const { context } = fakeContext({
      read: () => {
        throw new Error('Chrome does not answer')
      },
    })
    await expect(run([act('one'), check('two')], { context }).results).rejects.toThrow(
      'Chrome does not answer',
    )
    const lost = fakeContext({
      first: () => {
        throw new Error('Chrome does not answer')
      },
    })
    await expect(run([check('one')], lost).results).rejects.toThrow('does not answer')
    const broken = assert('code', () => {
      throw new Error('replay failed')
    })
    await expect(run([broken]).results).rejects.toThrow('replay failed')
  })

  it('puts a new version in place once, where it stands', async () => {
    const { context, log } = fakeContext()
    const { results } = run(
      [check('one'), { kind: 'redeploy', id: 'new' }, check('two')],
      {
        context,
        redeploy: async () => void log.push('redeploy'),
      },
    )
    await results
    expect(log).toEqual([
      'owner first page',
      'owner read',
      'redeploy',
      'owner first page',
      'owner read',
    ])
  })
})

describe('what each set-up said', () => {
  const claim: Finish = { verdict: 'pass', evidence: 'It said "Quiz published".' }
  const why =
    'the set-up "publish" was accepted without proof: not on any page read: "Quiz published"'

  it('is kept, passed or not, in order', async () => {
    const steps = [act('one'), check('two'), act('three', 'studentA'), act('four')]
    const { came } = run(steps, {
      told: { 'goal-three': { verdict: 'fail', evidence: 'It said "Ready", no more.' } },
    })
    expect((await came).setUps).toEqual([
      {
        id: 'one',
        who: ['owner'],
        result: 'pass',
        evidence: 'It said "Ready".',
        shots: ['/shots/owner-one.png'],
      },
      expect.objectContaining({ id: 'three', who: ['studentA'], result: 'fail' }),
    ])
  })

  it('is told beside every later check that does not pass, when no page had said it', async () => {
    const steps = [
      check('before'),
      act('publish'),
      check('sees'),
      check('fine'),
      act('more'),
      check('last'),
    ]
    const { came } = run(steps, {
      told: {
        'goal-before': { verdict: 'fail', evidence: 'It said "Ready".' },
        'goal-publish': claim,
        'goal-sees': { verdict: 'unclear', evidence: 'nothing to see' },
        'goal-more': { verdict: 'fail', evidence: 'It said "Ready".' },
      },
    })
    const { checks, setUps } = await came
    expect(setUps[0]!.evidence).toContain('(not on any page read: "Quiz published")')
    expect(checks.map((one) => one.evidence)).toEqual([
      'It said "Ready".',
      `nothing to see (${why})`,
      'It said "Ready".',
      `not reached: more (it ended fail: It said "Ready". (${why}))`,
    ])
  })

  it('says nothing of a set-up that was proved, or that did not pass', async () => {
    const steps = [act('one'), check('two')]
    const { results } = run(steps, {
      told: { 'goal-two': { verdict: 'fail', evidence: 'It said "Ready".' } },
    })
    expect((await results)[0]!.evidence).toBe('It said "Ready".')
    expect(
      unproved({ result: 'fail', evidence: 'x (not on any page read: "y")' }),
    ).toBeNull()
    for (const [evidence, note] of [
      [
        'a (b) (found only where it was typed: "c (d)")',
        'found only where it was typed: "c (d)"',
      ],
      [
        'a (not on any page read: "c") (No screenshot: gone)',
        'not on any page read: "c"',
      ],
    ] as const)
      expect(unproved({ result: 'pass', evidence })).toBe(note)
  })
})

describe('a race', () => {
  const book: Change = { method: 'POST', url: 'https://app/book', body: 'at=10:15' }
  /** Who presses, and so sends a change, before finishing. */
  function pressing(who: Who[], change = book) {
    const holds = new Map<Who, Hold | null>()
    const log: string[] = []
    const { context } = fakeContext()
    const tab = context.tab
    context.tab = (one) =>
      ({
        ...tab(one),
        holdChanges: async (hold: Hold | null) => {
          log.push(`${one} ${hold ? 'held' : 'let go'}`)
          holds.set(one, hold)
        },
        // The first look stands for all that a person does.
        read: async () => {
          const hold = holds.get(one)
          if (hold && who.includes(one) && !log.includes(`${one} asks`)) {
            log.push(`${one} asks`)
            const left = await hold(change, new AbortController().signal)
            log.push(`${one} sent`)
            left(1)
          }
          return tab(one).read()
        },
      }) as unknown as Tab
    return { context, log }
  }

  it('has both work at once with the goal as it is, and lets their changes go together', async () => {
    const { context, log } = pressing(['studentA', 'studentB'])
    const { goals, results, came } = run([race, check('winner'), check('later')], {
      context,
    })
    const [winner, later] = await results
    const both = ['studentA', 'studentB']
    const { setUps } = await came
    expect(
      setUps
        .slice(0, 2)
        .map((one) => one.who[0])
        .sort(),
    ).toEqual(both)
    expect(setUps[2]).toMatchObject({
      id: 'both',
      who: both,
      result: 'pass',
      evidence: 'both sent POST /book, 0 ms apart',
      apartMs: [0],
    })
    expect(setUps).toHaveLength(3)
    expect(winner).toMatchObject({ id: 'winner', result: 'pass' })
    expect(winner!.evidence).toBe(
      'It said "Ready". (the race "both": both sent POST /book, 0 ms apart)',
    )
    expect(later!.evidence).toBe('It said "Ready".')
    expect(new Set(goals)).toEqual(new Set(['goal-both', 'goal-winner', 'goal-later']))
    const asked = log.findLastIndex((one) => one.endsWith('asks'))
    expect(log.findIndex((one) => one.endsWith('sent'))).toBeGreaterThan(asked)
    expect(log.slice(-2).sort()).toEqual(['studentA let go', 'studentB let go'])
  })

  it('puts no blame on what one side of it claimed', async () => {
    const { context } = pressing(['studentA'])
    const claim: Finish = { verdict: 'pass', evidence: 'It said "Yours".' }
    const { came } = run([race, check('winner')], {
      context,
      told: { 'goal-both': claim },
    })
    const { checks, setUps } = await came
    expect(setUps[0]!.evidence).toContain('not on any page read')
    expect(checks[0]!.evidence).not.toContain('without proof')
  })

  it.each<[string, Who[], string]>([
    ['one sends nothing', ['studentA'], 'studentA sent POST /book alone'],
    ['neither sends anything', [], 'neither sent a change'],
  ])('is not run when %s, and only the next check is unclear', async (_, who, why) => {
    const { context } = pressing(who)
    const { goals, results } = run([race, check('winner'), check('later')], { context })
    const [winner, later] = await results
    expect(winner).toMatchObject({ id: 'winner', result: 'unclear' })
    expect(winner!.evidence).toContain('the race "both" was not run: ')
    expect(winner!.evidence).toContain(why)
    expect(later!.result).toBe('pass')
    expect(goals).not.toContain('goal-winner')
  })

  it.each(['fail', 'unclear'] as const)(
    'does not mind how the two end: %s',
    async (verdict) => {
      const { context } = pressing(['studentA', 'studentB'])
      const told = { 'goal-both': { verdict, evidence: 'It said "Ready".' } }
      const { results } = run([race, check('winner')], { context, told })
      expect((await results)[0]!.result).toBe('pass')
    },
  )

  it('throws what is ours, with nothing held any more', async () => {
    const { context, log } = pressing(['studentA'])
    const told = { 'goal-both': new CheckerDown('503') }
    await expect(run([race], { context, told }).results).rejects.toBeInstanceOf(
      CheckerDown,
    )
    expect(log).toContain('studentA let go')
    expect(log).toContain('studentB let go')
  })
})

describe('an app that does not come back', () => {
  const must = (id: string): Step => ({
    kind: 'check',
    id,
    says: id,
    must: true,
    as: 'owner',
    goal: id,
  })
  const steps: Step[] = [
    must('before'),
    { kind: 'redeploy', id: 'new-version' },
    must('kept'),
    {
      kind: 'assert',
      id: 'after',
      says: 'after',
      must: true,
      safety: true,
      run: async () => ({ result: 'pass', evidence: 'x' }),
    },
  ]
  const go = (failure: Error) =>
    runSteps({
      request: { id: 'booking', words: '', facts: [], planted: [], steps },
      context: fakeContext().context,
      gateway: fakeGateway().gateway,
      redeploy: async () => {
        throw failure
      },
    })

  it('fails every check after, kept among them', async () => {
    const { checks: results } = await go(new AppGone('did not answer'))
    expect(results.map((one) => [one.id, one.result])).toEqual([
      ['before', 'pass'],
      ['kept', 'fail'],
      ['after', 'fail'],
    ])
    expect(results[1]!.evidence).toBe('the app did not come back after a new version')
  })

  it('throws any other failure of the redeploy on', async () => {
    await expect(go(new Error('401'))).rejects.toThrow('401')
  })
})
