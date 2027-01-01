import type { Schemas } from '@manifest/contract'
import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { ModelError } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { BLUEPRINT_PROMPT, chooseBlueprint } from './blueprint.js'
import { TOPICS } from './asking.js'
import { NAMING_PROMPT, suggestNames } from './naming.js'
import { understand, UNDERSTANDING_PROMPT } from './understanding.js'

/**
 * THE THREE INTAKE AGENTS (agents.md): each one schema, one prompt, one function over a
 * Model. Against `scripted`, so every rule is a fixed answer away. The bad answers here are
 * the ones `qwen3.5:4b` really gave (F2 M3): each parsed, and each was wrong.
 */
const WORDS =
  "A page where students post a response to the week's reading. They shouldn't see anyone else's until they've posted their own. I want to be able to skim them all the night before the seminar. About 200 students."

/** The first reading of their words: nothing asked yet. */
const FIRST = { description: WORDS, asked: [], restatement: null, wrong: [], list: [] }
const UNDERSTOOD = {
  topics: TOPICS.map((topic) => ({ topic, state: 'open' as const })),
  questions: [
    {
      id: 'q1',
      topic: 'edges' as const,
      ask: 'Can a student change a response after posting it?',
      choices: ['Yes', 'No'],
      usual: 'they can, until the seminar',
    },
    {
      id: 'q2',
      topic: 'sees' as const,
      ask: 'Should a TA see everything you see?',
      choices: null,
      usual: 'only you do',
    },
  ],
  restatement:
    "A page where your students post a response to the week's reading, and see everyone else's once they have posted.",
  audience: { scale: 'class', burst: 'synchronised', from: 'About 200 students' },
  cannot: [],
}

/** The second reader, passing both questions. */
const PASSED = {
  verdicts: ['q1', 'q2'].map((id) => ({ id, verdict: 'ask' })),
}

async function refusedWith(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ModelError)
  return (error as ModelError).code
}

describe('understand (moment 3)', () => {
  it('sends its prompt and the person’s words, and answers the understanding', async () => {
    const model = scripted({ understanding: [UNDERSTOOD], 'worth-asking': [PASSED] })
    expect(await understand(model, FIRST)).toEqual({
      ...{ ...UNDERSTOOD, looks: null, dropped: [] },
    })
    const messages = model.calls[0]!.messages
    expect(messages[0]).toEqual({ role: 'system', content: UNDERSTANDING_PROMPT })
    expect(messages[1]!.role).toBe('user')
    expect(messages[1]!.content).toContain(WORDS)
  })

  it('round 2 may guess the audience from their answers too: they are their words (the final review)', async () => {
    const guessed = {
      ...UNDERSTOOD,
      questions: [],
      audience: { scale: 'class', burst: 'synchronised', from: 'about 40 of them' },
    }
    const model = scripted({ understanding: [guessed] })
    const answer = await understand(model, {
      ...FIRST,
      asked: [
        {
          ask: 'How many students will use it?',
          answer: 'About 40 of them.',
          usual: 'one class',
        },
      ],
    })
    expect(answer.audience.from).toBe('about 40 of them')
  })

  it('round 2 reads each question with its answer', async () => {
    const model = scripted({ understanding: [{ ...UNDERSTOOD, questions: [] }] })
    await understand(model, {
      ...FIRST,
      asked: [
        {
          ask: 'Can a student change a response after posting it?',
          answer: 'No',
          usual: 'yes',
        },
      ],
    })
    const user = model.calls[0]!.messages[1]!.content
    expect(user).toContain('Can a student change a response after posting it?')
    expect(user).toMatch(/No/)
  })

  it('no round asks more than three: four is refused, retried once, then MODEL_ANSWER_INVALID', async () => {
    const four = {
      ...UNDERSTOOD,
      questions: [1, 2, 3, 4].map((n) => ({
        id: `q${n}`,
        topic: 'edges',
        ask: `Is question ${n} a question?`,
        choices: null,
        usual: 'no',
      })),
    }
    const model = scripted({ understanding: [four, four] })
    expect(await refusedWith(understand(model, FIRST))).toBe('MODEL_ANSWER_INVALID')
    expect(model.calls).toHaveLength(1)
  })

  it.each([
    [
      'a question that is not a question ("No", as the 4B model wrote)',
      { questions: [{ ...UNDERSTOOD.questions[1], ask: 'No' }] },
    ],
    [
      'a question of one word ("Integration?")',
      { questions: [{ ...UNDERSTOOD.questions[1], ask: 'Integration?' }] },
    ],
    [
      'two questions with one id',
      { questions: [UNDERSTOOD.questions[0], { ...UNDERSTOOD.questions[1], id: 'q1' }] },
    ],
    [
      'a choice of one',
      {
        questions: [{ ...UNDERSTOOD.questions[0], choices: ['Yes'] }],
      },
    ],
    [
      'the same choice twice',
      {
        questions: [{ ...UNDERSTOOD.questions[0], choices: ['Yes', 'Yes'] }],
      },
    ],
    [
      'a guess from nothing (an empty "from")',
      { audience: { scale: 'class', burst: 'steady', from: '' } },
    ],
    [
      'a guess from words the person never wrote',
      { audience: { scale: 'public', burst: 'steady', from: 'the whole university' } },
    ],
    ['no restatement', { restatement: '' }],
    // m188 (A8's walk on 7100, `default-chat`): the person would have read our own example.
    ['our prompt’s example, copied', { restatement: 'A page where your students…' }],
    [
      'our prompt’s example, stopped short',
      { restatement: '“A page where your students.”' },
    ],
    [
      'our prompt’s example, copied with three stops',
      { restatement: 'A page where your students...' },
    ],
    // The review's M2: however it is quoted or stopped.
    [
      'our prompt’s example, quoted then stopped',
      { restatement: '“A page where your students…”.' },
    ],
    [
      'our prompt’s example, its ellipsis stopped',
      { restatement: 'A page where your students….' },
    ],
    [
      'our prompt’s example, in single quotes',
      { restatement: '‘A page where your students…’' },
    ],
    [
      'five choices',
      {
        questions: [
          {
            ...UNDERSTOOD.questions[0],
            choices: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
          },
        ],
      },
    ],
  ])('%s is refused, retried once, then MODEL_ANSWER_INVALID', async (_, patch) => {
    const bad = { ...UNDERSTOOD, ...patch }
    const model = scripted({ understanding: [bad, bad] })
    expect(await refusedWith(understand(model, FIRST))).toBe('MODEL_ANSWER_INVALID')
  })

  it.each([
    ['in quotes', '"night before the seminar"'],
    ['with its full stop', 'the seminar.'],
    ['in another case', 'about 200 students'],
    ['whole', 'About 200 students.'],
  ])('a guess from the person’s own words %s is theirs', async (_, from) => {
    const model = scripted({
      understanding: [
        { ...UNDERSTOOD, questions: [], audience: { ...UNDERSTOOD.audience, from } },
      ],
    })
    expect((await understand(model, FIRST)).audience.from).toBe(from)
  })

  it('a restatement that begins as our example does and says what they asked is theirs (m188)', async () => {
    const said =
      'A page where your students say, after each lecture, what confused them most.'
    const model = scripted({
      understanding: [{ ...UNDERSTOOD, questions: [], restatement: said }],
    })
    expect((await understand(model, FIRST)).restatement).toBe(said)
  })

  it('a restatement of theirs that trails off is still theirs: never refused for its ending alone (m188; the review’s I2, M6)', async () => {
    const said = "A page where your students post a response to the week's reading…"
    const model = scripted({
      understanding: [{ ...UNDERSTOOD, questions: [], restatement: said }],
    })
    expect((await understand(model, FIRST)).restatement).toBe(said)
    expect(model.calls).toHaveLength(1)
  })

  it('its prompt shows how a restatement begins, with no ellipsis to copy (m188; the review’s I2)', () => {
    expect(UNDERSTANDING_PROMPT).toContain('beginning "A page where your students"')
    expect(UNDERSTANDING_PROMPT).not.toMatch(/…|\.\.\./)
  })

  it('a bad first answer and a good second one is the good one', async () => {
    const model = scripted({
      understanding: [{ ...UNDERSTOOD, restatement: '' }, UNDERSTOOD],
      'worth-asking': [PASSED],
    })
    expect((await understand(model, FIRST)).restatement).toBe(UNDERSTOOD.restatement)
  })
})

describe('suggestNames (moment 4)', () => {
  const NAMES = {
    names: [
      { name: 'Reading responses', slug: 'reading-responses' },
      { name: 'Weekly responses', slug: 'weekly-responses' },
      { name: 'Seminar reading log', slug: 'seminar-reading-log' },
    ],
  }

  it('answers three to five names, and its prompt names every address already taken (Review Focus 3)', async () => {
    const model = scripted({ naming: [NAMES] })
    expect(
      await suggestNames(model, UNDERSTOOD.restatement, ['mock-app', 'reading-log']),
    ).toEqual(NAMES)
    const [system, user] = model.calls[0]!.messages
    expect(system).toEqual({ role: 'system', content: NAMING_PROMPT })
    expect(user!.content).toContain(UNDERSTOOD.restatement)
    expect(user!.content).toContain('mock-app')
    expect(user!.content).toContain('reading-log')
  })

  it.each([
    [
      'an address already taken',
      {
        names: [...NAMES.names.slice(0, 2), { name: 'Reading log', slug: 'reading-log' }],
      },
    ],
    [
      'one address twice',
      {
        names: [...NAMES.names.slice(0, 2), { name: 'Reading responses.' }],
      },
    ],
    [
      'one name twice',
      {
        names: [
          ...NAMES.names.slice(0, 2),
          { name: 'Reading responses', slug: 'reading-responses-2' },
        ],
      },
    ],
    ['only two', { names: NAMES.names.slice(0, 2) }],
    [
      'a name on two lines',
      {
        names: [
          ...NAMES.names.slice(0, 2),
          { name: 'Reading\nresponses', slug: 'reading-lines' },
        ],
      },
    ],
  ])('%s is refused, retried once, then MODEL_ANSWER_INVALID', async (_, bad) => {
    const model = scripted({ naming: [bad, bad] })
    expect(
      await refusedWith(suggestNames(model, UNDERSTOOD.restatement, ['reading-log'])),
    ).toBe('MODEL_ANSWER_INVALID')
  })
})

describe('chooseBlueprint (moment 4, D3)', () => {
  const BLUEPRINTS: Schemas['BlueprintList'] = [
    {
      ref: 'node-ts-mongo@1',
      name: 'node-ts-mongo',
      majorVersion: 1,
      language: 'javascript',
      defaultPort: 3000,
      healthPath: '/healthz',
      schemaVersions: [1],
      provides: { services: ['mongodb'], authProviders: ['cwl', 'none'], ai: true },
      starters: [
        {
          name: 'proof-app',
          summary: 'A note-taking app with CWL sign-in and an AI answer.',
        },
      ],
    },
  ]

  it('answers one of the blueprints it was given, and a starter of that blueprint or none', async () => {
    const choice = {
      blueprint: 'node-ts-mongo@1',
      starter: null,
      why: 'Students write and read posts.',
    }
    const model = scripted({ blueprint: [choice] })
    expect(await chooseBlueprint(model, UNDERSTOOD.restatement, BLUEPRINTS)).toEqual(
      choice,
    )
    const [system, user] = model.calls[0]!.messages
    expect(system).toEqual({ role: 'system', content: BLUEPRINT_PROMPT })
    expect(user!.content).toContain('node-ts-mongo@1')
    expect(user!.content).toContain('proof-app')
  })

  it('found on the real platform: when any blueprint signs students in with CWL, one that cannot (a fixture) is refused, retried once, then MODEL_ANSWER_INVALID', async () => {
    const fixture = {
      ...BLUEPRINTS[0]!,
      ref: 'fixture-node@1',
      name: 'fixture-node',
      provides: { services: ['mongodb'], authProviders: ['none' as const], ai: false },
      starters: [],
    }
    const pick = { blueprint: 'fixture-node@1', starter: null, why: 'It is simple.' }
    const model = scripted({ blueprint: [pick, pick] })
    expect(
      await refusedWith(
        chooseBlueprint(model, UNDERSTOOD.restatement, [fixture, ...BLUEPRINTS]),
      ),
    ).toBe('MODEL_ANSWER_INVALID')
  })

  it('its prompt carries what each blueprint offers, and no machinery (no port, no health path)', async () => {
    const model = scripted({
      blueprint: [
        { blueprint: 'node-ts-mongo@1', starter: 'proof-app', why: 'It fits.' },
      ],
    })
    await chooseBlueprint(model, UNDERSTOOD.restatement, BLUEPRINTS)
    const user = model.calls[0]!.messages[1]!.content
    expect(user).toContain('mongodb')
    expect(user).not.toMatch(/3000|healthz/)
  })

  it.each([
    [
      'a blueprint it was not given (a model cannot invent one)',
      { blueprint: 'python-flask@1', starter: null, why: 'It fits.' },
    ],
    [
      'a starter that blueprint does not have',
      { blueprint: 'node-ts-mongo@1', starter: 'bulletin-board', why: 'It fits.' },
    ],
  ])('%s is refused, retried once, then MODEL_ANSWER_INVALID', async (_, bad) => {
    const model = scripted({ blueprint: [bad, bad] })
    expect(
      await refusedWith(chooseBlueprint(model, UNDERSTOOD.restatement, BLUEPRINTS)),
    ).toBe('MODEL_ANSWER_INVALID')
  })

  it('a why that is not a whole sentence keeps the choice: nobody reads it, and a refusal would lose the starter (m189; the review’s I1; W5B saw one on 7100)', async () => {
    const choice = {
      blueprint: 'node-ts-mongo@1',
      starter: 'proof-app',
      why: 'This starter gives your students easy sign-in to post a private question on your page so we can read and group the topics by date.} \n\n{language: ',
    }
    const model = scripted({ blueprint: [choice] })
    expect(await chooseBlueprint(model, UNDERSTOOD.restatement, BLUEPRINTS)).toEqual(
      choice,
    )
    expect(model.calls).toHaveLength(1)
  })

  it('a why longer than the sentence we ask for is still whole: the ceiling is out of its reach (m189; a strict ceiling cuts as it writes)', async () => {
    const why =
      'Your students each write a sentence or two after every lecture, signed in with their CWL, and you read them all together, grouped by the lecture they came from, the night before the next one, so this way of building it fits what you asked for.'
    expect(why.length).toBeGreaterThan(200)
    const model = scripted({
      blueprint: [{ blueprint: 'node-ts-mongo@1', starter: null, why }],
    })
    expect((await chooseBlueprint(model, UNDERSTOOD.restatement, BLUEPRINTS)).why).toBe(
      why,
    )
  })
})

describe('the prompts (walk-through D5; C3)', () => {
  it('understanding gives each audience its meaning and its rough ceiling, as the platform’s spec §24 does, so "about 200 students" is one class (sitting 6’s real walk: it was guessed a large course, which cannot launch yet: FE-44)', () => {
    for (const [scale, means] of [
      ['solo', /solo \(just them, or them and a few colleagues: up to about 25\)/],
      ['class', /class \(one course section: up to about 400\)/],
      [
        'large_course',
        /large_course \(a large course, or several sections: up to about 5,000\)/,
      ],
      ['public', /public \(anyone with the link, people outside UBC included\)/],
    ] as const)
      expect(UNDERSTANDING_PROMPT, scale).toMatch(means)
  })

  it('blueprint: its why says only what they asked for, never what a way offers that they did not ask (m189: "the built-in AI" for an app that asked none), in one short sentence', () => {
    expect(BLUEPRINT_PROMPT).toMatch(
      /only what they asked for[^.]*never [^.]*offers that they did not ask/i,
    )
    expect(BLUEPRINT_PROMPT).toMatch(/one short sentence/i)
  })

  it.each([
    ['understanding', UNDERSTANDING_PROMPT],
    ['naming', NAMING_PROMPT],
    ['blueprint', BLUEPRINT_PROMPT],
  ])(
    '%s: a constant, speaking as "we", naming no machinery, and forbidding it',
    (_, prompt) => {
      expect(prompt).toContain('"we"')
      expect(machineryIn(prompt)).toEqual([])
      expect(prompt).toMatch(/never .*technical/i)
    },
  )
})
