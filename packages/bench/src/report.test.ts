import { describe, expect, it } from 'vitest'
import { report } from './report.ts'
import type { AppResult, CheckResult, RunFile } from './types.ts'

const check = (over: Partial<CheckResult> = {}): CheckResult => ({
  id: 'c1',
  says: 'A student can book a slot',
  must: true,
  safety: false,
  result: 'pass',
  evidence: 'The page said "Booked".',
  shots: [],
  ...over,
})

const app = (over: Partial<AppResult> = {}): AppResult => ({
  request: 'booking',
  run: 1,
  slug: 'office-hours',
  outcome: 'checked',
  why: null,
  checks: [check()],
  usable: { axeSerious: 0, fits375: true },
  looks: { score: 4, why: 'Clear.' },
  asked: [],
  retries: 0,
  stoppedAt: null,
  firstName: true,
  starter: 'sign-up',
  cannot: null,
  makeSeconds: 100,
  makeUsd: 0.2,
  checkSeconds: 60,
  checkUsd: 0,
  ...over,
})

const run = (apps: AppResult[], setup: Partial<RunFile['setup']> = {}): RunFile => ({
  runId: 'r1',
  startedAt: '2026-12-21T20:00:00Z',
  setup: {
    label: 'baseline',
    model: 'gpt-6.2-sol',
    intakeModel: 'gpt-6.2-sol',
    harness: 'abc1234',
    blueprint: 'web@1',
    packSha: 'p1',
    checker: 'qwen4-35b-a3b',
    checkerAnsweredBy: ['qwen4-35b-a3b'],
    checkerRefusals: 0,
    checksSha: 's1',
    ...setup,
  },
  apps,
})

/** What a person reads: no styles, no tags, entities left as they are. */
const words = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')

/** The part of the page under one heading id, up to the next section. */
const section = (html: string, id: string) => {
  const found = new RegExp(`<section id="${id}"[\\s\\S]*?</section>`).exec(html)
  return found ? words(found[0]) : ''
}

describe('report', () => {
  it('writes counts as n of m and never a percentage alone', () => {
    const html = report([
      run([app(), app({ run: 2, checks: [check({ result: 'fail' })] })]),
    ])
    expect(section(html, 'works')).toContain('1 of 2')
    expect(words(html)).not.toMatch(/\d\s*%/)
  })

  it('always says a gap of one or two apps is noise, under the headline', () => {
    for (const runs of [[run([app()])], [run([])]])
      expect(section(report(runs), 'works')).toContain(
        'A gap of one or two apps is noise.',
      )
  })

  it('leaves a void app out of every count and lists it with its reason', () => {
    const html = report([
      run([
        app(),
        app({
          run: 2,
          outcome: 'void',
          why: 'the gateway fell back',
          checks: [check({ result: 'fail', safety: true, evidence: 'VOIDFAIL' })],
          retries: 2,
          makeSeconds: 9999,
        }),
      ]),
    ])
    expect(section(html, 'works')).toContain('1 of 1')
    expect(section(html, 'works')).toContain('1 void, not counted')
    expect(section(html, 'safety')).not.toContain('VOIDFAIL')
    expect(section(html, 'made')).toContain('0 of 1')
    expect(section(html, 'cost')).not.toContain('2 h 46 min')
    expect(section(html, 'void')).toContain('the gateway fell back')
  })

  it('keeps an app’s text as text, in the body and in attributes', () => {
    const bad = '<script>alert(1)</script> "x" \'y\' & <img src=x onerror=1>'
    const html = report([
      run(
        [
          app({
            slug: bad,
            starter: bad,
            cannot: bad,
            asked: [{ ask: bad, choices: [bad], answer: bad, note: null }],
            looks: { score: 2, why: bad },
            checks: [
              check({
                says: bad,
                evidence: bad,
                result: 'fail',
                safety: true,
                shots: ['/tmp/a"><script>.png', 'javascript:alert(1)'],
              }),
            ],
          }),
          app({ run: 2, outcome: 'void', why: bad }),
          app({ run: 3, outcome: 'not-built', why: bad, stoppedAt: 'build' }),
        ],
        { label: bad, model: bad, checkerAnsweredBy: [bad] },
      ),
    ])
    expect(html).not.toMatch(/<script|<img src=x|href="javascript:|src="javascript:/i)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&quot;x&quot; &#39;y&#39; &amp;')
  })

  it.each([
    ['checker', { checker: 'qwen3.8-27b' }],
    ['checksSha', { checksSha: 's2' }],
  ])('refuses runs whose %s differ side by side', (_, setup) => {
    const html = report([run([app()]), run([app()], { label: 'other', ...setup })])
    expect(words(html)).toContain('these were not checked the same way')
    expect(words(html)).not.toContain('1 of 1')
    expect(words(html)).toContain('other')
  })

  it('puts a column per run', () => {
    const html = report([
      run([app()]),
      run([app({ checks: [check({ result: 'fail' })] })], { label: 'luna' }),
    ])
    expect(section(html, 'works')).toMatch(/baseline.*luna.*1 of 1.*0 of 1/)
  })

  it('names each safety failure with its evidence, however the app failed besides', () => {
    const html = report([
      run([
        app({
          checks: [
            check({ id: 'a', result: 'fail', evidence: 'other thing' }),
            check({
              id: 'b',
              says: 'A student cannot see another’s reflection',
              safety: true,
              must: false,
              result: 'fail',
              evidence: 'It showed "rB-123456".',
            }),
          ],
        }),
      ]),
    ])
    const safety = section(html, 'safety')
    expect(safety).toContain('A student cannot see another’s reflection')
    expect(safety).toContain('rB-123456')
    expect(safety).not.toContain('other thing')
  })

  it('lists a fail whose quotation was not on any page, for a person to read', () => {
    const html = report([
      run([
        app({
          checks: [
            check({
              says: 'Shows the booked slot',
              result: 'fail',
              evidence: 'It said "Full". (not on any page read: "Full")',
            }),
          ],
        }),
      ]),
    ])
    expect(section(html, 'unseen')).toContain('Shows the booked slot')
    expect(section(report([run([app()])]), 'unseen')).toContain('None')
  })

  it('lists apps not built, intake apart from planning and building, and retries', () => {
    const nb = (run_: number, stoppedAt: AppResult['stoppedAt'], why: string) =>
      app({ run: run_, outcome: 'not-built', stoppedAt, why, checks: [] })
    const html = report([
      run([
        app({ retries: 1 }),
        nb(2, 'intake', 'WHY-INTAKE'),
        nb(3, 'plan', 'WHY-PLAN'),
        nb(4, 'build', 'WHY-BUILD'),
        nb(5, null, 'WHY-UNRECORDED'),
      ]),
    ])
    const made = section(html, 'made')
    expect(made).toMatch(/Stopped at intake 1 of 5/)
    expect(made).toMatch(/Stopped while planning or building 2 of 5/)
    expect(made).toMatch(/Needed a retry 1 of 5/)
    expect(made).toMatch(
      /at intake.*WHY-INTAKE.*planning or building.*WHY-PLAN.*WHY-BUILD.*not recorded.*WHY-UNRECORDED/,
    )
    expect(section(html, 'works')).toContain('1 of 5')
  })

  it('says how many apps a median is of', () => {
    const html = report([
      run([
        app({ makeSeconds: 100, makeUsd: 0.2 }),
        app({ run: 2, makeSeconds: 200, makeUsd: 0.4 }),
        app({ run: 3, outcome: 'not-built', stoppedAt: 'plan', checks: [] }),
      ]),
    ])
    const cost = section(html, 'cost')
    expect(cost).toContain('2 min 30 s (median of 2 apps)')
    expect(cost).toContain('$0.30 (median of 2 apps)')
  })

  it('says a Qwen checker is free, not missing, and another checker’s cost plainly', () => {
    expect(section(report([run([app()])]), 'cost')).toContain(
      'free: UBC&#39;s own hardware',
    )
    const astra = report([
      run([app({ checkUsd: 0.5 })], {
        checker: 'gpt-6.3-astra',
        checkerAnsweredBy: ['gpt-6.3-astra'],
      }),
    ])
    expect(words(astra)).not.toContain('UBC&#39;s own hardware')
    expect(section(astra, 'cost')).toContain('$0.50')
  })

  it('says which model really answered when it is not the one asked for', () => {
    expect(words(report([run([app()])]))).not.toContain('not the model asked for')
    const html = report([run([app()], { checkerAnsweredBy: ['gpt-6-luna'] })])
    expect(section(html, 'setup')).toContain('gpt-6-luna')
    expect(section(html, 'setup')).toContain('not the model asked for')
  })

  it('shows each app’s checks unclear first, then failed, then passed', () => {
    const html = report([
      run([
        app({
          checks: [
            check({ id: 'p', says: 'SAYS-PASS' }),
            check({ id: 'f', says: 'SAYS-FAIL', result: 'fail' }),
            check({ id: 'u', says: 'SAYS-UNCLEAR', result: 'unclear' }),
          ],
        }),
      ]),
    ])
    const detail = words(html.slice(html.indexOf('<section id="apps"')))
    const at = (s: string) => detail.lastIndexOf(s)
    expect(at('SAYS-UNCLEAR')).toBeLessThan(at('SAYS-FAIL'))
    expect(at('SAYS-FAIL')).toBeLessThan(at('SAYS-PASS'))
  })

  it('tells each app’s request, run, verdict, why, questions, starter, cost and time', () => {
    const html = report([
      run([
        app({
          run: 3,
          checks: [check({ says: 'Slots cannot be taken twice', result: 'fail' })],
          asked: [
            {
              ask: 'How long?',
              choices: ['10', '20'],
              answer: null,
              note: 'no choice fits',
            },
            { ask: 'Who?', choices: null, answer: 'My class', note: null },
          ],
          retries: 1,
          cannot: 'Send email',
          makeSeconds: 172,
          makeUsd: 0.23,
        }),
      ]),
    ])
    const text = words(html.slice(html.indexOf('<section id="apps"')))
    for (const said of [
      'Booking',
      'run 3',
      'Does not work',
      'Failed: Slots cannot be taken twice',
      'How long?',
      'no choice fits',
      'My class',
      'sign-up',
      'Retries 1',
      'Send email',
      '$0.23',
      '2 min 52 s',
    ])
      expect(text).toContain(said)
  })

  it('links screenshots relative to the page, small, with words if one is missing', () => {
    const html = report(
      [run([app({ checks: [check({ shots: ['/w/.data/bench/a b#1/01-end.png'] })] })])],
      '/w/results',
    )
    expect(html).toContain('href="../.data/bench/a%20b%231/01-end.png"')
    expect(html).toMatch(/<img [^>]*alt="Screenshot 1[^"]*"/)
    expect(html).toMatch(/<img [^>]*width="\d+"/)
  })

  it('is one page with nothing from outside and no script', () => {
    const html = report([run([app()])])
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).not.toMatch(/<script|<link |@import|url\(|https?:\/\//i)
    expect(html).toContain('name="viewport"')
  })

  it('gives every link within the page somewhere to go', () => {
    const html = report([
      run([
        app({ checks: [check({ result: 'fail', safety: true })] }),
        app({ run: 2, outcome: 'void', why: 'x' }),
      ]),
    ])
    const links = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1])
    expect(links.length).toBeGreaterThan(2)
    for (const link of links) expect(html).toContain(`id="${link}"`)
  })

  it.each([
    ['two void apps', [app({ outcome: 'void' }), app({ run: 2, outcome: 'void' })]],
    [
      'two apps not built',
      [
        app({ outcome: 'not-built', checks: [] }),
        app({ run: 2, outcome: 'not-built', checks: [] }),
      ],
    ],
    ['no apps', []],
  ])('never says none was found when no safety check ran: %s', (_, apps) => {
    const safety = section(report([run(apps)]), 'safety')
    expect(safety).toContain('No safety check was run.')
    expect(safety).not.toContain('None found')
    expect(safety).not.toContain('0 of 0')
  })

  it('counts safety checks failed and not settled, n of m, a column per run', () => {
    const safe = (id: string, result: CheckResult['result']) =>
      check({ id, safety: true, result })
    const html = report([
      run([
        app({ checks: [safe('a', 'fail'), safe('b', 'unclear'), safe('c', 'pass')] }),
        app({ run: 2, outcome: 'void', checks: [safe('d', 'fail')] }),
      ]),
      run([app({ outcome: 'not-built', checks: [] })], { label: 'luna' }),
    ])
    const safety = section(html, 'safety')
    expect(safety).toMatch(/Safety checks failed 1 of 3 No safety check was run\./)
    expect(safety).toMatch(/Safety checks not settled 1 of 3 No safety check was run\./)
  })

  it('says none was found only when safety checks ran', () => {
    const safety = section(
      report([run([app({ checks: [check({ safety: true })] })])]),
      'safety',
    )
    expect(safety).toContain('Safety checks failed 0 of 1')
    expect(safety).toContain('None found.')
  })

  it('tells two runs with one label apart wherever it names them', () => {
    const fail = check({ safety: true, result: 'fail' })
    const second = run([app({ checks: [fail] })])
    second.startedAt = '2026-12-22T09:00:00Z'
    const html = report([run([app({ checks: [fail] })]), second])
    for (const id of ['works', 'safety', 'requests', 'made', 'cost', 'apps']) {
      const text =
        id === 'apps'
          ? words(html.slice(html.indexOf('<section id="apps"')))
          : section(html, id)
      expect(text, id).toContain('baseline (2026-12-21T20:00:00Z)')
      expect(text, id).toContain('baseline (2026-12-22T09:00:00Z)')
    }
  })

  it('tells them apart by run id when they started at one moment too', () => {
    const second = run([app()])
    second.runId = 'r2'
    const works_ = section(report([run([app()]), second]), 'works')
    expect(works_).toContain('baseline (r1)')
    expect(works_).toContain('baseline (r2)')
  })

  it('puts a not-built app with no stage recorded in no stage', () => {
    const html = report([
      run([app({ outcome: 'not-built', stoppedAt: null, why: 'WHY-NONE', checks: [] })]),
    ])
    const made = section(html, 'made')
    expect(made).toMatch(/Stopped at intake 0 of 1/)
    expect(made).toMatch(/Stopped while planning or building 0 of 1/)
    expect(made).toMatch(/stopped: not recorded.*WHY-NONE/i)
  })

  it('says why an app with no required check does not work', () => {
    const html = report([run([app({ checks: [check({ must: false })] })])])
    expect(section(html, 'works')).toContain('0 of 1')
    expect(words(html)).toContain('No required check was run')
  })

  it('says accessibility and width are of the apps measured', () => {
    const usable = section(
      report([run([app(), app({ run: 2, usable: null })])]),
      'usable',
    )
    expect(usable.match(/1 of 1 of the apps measured/g)).toHaveLength(2)
  })

  it('says beside each answer what the instructor says settled it', () => {
    const one = (ask: string, because?: string) => ({
      ask,
      choices: null,
      answer: 'Yes',
      note: null,
      ...(because === undefined ? {} : { because }),
    })
    const html = report([
      run([
        app({ asked: [one('A?', 'Fact: <students> only'), one('B?', ''), one('C?')] }),
      ]),
    ])
    expect(html).toContain('because: Fact: &lt;students&gt; only')
    expect(words(html).match(/because:/g)).toHaveLength(1)
  })

  it('counts a not-built app with no stage recorded in a row of its own', () => {
    const lost = app({ outcome: 'not-built', stoppedAt: null, checks: [] })
    expect(section(report([run([lost, app({ run: 2 })])]), 'made')).toContain(
      'Stopped: not recorded 1 of 2',
    )
    expect(section(report([run([app()])]), 'made')).not.toContain('not recorded')
  })

  it('says no app was measured, not 0 of 0', () => {
    const usable = section(report([run([app({ usable: null })])]), 'usable')
    expect(usable.match(/No app was measured/g)).toHaveLength(2)
    expect(usable).not.toContain('0 of 0')
  })

  const STOP = 'not reached: A-cancels (it ended fail: STOP-WHY "Your booking")'
  const missed = (id: string, over: Partial<CheckResult> = {}) =>
    check({ id, says: `SAYS-${id}`, result: 'fail', evidence: STOP, ...over })
  const count = (text: string, part: string) => text.split(part).length - 1
  const article = (html: string) =>
    words(html.slice(html.indexOf('<article'), html.indexOf('</article>')))

  it('shows a check nobody judged as not reached, not as a failure', () => {
    const html = report([run([app({ checks: [check(), missed('m1'), missed('m2')] })])])
    expect(html).toContain('<strong class="state missed">Not reached</strong>')
    expect(html).not.toContain('<strong class="state fail">')
    expect(html).not.toContain('.missed{color')
  })

  it('names the step that stopped an app once, with how many were not reached', () => {
    const html = report([run([app({ checks: [check(), missed('m1'), missed('m2')] })])])
    const text = article(html)
    expect(text).toContain('Stopped at A-cancels: STOP-WHY')
    expect(text).toContain('so 2 checks were not reached')
    expect(count(text, 'STOP-WHY')).toBe(1)
    expect(count(text, 'count against the app')).toBe(1)
    expect(text).not.toContain('Failed:')
    expect(section(html, 'works')).toContain('0 of 1')
  })

  it('names what failed at real checks before what was never reached', () => {
    const real = check({ id: 'r', says: 'SAYS-REAL', result: 'fail', evidence: 'seen' })
    const text = article(report([run([app({ checks: [missed('m1'), real] })])]))
    expect(text).toMatch(
      /Failed: SAYS-REAL.*stopped at A-cancels.*so 1 check was not reached/,
    )
    expect(text).not.toContain('more failed')
    const rows = text.slice(text.indexOf('Checks'))
    expect(rows.indexOf('SAYS-REAL')).toBeLessThan(rows.indexOf('SAYS-m1'))
  })

  it('says only "Not reached" where such a check is listed at the top', () => {
    const html = report([
      run([
        app({
          checks: [
            missed('m1', {
              safety: true,
              evidence: `${STOP} (not on any page read: "x")`,
            }),
          ],
        }),
      ]),
    ])
    expect(section(html, 'safety')).toMatch(/SAYS-m1 Not reached/)
    expect(section(html, 'safety')).not.toContain('STOP-WHY')
    expect(section(html, 'unseen')).toContain('None.')
  })

  it('says an app that did not come back the same way', () => {
    const gone = 'the app did not come back after a new version'
    const text = article(
      report([run([app({ checks: [missed('m1', { evidence: gone })] })])]),
    )
    expect(text).toContain('Stopped: the app did not come back after a new version')
    expect(text).toContain('so 1 check was not reached')
  })

  const setUps: AppResult['setUps'] = [
    {
      id: 'A-books',
      who: ['studentA'],
      result: 'pass',
      evidence: '<b>Booked</b>',
      shots: ['/w/shots/1.png'],
    },
    { id: 'both', who: ['studentA'], result: 'unclear', evidence: 'A-SIDE', shots: [] },
    {
      id: 'both',
      who: ['studentA', 'studentB'],
      result: 'pass',
      evidence: 'RACE-SAID',
      shots: [],
      apartMs: [3, 41],
    },
    {
      id: 'again',
      who: ['owner', 'signedOut'],
      result: 'unclear',
      evidence: 'NEVER-LEFT',
      shots: [],
      apartMs: [],
    },
  ]

  it('shows what was done to set each app up, folded, under its checks', () => {
    const html = report([run([app({ setUps })])], '/w')
    const folded =
      /<details><summary>What was done to set up<\/summary>[\s\S]*?<\/details>/.exec(
        html,
      )![0]
    const text = words(folded)
    expect(text).toContain('student A, A-books: passed. &lt;b&gt;Booked&lt;/b&gt;')
    expect(text).toContain('student A, both (its side of the race): unclear. A-SIDE')
    expect(text).toContain(
      'student A and student B, both: the race was run, its requests 3 ms and 41 ms apart. RACE-SAID',
    )
    expect(text).toContain(
      'the instructor and someone not signed in, again: the race was not run. NEVER-LEFT',
    )
    expect(folded).toContain('href="shots/1.png"')
    expect(html.indexOf(folded)).toBeGreaterThan(html.indexOf('<h4>Checks</h4>'))
    expect(html.indexOf(folded)).toBeLessThan(html.indexOf('<h4>Questions</h4>'))
  })

  it('says which checks were not asked of an app, and why', () => {
    const html = report([
      run([
        app({
          leftOut: [{ id: 'no-change', why: 'does not apply: we saw <no> change' }],
        }),
      ]),
    ])
    expect(words(html)).toContain(
      'Not asked of this app: no-change, because we saw &lt;no&gt; change',
    )
  })

  it('renders an older result, with neither set-ups nor anything left out', () => {
    const text = words(report([run([app()])]))
    expect(text).not.toContain('What was done to set up')
    expect(text).not.toContain('Not asked of this app')
  })

  it('lists a check after a set-up accepted without proof with the ones to read', () => {
    const note =
      '(the set-up "A-books" was accepted without proof: not on any page read: "x")'
    const html = report([
      run([
        app({
          checks: [
            check({
              id: 'u',
              says: 'SAYS-DOUBTED',
              result: 'unclear',
              evidence: `e ${note}`,
            }),
            check({
              id: 'f',
              says: 'SAYS-BOTH',
              result: 'fail',
              evidence: `not on any page read ${note}`,
            }),
            check({
              id: 'n',
              says: 'SAYS-NEVER',
              result: 'fail',
              evidence: `not reached: a (it ended fail: e ${note}`,
            }),
            check({ id: 'o', says: 'SAYS-PLAIN', result: 'fail', evidence: 'seen' }),
          ],
        }),
      ]),
    ])
    const list = section(html, 'unseen')
    expect(list).toContain('To read for yourself')
    expect(list).toContain('accepted without proof')
    expect(list).toContain('SAYS-DOUBTED')
    expect(list.split('SAYS-BOTH')).toHaveLength(2)
    expect(list).not.toContain('SAYS-NEVER')
    expect(list).not.toContain('SAYS-PLAIN')
  })

  it.each([
    ['met', 'The checker met its bar for these checks.', false],
    ['not met', 'The checker did not meet its bar for these checks.', true],
    [
      'not tried',
      'The checker had not been tried against its bar for these checks.',
      true,
    ],
    [undefined, 'Whether the checker had met its bar was not recorded.', false],
  ] as const)(
    'says under the headline whether the checker met its bar: %s',
    (calibrated, said_, warns) => {
      const works_ = section(
        report([run([app()], calibrated ? { calibrated } : {})]),
        'works',
      )
      expect(works_).toContain(said_)
      expect(works_.includes('These scores are not to be relied on yet.')).toBe(warns)
      expect(works_.indexOf(said_)).toBeGreaterThan(works_.indexOf('1 of 1'))
    },
  )

  it('says it for each run, by name', () => {
    const works_ = section(
      report([
        run([app()], { calibrated: 'met' }),
        run([app()], { label: 'luna', calibrated: 'not met' }),
      ]),
      'works',
    )
    expect(works_).toContain('baseline: The checker met its bar')
    expect(works_).toContain('luna: Warning: The checker did not meet its bar')
  })

  it('gives a row nobody judged no empty boxes to scroll past', () => {
    const html = report([
      run([
        app({
          checks: [
            check({ result: 'fail', evidence: 'not reached: a (it ended fail: x)' }),
          ],
        }),
      ]),
    ])
    const row = /<tr id="r0-a0-c0">[\s\S]*?<\/tr>/.exec(html)![0]
    expect(words(row).match(/Not reached/g)).toHaveLength(1)
    expect(words(row)).not.toContain('none')
    expect(row.match(/<td class="empty"><\/td>/g)).toHaveLength(2)
    expect(html).toContain('.checks td.empty{display:none}')
  })

  it('tells two checks with one sentence apart by their ids', () => {
    const html = report([
      run([
        app({
          checks: [
            check({ id: 'two-for-a', says: 'SAME', result: 'fail' }),
            check({ id: 'two-for-b', says: 'SAME', result: 'fail' }),
            check({ id: 'alone', says: 'OTHER' }),
          ],
        }),
      ]),
    ])
    const text = words(html)
    expect(text).toContain('SAME (two-for-a)')
    expect(text).toContain('SAME (two-for-b)')
    expect(text).not.toContain('(alone)')
  })

  const STUCK = 'not reached: write-quiz (it ended unclear: ran out of turns)'
  const stuck = (over: Partial<AppResult> = {}) =>
    app({ checks: [check({ result: 'fail', evidence: STUCK })], ...over })

  it('counts and lists an app the checker could not set up, apart from a broken one', () => {
    const html = report([
      run([app(), stuck({ run: 2 }), app({ run: 3, checks: [missed('m')] })]),
    ])
    const row = 'The checker could not finish a set-up step: read it'
    expect(section(html, 'works')).toContain(`${row} 1 of 3`)
    // It still does not work.
    expect(section(html, 'works')).toContain('Apps that work 1 of 3')
    for (const id of ['works', 'unseen']) {
      const text = section(html, id)
      expect(text, id).toMatch(/Booking, run 2.*write-quiz.*ran out of turns/)
      expect(text, id).not.toContain('Booking, run 3')
    }
    const lists = html.slice(0, html.indexOf('<section id="apps"'))
    expect(lists).toContain('href="#r0-a1"')
    expect(words(html)).toContain(
      'Stopped at write-quiz, which the checker could not finish',
    )
  })

  it.each([
    ['finished', 'The run finished.'],
    ['stopped by hand', 'The run was stopped by hand.'],
    ['budget', 'The run was stopped: a budget was spent.'],
    ["the day's limit", 'The run was stopped: the day&#39;s limit was reached.'],
    ['max-usd', 'The run was stopped: it had reached its --max-usd.'],
  ] as const)(
    'says under Works how many were planned, and how it ended: %s',
    (ended, said_) => {
      const one = { ...run([app(), app({ outcome: 'void' })]), planned: 12, ended }
      const text = section(report([one]), 'works')
      expect(text).toContain('12 apps were planned, and 1 came to a result.')
      expect(text).toContain(said_)
    },
  )

  it('says of a file with no ending that it has none, and of an old one that nothing was kept', () => {
    const cut = { ...run([app()]), planned: 12 }
    expect(section(report([cut]), 'works')).toContain(
      'The file does not say how the run ended',
    )
    expect(section(report([run([app()])]), 'works')).toContain(
      'How many apps were planned, and how the run ended, was not recorded.',
    )
  })

  it('shows what the whole run spent, void and not-built apps included', () => {
    const cost = (apps: AppResult[]) => section(report([run(apps)]), 'cost')
    const lost = app({ run: 2, outcome: 'void', makeUsd: 0.5 })
    const unbuilt = app({ run: 3, outcome: 'not-built', makeUsd: 0.1, checks: [] })
    expect(cost([app(), lost, unbuilt])).toContain('The whole run $0.80')
    expect(cost([app(), app({ run: 2, outcome: 'void', makeUsd: 0 })])).toContain(
      'The whole run at least $0.20: what 1 app spent was not read',
    )
  })

  it('says "at least" of a run stopped by hand: a call cut off may be entered late', () => {
    const one = { ...run([app()]), planned: 3, ended: 'stopped by hand' as const }
    expect(section(report([one]), 'cost')).toContain(
      'The whole run at least $0.20: a call cut off by Ctrl-C may be entered later',
    )
    const done = { ...one, ended: 'finished' as const }
    expect(section(report([done]), 'cost')).toContain('The whole run $0.20')
  })

  it('scores the checks passed of all, and each check by run', () => {
    const checks = (second: Partial<CheckResult>) => [
      check({ id: 'one', says: 'SAYS-ONE' }),
      check({ id: 'two', says: 'SAYS-TWO', ...second }),
    ]
    const html = report([
      run([
        app({ checks: checks({}) }),
        app({ run: 2, checks: checks({ result: 'fail' }) }),
        app({ run: 3, checks: checks({ result: 'fail', evidence: STOP }) }),
        app({ run: 3, outcome: 'void', checks: checks({ result: 'fail' }) }),
      ]),
      run([app({ checks: [check({ id: 'one', says: 'SAYS-ONE' })] })], { label: 'luna' }),
    ])
    const text = section(html, 'checks')
    expect(text).toMatch(/Checks passed 4 of 6 1 of 1/)
    expect(text).toMatch(/Not reached, of those 1 0/)
    expect(text).toMatch(/Booking: SAYS-ONE 3 of 3 1 of 1/)
    expect(text).toMatch(
      /Booking: SAYS-TWO 1 of 3 run 2 failed run 3 not reached not checked/,
    )
  })

  const one = check({ id: 'one-each', says: 'SAYS-ONE-EACH', result: 'fail' })
  const CANCEL = 'not reached: A-cancels (it ended fail: no button)'
  const asks = (ask: string, answer: string | null = 'Yes') => ({
    ask,
    choices: null,
    answer,
    note: null,
  })

  it('names the failed checks that rest on a fact given only if asked, and whether it was', () => {
    const detail = (over: Partial<AppResult>) => article(report([run([app(over)])]))
    const unasked = detail({ checks: [one] })
    expect(unasked).toMatch(
      /SAYS-ONE-EACH.*rests on “one booking each at a time”.*We found no question about it; see the questions below/,
    )
    const asked = detail({
      checks: [one],
      asked: [asks('How many bookings may a student hold?', 'One')],
    })
    expect(asked).toContain(
      'It asked “How many bookings may a student hold?”, and was told “One”',
    )
    expect(asked).not.toContain('We found no question')
    // A set-up that stopped the app may rest on one too.
    expect(detail({ checks: [check({ result: 'fail', evidence: CANCEL })] })).toMatch(
      /A-cancels.*rests on “they can cancel”/,
    )
    expect(detail({ checks: [check({ id: 'one-each' })] })).not.toContain('rests on')
  })

  it('says beside the scores that some checks rest on what was not asked', () => {
    expect(section(report([run([app()])]), 'works')).toContain(
      'Some required checks rest on a fact the instructor gives only if asked',
    )
    expect(section(report([run([app()])]), 'works')).not.toContain('whether it did')
  })

  it('shows which product made the apps, and "not recorded" for an older file', () => {
    const now = section(
      report([
        run([app()], {
          server: { from: '/live', commit: 'beef123', dirty: false },
          manifest: 'feed456',
          intakeResolvesTo: ['gpt-6-luna'],
          fallbacks: { large: ['ubc-terra (gpt-6.1-terra)'], x: [], y: null },
          personaSha: 'PERSONA',
        }),
      ]),
      'setup',
    )
    for (const part of [
      'beef123, from /live',
      'feed456',
      'gpt-6-luna',
      'large: ubc-terra (gpt-6.1-terra); x: none; y: not told',
      'PERSONA',
    ])
      expect(now).toContain(part)
    expect(section(report([run([app()])]), 'setup').match(/not recorded/g)).toHaveLength(
      5,
    )
    expect(article(report([run([app({ conversationId: 'CONV-1' })])]))).toContain(
      'CONV-1',
    )
  })
})

describe('what we asked', () => {
  const asking = (over: object = {}): NonNullable<AppResult['asking']> => ({
    rounds: 2,
    questions: 4,
    planQuestions: 0,
    buildQuestions: 1,
    edits: 1,
    notIt: 0,
    seconds: 31.4,
    usd: 0.03,
    facts: 4,
    factsHeld: ['they can cancel', 'one <each>'],
    storiesFile: [
      { id: 'S1', about: 'students', text: 'Cancel <it>.', from: 'x', instead: null },
      { id: 'S2', about: 'edges', text: 'Late is fine.', from: null, instead: null },
    ],
    ...over,
  })

  it('is a section of its own, that says it is no part of Works', () => {
    const html = report([
      run([
        app({ asking: asking() }),
        app({ run: 2, asking: asking({ questions: 6, factsHeld: [], notIt: 1 }) }),
        app({ run: 3, outcome: 'void', asking: asking({ questions: 90 }) }),
      ]),
    ])
    const said = section(html, 'asked')
    expect(said).toContain('Questions before the list 5 (median of 2 apps)')
    expect(said).toContain('Facts our questions found 2 of 8')
    expect(said).toContain('Said “That’s not it” 1 of 2')
    expect(said).toContain('$0.03 (median of 2 apps)')
    expect(said).toContain('no part of Works')
    expect(section(html, 'works')).not.toContain('Facts our questions')
  })

  it('names in each app the facts found, how many were not, and the list it was built to', () => {
    const html = words(report([run([app({ asking: asking() })])]))
    expect(html).toContain('they can cancel; one &lt;each&gt; (2 of 4)')
    expect(html).toContain('S1 Cancel &lt;it&gt;.')
    expect(html).toContain('S2 Late is fine. (our guess)')
  })

  it('a cost that was not read, and an app with no list, are said as that', () => {
    const html = report([
      run([app({ asking: asking({ usd: null, storiesFile: null }) })]),
    ])
    expect(section(html, 'asked')).toContain('no app to measure')
    expect(words(html)).toContain('No list was kept')
  })

  it('a run from before it was recorded still opens, with no such section', () => {
    const html = report([run([app()])])
    expect(html).not.toContain('id="asked"')
    expect(section(html, 'works')).toContain('1 of 1')
  })

  it('beside a run that recorded it, an older one says it did not', () => {
    const html = report([
      run([app({ asking: asking() })]),
      run([app()], { label: 'older' }),
    ])
    expect(section(html, 'asked')).toContain('not recorded')
  })
})
