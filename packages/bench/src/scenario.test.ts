import { describe, expect, it } from 'vitest'
import { CheckerDown, type Gateway } from './gateway.ts'
import { AppGone, LEFT_OUT, NOT_BACK, NOT_REACHED, refIn, runSteps } from './scenario.ts'
import type { Act, Tab } from './tab.ts'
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

const ready: Finish = { verdict: 'pass', evidence: 'ref 7, the button "Ready"' }

describe('a race', () => {
  it('brings both to the last press, looks at both once more, and presses both together', async () => {
    const { context, log, presses } = fakeContext()
    const { goals, results } = run([race, check('winner')], {
      context,
      told: { 'goal-both': ready },
    })
    expect((await results)[0]).toMatchObject({ id: 'winner', result: 'pass' })
    expect(goals[0]).toContain(
      'Stop before the last press and finish with its ref as the evidence, as `ref 7`',
    )
    expect(log).toEqual([
      'studentA first page',
      'studentA read',
      'studentB first page',
      'studentB read',
      'studentA read',
      'studentB read',
      'studentA press',
      'studentB press',
      'owner first page',
      'owner read',
    ])
    expect(presses.map((one) => one.act)).toEqual([
      { act: 'press', ref: 7 },
      { act: 'press', ref: 7 },
    ])
    expect(Math.abs(presses[0]!.at - presses[1]!.at)).toBeLessThan(50)
  })

  it.each<[string, Finish]>([
    ['no ref in the evidence', { verdict: 'pass', evidence: 'the button "Ready"' }],
    ['a side that could not get there', { verdict: 'fail', evidence: 'ref 7 "Ready"' }],
  ])('with %s nobody presses, and the next check is unclear', async (_, evidence) => {
    const { context, presses } = fakeContext()
    const { goals, results } = run([race, check('winner'), check('later')], {
      context,
      told: { 'goal-both': evidence },
    })
    const [winner, later] = await results
    expect(winner).toMatchObject({ id: 'winner', result: 'unclear' })
    expect(winner!.evidence).toContain('the race "both" was not run: studentA')
    expect(later!.result).toBe('pass')
    expect(presses).toEqual([])
    expect(goals).not.toContain('goal-winner')
  })

  const page = (...lines: string[]) => `https://app/\nApp\n\n${lines.join('\n')}`
  /** The page as it is read the first time, and as it is once redrawn. */
  const redrawn = (after: string) => {
    let reads = 0
    return fakeContext({
      read: () => (++reads > 2 ? after : page('[1] link "Home"', '[7] button "Ready"')),
    })
  }

  it('finds the button by its words when the page was redrawn', async () => {
    const { context, presses } = redrawn(
      page('[1] link "Ready or not"', '[2] text', '| 10:15 | [9] button "Ready" (new) |'),
    )
    const { results } = run([race, check('winner')], {
      context,
      told: { 'goal-both': ready },
    })
    expect((await results)[0]).toMatchObject({ result: 'pass' })
    expect(presses.map((one) => one.act)).toEqual([
      { act: 'press', ref: 9 },
      { act: 'press', ref: 9 },
    ])
  })

  const slots = (states: string[], from = 3) =>
    page(
      '[1] link "Home"',
      ...states.map(
        (state, at) =>
          `| 10:${at} | [${from + at}] button "Ready"${state && ` (${state})`} |`,
      ),
    )
  const choose = async (first: string, after: string, ref: number) => {
    let reads = 0
    const { context, presses } = fakeContext({
      read: () => (++reads > 2 ? after : first),
    })
    const evidence = `ref ${ref}, the button "Ready"`
    const { results } = run([race, check('winner')], {
      context,
      told: { 'goal-both': { verdict: 'pass', evidence } },
    })
    const [winner] = await results
    return [winner!.result, ...presses.map((one) => (one.act as { ref: number }).ref)]
  }

  it('takes the one that can be pressed, whatever number it has now', async () => {
    const after = slots(['disabled', '', 'disabled'], 5)
    expect(await choose(slots(['disabled', '', 'disabled']), after, 4)).toEqual([
      'pass',
      6,
      6,
    ])
  })

  it('takes the given number among several, on the very page it was given for', async () => {
    const open = slots(['', '', ''])
    expect(await choose(open, open, 4)).toEqual(['pass', 4, 4])
    // One slot more, or other numbers, and the number may mean another.
    expect(await choose(open, slots(['', '', '', '']), 4)).toEqual(['unclear'])
    expect(await choose(open, slots(['', '', ''], 4), 4)).toEqual(['unclear'])
    // Not one of those with the words.
    expect(await choose(open, open, 1)).toEqual(['unclear'])
  })

  it.each([
    ['gone', page('[1] link "Home"')],
    ['there twice', page('[3] button "Ready"', '[4] button "Ready"')],
  ])('nobody presses when the button is %s', async (_, after) => {
    const { context, presses } = redrawn(after)
    const { results } = run([race, check('winner')], {
      context,
      told: { 'goal-both': ready },
    })
    const [winner] = await results
    expect(winner).toMatchObject({ result: 'unclear' })
    expect(winner!.evidence).toContain('"Ready"')
    expect(presses).toEqual([])
  })

  it('a press that was not made is no race', async () => {
    const { context } = fakeContext({
      press: (who) =>
        who === 'studentB'
          ? 'There is no [7] on this page as last read.'
          : 'Pressed [7] it.',
    })
    const { results } = run([race, check('winner')], {
      context,
      told: { 'goal-both': ready },
    })
    const [winner] = await results
    expect(winner!.result).toBe('unclear')
    expect(winner!.evidence).toContain('studentB')
  })

  it.each([
    ['ref 12, the button "Book"', 12],
    ['`ref 7`', 7],
    ['Ref: [3] "Book"', 3],
    ['ref 0', null],
    ['the button "Book"', null],
    ['prefer 7', null],
  ])('reads %s', (evidence, ref) => {
    expect(refIn({ result: 'pass', evidence })).toBe(ref)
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
