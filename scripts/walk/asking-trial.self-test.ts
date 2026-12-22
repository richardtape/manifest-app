/**
 * `asking-trial.ts`'S OWN PROOF: the trial run over a pretend `make`, and its bar read off results
 * written here. Nothing of ours runs, and no model is asked.
 *
 *   node scripts/walk/asking-trial.self-test.ts [out-directory]
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  bar,
  page,
  readArgs,
  runTrial,
  TWELVE,
  type Trial,
  type TrialRun,
} from './asking-trial.ts'
import type { Listed } from './making.ts'
import { Report } from './report.ts'

const report = new Report(process.argv[2] ?? mkdtempSync(join(tmpdir(), 'asking-trial-')))
const same = (name: string, got: unknown, want: unknown) =>
  report.check(name, isDeepStrictEqual(got, want), `got ${JSON.stringify(got)}`)

const q = (ask: string) => ({ id: ask, ask, choices: null, usual: 'the usual' })
const listed = (over: Partial<Listed['asking']> = {}): Listed => ({
  conversationId: 'c1',
  list: [
    { id: 'S1', about: 'you', text: 'See them all.', from: 'see them', instead: null },
    { id: 'S2', about: 'edges', text: 'Late is fine.', from: null, instead: null },
  ],
  cannot: ['send an email'],
  retries: 0,
  asking: {
    rounds: 1,
    questions: 1,
    planQuestions: 0,
    buildQuestions: 0,
    edits: 0,
    notIt: 0,
    waits: [4, 10],
    agreedAt: null,
    readings: [
      {
        round: 1,
        questions: [q('How many?')],
        dropped: [
          { ask: 'Which CWL?', why: 'known', by: 'us' },
          { ask: 'What colour?', why: 'does-not-matter', by: 'reader' },
        ],
      },
    ],
    ...over,
  },
})
const asking = (n: number, waits = [4]) =>
  listed({
    questions: n,
    waits,
    readings: [
      {
        round: 1,
        dropped: [],
        questions: Array.from({ length: n }, (_, i) => q(`Q${i}?`)),
      },
    ],
  })

// ---- the twelve ----

same(
  'there are twelve, each with a name of its own',
  new Set(TWELVE.map((t) => t.id)).size,
  12,
)
same(
  'none is one of the benchmark’s four, nor worded like one',
  TWELVE.filter(({ words }) =>
    /reflection|office.?hour|peer|quiz|appointment|\bslot/i.test(words),
  ).map((t) => t.id),
  [],
)
same('one needs nothing asked', TWELVE.filter((t) => t.clear).length, 1)
const long = TWELVE.map((t) => t.words.split(/\s+/).length).sort((a, b) => b - a)[0]!
report.check('one is about 600 words', long > 540 && long < 680, String(long))
const biggest = Math.max(...TWELVE.map((t) => t.words.length))
report.check('every one fits what our page takes', biggest <= 4_000, String(biggest))

// ---- the run ----

const TRIALS: Trial[] = [
  { id: 'a', words: 'An app for a.', facts: ['ten people'] },
  { id: 'b', words: 'An app for b.', facts: [], clear: true },
]
async function go(make: (trial: Trial, n: number) => Promise<Listed>) {
  const kept: number[] = []
  let made = 0
  let clock = 0
  const runs = await runTrial(TRIALS, 2, {
    make: (trial) => make(trial, ++made).then((one) => ({ listed: one, answers: [] })),
    now: () => (clock += 1_000),
    keep: (all) => void kept.push(all.length),
    log: () => undefined,
  })
  return { runs, kept }
}
const all = await go(async () => listed())
same(
  'each is run once, then each again, and what is done is kept after every one',
  [all.runs.map((r) => `${r.id}${r.time}`), all.kept],
  [
    ['a1', 'b1', 'a2', 'b2'],
    [1, 2, 3, 4],
  ],
)
const one = await go(async (_trial, n) => {
  if (n === 2) throw new Error('the list never came')
  return listed()
})
same(
  'one that fails says why, and the rest go on',
  one.runs.map((r) => r.error),
  [null, 'the list never came', null, null],
)
for (const code of ['INTAKE_DAILY_LIMIT_REACHED', 'INTAKE_BUDGET_EXHAUSTED']) {
  const spent = await go(async (_trial, n) => {
    if (n === 2) throw new Error(`an intake session: 409 ${code}`)
    return listed()
  })
  same(`${code} ends it: asking again cannot help`, spent.runs.length, 2)
}

// ---- the bar ----

const runOf = (
  id: string,
  made: Listed | null,
  over: Partial<TrialRun> = {},
): TrialRun => ({
  id,
  time: 1,
  listed: made,
  answers: [],
  error: made === null ? 'x' : null,
  from: 0,
  to: 1,
  usd: 0.02,
  ...over,
})
const held = (runs: TrialRun[]) =>
  Object.fromEntries(bar(runs, TRIALS).map((line) => [line.id, line.held]))

same(
  'what a machine can hold: that every run ended, the clear one, the median and the wait',
  held([runOf('a', asking(6)), runOf('b', asking(0))]),
  { ended: true, clear: true, median: true, wait: true, reader: false },
)
same(
  'seven questions, one question of the clear request, and a slow screen do not hold',
  held([
    runOf('a', asking(7, [16])),
    runOf('a', asking(7, [16])),
    runOf('b', asking(7, [16])),
  ]),
  { ended: true, clear: false, median: false, wait: false, reader: false },
)
same('a run with no list does not hold', held([runOf('a', null)])['ended'], false)
same(
  'a clear request that was not run is not said to hold',
  held([runOf('a', asking(1))])['clear'],
  false,
)
const ours = {
  round: 1,
  questions: [],
  dropped: [{ ask: 'x', why: 'known', by: 'us' as const }],
}
same(
  'the second reader earns its call only by what it dropped itself',
  [listed(), listed({ readings: [ours] })].map(
    (made) => held([runOf('a', made)])['reader'],
  ),
  [true, false],
)

// ---- what a person reads ----

const text = page(
  [
    runOf('a', listed(), {
      answers: [{ ask: 'How many?', choices: null, answer: 'Ten.', note: null }],
    }),
    runOf('b', asking(9)),
    runOf('b', null),
  ],
  TRIALS,
)
for (const [name, said] of [
  ['their words', '> An app for a.'],
  ['each question, its answer and our guess', '1. How many? — Ten. (blank: the usual)'],
  [
    'what was dropped, by whom and why',
    '- What colour? — does-not-matter, by the reader',
  ],
  ['every line, a guess marked', '- S2 Late is fine. **(our guess)**'],
  ['whose words a line came from', '- S1 See them all. (from "see them")'],
  ['what we said we cannot do', 'We said we cannot: send an email'],
  ['a question past the eighth, marked to be read', '9. **past the eighth** Q8?'],
  ['why a run has no list', 'No list: x'],
  ['what a machine cannot hold, for a person', 'undoes what they said'],
] as const)
  report.check(`the page says ${name}`, text.includes(said), said)

// ---- the command ----

same('with nothing said, all twelve three times', readArgs([]), { only: null, times: 3 })
same('some, once', readArgs(['--only', 'tracker,clear', '--times', '1']), {
  only: ['tracker', 'clear'],
  times: 1,
})
for (const argv of [['--only', 'nobody'], ['--times', '0'], ['--fast']]) {
  let refused = ''
  try {
    readArgs(argv)
  } catch (error) {
    refused = (error as Error).message
  }
  report.check(
    `${argv.join(' ')} is refused, with the right form`,
    refused.includes('--times'),
  )
}

report.finish()
