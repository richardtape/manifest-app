import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { words } from '../../../web/src/words.js'
import { ModelError } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { WHAT_WE_KNOW } from './asking.js'
import { CHANGE_PROMPT } from './change.js'
import { PLAN_FROM_LIST_PROMPT } from './plan.js'
import {
  applyChanges,
  applyEdits,
  readStoriesMarkdown,
  REVISE_PROMPT,
  reviseStories,
  RULES_ALONE,
  STORIES_PROMPT,
  STORY_HEADINGS,
  storiesMarkdown,
  writeStories,
  type Edits,
  type Story,
} from './stories.js'

/**
 * WHAT PEOPLE WILL BE ABLE TO DO, A LINE EACH (asking better questions, Task 3): written by a model,
 * put right by the person, and theirs word for word where they wrote it. Words said to be theirs are
 * checked against what they wrote, by our code.
 */
const DESCRIPTION =
  "A page where students write a reflection each week, and see the others' only after posting their own."
const line = (
  about: Story['about'],
  text: string,
  over: { from?: string | null; instead?: string | null } = {},
) => ({ about, text, from: null, instead: null, ...over })
const WRITTEN = [
  line('students', 'Post one entry a week.', { from: 'write a reflection each week' }),
  line('you', "Read everyone's for a week on one page."),
  line('edges', 'A late entry is still accepted, and marked late.'),
]
const story = (n: number, about: Story['about'], text: string, from?: string): Story => ({
  id: `S${n}`,
  about,
  text,
  from: from ?? null,
  instead: null,
})
const NO_EDITS: Edits = { changed: {}, removed: [], added: [] }
const input = (over: object = {}) => ({
  description: DESCRIPTION,
  asked: [],
  cannot: [],
  wrong: [],
  kept: [],
  removed: [],
  list: [],
  ...over,
})
const refused = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ModelError)
  return (error as ModelError).reason
}

describe('writeStories', () => {
  it('numbers the lines itself, in the order of the three headings', async () => {
    const model = scripted({
      stories: [{ stories: [WRITTEN[2], WRITTEN[0], WRITTEN[1]] }],
    })
    const stories = await writeStories(model, input())
    expect(stories.map((s) => [s.id, s.about])).toEqual([
      ['S1', 'students'],
      ['S2', 'you'],
      ['S3', 'edges'],
    ])
    expect(model.calls[0]!.messages[0]).toEqual({
      role: 'system',
      content: STORIES_PROMPT,
    })
  })

  it('gives the model all they said: their answers, what was left to us, what we cannot do, what they said is wrong, and lines they took out', async () => {
    const model = scripted({ stories: [{ stories: WRITTEN }] })
    await writeStories(
      model,
      input({
        asked: [
          { ask: 'May they edit it?', answer: 'Until Friday', usual: 'no' },
          { ask: 'How long is it?', answer: null, usual: 'any length' },
        ],
        cannot: ['send marks to Canvas'],
        wrong: ['It is for my TAs.'],
        removed: ['A leaderboard of the best entries.'],
      }),
    )
    const user = model.calls[0]!.messages[1]!.content
    for (const words of [
      DESCRIPTION,
      'May they edit it? Until Friday',
      'How long is it? (left to us: any length)',
      'send marks to Canvas',
      'It is for my TAs.',
      'A leaderboard of the best entries.',
    ])
      expect(user).toContain(words)
  })

  it.each([
    ['words they never wrote', 'grade every entry', null],
    ['nothing', ' ', null],
    [
      'their words, but for a curly apostrophe, case and spaces',
      'See  the others’',
      'See  the others’',
    ],
    ['their words in quotation marks', '"each week"', 'each week'],
  ])('a line said to come from %s', async (_, from, kept) => {
    const model = scripted({
      stories: [
        { stories: [line('students', 'Post one entry.', { from }), ...WRITTEN.slice(1)] },
      ],
    })
    expect((await writeStories(model, input()))[0]!.from).toBe(kept)
  })

  it('an answer, and what they said is wrong, are their words too', async () => {
    const model = scripted({
      stories: [
        {
          stories: [
            line('students', 'Edit it until Friday.', { from: 'until friday' }),
            line('you', 'Your TAs write.', { from: 'for my TAs' }),
            WRITTEN[2],
          ],
        },
      ],
    })
    const stories = await writeStories(
      model,
      input({
        asked: [{ ask: 'May they edit it?', answer: 'Until Friday', usual: 'no' }],
        wrong: ['It is for my TAs.'],
      }),
    )
    expect(stories.map((s) => s.from)).toEqual(['until friday', 'for my TAs', null])
  })

  it('the real case: an answer against their first words shows both; words they did not write first show nothing', async () => {
    const asked = [
      { ask: 'Can they see the others’ before they post?', answer: 'Yes', usual: 'no' },
    ]
    const seen = (instead: string) =>
      line('students', "See the others' at any time.", { from: 'Yes', instead })
    const model = scripted({
      stories: [
        {
          stories: [
            seen('only after posting their own'),
            seen('never at all'),
            WRITTEN[1],
          ],
        },
      ],
    })
    expect((await writeStories(model, input({ asked }))).map((s) => s.instead)).toEqual([
      'only after posting their own',
      null,
      null,
    ])
  })

  it('an answer that points at the other choices goes with them: "Use any of these" of what?', async () => {
    const model = scripted({ stories: [{ stories: [line('you', 'Add a reading.')] }] })
    const choices = [
      'Paste it as text',
      'Add a link',
      'Upload a file',
      'Use any of these',
    ]
    const ask = 'How would you like to add each reading?'
    await writeStories(model, {
      description: DESCRIPTION,
      asked: [{ ask, answer: 'Use any of these', usual: '', choices }],
      cannot: [],
      wrong: [],
      kept: [],
      removed: [],
      list: [],
    })
    const sent = model.calls[0]!.messages.map((m) => m.content).join('\n')
    expect(sent).toContain(
      `- ${ask} Use any of these (chosen from: ${choices.join('; ')})`,
    )
  })

  it('a line they wrote comes back word for word, with its number; the rest is new', async () => {
    const kept = story(2, 'students', 'They can edit it, OK??', 'They can edit it, OK??')
    const model = scripted({ stories: [{ stories: [WRITTEN[1]] }] })
    const stories = await writeStories(model, input({ kept: [kept] }))
    expect(stories).toEqual([
      kept,
      { id: 'S3', ...WRITTEN[1], about: 'you', from: null, instead: null },
    ])
    expect(model.calls[0]!.messages[1]!.content).toContain(kept.text)
  })

  it('is given the list they were reading, to keep what their words do not touch; a line kept is the same line, and a new one takes a new number', async () => {
    const list = [
      story(1, 'students', 'Post one entry a week.', 'write a reflection each week'),
      story(2, 'you', 'Read some.'),
      story(3, 'edges', 'Late is late.', 'Late is late.'),
    ]
    const model = scripted({ stories: [{ stories: [WRITTEN[1], WRITTEN[0]] }] })
    const stories = await writeStories(
      model,
      input({ wrong: ['I read them all.'], list, kept: [list[2]] }),
    )
    expect(stories.map((s) => [s.id, s.text])).toEqual([
      ['S1', WRITTEN[0]!.text],
      ['S4', WRITTEN[1]!.text],
      ['S3', 'Late is late.'],
    ])
    const user = model.calls[0]!.messages[1]!.content
    expect(user).toMatch(
      /The lines they were reading[^\n]*word for word[^\n]*\n- \(students\) Post one entry a week\.\n- \(you\) Read some\.\n/,
    )
  })

  it('no line at all is no list, unless they wrote some themselves', async () => {
    const none = { stories: [] }
    expect(
      await refused(writeStories(scripted({ stories: [none, none] }), input())),
    ).toContain('stories')
  })
})

describe('applyEdits: their words, exactly as typed', () => {
  const list = [
    story(1, 'students', 'Post one entry a week.'),
    story(2, 'students', 'Edit it.'),
    story(3, 'you', 'Read them all.'),
    story(4, 'edges', 'A late one is marked late.'),
  ]

  it('keeps what they typed, trimmed only, and calls it theirs', () => {
    const { stories, theirs } = applyEdits(list, {
      ...NO_EDITS,
      changed: { S2: '  They can  edit it, OK?? ' },
    })
    expect(stories[1]).toEqual(
      story(2, 'students', 'They can  edit it, OK??', 'They can  edit it, OK??'),
    )
    expect(theirs).toEqual(['S2'])
    expect(stories[0]).toEqual(list[0])
  })

  it('a line taken out leaves its number unused, and one added takes the next', () => {
    const { stories, theirs } = applyEdits(list, {
      changed: {},
      removed: ['S2', 'S4'],
      added: [
        { about: 'students', text: 'Print it.' },
        { about: 'edges', text: 'Nobody posts twice.' },
      ],
    })
    expect(stories.map((s) => s.id)).toEqual(['S1', 'S5', 'S3', 'S6'])
    expect(theirs).toEqual(['S5', 'S6'])
  })

  it('a line typed again as it was is not a change', () => {
    expect(
      applyEdits(list, { ...NO_EDITS, changed: { S1: ' Post one entry a week. ' } }),
    ).toEqual({ stories: list, theirs: [] })
  })

  it('counts a line they wrote an earlier time', () => {
    const earlier = applyEdits(list, { ...NO_EDITS, changed: { S1: 'Post two.' } })
    expect(
      applyEdits(earlier.stories, { ...NO_EDITS, changed: { S3: 'Read some.' } }).theirs,
    ).toEqual(['S1', 'S3'])
  })
})

describe('reviseStories: what an edit forces on the other lines', () => {
  const list = [
    story(1, 'students', 'Post one entry a week.'),
    story(2, 'students', 'Email me when somebody posts', 'Email me when somebody posts'),
    story(3, 'edges', 'A late one is marked late.'),
  ]
  const revise = (...answers: object[]) => {
    const model = scripted({
      'stories-revise': answers.map((a) => ({ changes: [], cannot: [], ...a })),
    })
    return {
      model,
      revised: reviseStories(model, {
        description: DESCRIPTION,
        stories: list,
        theirs: ['S2'],
      }),
    }
  }

  it('never changes a line of theirs: refused, and the second answer is used', async () => {
    const change = { id: 'S3', about: 'edges', text: 'Nothing is ever late.' }
    const { revised } = revise(
      { changes: [{ id: 'S2', about: 'students', text: 'Something else.' }] },
      { changes: [change] },
    )
    expect(await revised).toEqual({ changes: [change], cannot: [] })
  })

  it('says which of theirs we cannot do', async () => {
    const cannot = [{ id: 'S2', what: 'send you an email' }]
    const { revised, model } = revise({ cannot })
    expect(await revised).toEqual({ changes: [], cannot })
    expect(model.calls[0]!.messages[0]!.content).toBe(REVISE_PROMPT)
    expect(model.calls[0]!.messages[1]!.content).toMatch(
      /S2 \(theirs[^)]*\): Email me when somebody posts/,
    )
  })

  it.each([
    [
      'a line that is not there',
      { changes: [{ id: 'S9', about: 'you', text: 'Read it.' }] },
    ],
    [
      'one line twice',
      { changes: ['a b', 'c d'].map((text) => ({ id: 'S3', about: 'edges', text })) },
    ],
    ['a new line with no words', { changes: [{ id: null, about: 'you', text: null }] }],
    ['a blank line', { changes: [{ id: 'S3', about: 'edges', text: '  ' }] }],
    [
      'a line that is not theirs, as one we cannot do',
      { cannot: [{ id: 'S1', what: 'x' }] },
    ],
  ])('refuses %s', async (_, bad) => {
    expect(await refused(revise(bad, bad).revised)).toMatch(/line/)
  })
})

describe('applyChanges', () => {
  const list = [
    story(1, 'students', 'Post one entry a week.', 'each week'),
    { ...story(2, 'students', 'See the others.', 'Yes'), instead: 'only after posting' },
    story(3, 'edges', 'A late one is marked late.'),
  ]

  it('changes, adds and takes out, and says which', () => {
    expect(
      applyChanges(
        list,
        [
          { id: 'S2', about: 'students', text: 'See the others after Friday.' },
          { id: 'S3', about: 'edges', text: null },
          { id: null, about: 'you', text: 'Set the day.' },
        ],
        'open it on Friday',
      ),
    ).toEqual({
      stories: [
        list[0],
        story(2, 'students', 'See the others after Friday.', 'open it on Friday'),
        story(4, 'you', 'Set the day.', 'open it on Friday'),
      ],
      changed: ['S2', 'S4'],
      removed: ['A late one is marked late.'],
    })
  })

  it('a line answered as it already is, is not changed', () => {
    expect(
      applyChanges(list, [
        { id: 'S1', about: 'students', text: 'Post one entry a week.' },
      ]),
    ).toEqual({ stories: list, changed: [], removed: [] })
  })
})

describe('docs/stories.md', () => {
  const list = [
    story(1, 'students', '# Post one entry a week.', '# Post one entry a week.'),
    story(3, 'students', 'Say so (our guess)', 'Say so (our guess)'),
    story(4, 'edges', 'A late one is marked late.'),
  ]

  it('is a line each, under the headings that have any', () => {
    expect(storiesMarkdown('Weekly notes', list)).toBe(
      [
        '# Weekly notes: what we agreed it does',
        '',
        'Each line is something a person can do or see, and can be checked. Where a later change in docs/plan.md says otherwise, the later words win.',
        '',
        '## What your students can do',
        '',
        '- S1. # Post one entry a week.',
        '- S3. Say so \\(our guess)',
        '',
        "## When things don't go to plan",
        '',
        '- S4. A late one is marked late. (our guess)',
        '',
      ].join('\n'),
    )
  })

  it('has the headings the person agreed it under, on the page', () => {
    expect(STORY_HEADINGS).toEqual(words.stories.headings)
  })

  it('reads back as it was agreed: a line that is no guess is its own words', () => {
    expect(readStoriesMarkdown(storiesMarkdown('Weekly notes', list))).toEqual(list)
    const quoted = [{ ...story(1, 'you', 'Read them.', 'skim them'), instead: 'never' }]
    expect(readStoriesMarkdown(storiesMarkdown('X', quoted))).toEqual([
      story(1, 'you', 'Read them.', 'Read them.'),
    ])
  })

  it('words typed on two lines are one line of the file', () => {
    const typed = storiesMarkdown('X', [story(1, 'you', 'Read\n## them', 'x')])
    expect(typed).toContain('- S1. Read ## them\n')
    expect(readStoriesMarkdown(typed)).not.toBeNull()
  })

  it('line and paragraph separators pasted in are line breaks: the file still reads back', () => {
    const typed = 'Post one.\u2028Then read.\u2029\u2029Then rest.'
    const file = storiesMarkdown('X\u2028Y', [story(1, 'you', typed, typed)])
    expect(file).toContain('- S1. Post one. Then read. Then rest.\n')
    expect(readStoriesMarkdown(file)).not.toBeNull()
  })

  it.each([
    ['a character changed in our own words', (t: string) => t.replace('Each', 'Every')],
    ['a heading changed', (t: string) => t.replace('your students', 'students')],
    ['a line without its number', (t: string) => t.replace('S1. ', '')],
    ['a line added at the end', (t: string) => `${t}Edited by hand.\n`],
    ['one number twice', (t: string) => t.replace('S3.', 'S1.')],
    ['nothing at all', () => ''],
    ['no lines', (t: string) => t.slice(0, t.indexOf('## '))],
  ])('a file edited by hand is null: %s', (_, edit) => {
    expect(readStoriesMarkdown(edit(storiesMarkdown('Weekly notes', list)))).toBeNull()
  })
})

describe('the words', () => {
  it('whoever writes a line gives a rule about names or privacy its own, so taking out a feature never takes out the rule', () => {
    for (const prompt of [
      STORIES_PROMPT,
      REVISE_PROMPT,
      CHANGE_PROMPT,
      PLAN_FROM_LIST_PROMPT,
    ])
      expect(prompt.split('\n')).toContain(RULES_ALONE)
    expect(RULES_ALONE).toMatch(/names.*private.*line of its own/)
  })

  it('both prompts say what we cannot do, speak as we, name no machinery and forbid it', () => {
    for (const prompt of [STORIES_PROMPT, REVISE_PROMPT]) {
      expect(prompt).toContain(WHAT_WE_KNOW)
      expect(prompt).toContain('"we"')
      expect(prompt).toMatch(/never .*technical/i)
      expect(machineryIn(prompt)).toEqual([])
    }
  })
})
