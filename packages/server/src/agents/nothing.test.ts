import { describe, expect, it } from 'vitest'
import { scripted } from '../model/scripted.js'
import { NOT_WRITTEN_DOWN, writeChange, type ChangeInput } from './change.js'
import { CANNOT_ALL, NOTHING_FOR_US } from './nothing.js'
import { planMarkdown, type Plan } from './plan.js'

/**
 * "NOTHING TO DO", BELIEVED ONLY WHEN IT IS SO (the independent review, 2026-12-24): it takes the Yes away,
 * so work beside it is never deleted, and a reason that is not believed is still said.
 */
const CURRENT: Plan = {
  studentsSee: 'One page of weeks.',
  youSee: 'Every response.',
  itKeeps: 'Their text.',
  whoGetsIn: "Anyone with a CWL can sign in. We can't limit it to your class yet.",
  ai: 'It sums up responses.',
  assumed: ['Twelve weeks'],
  onlyYouKnow: [],
  changed: [],
}
const WHY = 'There is no larger AI model for this app.'
const HEADING = '### Heading\n\n- The page heading is one size bigger.'
const FILLER = "We're keeping the current model."
const BIGGER = 'The heading goes one size bigger'
const QUESTION = { id: 'a', ask: 'How much bigger should the heading be?' }
const input: ChangeInput = {
  current: CURRENT,
  currentText: planMarkdown('Weeks', CURRENT, {}),
  settled: [],
  asked: ['Use a larger AI model, and make the heading bigger.'],
  knowledge: '',
  stories: null,
  since: [],
  largerModel: false,
}
/** The agreement again, word for word, with a detail that nobody could see. */
const SAME = {
  studentsSee: CURRENT.studentsSee,
  youSee: CURRENT.youSee,
  itKeeps: CURRENT.itKeeps,
  whoGetsIn: CURRENT.whoGetsIn,
  ai: CURRENT.ai,
  assumed: CURRENT.assumed,
  onlyYouKnow: [],
  studentsSignIn: true,
  detail: '\u200b',
  title: 'A larger model',
  nothing: null as string | null,
}
const NOTHING = { ...SAME, nothing: WHY }
const UNSEEN = {
  studentsSee: NOT_WRITTEN_DOWN,
  youSee: NOT_WRITTEN_DOWN,
  itKeeps: NOT_WRITTEN_DOWN,
  whoGetsIn: NOT_WRITTEN_DOWN,
  ai: NOT_WRITTEN_DOWN,
  assumed: [],
}
const NO_PLAN = { current: null, currentText: '' }
/** The change so far, whose one piece of work is in its detail. */
const SO_FAR = {
  asked: ['Make the heading bigger.'],
  previous: {
    ...CURRENT,
    detail: HEADING,
    detailChanged: true as const,
    title: 'Heading',
  },
  correction: 'Also use a larger AI model.',
}

async function asked(answers: unknown[], over: Partial<ChangeInput> = {}) {
  const model = scripted({ change: answers })
  const change = await writeChange(model, { ...input, ...over })
  return { change, calls: model.calls, told: model.calls[1]?.messages.at(-1)?.content }
}

describe('work beside a "nothing"', () => {
  it.each<[string, object, Partial<ChangeInput>]>([
    ['a new detail', { detail: HEADING }, {}],
    ['a new assumption', { assumed: [...CURRENT.assumed, BIGGER] }, {}],
    ['a question', { onlyYouKnow: [QUESTION] }, {}],
    ['a detail, with no plan written down', { ...UNSEEN, detail: HEADING }, NO_PLAN],
    ['the work already planned', { detail: HEADING }, SO_FAR],
  ])(
    'in %s: asked once more, and the work it then plans is kept, with its Yes',
    async (_, more, over) => {
      const mended = {
        ...NOTHING,
        ...more,
        nothing: null,
        assumed: [...CURRENT.assumed, WHY],
      }
      const { change, calls, told } = await asked([{ ...NOTHING, ...more }, mended], over)
      expect(told).toContain('If any part of what they still ask for')
      expect(told).toContain('answer null in "nothing"')
      expect(change).not.toHaveProperty('nothing')
      expect(change.detail).toBe(mended.detail)
      expect(change.onlyYouKnow).toEqual(mended.onlyYouKnow)
      expect(change.assumed).toContain(WHY)
      expect(calls).toHaveLength(2)
    },
  )

  it.each<[string, object, Partial<ChangeInput>]>([
    ['a question', { onlyYouKnow: [QUESTION] }, {}],
    ['a detail set out as work is', { detail: HEADING }, {}],
    [
      'a detail set out as work is, with no plan written down',
      { ...UNSEEN, detail: HEADING },
      NO_PLAN,
    ],
    ['the work already planned', { detail: HEADING }, SO_FAR],
    [
      'the work already planned, said in other words',
      { detail: 'A bigger heading.' },
      SO_FAR,
    ],
    [
      'the work already planned, now an assumption',
      { assumed: [...CURRENT.assumed, BIGGER] },
      SO_FAR,
    ],
  ])(
    'answered so again, with %s: the work and its Yes stay, and the reason is said',
    async (_, more, over) => {
      const answer = { ...NOTHING, ...more }
      const { change, calls } = await asked([answer, answer], over)
      expect(change).not.toHaveProperty('nothing')
      expect(change.detail).toBe(answer.detail)
      expect(change.onlyYouKnow).toEqual(answer.onlyYouKnow)
      expect(change.assumed).toEqual([...answer.assumed, WHY])
      expect(calls).toHaveLength(2)
    },
  )

  it('the change so far had work no part shows: asked once more, and its answer believed', async () => {
    const over = { ...SO_FAR, previous: { ...CURRENT, title: 'Heading' } }
    const kept = await asked([NOTHING, SAME], over)
    expect(kept.told).toContain('or in the change so far')
    expect(kept.change).not.toHaveProperty('nothing')
    expect((await asked([NOTHING, NOTHING], over)).change.nothing).toBe(WHY)
  })

  it.each<[string, object]>([
    ['a detail', { detail: FILLER }],
    ['an assumption', { assumed: [...CURRENT.assumed, 'The model stays as it is'] }],
  ])(
    'a larger model alone, with %s that only fills the place, both times: there is nothing to do',
    async (_, more) => {
      const answer = { ...NOTHING, ...more }
      const { change, calls } = await asked([answer, answer], {
        asked: ['Use a larger AI model.'],
      })
      expect(change.nothing).toBe(WHY)
      expect(change.assumed).toEqual(CURRENT.assumed)
      expect(change).not.toHaveProperty('detail')
      expect(calls).toHaveLength(2)
    },
  )

  it('a larger model alone, with nothing beside it, is not asked about again', async () => {
    const { change, calls } = await asked([NOTHING])
    expect(change.nothing).toBe(WHY)
    expect(calls).toHaveLength(1)
  })

  it('a second answer the model refuses: the first is kept, with its Yes, and the reason said', async () => {
    const invalid = { ...SAME, title: 'a-larger-model' }
    const { change } = await asked([{ ...NOTHING, detail: FILLER }, invalid, invalid])
    expect(change).not.toHaveProperty('nothing')
    expect(change.detail).toBe(FILLER)
    expect(change.assumed).toEqual([...CURRENT.assumed, WHY])
  })

  describe('after a larger model promised in "AI"', () => {
    const PROMISED = { ...SAME, ai: 'We make a larger AI model available to the app.' }
    const HEADING_SO_FAR = { ...SO_FAR, previous: { ...CURRENT, title: 'Heading' } }

    it.each<[string, object, Partial<ChangeInput>]>([
      ['planned so far, which no part shows', {}, HEADING_SO_FAR],
      ['planned so far, in its detail', { detail: HEADING }, SO_FAR],
      ['asked for with it, one sentence of detail', { detail: `${BIGGER}.` }, {}],
      ['asked for with it, an assumption', { assumed: [...CURRENT.assumed, BIGGER] }, {}],
    ])(
      'it is told to weigh the work %s, in the one message, and that work keeps its Yes',
      async (_, more, over) => {
        const mended = { ...SAME, ...more, assumed: [...CURRENT.assumed, BIGGER, WHY] }
        const { change, calls, told } = await asked(
          [{ ...PROMISED, ...more }, mended],
          over,
        )
        expect(told).toContain('there is no larger AI model for this app')
        expect(told).toContain(
          'If any part of what they still ask for, now or in the change so far, is to be done, answer null in "nothing", keep all of that work in the plan, and put the reason in "assumed".',
        )
        expect(change).not.toHaveProperty('nothing')
        expect(change.changed).toEqual([])
        expect(change.assumed).toEqual(mended.assumed)
        expect(calls).toHaveLength(2)
      },
    )

    it('work planned so far that its second answer still carries keeps its Yes, whatever it says of "nothing"', async () => {
      const again = { ...NOTHING, detail: HEADING }
      const { change } = await asked([{ ...PROMISED, detail: HEADING }, again], SO_FAR)
      expect(change).not.toHaveProperty('nothing')
      expect(change.detail).toBe(HEADING)
    })

    it('a larger model alone still ends in nothing to do, beside a detail that only fills the place', async () => {
      const { change, calls } = await asked(
        [
          { ...PROMISED, detail: 'A larger model.' },
          { ...NOTHING, detail: FILLER },
        ],
        { asked: ['Use a larger AI model.'] },
      )
      expect(change.nothing).toBe(WHY)
      expect(calls).toHaveLength(2)
    })
  })

  it('it is never told as a fact that there is work, nor to bring back what they took out', async () => {
    const { told } = await asked([NOTHING, NOTHING], {
      ...SO_FAR,
      correction: 'Forget the heading. Use a larger AI model.',
    })
    expect(told).toContain('there may be something to do')
    expect(told).toContain('Leave out what they have taken back.')
  })

  it('told only of technical words, it is not taken to have weighed the work beside it', async () => {
    const slip = { ...SAME, youSee: 'Every response in the container.' }
    const answer = { ...NOTHING, detail: FILLER }
    expect((await asked([slip, answer])).change).not.toHaveProperty('nothing')
  })
})

describe('a reason not believed is still said', () => {
  it.each<[string, object, Partial<ChangeInput>]>([
    ['a plan edited by hand', {}, { current: null, currentText: 'In my own words.' }],
    ['a part that really changes', { youSee: 'Every response, counted.' }, {}],
  ])(
    'beside %s: asked once more, then said with what we assumed',
    async (_, more, over) => {
      const answer = { ...NOTHING, ...more }
      const { change, calls, told } = await asked([answer, answer], over)
      expect(told).toContain('put the reason in "assumed"')
      expect(change).not.toHaveProperty('nothing')
      expect(change.assumed).toEqual([...CURRENT.assumed, WHY])
      expect(calls).toHaveLength(2)
    },
  )

  it('never twice, when it is among them already', async () => {
    const answer = {
      ...NOTHING,
      youSee: 'Every response, counted.',
      assumed: ['there is no larger AI model for this app'],
    }
    expect((await asked([answer, answer])).change.assumed).toEqual(answer.assumed)
  })

  it('a fix of ours says none of it', async () => {
    const { change, calls } = await asked([NOTHING], { fix: true })
    expect(change.assumed).toEqual(CURRENT.assumed)
    expect(change).not.toHaveProperty('nothing')
    expect(calls).toHaveLength(1)
  })
})

describe('a model or a level by name', () => {
  const NAMES = [
    'Your app holds very-high data, so there is no larger one.',
    'It is kept at very-high, so there is no larger one.',
    'ubc-terra cannot be used here.',
    'The one it has, default-chat-onprem, stays.',
  ]

  it.each(NAMES)('%s: asked once more, and its plain answer kept', async (named) => {
    const { change, told } = await asked([{ ...SAME, nothing: named }, NOTHING])
    expect(told).toMatch(/never the name of a model/)
    expect(change.nothing).toBe(WHY)
  })

  it.each(NAMES)('%s, again: our own words are shown instead', async (named) => {
    const answer = { ...SAME, nothing: named }
    expect((await asked([answer, answer])).change.nothing).toBe(NOTHING_FOR_US)
    const beside = { ...answer, youSee: 'Every response, counted.' }
    const { change } = await asked([beside, beside])
    expect(change.assumed).toEqual([...CURRENT.assumed, CANNOT_ALL])
  })
})

describe('a second answer the model refuses, when only the words of the reason were wrong', () => {
  const invalid = { ...SAME, title: 'a-larger-model' }
  const named = { ...SAME, nothing: 'ubc-terra cannot be used here.' }

  it('there is still nothing to do, said in our own words', async () => {
    const { change } = await asked([named, invalid, invalid])
    expect(change.nothing).toBe(NOTHING_FOR_US)
    expect(change.assumed).toEqual(CURRENT.assumed)
  })

  it('with work in doubt beside it, the Yes stays', async () => {
    const { change } = await asked([{ ...named, detail: FILLER }, invalid, invalid])
    expect(change).not.toHaveProperty('nothing')
    expect(change.assumed).toEqual([...CURRENT.assumed, CANNOT_ALL])
  })
})

describe('asked again', () => {
  it('it reads its own answer first, then one message with every reason there was', async () => {
    const first = {
      ...SAME,
      detail: HEADING,
      youSee: 'Every response in the container.',
      nothing: 'ubc-terra cannot be used here.',
    }
    const { calls } = await asked([first, SAME])
    const [before, after] = calls.map(({ messages }) => messages)
    expect(calls).toHaveLength(2)
    expect(after!.slice(0, before!.length)).toEqual(before)
    const [its, ours, ...rest] = after!.slice(before!.length)
    expect(rest).toEqual([])
    expect(its!.role).toBe('assistant')
    expect(JSON.parse(its!.content)).toEqual(first)
    expect(ours!.role).toBe('user')
    expect(ours!.content).toContain('If any part of what they still ask for')
    expect(ours!.content).toMatch(/never the name of a model/)
    expect(ours!.content).toMatch(/technical words/)
  })
})
