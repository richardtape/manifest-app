import type { Schemas } from '@manifest/contract'
import { describe, expect, it } from 'vitest'
import { cwl } from '../builders/ours/cwl.js'
import { ModelError, type Model } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { askAgent } from '../runtime/agent.js'
import { TOPICS } from './asking.js'
import { chooseBlueprint } from './blueprint.js'
import { writeChange } from './change.js'
import { explaining } from './explaining.js'
import { suggestNames } from './naming.js'
import { writePlan, type Plan } from './plan.js'
import { suggestAnswers } from './privacy.js'
import { reviseStories, writeStories } from './stories.js'
import { understand } from './understanding.js'

/**
 * WHY AN ANSWER WAS REFUSED IS KEPT (6836-BFB8), SO IT IS OURS ALONE: no agent's rule may put a
 * word of the answer, or of what the person wrote, in its reason. Every text here carries one of
 * two marks, and no reason may.
 */
const MODELS = 'zanzibar'
const THEIRS = 'quokka'
const theirs = `A page where ${THEIRS} students post`

const question = (ask: string, choices: string[] | null = null, usual = MODELS) => ({
  id: MODELS,
  topic: 'edges',
  ask,
  choices,
  usual,
})
const understood = (over: object) => ({
  topics: TOPICS.map((topic) => ({ topic, state: 'open' })),
  questions: [question(`Do ${MODELS} students post?`)],
  restatement: `A page for ${MODELS}`,
  audience: { scale: 'class', burst: 'steady', from: THEIRS },
  cannot: [],
  ...over,
})
const names = (...all: string[]) => ({ names: all.map((name) => ({ name })) })
const plan = (over: object = {}) => ({
  studentsSee: MODELS,
  youSee: MODELS,
  itKeeps: MODELS,
  whoGetsIn: MODELS,
  ai: MODELS,
  assumed: [],
  onlyYouKnow: [],
  ...over,
})
const change = (over: object) => ({ ...plan(), title: `More ${MODELS}`, ...over })
const staff = (content: string) => ({
  changes: [{ op: 'write', path: 'config/staff.json', content }],
  summary: MODELS,
})

type Ask = (model: Model) => Promise<unknown>
const understanding: Ask = (model) =>
  understand(model, {
    description: theirs,
    asked: [],
    restatement: null,
    wrong: [],
    list: [],
  })
const naming: Ask = (model) => suggestNames(model, theirs, [`${MODELS}-page`])
const blueprint: Ask = (model) =>
  chooseBlueprint(model, theirs, [
    { ref: 'node-ts-mongo@1', provides: { authProviders: ['cwl'] }, starters: [] },
    { ref: `${THEIRS}@1`, provides: { authProviders: [] }, starters: [] },
  ] as unknown as Schemas['BlueprintList'])
const planning: Ask = (model) =>
  writePlan(model, {
    description: theirs,
    restatement: theirs,
    answers: {},
    skipped: [],
    knowledgePack: '',
    tree: [],
    stories: null,
  })
const changing: Ask = (model) =>
  writeChange(model, {
    current: { ...plan(), changed: [] } as Plan,
    currentText: '',
    settled: [{ ask: `Should ${THEIRS} students post?`, answer: null }],
    asked: [theirs],
    knowledge: '',
    stories: null,
    since: [],
  })
const listing: Ask = (model) =>
  writeStories(model, {
    description: theirs,
    asked: [],
    cannot: [],
    wrong: [],
    kept: [],
    removed: [],
    list: [],
  })
const revising: Ask = (model) =>
  reviseStories(model, {
    description: theirs,
    stories: [
      { id: 'S1', about: 'you', text: theirs, from: theirs, instead: null },
      { id: 'S2', about: 'you', text: MODELS, from: null, instead: null },
    ],
    theirs: ['S1'],
  })
const line = (text: string) => ({ about: 'you', text, from: null, instead: null })
const signIn: Ask = (model) =>
  askAgent(cwl, model, {
    plan: { whoGetsIn: theirs, youSee: theirs, studentsSee: theirs },
    staff: { instructorPuid: `puid-${THEIRS}`, emails: [`${THEIRS}@ubc.ca`] },
    files: [],
    signin: false,
  })
const explain: Ask = (model) =>
  askAgent(explaining, model, {
    what: 'build',
    words: [`Cannot find module '${MODELS}'`],
  })
const privacy: Ask = (model) =>
  suggestAnswers(model, {
    gaps: [{ n: 0, section: theirs, ask: theirs }],
    facts: [],
    plan: theirs,
    data: [],
    knowledge: '',
  })

describe('why an answer was refused holds no word of the answer’s, or of theirs', () => {
  it.each<[string, Ask, unknown]>([
    [
      'understanding',
      understanding,
      understood({
        questions: [question(`Do ${MODELS} post?`), question(`Who is ${MODELS} here?`)],
      }),
    ],
    ['understanding', understanding, understood({ questions: [question(MODELS)] })],
    [
      'understanding',
      understanding,
      understood({ questions: [question(`Do ${MODELS} post?`, [MODELS])] }),
    ],
    [
      'understanding',
      understanding,
      understood({ audience: { scale: 'class', burst: 'steady', from: MODELS } }),
    ],
    [
      'understanding',
      understanding,
      understood({ audience: { scale: MODELS, burst: 'steady', from: THEIRS } }),
    ],
    ['understanding', understanding, understood({ topics: [] })],
    [
      'understanding',
      understanding,
      understood({ questions: [question(`Do ${MODELS} post?`, null, `${MODELS}?`)] }),
    ],
    [
      'understanding',
      understanding,
      understood({
        questions: [question(`Do ${MODELS} post?`, null, MODELS.repeat(20))],
      }),
    ],
    ['naming', naming, names('A', `${MODELS} b`, `${MODELS} c`)],
    ['naming', naming, names(`${MODELS}-a`, `${MODELS} b`, `${MODELS} c`)],
    ['naming', naming, names(`${MODELS} b`, `${MODELS} b`, `${MODELS} c`)],
    ['naming', naming, names(`${MODELS} page`, `${MODELS} b`, `${MODELS} c`)],
    ['blueprint', blueprint, { blueprint: MODELS, starter: null, why: MODELS }],
    ['blueprint', blueprint, { blueprint: `${THEIRS}@1`, starter: null, why: MODELS }],
    [
      'blueprint',
      blueprint,
      { blueprint: 'node-ts-mongo@1', starter: MODELS, why: MODELS },
    ],
    ['plan', planning, plan({ ai: ' ' })],
    ['plan', planning, plan({ onlyYouKnow: [{ id: MODELS, ask: MODELS }] })],
    ['change', changing, change({ title: `${MODELS}\nx` })],
    ['change', changing, change({ title: `${MODELS}-page` })],
    ['change', changing, change({ title: `Deploy ${MODELS}` })],
    ['change', changing, change({ title: `Change ${MODELS}.js now` })],
    [
      'change',
      changing,
      change({ onlyYouKnow: [{ id: 'a', ask: `Should ${THEIRS} students post?` }] }),
    ],
    [
      'change',
      changing,
      change({ onlyYouKnow: [{ id: 'a', ask: `Is ${MODELS}\nin use here?` }] }),
    ],
    ['stories', listing, { stories: [] }],
    ['stories', listing, { stories: [line(MODELS.repeat(9_000))] }],
    ['stories', listing, { stories: [line(MODELS), line(' '), line(MODELS)] }],
    [
      'stories-revise',
      revising,
      { changes: [{ id: MODELS, about: 'you', text: MODELS }], cannot: [] },
    ],
    [
      'stories-revise',
      revising,
      { changes: [{ id: 'S1', about: 'you', text: MODELS }], cannot: [] },
    ],
    ['stories-revise', revising, { changes: [], cannot: [{ id: 'S2', what: MODELS }] }],
    ['cwl', signIn, staff(MODELS)],
    ['cwl', signIn, staff(JSON.stringify({ puids: [MODELS], emails: [] }))],
    [
      'cwl',
      signIn,
      staff(JSON.stringify({ puids: [`puid-${THEIRS}`], emails: [MODELS] })),
    ],
    ['explaining', explain, { note: 'x', sentence: `${MODELS.toUpperCase()}_FAILED` }],
    ['explaining', explain, { note: 'x', sentence: `We lost ${MODELS}` }],
    ['explaining', explain, { note: 'x', sentence: `The file ${MODELS}.js broke` }],
    ['privacy', privacy, { answers: [{ gap: MODELS, answer: MODELS }] }],
  ])('%s, %#', async (agent, ask, bad) => {
    const error = (await ask(scripted({ [agent]: [bad, bad] })).catch(
      (e: unknown) => e,
    )) as ModelError
    expect(error).toBeInstanceOf(ModelError)
    expect(error.code).toBe('MODEL_ANSWER_INVALID')
    expect(error.reason).toMatch(/\w/)
    expect(error.reason!.toLowerCase()).not.toMatch(new RegExp(`${MODELS}|${THEIRS}`))
  })
})
