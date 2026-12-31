import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { ModelError } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { shaped } from '../model/scripted.testing.js'
import { WHAT_WE_KNOW } from './asking.js'
import { CHANGE_PROMPT } from './change.js'
import {
  LARGER_AI,
  LARGER_AI_CHANGE,
  HONEST_WHO_GETS_IN,
  PLAN_FROM_LIST_PROMPT,
  PLAN_PROMPT,
  Plan,
  PlanAnswer,
  PLAN_MOST,
  planMarkdown,
  readPlanMarkdown,
  tooLong,
  writePlan,
} from './plan.js'
import type { Story } from './stories.js'

/**
 * THE PLAN AGENT (walk-through moment 5; F2 Task 9): the five rows, what we assumed, and what
 * only the person knows, written on the person's agent session. Tested against a scripted
 * model, whose answers go through the same parse, checks and single retry as a real one.
 */
const WALKTHROUGH = {
  studentsSee:
    "One page listing the weeks. Click a week and you get a box to write in. Once you've posted, the same page fills up with everyone else's, and not before.",
  youSee:
    "Every response for a week on one page, sorted by name, printable. A count of who hasn't posted.",
  itKeeps:
    'The text students write, their name, and when they posted it. Nothing else. No email, no student number.',
  whoGetsIn:
    "Anyone with a CWL can sign in. We can't limit it to your class yet, so it only shows each student their own work until they post.",
  ai: "None. You didn't ask for it, and it needs a budget and a chosen model. Easy to add later.",
  assumed: [
    'Twelve weeks, matching a standard term',
    'No word limit, but a warning past 500',
    "Students can't delete a response once posted",
  ],
  onlyYouKnow: [
    { id: 'late', ask: 'Is a late post still a post, or does it close at the deadline?' },
    { id: 'ta', ask: 'Should a TA see everything you see?' },
  ],
}
/** The long half, for whoever builds it: what a model answers beside the five rows. */
const DETAIL = [
  '### Screens',
  '',
  '- The list of weeks, for students.',
  '- One week, for them and for you.',
  '',
  'Our choice: a week with nothing posted says so.',
].join('\n')
/** What the model answers: the walk-through's plan, and its detail. */
const ANSWERED = { ...WALKTHROUGH, studentsSignIn: true, detail: DETAIL }
const INPUT = {
  description:
    "A page where students post a response to the week's reading. About 200 students.",
  restatement: "A page where your students post a response to the week's reading.",
  answers: { 'Can a student change a response after posting it?': 'No' },
  skipped: ['Should a TA see everything you see?'],
  knowledgePack: '# Writing a manifest for node-ts-mongo@1\nPages, sign-in, a database.',
  tree: ['package.json', 'src/app.js'],
  stories: null,
}

async function refusedWith(promise: Promise<unknown>): Promise<string | undefined> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  return error instanceof ModelError ? error.code : undefined
}

describe('writePlan (moment 5)', () => {
  it('sends its prompt, their words and answers, what they skipped, the pack and the files; answers the plan, nothing marked', async () => {
    const model = scripted({ plan: [ANSWERED] })
    const plan = await writePlan(model, INPUT)
    expect(plan).toEqual({ ...ANSWERED, changed: [] })
    const [system, user] = model.calls[0]!.messages
    expect(system).toEqual({ role: 'system', content: PLAN_PROMPT })
    for (const carried of [
      INPUT.description,
      INPUT.restatement,
      'Can a student change a response after posting it? No',
      'Should a TA see everything you see?',
      '# Writing a manifest for node-ts-mongo@1',
      'src/app.js',
    ])
      expect(user!.content).toContain(carried)
  })

  it.each([
    'Presenters sign in with their CWL; anyone with the link can join without signing in.',
    'You and the TAs you name sign in to present. Students join from their phones with a code, without signing in.',
    'Only the presenter signs in; your students join from their phones with a code.',
    'Only presenters sign in, and the students join with a code.',
    'Just the presenter signs in, while your class joins without signing in.',
    'No class list is needed: anyone with the code can join.',
  ])('who need not sign in is kept as written: "%s"', async (true_) => {
    const model = scripted({ plan: [{ ...ANSWERED, whoGetsIn: true_ }] })
    expect((await writePlan(model, INPUT)).whoGetsIn).toBe(true_)
  })

  it.each([
    'Only students in your class can sign in with their CWL.',
    'Just your enrolled students get in.',
    'Access is restricted to your course section.',
    'Only your students can open it.',
    'Only your students can sign in.',
    'Sign-in is only for your class.',
    'Only people in your course can get in.',
    'Just the students in your section can sign in.',
    'You and only your students sign in.',
    'Only logged in members of your class can see it.',
    'Only you, your TAs and your students can get in.',
    'Only you, your TAs, and the students in your course can sign in.',
    'Sign-in is just for you, and your class.',
    'Only one group can get in: your students.',
    'Only people who sign in from your class get in.',
    'Only those who join your course can see it.',
    'Only people who can sign in are your students.',
    'Only those who log in and are in your class can vote.',
    'Only people who will join your section can see it.',
    'Only those who may sign in from your class get in.',
    'It is just your class that joins.',
    'You just let your class in.',
    // True, and replaced all the same, as it always was: *only* reaches the class in one sentence.
    'Only you can see the results, and your students vote from their phones.',
  ])(
    'FE-20: "%s" promises a sign-in we cannot give, and is rewritten to the honest sentence',
    async (promise) => {
      const model = scripted({ plan: [{ ...ANSWERED, whoGetsIn: promise }] })
      expect((await writePlan(model, INPUT)).whoGetsIn).toBe(HONEST_WHO_GETS_IN)
    },
  )

  it('an honest who-gets-in is kept as written', async () => {
    const honest =
      'Anyone with a CWL can sign in. You are the only one who can see all the responses.'
    const model = scripted({ plan: [{ ...ANSWERED, whoGetsIn: honest }] })
    expect((await writePlan(model, INPUT)).whoGetsIn).toBe(honest)
  })

  it('a correction carries the plan so far and their sentence; the rows marked are the rows whose words changed', async () => {
    const previous: Plan = { ...WALKTHROUGH, changed: [] }
    const corrected = {
      ...ANSWERED,
      youSee: `${WALKTHROUGH.youSee} Your TA sees the same.`,
    }
    const model = scripted({ plan: [corrected] })
    const plan = await writePlan(model, {
      ...INPUT,
      previous,
      correction: 'My TA should see everything too.',
    })
    expect(plan.changed).toEqual(['youSee'])
    const user = model.calls[0]!.messages[1]!.content
    expect(user).toContain('My TA should see everything too.')
    expect(user).toContain(WALKTHROUGH.studentsSee)
  })

  it.each([
    [
      'a question that is not a question',
      { onlyYouKnow: [{ id: 'a', ask: 'Late posts' }] },
    ],
    [
      'two questions with one id',
      {
        onlyYouKnow: [
          { id: 'a', ask: 'Is a late post still a post?' },
          { id: 'a', ask: 'Should a TA see everything?' },
        ],
      },
    ],
    ['an empty row', { ai: '   ' }],
    ['an empty detail', { detail: '' }],
    ['a detail of nothing but space', { detail: ' \n\n ' }],
    ['no detail at all', { detail: undefined }],
    [
      'three questions only you know',
      { onlyYouKnow: [1, 2, 3].map((n) => ({ id: `q${n}`, ask: 'Is it so?' })) },
    ],
  ])('%s is refused, retried once, then MODEL_ANSWER_INVALID', async (_, bad) => {
    const answer = { ...ANSWERED, ...bad }
    const model = scripted({ plan: [answer, answer] })
    expect(await refusedWith(writePlan(model, INPUT))).toBe('MODEL_ANSWER_INVALID')
  })
})

describe('writePlan is told who it is for, and what we cannot do (better apps, Task 3)', () => {
  const told = async (over: Partial<Parameters<typeof writePlan>[1]>) => {
    const model = scripted({ plan: [ANSWERED] })
    await writePlan(model, { ...INPUT, ...over })
    return model.calls[0]!.messages[1]!.content
  }

  it.each([
    ['solo', 'steady', 'just them, or them and a few colleagues: up to about 25 people'],
    ['class', 'synchronised', 'one course section: up to about 400 people'],
    [
      'large_course',
      'synchronised',
      'a large course, or several sections: up to about 5,000 people',
    ],
    ['public', 'steady', 'anyone with the link, people outside UBC included'],
  ] as const)('%s, %s: said in plain words, as our guess', async (scale, burst, who) => {
    const user = await told({ audience: { scale, burst, from: 'About 200 students' } })
    expect(user).toContain(who)
    expect(user).toContain('"About 200 students"')
    expect(user).toContain('This is our guess: where their own words differ, theirs win.')
    expect(user).toContain(
      burst === 'synchronised'
        ? 'Many arrive at once, as for a deadline or a class.'
        : 'They arrive steadily, not all at once.',
    )
    expect(user).not.toMatch(/large_course|synchronised|steady,|scale|burst/)
  })

  it('what we cannot do is listed, never to be promised', async () => {
    const user = await told({ cannot: ['send marks to Canvas', 'email students'] })
    expect(user).toContain(
      'What they asked for that we cannot do. Never promise any of it, in any part:\n- send marks to Canvas\n- email students',
    )
  })

  it('with neither, or nothing we cannot do, no line is added', async () => {
    expect(await told({ cannot: [] })).toBe(await told({}))
    expect(await told({})).not.toMatch(/our guess|we cannot do/)
  })

  it('who gets in says who signs in and who need not, and never one class', () => {
    for (const prompt of [PLAN_PROMPT, PLAN_FROM_LIST_PROMPT]) {
      expect(prompt).toContain('Who gets in: say who signs in and who need not.')
      expect(prompt).toContain('We cannot limit it to one class, course or section yet')
    }
  })
})

describe('writePlan from the list they agreed to', () => {
  const story = (n: number, about: Story['about'], text: string): Story => ({
    id: `S${n}`,
    about,
    text,
    from: text,
    instead: null,
  })
  const LIST = [
    story(1, 'students', 'Post one response a week.'),
    story(2, 'edges', 'Nobody can change a response once it is posted.'),
    story(3, 'edges', 'A late response is still accepted.'),
  ]
  const LISTED = { ...INPUT, stories: LIST }
  const FIVE = { ...ANSWERED, onlyYouKnow: undefined }
  const answer = (over: object = {}) => ({ storyChanges: [], ...FIVE, ...over })

  it('is written from its lines, and asks nothing, whatever the model sent', async () => {
    const model = scripted({
      plan: [answer({ onlyYouKnow: WALKTHROUGH.onlyYouKnow })],
    })
    const plan = await writePlan(model, LISTED)
    expect(plan).toEqual({
      ...FIVE,
      onlyYouKnow: [],
      changed: [],
      stories: LIST,
      storyMarks: { changed: [], removed: [] },
    })
    const [system, user] = model.calls[0]!.messages
    expect(system!.content).toBe(PLAN_FROM_LIST_PROMPT)
    expect(user!.content).toContain(
      'What we agreed the app does, line by line:\n- S1 (students): Post one response a week.',
    )
    // A question left to us is a line of the list now, never one to assume again.
    expect(user!.content).not.toContain('The questions they skipped')
  })

  it('never changes a line on the first writing: refused, and asked again', async () => {
    const change = { id: 'S3', about: 'edges', text: 'It closes at the deadline.' }
    const model = scripted({ plan: [answer({ storyChanges: [change] }), answer()] })
    expect((await writePlan(model, LISTED)).stories).toEqual(LIST)
  })

  it('a correction changes the line it asks about, marks it, and says what it took out; theirs, not our guess', async () => {
    const first = await writePlan(scripted({ plan: [answer()] }), LISTED)
    const text = 'A student can change a response until the seminar starts.'
    const model = scripted({
      plan: [
        answer({
          storyChanges: [
            { id: 'S2', about: 'edges', text },
            { id: 'S3', about: 'edges', text: null },
          ],
        }),
      ],
    })
    const plan = await writePlan(model, {
      ...LISTED,
      previous: first,
      correction: 'let them edit it',
    })
    expect(plan.stories).toEqual([
      LIST[0],
      { ...LIST[1], text, from: 'let them edit it' },
    ])
    expect(plan.storyMarks).toEqual({ changed: ['S2'], removed: [LIST[2]!.text] })
  })

  it('a correction works on the list as the last one left it', async () => {
    const stories = [{ ...LIST[0]!, text: 'Post two responses a week.' }]
    const previous = {
      ...ANSWERED,
      onlyYouKnow: [],
      changed: [],
      stories,
      storyMarks: { changed: ['S1'], removed: [] },
    }
    const model = scripted({ plan: [answer()] })
    const plan = await writePlan(model, { ...LISTED, previous, correction: 'Shorter.' })
    expect(plan.stories).toEqual(stories)
    expect(model.calls[0]!.messages[1]!.content).toContain('Post two responses a week.')
    // Out of the list, though said to be taken out.
    expect(model.calls[0]!.messages[1]!.content).not.toContain(
      `(edges): ${LIST[2]!.text}`,
    )
    // Its marks were the last correction's.
    expect(plan.storyMarks).toEqual({ changed: [], removed: [] })
  })

  const TOOK_OUT =
    'What they took out. Never put any of it back, unless a line we agreed says it, in any part, "detail" included, even where what they first wrote asks for it:'

  it('is told what they took out of the list, though their first words ask for it', async () => {
    const said = { lines: [], removed: ['A leaderboard of the quickest.'], wrong: [] }
    const model = scripted({ plan: [answer()] })
    await writePlan(model, { ...LISTED, said })
    const [system, user] = model.calls[0]!.messages
    expect(user!.content).toContain(`${TOOK_OUT}\n- A leaderboard of the quickest.\n\n`)
    expect(system!.content).toContain(
      'Leave out nothing they told us, except what they took out.',
    )
  })

  it('a correction is told it too, with every line a correction took out, and never a line that is there again', async () => {
    const said = {
      lines: [],
      removed: ['A leaderboard of the quickest.', LIST[0]!.text],
      wrong: [],
    }
    const previous = {
      ...ANSWERED,
      onlyYouKnow: [],
      changed: [],
      stories: LIST.slice(0, 2),
      // The correction before this one took nothing out: an earlier one did.
      storyMarks: { changed: [], removed: [] },
    }
    const model = scripted({ plan: [answer()] })
    await writePlan(model, { ...LISTED, said, previous, correction: 'Shorter.' })
    expect(model.calls[0]!.messages[1]!.content).toContain(
      `${TOOK_OUT}\n- A leaderboard of the quickest.\n- ${LIST[2]!.text}\n\n`,
    )
  })

  it('nothing taken out: nothing said of it', async () => {
    const model = scripted({ plan: [answer()] })
    await writePlan(model, LISTED)
    expect(model.calls[0]!.messages[1]!.content).not.toContain('What they took out')
  })

  it.each([
    ['a line that is not there', [{ id: 'S9', about: 'edges', text: 'x y' }]],
    ['every line taken out', LIST.map(({ id, about }) => ({ id, about, text: null }))],
  ])('refuses %s', async (_, storyChanges) => {
    const bad = answer({ storyChanges })
    const previous = await writePlan(scripted({ plan: [answer()] }), LISTED)
    expect(
      await refusedWith(
        writePlan(scripted({ plan: [bad, bad] }), {
          ...LISTED,
          previous,
          correction: 'x',
        }),
      ),
    ).toBe('MODEL_ANSWER_INVALID')
  })

  it('its prompt asks nothing, holds the plan to the list, and says what we cannot do', () => {
    expect(PLAN_FROM_LIST_PROMPT).toContain(
      'Never say anything that goes against a line. Ask nothing: put what is still undecided in assumed.',
    )
    expect(PLAN_FROM_LIST_PROMPT).not.toContain('onlyYouKnow')
    expect(PLAN_FROM_LIST_PROMPT).toContain(WHAT_WE_KNOW)
    expect(PLAN_FROM_LIST_PROMPT).toContain('"we"')
    expect(machineryIn(PLAN_FROM_LIST_PROMPT)).toEqual([])
    expect(PLAN_FROM_LIST_PROMPT).toMatch(/never .*technical/i)
  })
})

describe('writePlan with no list (named by hand, or begun before there was one)', () => {
  it('drops a question we know the answer to, and is told what we know', async () => {
    const [late] = WALKTHROUGH.onlyYouKnow
    const model = scripted({
      plan: [
        {
          ...ANSWERED,
          onlyYouKnow: [
            { id: 'who', ask: 'Which CWL account should have the instructor view?' },
            late,
          ],
        },
      ],
    })
    expect((await writePlan(model, INPUT)).onlyYouKnow).toEqual([late])
    expect(PLAN_PROMPT).toContain(WHAT_WE_KNOW)
  })

  it('has their words on a list they gave up on: the lines they typed, what they left out, and what we got wrong', async () => {
    const model = scripted({ plan: [ANSWERED] })
    const plan = await writePlan(model, {
      ...INPUT,
      said: {
        lines: ['My TA marks them.'],
        removed: ['A leaderboard.'],
        wrong: ['It is for two sections.'],
      },
    })
    const user = model.calls[0]!.messages[1]!.content
    for (const words of [
      'My TA marks them.',
      'A leaderboard.',
      'It is for two sections.',
    ])
      expect(user).toContain(words)
    // Never the list they did not agree to.
    expect(plan).not.toHaveProperty('stories')
    expect(model.calls[0]!.messages[0]!.content).toBe(PLAN_PROMPT)
  })

  it('a plan stored before there was a list still parses', () => {
    expect(Plan.parse({ ...WALKTHROUGH, changed: ['ai'] })).toEqual({
      ...WALKTHROUGH,
      changed: ['ai'],
    })
  })
})

describe('planMarkdown: docs/plan.md (D6)', () => {
  const PLAN: Plan = { ...WALKTHROUGH, changed: ['youSee'] }

  it('is the agreed plan, in our words, with their answers where the questions are', () => {
    expect(
      planMarkdown('Reading responses', PLAN, { late: 'It closes at the deadline.' }),
    ).toBe(
      [
        '# Reading responses: the plan we agreed',
        '',
        'Read it as a description of the finished thing, not as instructions.',
        '',
        '## What students see',
        '',
        "One page listing the weeks. Click a week and you get a box to write in. Once you've posted, the same page fills up with everyone else's, and not before.",
        '',
        '## What you see',
        '',
        "Every response for a week on one page, sorted by name, printable. A count of who hasn't posted.",
        '',
        '## What it keeps',
        '',
        'The text students write, their name, and when they posted it. Nothing else. No email, no student number.',
        '',
        '## Who gets in',
        '',
        "Anyone with a CWL can sign in. We can't limit it to your class yet, so it only shows each student their own work until they post.",
        '',
        '## AI',
        '',
        "None. You didn't ask for it, and it needs a budget and a chosen model. Easy to add later.",
        '',
        '## Things we assumed',
        '',
        '- Twelve weeks, matching a standard term',
        '- No word limit, but a warning past 500',
        "- Students can't delete a response once posted",
        '',
        '## Two things only you know',
        '',
        '- Is a late post still a post, or does it close at the deadline?',
        '  It closes at the deadline.',
        '- Should a TA see everything you see?',
        '  Not answered yet.',
        '',
      ].join('\n'),
    )
  })

  it('is the same every time it is asked', () => {
    const answers = { ta: 'Yes' }
    expect(planMarkdown('Reading responses', PLAN, answers)).toBe(
      planMarkdown('Reading responses', PLAN, answers),
    )
  })

  it('one question is "One thing only you know"; none, and no assumptions, leave their sections out', () => {
    const one = planMarkdown(
      'X',
      { ...PLAN, onlyYouKnow: [WALKTHROUGH.onlyYouKnow[0]!] },
      {},
    )
    expect(one).toContain('## One thing only you know')
    expect(one).not.toContain('## Two things')
    const none = planMarkdown('X', { ...PLAN, assumed: [], onlyYouKnow: [] }, {})
    expect(none).not.toContain('## Things we assumed')
    expect(none).not.toContain('only you know')
  })

  it('what a model or a person wrote cannot become a heading, a list, or a second paragraph', () => {
    const text = planMarkdown(
      'X',
      { ...PLAN, ai: '# None\n\nat all', assumed: ['- nested'] },
      { late: '> quoted\nanswer' },
    )
    expect(text).toContain('\n\\# None at all\n')
    expect(text).toContain('\n- \\- nested\n')
    expect(text).toContain('\n  \\> quoted answer\n')
  })
})

describe('the plan prompt (walk-through D5; C3; FE-20)', () => {
  it('speaks as "we", names no machinery, forbids it, and never promises a class-only sign-in', () => {
    expect(PLAN_PROMPT).toContain('"we"')
    expect(machineryIn(PLAN_PROMPT)).toEqual([])
    expect(PLAN_PROMPT).toMatch(/never .*technical/i)
    expect(PLAN_PROMPT).toContain('CWL')
  })
})

describe("docs/plan.md's Changes, and reading it back (F4 Decision 7)", () => {
  const PLAN: Plan = { ...WALKTHROUGH, changed: [] }
  const ANSWERS = { late: 'It closes at the deadline.' }
  const CHANGES = [
    { at: '28 September 2026', words: 'Also show a word count on each response.' },
    { at: '29 September 2026', words: 'Make the title bigger, please.' },
  ]
  /** The file does not carry a question's id: read back, each is named by its place. */
  const BY_PLACE: Plan = {
    ...PLAN,
    onlyYouKnow: PLAN.onlyYouKnow.map((q, n) => ({ id: `q${n + 1}`, ask: q.ask })),
  }

  it("with no changes, the file is F2's, byte for byte", () => {
    expect(planMarkdown('Reading responses', PLAN, ANSWERS, [])).toBe(
      planMarkdown('Reading responses', PLAN, ANSWERS),
    )
  })

  it('each change is dated, in their own words, under its own heading, last', () => {
    const text = planMarkdown('Reading responses', PLAN, ANSWERS, CHANGES)
    expect(
      text.endsWith(
        [
          '## Changes since we first agreed',
          '',
          '- 28 September 2026: Also show a word count on each response.',
          '- 29 September 2026: Make the title bigger, please.',
          '',
        ].join('\n'),
      ),
    ).toBe(true)
    expect(text.startsWith(planMarkdown('Reading responses', PLAN, ANSWERS))).toBe(true)
  })

  it.each([
    ['without changes', []],
    ['with changes', CHANGES],
  ])(
    'reads back what it wrote, %s: the title, the plan, the answers apart from the parts, and the changes',
    (_, changes) => {
      const read = readPlanMarkdown(
        planMarkdown('Reading responses', PLAN, ANSWERS, changes),
      )
      expect(read).toEqual({
        title: 'Reading responses',
        plan: BY_PLACE,
        answers: { q1: 'It closes at the deadline.' },
        changes,
      })
    },
  )

  it('a question not answered yet reads back with no answer; what a person wrote reads back unescaped', () => {
    const plan: Plan = { ...PLAN, ai: '# None at all', assumed: ['- nested'] }
    const read = readPlanMarkdown(planMarkdown('X', plan, { ta: '> quoted' }))
    expect(read?.plan.ai).toBe('# None at all')
    expect(read?.plan.assumed).toEqual(['- nested'])
    expect(read?.answers).toEqual({ q2: '> quoted' })
  })

  it('three or four questions only you know are said as many, and read back', () => {
    const four: Plan = {
      ...PLAN,
      onlyYouKnow: [1, 2, 3, 4].map((n) => ({
        id: `q${n}`,
        ask: `Is question ${n} so?`,
      })),
    }
    const text = planMarkdown('X', four, { q3: 'Yes.' })
    expect(text).toContain('## Four things only you know')
    expect(readPlanMarkdown(text)?.plan.onlyYouKnow).toEqual(four.onlyYouKnow)
    expect(
      planMarkdown('X', { ...four, onlyYouKnow: four.onlyYouKnow.slice(0, 3) }, {}),
    ).toContain('## Three things only you know')
  })

  it('no sections of its own (no assumptions, no questions) reads back too', () => {
    const bare: Plan = { ...PLAN, assumed: [], onlyYouKnow: [] }
    expect(readPlanMarkdown(planMarkdown('X', bare, {}, CHANGES))).toEqual({
      title: 'X',
      plan: bare,
      answers: {},
      changes: CHANGES,
    })
  })

  it.each([
    [
      'a row of two paragraphs',
      (t: string) =>
        t.replace(
          'student number.\n\n## Who gets in',
          'student number.\n\nMore.\n\n## Who gets in',
        ),
    ],
    [
      'a heading renamed',
      (t: string) => t.replace('## What you see', '## What instructors see'),
    ],
    ['a part missing', (t: string) => t.replace(/## AI\n\n[^\n]*\n\n/, '')],
    ['a line added at the end', (t: string) => `${t}Edited by hand.\n`],
    ['another title line', (t: string) => t.replace(': the plan we agreed', '')],
    ['a change with no date', (t: string) => t.replace('- 28 September 2026: ', '- ')],
    ['nothing at all', () => ''],
  ])('a file edited by hand that no longer reads back is null: %s', (_, edit) => {
    const text = planMarkdown('Reading responses', PLAN, ANSWERS, CHANGES)
    expect(edit(text)).not.toBe(text)
    expect(readPlanMarkdown(edit(text))).toBeNull()
  })
})

describe('the detail: the long half of the plan, for whoever builds it', () => {
  const FENCED = [
    '### What is kept',
    '',
    '1. Each response, for one term.',
    '   - and when it was posted',
    '',
    '```',
    '## In detail',
    '## What students see',
    '',
    '- not a list of ours',
    '```',
    '',
    '#### What happens when something fails',
    '<script>alert(1)</script>  ',
  ].join('\n')
  const PLAN: Plan = { ...WALKTHROUGH, detail: FENCED, changed: [] }
  const ANSWERS = { late: 'It closes at the deadline.' }
  const CHANGES = [{ at: '28 September 2026', words: 'Also a word count.' }]

  it('is asked of the model, and kept as it answered it', async () => {
    const plan = await writePlan(scripted({ plan: [ANSWERED] }), INPUT)
    expect(plan.detail).toBe(DETAIL)
  })

  it('is written last, verbatim, under its own heading, after the changes', () => {
    expect(planMarkdown('X', PLAN, ANSWERS, CHANGES)).toBe(
      `${planMarkdown('X', { ...PLAN, detail: undefined }, ANSWERS, CHANGES)}\n## In detail\n\n${FENCED}\n`,
    )
  })

  it.each([
    ['headings, lists and a code fence', FENCED],
    ['blank lines at both ends', `\n\n${DETAIL}\n\n`],
    ['one line', 'One page.'],
    ['its own heading, first', '## In detail\n\nAgain.'],
    ['Windows line endings', 'One.\r\n\r\nTwo.\r\n'],
  ])('round-trips exactly as given: %s', (_, detail) => {
    for (const plan of [
      { ...PLAN, detail },
      { ...PLAN, detail, assumed: [], onlyYouKnow: [] },
    ])
      for (const changes of [[], CHANGES]) {
        const read = readPlanMarkdown(planMarkdown('X', plan, {}, changes))
        expect(read?.plan.detail).toBe(detail)
        expect(read?.changes).toEqual(changes)
        expect(read?.plan.ai).toBe(plan.ai)
      }
  })

  it('a plan.md written before detail existed reads as it did, with none', () => {
    const before = planMarkdown('X', { ...WALKTHROUGH, changed: [] }, ANSWERS, CHANGES)
    const read = readPlanMarkdown(before)
    expect(read?.plan).not.toHaveProperty('detail')
    expect(read?.plan.studentsSee).toBe(WALKTHROUGH.studentsSee)
    expect(read?.changes).toEqual(CHANGES)
  })

  it.each([
    ['a heading with nothing under it', (t: string) => `${t}\n## In detail\n`],
    ['only blank lines under it', (t: string) => `${t}\n## In detail\n\n\n\n`],
    ['no blank line under it', (t: string) => `${t}\n## In detail\nMore.\n`],
    ['no line end at its end', (t: string) => `${t}\n## In detail\n\nMore.`],
    ['the heading reworded', (t: string) => `${t}\n## In more detail\n\nMore.\n`],
  ])('a file we would not write is null: %s', (_, edit) => {
    const bare = planMarkdown('X', { ...WALKTHROUGH, changed: [] }, ANSWERS)
    expect(readPlanMarkdown(edit(bare))).toBeNull()
  })

  it('counts in the one hard check, with the rows', async () => {
    const huge = 'x'.repeat(PLAN_MOST - 500)
    expect(tooLong(planMarkdown('', { ...PLAN, detail: huge }, {}))).toMatch(
      /most is 128,000/,
    )
    expect(tooLong(planMarkdown('', { ...PLAN, detail: undefined }, {}))).toBeNull()
    const long = { ...ANSWERED, detail: huge }
    const error = await writePlan(scripted({ plan: [long, long] }), INPUT).catch(
      (e: unknown) => e,
    )
    expect((error as ModelError).reason).toMatch(/most is 128,000/)
  })

  it('a correction is given the present detail, and answers it whole again', async () => {
    const model = scripted({ plan: [{ ...ANSWERED, detail: '### New' }] })
    const plan = await writePlan(model, {
      ...INPUT,
      previous: PLAN,
      correction: 'Shorter.',
    })
    expect(plan.detail).toBe('### New')
    expect(model.calls[0]!.messages[1]!.content).toContain(JSON.stringify(PLAN.detail))
  })

  it('is asked for in every prompt, and never held to the short rows’ length', () => {
    for (const prompt of [PLAN_PROMPT, PLAN_FROM_LIST_PROMPT]) {
      expect(prompt).toContain(
        'In "detail", write the whole plan for the person who will build it: each screen and who sees it; how it looks and feels, with everything they said of it, in full; every rule, with what happens when it is broken; what is kept and for how long; what happens when many people act at once, when something fails, and when somebody comes back later. Leave out nothing they told us, except what they took out. Say which things are your own choice.',
      )
      expect(prompt).toContain('headings of level 3 and below')
      expect(prompt).toContain('Say each of the five short parts in as few words')
      expect(machineryIn(prompt)).toEqual([])
    }
  })

  it('is told, in all three prompts, that sign-in cannot be limited to a class', () => {
    for (const prompt of [PLAN_PROMPT, PLAN_FROM_LIST_PROMPT, CHANGE_PROMPT])
      expect(prompt).toContain(
        'Sign-in cannot be limited to one class, course or section, so "detail" never promises that either.',
      )
  })

  it('a kept plan from before there was one still parses', () => {
    expect(Plan.parse({ ...WALKTHROUGH, changed: [] })).not.toHaveProperty('detail')
    expect(Plan.parse(PLAN).detail).toBe(FENCED)
  })
})

describe('PIECES (better apps, Task 7)', () => {
  const PIECES = {
    offered: [{ name: 'live', description: 'Everybody sees a change as it happens.' }],
  }
  const LIST: Story[] = [
    {
      id: 'S1',
      about: 'students',
      text: 'A student posts.',
      from: null,
      instead: null,
    },
  ]

  it.each([
    ['with no list', null, {}],
    ['from the list they agreed to', LIST, { storyChanges: [] }],
  ])(
    '%s: offered, named and kept; the brief’s own sentence said',
    async (_, stories, more) => {
      const m = shaped({ plan: [{ ...ANSWERED, ...more, pieces: ['live'] }] })
      const plan = await writePlan(m.model, { ...INPUT, stories, pieces: PIECES })
      expect(plan.pieces).toEqual(['live'])
      expect(m.fields[0]).toContain('pieces')
      expect(m.prompt()).toContain(
        'Name a piece only if the app cannot do what they asked without it.',
      )
      expect(m.prompt()).toContain('- live: Everybody sees a change as it happens.')
      // An instructor may read docs/plan.md: it never says one.
      expect(planMarkdown('App', plan, {})).toBe(
        planMarkdown('App', { ...plan, pieces: undefined }, {}),
      )
    },
  )

  it('a name that was not offered is dropped, never a refusal; one said twice is once', async () => {
    const m = shaped({ plan: [{ ...ANSWERED, pieces: ['maps', 'live', 'live'] }] })
    const plan = await writePlan(m.model, { ...INPUT, pieces: PIECES })
    expect(plan.pieces).toEqual(['live'])
    expect(m.fields).toHaveLength(1)
  })

  it.each([
    ['with no list', null, {}],
    ['from the list they agreed to', LIST, { storyChanges: [] }],
  ])(
    '%s, nothing offered: neither the schema nor the prompt says a word of pieces, nor does the plan',
    async (_, stories, more) => {
      const m = shaped({ plan: [{ ...ANSWERED, ...more, pieces: ['live'] }] })
      const plan = await writePlan(m.model, { ...INPUT, stories })
      expect(plan).not.toHaveProperty('pieces')
      expect(m.fields[0]).not.toContain('pieces')
      expect(m.prompt()).not.toMatch(/pieces/i)
      expect(m.prompt().endsWith('src/app.js')).toBe(true)
    },
  )

  it('a correction is told what the plan so far names, and answers again', async () => {
    const m = shaped({
      plan: [
        { ...ANSWERED, pieces: ['live'] },
        { ...ANSWERED, pieces: [] },
      ],
    })
    const previous = await writePlan(m.model, { ...INPUT, pieces: PIECES })
    const plan = await writePlan(m.model, {
      ...INPUT,
      pieces: PIECES,
      previous,
      correction: 'No need for it to change by itself.',
    })
    expect(m.prompt(1)).toContain('The plan so far names: live.')
    expect(m.prompt(1)).not.toContain('"pieces": [')
    expect(plan.pieces).toEqual([])
  })

  it('a plan kept from before there were any still reads', () => {
    expect(Plan.parse({ ...ANSWERED, changed: [] })).not.toHaveProperty('pieces')
  })
})

describe('whether students must sign in (Rich: the hand-over says when they need not)', () => {
  it('is required of the model, and kept as it answered', async () => {
    const { studentsSignIn, ...without } = ANSWERED
    expect(studentsSignIn).toBe(true)
    expect(PlanAnswer.safeParse(without).success).toBe(false)
    const model = scripted({ plan: [{ ...ANSWERED, studentsSignIn: false }] })
    expect((await writePlan(model, INPUT)).studentsSignIn).toBe(false)
  })

  it('is asked of a plan from the list too', async () => {
    const { onlyYouKnow, ...listed } = ANSWERED
    expect(onlyYouKnow).toHaveLength(2)
    const stories: Story[] = [
      {
        id: 'S1',
        about: 'students',
        text: 'Post a response.',
        from: null,
        instead: null,
      },
    ]
    const model = scripted({
      plan: [{ ...listed, studentsSignIn: false, storyChanges: [] }],
    })
    expect((await writePlan(model, { ...INPUT, stories })).studentsSignIn).toBe(false)
  })

  it('every planner is told what it means', () => {
    for (const prompt of [PLAN_PROMPT, PLAN_FROM_LIST_PROMPT, CHANGE_PROMPT])
      expect(prompt).toContain(
        'In "studentsSignIn", answer true when students sign in with their CWL to use it, false when they use it without signing in, even if the instructor signs in; if some of what students do needs a sign-in and some does not, answer true. If you are not sure, answer true.',
      )
  })

  it('a plan kept from before has none; docs/plan.md never says it, and reads back with none', () => {
    const old = { ...WALKTHROUGH, detail: DETAIL, changed: [] }
    expect(Plan.parse(old).studentsSignIn).toBeUndefined()
    const written = planMarkdown('Reading', { ...old, studentsSignIn: false }, {})
    expect(written).toBe(planMarkdown('Reading', old, {}))
    expect(readPlanMarkdown(written)!.plan).not.toHaveProperty('studentsSignIn')
  })
})

/** Rich, 2026-12-22, word for word: an app nobody need sign in to. */
const OPEN = "Anyone with the link can use it. We can't limit it to your class yet."

describe('Who gets in, rewritten, where students need not sign in', () => {
  const coded =
    'Students join with a code, without signing in. Only your class gets the code.'
  const written = async (whoGetsIn: string, studentsSignIn: boolean) =>
    writePlan(scripted({ plan: [{ ...ANSWERED, whoGetsIn, studentsSignIn }] }), INPUT)

  it.each([
    ['promised to a class', coded],
    ['promised otherwise', 'Only your class can use it, without signing in.'],
  ])('%s: Rich’s sentence for it, and that they need not is kept', async (_, row) => {
    const plan = await written(row, false)
    expect(plan.whoGetsIn).toBe(OPEN)
    expect(plan.studentsSignIn).toBe(false)
    expect(planMarkdown('X', plan, {})).toContain(`## Who gets in\n\n${OPEN}\n`)
  })

  it.each([
    HONEST_WHO_GETS_IN,
    ` ${HONEST_WHO_GETS_IN.replace('. ', '.  ')} `,
    HONEST_WHO_GETS_IN.replace("'", '’'),
  ])(
    'a first plan that says "%s" never opens the app: what was said of signing in goes',
    async (row) => {
      const plan = await written(row, false)
      expect(plan.whoGetsIn).toBe(row)
      expect(plan).not.toHaveProperty('studentsSignIn')
    },
  )

  it.each([
    ['a sign-in stays', HONEST_WHO_GETS_IN, true, false],
    ['an open app stays open', OPEN, false, true],
  ])('a correction of something else: %s', async (_, whoGetsIn, was, slip) => {
    const previous = await written(whoGetsIn, was)
    const answer = { ...ANSWERED, youSee: 'Shorter.', whoGetsIn, studentsSignIn: slip }
    const plan = await writePlan(scripted({ plan: [answer] }), {
      ...INPUT,
      previous,
      correction: 'Shorter.',
    })
    expect(plan).toMatchObject({ whoGetsIn, studentsSignIn: was, changed: ['youSee'] })
  })

  it('where they sign in, as before: the honest sentence, and nothing said of signing in', async () => {
    const plan = await written(coded, true)
    expect(plan.whoGetsIn).toBe(HONEST_WHO_GETS_IN)
    expect(plan).not.toHaveProperty('studentsSignIn')
    expect(await written(HONEST_WHO_GETS_IN, true)).toMatchObject({
      whoGetsIn: HONEST_WHO_GETS_IN,
      studentsSignIn: true,
    })
  })

  it('kept as written where nothing is promised, Rich’s sentence too', async () => {
    for (const row of ['Students join with a code, without signing in.', OPEN])
      expect(await written(row, false)).toMatchObject({
        whoGetsIn: row,
        studentsSignIn: false,
      })
  })
})

describe('a plan for a builder that wants no detail', () => {
  const LIST: Story[] = [
    { id: 'S1', about: 'you', text: 'Read them all.', from: null, instead: null },
  ]
  const SHORT = { ...ANSWERED, detail: undefined }

  it.each([
    ['with no list', null, {}],
    ['from the list they agreed to', LIST, { storyChanges: [] }],
  ])(
    '%s: the word is nowhere in what is asked, and the rest is as ever',
    async (_, stories, more) => {
      const ask = async (over: object, answer: object) => {
        const { model, fields } = shaped({ plan: [{ ...answer, ...more }] })
        const seen: string[] = []
        const plan = await writePlan(
          {
            complete(agent, schema, messages, check) {
              seen.push(...messages.map(({ content }) => content))
              return model.complete(agent, schema, messages, check)
            },
          },
          {
            ...INPUT,
            stories,
            said: { lines: [], removed: ['Email everyone.'], wrong: [] },
            previous: { ...ANSWERED, changed: [], stories },
            correction: 'Shorter.',
            ...over,
          },
        )
        return { plan, fields: fields[0]!, seen: seen.join('\n').replace(/,$/gm, '') }
      }
      const without = await ask({ wantsDetail: false }, SHORT)
      const whole = await ask({}, ANSWERED)
      expect(without.seen).not.toMatch(/detail/i)
      expect(without.seen).toContain('Never put any of it back')
      expect(without.plan).not.toHaveProperty('detail')
      expect(without.fields).toEqual(whole.fields.filter((name) => name !== 'detail'))
      expect(whole.fields).toContain('detail')
      // Every line it is not told is one about the detail.
      const lines = without.seen.split('\n')
      for (const line of whole.seen.split('\n'))
        if (!lines.includes(line)) expect(line).toMatch(/detail/)
    },
  )
})

describe('a larger AI model (Rich, 2026-12-23)', () => {
  it('every planner knows it may be asked for, that the most sensitive data has none, and no name a person would read', () => {
    for (const [prompt, said] of [
      [PLAN_PROMPT, LARGER_AI],
      [PLAN_FROM_LIST_PROMPT, LARGER_AI],
      [CHANGE_PROMPT, LARGER_AI_CHANGE],
    ] as const)
      expect(prompt.split('\n').filter((line) => line.includes(said))).toHaveLength(1)
    expect(LARGER_AI).toMatch(
      /^If they ask for a larger AI model, it is a change like any other/,
    )
    // Never "has none", which could be read as no AI at all; and where a change is always shown.
    expect(LARGER_AI).toMatch(/health[^.]*passwords, has no larger model: if they ask/)
    expect(LARGER_AI).toMatch(/say so in "assumed"/)
    expect(LARGER_AI).not.toMatch(/ubc-|default-|luna|terra|very-high/i)
    expect(machineryIn(LARGER_AI)).toEqual([])
  })

  it('a change says it has none in "nothing" when that is all they ask, and in "assumed" when they ask for more besides; a first plan, which has no such field, in "assumed"', () => {
    // Whether there is one is told to it, of the app itself: never for it to judge by what the app keeps.
    expect(LARGER_AI_CHANGE).toMatch(
      /^If they ask for a larger AI model, go by what you are told/,
    )
    expect(CHANGE_PROMPT).not.toMatch(/health|government ID|financial/i)
    const ends =
      'say why, in plain words: in "nothing" if that is all they ask for, in "assumed" if they ask for more besides.'
    expect(LARGER_AI_CHANGE.endsWith(ends)).toBe(true)
    expect(CHANGE_PROMPT).toContain(ends)
    for (const prompt of [PLAN_PROMPT, PLAN_FROM_LIST_PROMPT])
      expect(prompt).not.toContain('"nothing"')
  })
})
