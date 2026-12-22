/**
 * TWELVE DESCRIPTIONS, AND WHAT WE ASK ABOUT EACH (asking better questions, Task 8): each goes
 * through our real server as far as its list, answered by the benchmark's stand-in instructor from
 * a few facts, and nothing is named, made or built. It holds the parts of the plan's bar a machine
 * can; whether a question was a good one is for a person, who reads the page it writes.
 *
 *   node scripts/walk/asking-trial.ts [--only tracker,clear] [--times 3]
 *
 * It wants our server on 7105 (its store named by MANIFEST_APP_DB when it does not run from the main
 * checkout), the control plane on 7100, UBC_AI_GATEWAY_API_KEY and NODE_EXTRA_CA_CERTS. Each run
 * starts one intake session. `asking-trial.self-test.ts` is its proof.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { gateway } from '../../packages/bench/src/gateway.ts'
import { PEOPLE } from '../../packages/bench/src/people.ts'
import { persona } from '../../packages/bench/src/persona.ts'
import {
  CHECKER,
  platformUp,
  readSpend,
  spendRows,
} from '../../packages/bench/src/platform.ts'
import type { Asked } from '../../packages/bench/src/types.ts'
import { makeApp, sql, type Listed } from './making.ts'
import { signIn } from './sign-in.ts'

const EDGE = 'https://app.manifest.internal'
/** The store's version from which there is a list. */
const LISTS_FROM = 15

export interface Trial {
  id: string
  words: string
  /** What the stand-in knows, and tells only if asked. */
  facts: string[]
  /** It says all that matters: nothing should be asked. */
  clear?: true
}

/** NOT THE BENCHMARK'S FOUR, NOR WORDED LIKE THEM: tuning on those would teach to them. */
export const TWELVE: Trial[] = [
  {
    id: 'equipment',
    words:
      'I run a teaching lab. Students take out microscopes, pipettes and scales, and half the time nobody knows where anything is. I want a log of who has what.',
    facts: [
      'about 40 items and 90 students',
      'a loan is two days at most',
      'I want to see what is overdue first',
      'students log it themselves, on their phones',
      'something broken is reported, and then nobody can take it',
    ],
  },
  {
    id: 'field-trip',
    words:
      'We take second years to the Capilano watershed in October. They need to sign up, and I need to know about allergies. The bus holds 45.',
    facts: [
      'one trip, one bus',
      'a waiting list when it is full, and the next person moves up by themselves',
      'only I see the allergies',
      'they can drop out until the Friday before',
    ],
  },
  {
    id: 'vocabulary',
    words:
      'A little drill for my first-year Japanese students: they see a word and say what it means, and the ones they get wrong come back more often.',
    facts: [
      'about 30 new words a week, which I type in',
      'they type the meaning in English, and small slips are fine',
      'I want to see which words the class finds hardest',
      'nothing counts for marks',
    ],
  },
  {
    id: 'reading-order',
    words:
      'In my graduate seminar we argue every year about which paper to read next. I would like students to put forward papers and settle the order between them.',
    facts: [
      '12 students',
      'each may put forward two papers',
      'they vote, and I have the last word',
      'the order is fixed a week ahead',
    ],
  },
  {
    id: 'question-box',
    words:
      'Students in my big lecture will not put their hands up. I want somewhere they can ask me things during class without anyone knowing it was them.',
    facts: [
      '300 students',
      'not even I should know who asked',
      'others can say they have the same question',
      'I mark one as answered and it goes to the bottom',
      'it starts empty each lecture, and I can look back at old ones',
    ],
  },
  {
    id: 'tracker',
    words:
      "Groups of four work on a term project and I only find out in the last week that somebody has done nothing. I'd like to see how each group is getting on.",
    facts: [
      '18 groups, which I set',
      'each student says once a week what they did',
      'groups do not see each other',
      'a student can tell me privately that something is wrong',
    ],
  },
  {
    id: 'vague',
    words: 'Something for my class.',
    facts: [
      'an introductory soil science course, 80 students',
      'they bring in photographs of soil from where they live',
      'everyone can look at all of them on a map or a list',
      'I pick some to talk about in class',
    ],
  },
  {
    id: 'long',
    words: [
      "I have taught Introduction to Museum Studies for eleven years now, first at a college in Ontario and since 2019 here, and I should say at the outset that I am not a technical person, though my nephew is, and he tells me that what I am about to describe is easy, which in my experience is what people say about other people's work. The course has changed a good deal. When I began we had one textbook and a slide carousel. Now we have a reading package, two guest speakers a term, and a visit to the Museum of Anthropology which the students always say is the best part of the course, although it is a nuisance to arrange and last year the bus was forty minutes late and we missed the talk we had come for.",
      'There are usually between fifty and sixty students. About half are in Art History and the rest come from everywhere: Forestry one year, a very good pair from Engineering the next. I mention this because they arrive knowing quite different things, and the first two weeks are always a little uneven. I have tried a survey at the start of term, on paper, and I have tried simply asking them, and neither told me much. My colleague down the hall swears by coloured cards. I have not tried the cards.',
      'What I like best is the third week. I bring in objects. Nothing valuable: a butter mould, a glass fishing float, a tram ticket from Glasgow, a thing my grandmother used that nobody has ever identified and which I have come to suspect is part of something else. We pass them round and talk about what a label should say, and how much of it is the object and how much is us. It is a noisy class, and people who have not said a word all term turn out to have opinions about fishing floats. I would not change it for anything.',
      "Now, the marking. I do the marking myself, except for the final essays, which I share with a teaching assistant when the department can find me one. This year they have. The library has been very helpful about the reading package, and I have finally persuaded them to scan the 1983 chapter the right way up. The room is too warm, but that is nobody's fault, or at any rate nobody will admit to it. We meet on Tuesdays and Thursdays.",
      'So here is what I would actually like. After the third week I want each student to be able to put up a picture of an object of their own, from home or from wherever they like, with a label they have written for it, no more than fifty words, and I want the whole class to be able to walk through them as if it were a small exhibition. That is all.',
      'I had thought of asking for other things as well. There is the matter of the attendance sheet, which goes missing, and the guest speakers, who never send their slides. But my nephew says that one should ask for one thing at a time, and on balance I believe he is right, so please do not trouble yourselves about any of that. The term begins in the second week of January. If it is ready by the end of the month that would be more than soon enough, and I am grateful for whatever you can do.',
    ].join('\n\n'),
    facts: [
      'one object each',
      'names are shown on the labels',
      'they can change the picture or the label until the class about it',
      'I can take one down',
    ],
  },
  {
    id: 'contradicts',
    words:
      "I need a place where my students post weekly field notes. It has to be completely private, so that nobody but me ever reads a note. Everyone should be able to comment on each other's notes, because that is where the learning happens.",
    facts: [
      '25 students',
      'classmates may read and comment once I have read a note and opened it to them',
      'until then only I see it',
    ],
  },
  {
    id: 'cannot',
    words:
      'I want students to hand in their lab safety forms online. Email me each time one comes in, remind by email the ones who have not, and put the result in the Canvas gradebook.',
    facts: [
      '120 students',
      'the form is ten statements to tick and a signature typed at the end',
      'I need to see who has not done it',
      'nobody goes into the lab without it',
    ],
  },
  {
    id: 'clear',
    words:
      'A page for one section of 30 students to choose a presentation topic. I type in the 30 topics. Each student picks one, first come first served; a topic that is taken shows as taken, without saying by whom. A student can change to any free topic until 31 January, and after that nothing can be changed. Only I see who has which topic, as one list by student name. I can add a topic or move a student at any time. Keep it until the end of term.',
    facts: ['all of it is as I wrote'],
    clear: true,
  },
  {
    id: 'halting',
    words:
      'Hello, I am teach the statistic for nurse. Student many time is not understand homework where stuck. I want they can say which step is stuck and I see which step is most problem. Sorry for my english.',
    facts: [
      '70 students',
      'homework is every week, with five or six steps, which I write in',
      'students can say more than one step, and write a few words why',
      'their names are for me only',
    ],
  },
]

export interface TrialRun {
  id: string
  time: number
  /** Null when it ended before there was a list; `error` says why. */
  listed: Listed | null
  answers: Asked[]
  error: string | null
  from: number
  to: number
  /** What our model cost, read at the end from the gateway's own rows; null when not read. */
  usd: number | null
}

export interface TrialDeps {
  make(trial: Trial): Promise<{ listed: Listed; answers: Asked[] }>
  now(): number
  /** Every run so far: a trial cut short keeps what it had. */
  keep(runs: TrialRun[]): void
  log(line: string): void
}

/** Nothing more can be asked today, or this month. */
const SPENT = /INTAKE_(DAILY_LIMIT_REACHED|BUDGET_EXHAUSTED)/

/** Every description once, then every one again: a trial stopped early still covers all. */
export async function runTrial(
  trials: Trial[],
  times: number,
  deps: TrialDeps,
): Promise<TrialRun[]> {
  const runs: TrialRun[] = []
  for (let time = 1; time <= times; time++)
    for (const trial of trials) {
      const from = deps.now()
      const run: TrialRun = {
        id: trial.id,
        time,
        listed: null,
        answers: [],
        error: null,
        from,
        to: from,
        usd: null,
      }
      try {
        Object.assign(run, await deps.make(trial))
      } catch (error) {
        run.error = error instanceof Error ? error.message : String(error)
      }
      run.to = deps.now()
      runs.push(run)
      deps.keep(runs)
      const asked = run.listed?.asking
      deps.log(
        `${trial.id} ${time}: ${
          asked === undefined
            ? run.error
            : `${asked.questions} questions in ${asked.rounds} rounds, ${run.listed!.list.length} lines`
        }`,
      )
      if (run.error !== null && SPENT.test(run.error)) return runs
    }
  return runs
}

const middle = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b)
  const half = Math.floor(sorted.length / 2)
  if (sorted.length === 0) return null
  return sorted.length % 2 === 1 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2
}

/** What a person decides, reading the page: the plan's Step 3. */
const FOR_A_PERSON = [
  'No question undoes what they said, asks what we know, or offers what we cannot do.',
  'At most one run in twelve has a question that does not matter.',
  'Of the questions past the eighth, none that does not matter.',
  'Every list marks as our guess what nobody said.',
  'If a good question was dropped in more than two runs, loosen the second reader.',
]

/** THE PART OF THE PLAN'S BAR A MACHINE CAN HOLD. */
export function bar(
  runs: TrialRun[],
  trials: Trial[] = TWELVE,
): { id: string; held: boolean; says: string }[] {
  const asked = (run: TrialRun) => run.listed?.asking.questions ?? null
  const all = runs.flatMap((run) => asked(run) ?? [])
  const clear = new Set(trials.filter((trial) => trial.clear).map((trial) => trial.id))
  const clears = runs.filter((run) => clear.has(run.id))
  const questions = middle(all)
  const wait = middle(runs.flatMap((run) => run.listed?.asking.waits ?? []))
  const dropped = runs
    .flatMap((run) => run.listed?.asking.readings ?? [])
    .flatMap((reading) => reading.dropped)
  const byReader = dropped.filter((one) => one.by === 'reader').length
  const ended = runs.filter((run) => run.listed !== null).length
  return [
    {
      id: 'ended',
      held: ended === runs.length,
      says: `every run came to a list: ${ended} of ${runs.length}`,
    },
    {
      id: 'clear',
      held: clears.length > 0 && clears.every((run) => asked(run) === 0),
      says: `the clear request is asked nothing: ${clears.map((run) => asked(run) ?? 'no list').join(', ') || 'not run'}`,
    },
    {
      id: 'median',
      held: questions !== null && questions <= 6,
      says: `a median of 6 questions or fewer: ${questions}`,
    },
    {
      id: 'wait',
      held: wait !== null && wait < 15,
      says: `a median wait under 15 seconds from a press to the next screen: ${wait?.toFixed(1)}`,
    },
    {
      id: 'reader',
      held: byReader > 0,
      says: `the second reader dropped something (if nothing in all 36, take it out): ${byReader} of ${dropped.length} dropped`,
    },
  ]
}

const quoted = (words: string) =>
  words
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')

function oneRun(run: TrialRun): string {
  const title = `### ${run.id}, run ${run.time}`
  if (run.listed === null) return `${title}\n\nNo list: ${run.error}`
  const { asking, list, cannot } = run.listed
  let nth = 0
  const readings = asking.readings.map(({ round, questions, dropped }) => {
    const put = questions.map((question) => {
      nth++
      const answer = run.answers.find((one) => one.ask === question.ask)
      const said = answer === undefined ? '' : ` — ${answer.answer ?? '(left blank)'}`
      const usual = question.usual === undefined ? '' : ` (blank: ${question.usual})`
      return `${nth}. ${nth > 8 ? '**past the eighth** ' : ''}${question.ask}${said}${usual}`
    })
    const left = dropped.map(
      ({ ask, why, by }) =>
        `- ${ask} — ${why}, by ${by === 'reader' ? 'the reader' : 'us'}`,
    )
    return [
      `Reading ${round}: ${put.length === 0 ? 'nothing asked' : 'asked'}`,
      ...put,
      ...(left.length === 0 ? [] : ['', 'Dropped:', ...left]),
    ].join('\n')
  })
  const lines = list.map(
    ({ id, text, from, instead }) =>
      `- ${id} ${text} ${from === null ? '**(our guess)**' : `(from "${from}")`}${instead === null ? '' : ` (you first said "${instead}")`}`,
  )
  const seconds = asking.waits.map((one) => one.toFixed(0)).join(', ')
  return [
    title,
    ...readings,
    `The list:\n${lines.join('\n')}`,
    ...(cannot.length === 0 ? [] : [`We said we cannot: ${cannot.join('; ')}`]),
    `Waits: ${seconds} s. Cost: ${run.usd === null ? 'not read' : `$${run.usd.toFixed(3)}`}. Conversation ${run.listed.conversationId}.`,
  ].join('\n\n')
}

/** WHAT A PERSON READS, in Markdown: the bar, what is theirs to judge, then every run. */
export function page(runs: TrialRun[], trials: Trial[] = TWELVE): string {
  const usd = runs.reduce((sum, run) => sum + (run.usd ?? 0), 0)
  return [
    `# What we asked: ${runs.length} runs, $${usd.toFixed(2)}`,
    '## What a machine can hold',
    bar(runs, trials)
      .map(({ held, says }) => `- ${held ? 'Held' : '**NOT held**'}: ${says}`)
      .join('\n'),
    '## For a person to judge',
    FOR_A_PERSON.map((one) => `- [ ] ${one}`).join('\n'),
    ...trials.flatMap((trial) => {
      const mine = runs.filter((run) => run.id === trial.id)
      if (mine.length === 0) return []
      const facts = trial.facts.map((fact) => `- ${fact}`).join('\n')
      return [
        `## ${trial.id}`,
        quoted(trial.words),
        `What they would say if asked:\n${facts}`,
        ...mine.map(oneRun),
      ]
    }),
    '',
  ].join('\n\n')
}

const FORM = `node scripts/walk/asking-trial.ts [--only ${TWELVE.map((t) => t.id).join(',')}] [--times 3]`

export function readArgs(argv: string[]): { only: string[] | null; times: number } {
  const wrong = (why: string) => new Error(`${why}: ${FORM}`)
  let values: { only?: string; times?: string }
  try {
    values = parseArgs({
      args: argv,
      options: { only: { type: 'string' }, times: { type: 'string' } },
    }).values
  } catch (error) {
    throw wrong((error as Error).message)
  }
  const only = values.only?.split(',') ?? null
  const unknown = (only ?? []).filter((id) => !TWELVE.some((trial) => trial.id === id))
  if (unknown.length > 0) throw wrong(`no description "${unknown.join(', ')}"`)
  const times = Number(values.times ?? 3)
  if (!Number.isInteger(times) || times < 1)
    throw wrong('--times is a whole number above 0')
  return { only, times }
}

async function main(argv: string[]) {
  const { only, times } = readArgs(argv)
  const key = process.env['UBC_AI_GATEWAY_API_KEY']
  if (!key) throw new Error('set UBC_AI_GATEWAY_API_KEY in the environment')
  // Out of the environment, so that no child process is handed it.
  delete process.env['UBC_AI_GATEWAY_API_KEY']
  await platformUp()
  const version = sql<{ user_version: number }>('pragma user_version')[0]!.user_version
  if (version < LISTS_FROM)
    throw new Error(
      `the store read is at version ${version}, from before there was a list: start our server on 7105 from the code to be tried, and name its store in MANIFEST_APP_DB`,
    )
  const out = join(
    dirname(fileURLToPath(import.meta.url)),
    '../../.data/asking',
    new Date().toISOString().replace(/[:.]/g, '-'),
  )
  mkdirSync(out, { recursive: true })
  const keep = (runs: TrialRun[]) => {
    writeFileSync(join(out, 'runs.json'), `${JSON.stringify(runs, null, 2)}\n`)
    writeFileSync(join(out, 'read-me.md'), page(runs))
  }
  const { name, login, email, puid } = PEOPLE.owner
  const runs = await runTrial(
    TWELVE.filter((trial) => only === null || only.includes(trial.id)),
    times,
    {
      async make(trial) {
        // Signed in afresh each time: a trial can outlast a session.
        const owner = await signIn({ app: EDGE, user: 'colleague' })
        const person = persona({
          gateway: gateway({ model: CHECKER, key }),
          words: trial.words,
          facts: trial.facts,
          who: `You are ${name}, CWL login ${login}, ${email}, PUID ${puid}. You are asking for this app, and you are its only instructor.`,
        })
        const made = await makeApp({
          owner,
          words: trial.words,
          answer: person.answer,
          stopAt: 'stories',
          log: () => undefined,
          deadlineMs: 20 * 60_000,
        })
        if (!('list' in made))
          throw new Error(made.built ? 'built, with no list' : `no list: ${made.why}`)
        return { listed: made, answers: person.asked }
      },
      now: Date.now,
      keep,
      log: (line) => console.log(line),
    },
  )
  // Rows come late: read once, when all is done, and shared out by when each run was.
  try {
    const rows = await spendRows()
    for (const run of runs)
      run.usd = readSpend(rows, new Date(run.from), new Date(run.to)).usd
  } catch (error) {
    console.log(`what it cost could not be read: ${(error as Error).message}`)
  }
  keep(runs)
  for (const { held, says } of bar(runs))
    console.log(`${held ? 'held    ' : 'NOT HELD'} ${says}`)
  console.log(`read ${join(out, 'read-me.md')}`)
}

if (import.meta.url === `file://${process.argv[1]}`)
  main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message)
    process.exitCode = 1
  })
