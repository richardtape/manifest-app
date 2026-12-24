import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { ModelError } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { CHANGE_PROMPT, writeChange, type ChangeInput } from './change.js'
import {
  PLAN_FROM_LIST_PROMPT,
  PLAN_MOST,
  PLAN_PROMPT,
  planMarkdown,
  readPlanMarkdown,
  ROWS,
  writePlan,
  type Plan,
} from './plan.js'
import {
  LIST_MOST,
  readStoriesMarkdown,
  REVISE_PROMPT,
  reviseStories,
  STORIES_PROMPT,
  storiesMarkdown,
  writeStories,
  type Story,
} from './stories.js'
import { Understanding } from './understanding.js'

/**
 * NO WORKING LIMIT ON A PLAN OR ITS LIST (Rich, 2026-12-22): a `max` in a strict schema cuts a
 * sentence as it is written, and nobody is told. One hard check, by code, that says why.
 */
const LONG = `${'Each student sees what they wrote, and why. '.repeat(120)}The end.`
const PLAN = {
  studentsSee: LONG,
  youSee: LONG,
  itKeeps: LONG,
  whoGetsIn: `Anyone with a CWL can sign in. ${LONG}`,
  studentsSignIn: true,
  ai: LONG,
  assumed: Array.from({ length: 9 }, (_, n) => `We assumed ${n}: ${LONG}`),
  detail: LONG,
}
const line = (text: string, about: Story['about'] = 'students') => ({
  about,
  text,
  from: null,
  instead: null,
})
const list = (n: number, text = 'See it.'): Story[] =>
  Array.from({ length: n }, (_, i) => ({ id: `S${i + 1}`, ...line(`${i}. ${text}`) }))
const INPUT = {
  description: 'x',
  restatement: 'x',
  answers: {},
  skipped: [],
  knowledgePack: '',
  tree: [],
  stories: null,
}
const LISTING = {
  description: 'x',
  asked: [],
  cannot: [],
  wrong: [],
  kept: [],
  removed: [],
  list: [],
}
const CHANGING: ChangeInput = {
  current: { ...PLAN, onlyYouKnow: [], changed: [] },
  currentText: '',
  settled: [],
  asked: ['Also a count.'],
  knowledge: '',
  stories: null,
  since: [],
}
const reasonOf = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ModelError)
  return (error as ModelError).reason
}

describe('a long plan, whole', () => {
  it('every part and every assumption is kept as it was written, through the file and back', async () => {
    const plan = await writePlan(
      scripted({ plan: [{ ...PLAN, onlyYouKnow: [] }] }),
      INPUT,
    )
    for (const row of ROWS) expect(plan[row]).toBe(PLAN[row])
    expect(plan.assumed).toEqual(PLAN.assumed)
    const read = readPlanMarkdown(planMarkdown('X', plan, {}))
    for (const row of ROWS) expect(read?.plan[row]).toBe(PLAN[row])
    expect(read?.plan.assumed).toEqual(PLAN.assumed)
    expect(plan.detail).toBe(PLAN.detail)
    expect(read?.plan.detail).toBe(PLAN.detail)
  })

  it('a list of forty long lines is too, and a change to every one of them', async () => {
    const lines = Array.from({ length: 40 }, (_, n) =>
      line(`${n}. ${LONG.slice(0, 900)}`),
    )
    const stories = await writeStories(
      scripted({ stories: [{ stories: lines }] }),
      LISTING,
    )
    expect(stories.map((s) => s.text)).toEqual(lines.map((l) => l.text))
    expect(readStoriesMarkdown(storiesMarkdown('X', stories))).toEqual(stories)
    const changes = stories.map(({ id, about }) => ({
      id,
      about,
      text: `${id} ${LONG.slice(0, 900)}`,
    }))
    const model = scripted({ 'stories-revise': [{ changes, cannot: [] }] })
    const revised = await reviseStories(model, {
      description: 'x',
      stories,
      theirs: [],
    })
    expect(revised.changes).toEqual(changes)
    const change = await writeChange(
      scripted({
        change: [
          {
            storyChanges: changes,
            ...PLAN,
            onlyYouKnow: [],
            title: 'All',
            nothing: null,
          },
        ],
      }),
      { ...CHANGING, stories },
    )
    expect(change.stories!.map((s) => s.text)).toEqual(changes.map((c) => c.text))
    expect(change.studentsSee).toBe(LONG)
  })

  it('no form a model is held to has a most, but for the short things that are one word or a title', async () => {
    const forms: Record<string, z.ZodType> = {}
    const hearing = {
      complete: (agent: string, schema: z.ZodType) => {
        forms[`${agent}${Object.keys(forms).length}`] = schema
        return Promise.reject(new ModelError('MODEL_STALLED'))
      },
    } as never
    const stories = list(2)
    for (const asked of [
      () => writePlan(hearing, INPUT),
      () => writePlan(hearing, { ...INPUT, stories }),
      () => writeChange(hearing, CHANGING),
      () => writeChange(hearing, { ...CHANGING, stories }),
      () => writeStories(hearing, LISTING),
      () => reviseStories(hearing, { description: 'x', stories, theirs: ['S1'] }),
    ])
      await asked().catch(() => undefined)
    expect(Object.keys(forms)).toHaveLength(6)
    const most: string[] = []
    const walk = (at: unknown, path: string) => {
      if (typeof at !== 'object' || at === null) return
      for (const [key, value] of Object.entries(at)) {
        if (key === 'maxLength' || key === 'maxItems') most.push(path)
        walk(value, key === 'properties' || key === 'items' ? path : `${path}.${key}`)
      }
    }
    for (const [agent, form] of Object.entries(forms))
      walk(z.toJSONSchema(form), agent.replace(/\d+$/, ''))
    const SHORT = /\.(onlyYouKnow|onlyYouKnow\.id|onlyYouKnow\.ask|title|cannot\.what)$/
    expect(most.filter((path) => !SHORT.test(path))).toEqual([])
  })

  it('puts none on what we understood, which every later step is told', () => {
    const { properties } = z.toJSONSchema(Understanding) as {
      properties: Record<string, object>
    }
    expect(properties['restatement']).not.toHaveProperty('maxLength')
  })
})

describe('the one hard check', () => {
  const huge = 'x'.repeat(PLAN_MOST)

  it('is about 128,000 characters of the plan and the list together: refused, told why, and asked again', async () => {
    expect(PLAN_MOST).toBe(128_000)
    const model = scripted({
      plan: [
        { ...PLAN, onlyYouKnow: [], youSee: huge },
        { ...PLAN, onlyYouKnow: [] },
      ],
    })
    expect((await writePlan(model, INPUT)).youSee).toBe(LONG)
    const twice = { ...PLAN, onlyYouKnow: [], youSee: huge }
    const reason = await reasonOf(writePlan(scripted({ plan: [twice, twice] }), INPUT))
    expect(reason).toMatch(/\d{3},\d{3} characters.*most is 128,000/)
    expect(reason).not.toContain('xxx')
  })

  it('counts the list with the plan, and a change’s with what it was already', async () => {
    const stories = list(60, 'y'.repeat(1_000))
    const half = { ...PLAN, assumed: [], youSee: 'x'.repeat(60_000) }
    const answer = { storyChanges: [], ...half }
    expect(
      await reasonOf(
        writePlan(scripted({ plan: [answer, answer] }), { ...INPUT, stories }),
      ),
    ).toMatch(/most is 128,000/)
    // Without the list it fits.
    await writePlan(scripted({ plan: [{ ...half, onlyYouKnow: [] }] }), INPUT)
    const change = { ...answer, onlyYouKnow: [], title: 'Count', nothing: null }
    expect(
      await reasonOf(
        writeChange(scripted({ change: [change, change] }), { ...CHANGING, stories }),
      ),
    ).toMatch(/most is 128,000/)
  })

  it('a list has half of it, so a plan always has the other half', async () => {
    expect(LIST_MOST).toBe(PLAN_MOST / 2)
    const long = { stories: [line('y'.repeat(LIST_MOST + 1))] }
    expect(
      await reasonOf(writeStories(scripted({ stories: [long, long] }), LISTING)),
    ).toMatch(/list.*most is 64,000/)
    const changes = [
      { id: 'S1', about: 'students' as const, text: 'y'.repeat(LIST_MOST + 1) },
    ]
    const revise = { changes, cannot: [] }
    expect(
      await reasonOf(
        reviseStories(scripted({ 'stories-revise': [revise, revise] }), {
          description: 'x',
          stories: list(2),
          theirs: [],
        }),
      ),
    ).toMatch(/list.*most is 64,000/)
  })
})

describe('a short request stays short: said to the model, never held by a limit', () => {
  it('as many lines as what they asked needs, and no padding', () => {
    expect(STORIES_PROMPT).toContain(
      'as few as say what they asked, usually six or seven, and more only when what they wrote needs it. Never pad.',
    )
    expect(STORIES_PROMPT).not.toMatch(/four to ten/)
    for (const prompt of [STORIES_PROMPT, REVISE_PROMPT, CHANGE_PROMPT])
      expect(prompt).not.toMatch(/at most 25 words/)
  })

  it('and one line for an app that does one thing', async () => {
    const model = scripted({ stories: [{ stories: [line('See the date.')] }] })
    expect(await writeStories(model, LISTING)).toHaveLength(1)
  })

  it('the plan’s parts the same: short when they can be, never short of what they said', () => {
    for (const prompt of [PLAN_PROMPT, PLAN_FROM_LIST_PROMPT, CHANGE_PROMPT]) {
      expect(prompt).toContain('Never pad')
      expect(prompt).toContain('never leave out something they told us')
      expect(prompt).not.toMatch(/three at most|at most three things/)
    }
  })
})

describe('a plan of today’s size is as it was', () => {
  it('fits, and reads back', () => {
    const plan: Plan = {
      studentsSee: 'a',
      youSee: 'b',
      itKeeps: 'c',
      whoGetsIn: 'd',
      ai: 'e',
      assumed: [],
      onlyYouKnow: [],
      changed: [],
    }
    expect(readPlanMarkdown(planMarkdown('X', plan, {}))?.plan).toEqual(plan)
  })
})
