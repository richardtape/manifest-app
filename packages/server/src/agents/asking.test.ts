import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { scripted } from '../model/scripted.js'
import {
  alreadyKnown,
  TOPICS,
  WHAT_WE_KNOW,
  worthAsking,
  WORTH_ASKING_PROMPT,
  type Question,
} from './asking.js'
import type { Story } from './stories.js'
import { understand, UNDERSTANDING_PROMPT, type Asked } from './understanding.js'

/**
 * WHAT TO ASK, AND WHAT NEVER TO (asking better questions, Task 2): six things decide it, our
 * code holds the ceilings, and a second reader drops the poor ones. The bad questions here are
 * the ones really asked on 2026-12-21.
 */
const WORDS =
  "A page where students write a reflection each week. They see the others' only after posting their own. About 20 students."

const question = (id: string, over: Partial<Question> = {}): Question => ({
  id,
  topic: 'edges',
  ask: `What happens when ${id} is late?`,
  choices: ['It is accepted', 'It is refused'],
  usual: 'it is accepted, and marked late',
  ...over,
})
const tally = (over: Partial<Record<(typeof TOPICS)[number], string>> = {}) =>
  TOPICS.map((topic) => ({ topic, state: over[topic] ?? 'open' }))
const answer = (questions: Question[], over: object = {}) => ({
  topics: tally(),
  questions,
  restatement: 'A page where your students write a reflection each week.',
  audience: { scale: 'class', burst: 'steady', from: 'About 20 students' },
  cannot: [],
  ...over,
})
const verdicts = (...said: [string, string][]) => ({
  verdicts: said.map(([id, verdict]) => ({ id, verdict })),
})
const fine = (...ids: string[]) =>
  verdicts(...ids.map((id): [string, string] => [id, 'ask']))
const asked = (n: number): Asked[] =>
  Array.from({ length: n }, (_, i) => ({
    ask: `What about matter ${i + 1}?`,
    answer: 'Yes',
    usual: 'no',
  }))
const input = (
  over: Partial<{
    list: Story[]
    asked: Asked[]
    restatement: string | null
    wrong: string[]
  }> = {},
) => ({
  description: WORDS,
  asked: [],
  restatement: null,
  wrong: [],
  list: [],
  ...over,
})

describe('alreadyKnown: the plainest cases, by form', () => {
  it.each([
    'Which CWL account should have the instructor view?',
    "What is this project's exact slug?",
    'Should we use their NetID or email address as their name?',
    // How somebody signs in is known; whether they must is not (better apps, Task 3).
    'How should presenters sign in?',
    'What is your CWL?',
    'Should the address be the slug or something shorter?',
    'Should we use their CWL or their NetID to tell them apart?',
    // HOW and WHICH are not WHETHER, whatever they need.
    'How must students log in?',
    'How do students sign in to see their marks?',
    'Which sign-in do they need?',
  ])('"%s" is one', (ask) => expect(alreadyKnown(ask)).toBe(true))

  it.each([
    'Should a TA sign in and see everything?',
    "What are your TAs' CWL logins?",
    'Which colleague may sign in as you do?',
    'Does a co-instructor sign in with the same view?',
    'Can a student change a reflection after posting it?',
    // Whole words: a design inside another word is none of ours.
    'Should the design influence who goes first?',
    // Whether people sign in or need not: two different apps.
    'Is a sign-in needed?',
    'Do you want to require students to log in before posting?',
    'Is CWL required to see it?',
    'Does a phone need a CWL?',
    'Must voters log in first?',
    'Do they have to sign in?',
    'Will the app require sign-in?',
    'Should students sign in?',
    'Do students sign in?',
    'Should students sign in with CWL?',
    'Should the audience sign in first?',
    'Should people be able to vote before they log in?',
    'Can students join with a code rather than log in?',
    'Should students use CWL or a code?',
    'Should phones use a code instead of CWL?',
    'Is it open to everybody, or only those with a CWL?',
    'Should students sign in, or join with just a name?',
    'Should students log in or stay anonymous?',
    'Should phones join with a code, or sign in with CWL?',
    'Can people vote without a CWL?',
    'Can anyone with the link watch, with no log-in?',
    'Do guests need to sign in?',
    'Do people need to log in with CWL to see the page?',
    'Do students need to sign in to join?',
    'Should phones need CWL to answer, or just the code?',
  ])('"%s" is not', (ask) => expect(alreadyKnown(ask)).toBe(false))
})

describe('what we already know', () => {
  it('says people can sign in, not that everyone must, and what an app can do', () => {
    expect(WHAT_WE_KNOW).toContain(
      "People can sign in with CWL, and the app can show their names. An app can also have pages anyone can use without signing in, such as joining from a phone with a code. The instructor can let named colleagues or TAs in. The app can ask AI, make PowerPoint and spreadsheet files, show a QR code, and update everybody's screen as things happen.",
    )
    expect(WHAT_WE_KNOW).not.toMatch(/everyone signs in/i)
    expect(WHAT_WE_KNOW).toContain('Sign-in cannot be limited to one class.')
    expect(WHAT_WE_KNOW).toContain('cannot send email, or reach Canvas')
    expect(machineryIn(WHAT_WE_KNOW)).toEqual([])
  })
})

describe('worthAsking: the second reader', () => {
  const three = [question('a'), question('b'), question('c')]

  it('asks the one it passes, and records why it dropped the others', async () => {
    const model = scripted({
      'worth-asking': [verdicts(['a', 'undoes'], ['b', 'ask'], ['c', 'cannot'])],
    })
    expect(await worthAsking(model, WORDS, three, 0)).toEqual({
      ask: [three[1]],
      dropped: [
        { ask: three[0]!.ask, why: 'undoes', by: 'reader' },
        { ask: three[2]!.ask, why: 'cannot', by: 'reader' },
      ],
    })
    const [system, user] = model.calls[0]!.messages
    expect(system).toEqual({ role: 'system', content: WORTH_ASKING_PROMPT })
    expect(user!.content).toContain(WORDS)
    expect(user!.content).toContain(three[0]!.ask)
    // The answers are what undo, or offer what we cannot do.
    expect(user!.content).toContain('It is refused')
  })

  it('a question it gives no word on is asked about again', async () => {
    const model = scripted({
      'worth-asking': [fine('a', 'b'), fine('a', 'b', 'c')],
    })
    expect((await worthAsking(model, WORDS, three, 0)).ask).toEqual(three)
  })

  it('when it cannot be had, none is asked unread past the eighth: one with seven asked before, none with eight', async () => {
    const failing = () => scripted({ 'worth-asking': [fine('a'), fine('a')] })
    const unread = ({ ask }: Question) => ({ ask, why: 'unread', by: 'us' })
    expect((await worthAsking(failing(), WORDS, three, 5)).ask).toEqual(three)
    expect(await worthAsking(failing(), WORDS, three, 7)).toEqual({
      ask: [three[0]],
      dropped: three.slice(1).map(unread),
    })
    expect(await worthAsking(failing(), WORDS, three, 8)).toEqual({
      ask: [],
      dropped: three.map(unread),
    })
  })

  it('a fault that is not a model’s is never swallowed', async () => {
    await expect(worthAsking(scripted({}), WORDS, three, 0)).rejects.toThrow('scripted')
  })

  it('asks nobody about nothing', async () => {
    const model = scripted({})
    expect(await worthAsking(model, WORDS, [], 0)).toEqual({ ask: [], dropped: [] })
    expect(model.calls).toEqual([])
  })
})

describe('understand: which questions reach the person', () => {
  it('a question on a thing that is not open is dropped, and never read', async () => {
    const model = scripted({
      understanding: [
        answer([question('a', { topic: 'kept' }), question('b', { topic: 'sees' })], {
          topics: tally({ kept: 'usual', sees: 'said' }),
        }),
      ],
    })
    const understood = await understand(model, input())
    expect(understood.questions).toEqual([])
    expect(understood.dropped.map((d) => d.why)).toEqual(['does-not-matter', 'said'])
    expect(model.calls).toHaveLength(1)
  })

  it('one we know the answer to is dropped by our code, whatever the model thinks', async () => {
    const ask = 'Which CWL account should have the instructor view?'
    const model = scripted({ understanding: [answer([question('a', { ask })])] })
    expect((await understand(model, input())).dropped).toEqual([
      { ask, why: 'known', by: 'us' },
    ])
  })

  it('one asked before, in other punctuation or case, is dropped as repeated; so is one asked twice at once', async () => {
    const model = scripted({
      understanding: [
        answer([
          question('a', { ask: 'what about Matter 1 ?' }),
          question('b'),
          question('c', { ask: 'What happens when b is late ?' }),
        ]),
      ],
      'worth-asking': [fine('b')],
    })
    const understood = await understand(model, input({ asked: asked(1) }))
    expect(understood.questions.map((q) => q.id)).toEqual(['b'])
    expect(understood.dropped.map((d) => d.why)).toEqual(['repeated', 'repeated'])
  })

  it('fourteen asked leaves room for one: the first the second reader passes', async () => {
    const model = scripted({
      understanding: [answer([question('a'), question('b'), question('c')])],
      'worth-asking': [verdicts(['a', 'said'], ['b', 'ask'], ['c', 'ask'])],
    })
    const understood = await understand(model, input({ asked: asked(14) }))
    expect(understood.questions.map((q) => q.id)).toEqual(['b'])
  })

  it('fifteen asked, and they say it is wrong: up to three more', async () => {
    const model = scripted({
      understanding: [answer([question('a'), question('b'), question('c')])],
      'worth-asking': [fine('a', 'b', 'c')],
    })
    const understood = await understand(
      model,
      input({ asked: asked(15), wrong: ["No, it's for my TAs."] }),
    )
    expect(understood.questions).toHaveLength(3)
  })

  it('what they said is wrong comes after their answers, and wins; what it touches may be asked about', async () => {
    const wrong = "No, it's for my TAs, not my students"
    const who = question('a', { topic: 'sees', ask: 'Do your TAs see each other’s?' })
    const model = scripted({
      understanding: [answer([who], { topics: tally({ kept: 'usual' }) })],
      'worth-asking': [fine('a')],
    })
    const understood = await understand(model, input({ asked: asked(2), wrong: [wrong] }))
    expect(understood.questions).toEqual([who])
    const user = model.calls[0]!.messages[1]!.content
    expect(user.indexOf(wrong)).toBeGreaterThan(user.indexOf('What about matter 2? Yes'))
    expect(user).toContain(
      'They read what we understood and said it is wrong, in these words. They are right: where these words differ from anything above, these win.',
    )
    // The second reader has their words too, or it would say they told us otherwise.
    expect(model.calls[1]!.messages[1]!.content).toContain(wrong)
  })

  it('a question left to us is given with what we go with, never as an answer of theirs', async () => {
    const model = scripted({ understanding: [answer([])] })
    await understand(
      model,
      input({
        asked: [{ ask: 'May they edit it?', answer: null, usual: 'until Friday' }],
      }),
    )
    expect(model.calls[0]!.messages[1]!.content).toMatch(
      /May they edit it\? \(left to us: until Friday\)/,
    )
  })

  it('the first round’s restatement is kept for good', async () => {
    const first = 'A page where your students write, and see the others’ after posting.'
    const model = scripted({
      understanding: [answer([], { restatement: 'A page where your students write.' })],
    })
    expect(
      (await understand(model, input({ asked: asked(1), restatement: first })))
        .restatement,
    ).toBe(first)
  })

  it.each([
    ['one of the six left out', { topics: tally().slice(1) }],
    ['one of the six said twice', { topics: [...tally().slice(1), tally()[1]] }],
    [
      'a guess that is itself a question',
      { questions: [question('a', { usual: 'maybe?' })] },
    ],
    [
      'a guess too long to read in passing',
      { questions: [question('a', { usual: 'x'.repeat(121) })] },
    ],
  ])('%s is refused, and asked for again', async (_, over) => {
    const second = 'A page where your students write, as the second answer said.'
    const model = scripted({
      understanding: [answer([], over), answer([], { restatement: second })],
    })
    expect((await understand(model, input())).restatement).toBe(second)
  })

  it('a guess is kept without its full stop: the page puts it in a sentence', async () => {
    const model = scripted({
      understanding: [answer([question('a', { usual: ' students can change it. ' })])],
      'worth-asking': [fine('a')],
    })
    expect((await understand(model, input())).questions[0]!.usual).toBe(
      'students can change it',
    )
  })
})

describe('what we cannot do', () => {
  it('is said however many there are', async () => {
    const cannot = ['a', 'b', 'c', 'd', 'e'].map((one) => `send ${one}`)
    const model = scripted({ understanding: [answer([], { cannot })] })
    expect((await understand(model, input())).cannot).toEqual(cannot)
  })
})

describe('the words', () => {
  it('leaves "something else" to our page, which opens a box for it', () => {
    expect(UNDERSTANDING_PROMPT).toMatch(/Never offer a choice like "something else"/)
  })

  it('both prompts say what we know, speak as we, and name no machinery', () => {
    for (const prompt of [UNDERSTANDING_PROMPT, WORTH_ASKING_PROMPT]) {
      expect(prompt).toContain(WHAT_WE_KNOW)
      expect(prompt).toMatch(/\bwe\b/)
      expect(machineryIn(prompt)).toEqual([])
    }
  })
})
