// @vitest-environment jsdom
import type { Intake, Story, StoryEdits } from '@manifest-app/server/progress'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createRef, StrictMode, type RefObject } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { OurRefusal } from '../../ours/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'
import { Questions } from './questions.js'
import { Stories } from './stories.js'

/**
 * THE TWO SCREENS BEFORE A NAME (asking better questions, Task 5): a round of questions, each with a
 * way to say something else and what a blank means; then the list, to agree or put right. The words
 * are Rich's (2026-12-21), spelled out here once so that none can change unseen.
 */
afterEach(cleanup)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(button(name)))
const type = (box: HTMLElement, value: string) =>
  fireEvent.change(box, { target: { value } })
const noStories = () => {
  const text = document.body.textContent ?? ''
  expect(text).not.toMatch(/\bstor(y|ies)\b/i)
  expect(machineryIn(text)).toEqual([])
}

describe('a round of questions', () => {
  const Q = [
    {
      id: 'q1',
      ask: 'Can a student change a reflection after posting it?',
      choices: ['Yes, until the seminar', 'No, once posted it stays'],
      usual: 'yes, until the seminar',
    },
    {
      id: 'q2',
      ask: 'What do you want to see first when you open it?',
      choices: null,
      usual: "this week's, newest first",
    },
  ]
  function show(over: Partial<Parameters<typeof Questions>[0]> = {}) {
    const sent: { answers: Record<string, string>; enough: boolean }[] = []
    const again: RefObject<(() => void) | null> = createRef()
    render(
      <Questions
        questions={Q}
        after={null}
        given={[]}
        working={null}
        again={again}
        onAnswer={(answers, enough) => sent.push({ answers, enough })}
        {...over}
      />,
    )
    return { sent, again }
  }

  it('is titled by how many, and why: the first round, a later one, and one after "That’s not it"', () => {
    const title = (n: number, after: 'answers' | 'wrong' | null) => {
      show({
        questions: Array.from({ length: n }, (_, i) => ({ ...Q[1]!, id: `${i}` })),
        after,
      })
      const said = screen.getByRole('heading', { level: 1 }).textContent
      cleanup()
      return said
    }
    expect([title(2, null), title(1, 'answers'), title(2, 'answers')]).toEqual([
      'A few questions, so we build the right thing.',
      'One more thing, because of what you told us.',
      'Two more things, because of what you told us.',
    ])
    expect([title(3, 'answers'), title(1, 'wrong')]).toEqual([
      'Three more things, because of what you told us.',
      'Thank you. A few more questions, so we get it right this time.',
    ])
  })

  it('says under each what a blank means, tied to it; nothing for a question from before we said it', () => {
    show({ questions: [...Q, { id: 'q3', ask: 'Is it weekly?', choices: null }] })
    const note = "Not sure? Leave it blank and we'll go with this: "
    const described = (element: HTMLElement) =>
      (element.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join('')
    expect(described(screen.getByRole('radiogroup', { name: Q[0]!.ask }))).toBe(
      `${note}yes, until the seminar.`,
    )
    expect(described(screen.getByLabelText(Q[1]!.ask))).toBe(
      `${note}this week's, newest first.`,
    )
    expect(screen.getByLabelText('Is it weekly?').getAttribute('aria-describedby')).toBe(
      null,
    )
    noStories()
  })

  it('something else opens a box, focused, and sends what they typed there, never its own name', async () => {
    const { sent } = show()
    expect(screen.queryByLabelText('In your own words')).toBeNull()
    fireEvent.click(screen.getByLabelText('Something else'))
    const box = screen.getByLabelText('In your own words')
    expect(document.activeElement).toBe(box)
    type(box, ' Until I have read it ')
    await press('Carry on')
    expect(sent).toEqual([{ answers: { q1: 'Until I have read it' }, enough: false }])
  })

  it('something else left empty is a blank, and a blank sends nothing', async () => {
    const { sent } = show()
    fireEvent.click(screen.getByLabelText('Something else'))
    type(screen.getByLabelText(Q[1]!.ask), '   ')
    await press('Carry on')
    expect(sent).toEqual([{ answers: {}, enough: false }])
  })

  it('that’s enough carries what they had typed', async () => {
    const { sent } = show()
    type(screen.getByLabelText(Q[1]!.ask), 'Whoever is late')
    await press("That's enough — use your best guess")
    expect(sent).toEqual([{ answers: { q2: 'Whoever is late' }, enough: true }])
  })

  it('asked again after a failure, sends what the page holds now, the same way', async () => {
    const { sent, again } = show()
    await press("That's enough — use your best guess")
    type(screen.getByLabelText(Q[1]!.ask), 'Whoever is late')
    act(() => again.current?.())
    expect(sent.at(-1)).toEqual({ answers: { q2: 'Whoever is late' }, enough: true })
  })

  it('answers already sent, and not yet read, are still there after a reload', () => {
    show({
      given: [
        { ask: Q[0]!.ask, answer: 'Until I have read it', usual: '' },
        { ask: Q[1]!.ask, answer: 'Whoever is late', usual: '' },
      ],
    })
    expect((screen.getByLabelText('Something else') as HTMLInputElement).checked).toBe(
      true,
    )
    expect((screen.getByLabelText('In your own words') as HTMLInputElement).value).toBe(
      'Until I have read it',
    )
    expect((screen.getByLabelText(Q[1]!.ask) as HTMLInputElement).value).toBe(
      'Whoever is late',
    )
  })

  it('too much in the box is said, and both ways on wait', () => {
    show()
    fireEvent.click(screen.getByLabelText('Something else'))
    type(screen.getByLabelText('In your own words'), 'x'.repeat(501))
    expect(screen.getByText(words.limits.over('501', '500'))).toBeTruthy()
    for (const name of ['Carry on', "That's enough — use your best guess"])
      expect((button(name) as HTMLButtonElement).disabled).toBe(true)
  })

  it('while it is read there is nothing to press', () => {
    show({ working: 'Writing down what we understood' })
    expect(screen.getByText('Writing down what we understood')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toEqual([])
  })
})

describe('the list', () => {
  const line = (
    id: string,
    about: Story['about'],
    text: string,
    over: Partial<Story> = {},
  ): Story => ({ id, about, text, from: 'their words', instead: null, ...over })
  const LIST = [
    line('S1', 'students', "Post one reflection for each week's reading."),
    line('S2', 'students', 'Read the others’ at any time.', {
      instead: 'only after posting their own',
    }),
    line('S3', 'you', "Read everyone's for a week on one page."),
    line('S4', 'edges', 'A late reflection is still accepted.', { from: null }),
  ]
  const LISTED: NonNullable<Intake['stories']> = {
    version: 1,
    list: LIST,
    changed: [],
    removed: [],
    cannot: [],
    couldNot: [],
    agreed: false,
    again: false,
    sent: null,
  }
  const NONE: StoryEdits = { changed: {}, removed: [], added: [] }

  function show(over: Partial<NonNullable<Intake['stories']>> = {}) {
    const sent: { words: string | null; edits: StoryEdits }[] = []
    const again: RefObject<(() => void) | null> = createRef()
    let answer: () => Promise<void> = () => Promise.resolve()
    const page = (stories: typeof LISTED, props: object = {}) => (
      <Stories
        stories={stories}
        working={null}
        again={again}
        refusal={undefined}
        onSend={(words, edits) => {
          sent.push({ words, edits })
          return answer()
        }}
        {...props}
      />
    )
    // As `main.tsx` draws it: StrictMode draws twice, and must not lose or keep an edit by it.
    const { rerender } = render(page({ ...LISTED, ...over }), { wrapper: StrictMode })
    return {
      sent,
      again,
      refuse: (error: unknown) => (answer = () => Promise.reject(error)),
      now: (next: Partial<typeof LISTED>, props: object = {}) =>
        rerender(page({ ...LISTED, ...over, ...next }, props)),
    }
  }
  /** The line on the page that says `text`. */
  const item = (text: string | RegExp) => screen.getByText(text).closest('li')!

  it('says every line under its heading, what is our guess, and what they first said', () => {
    show()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      "Here's what we think you need",
    )
    expect(
      screen.getByText(
        "Read each line, and change anything that isn't right. We build what this says.",
      ),
    ).toBeTruthy()
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(
      expect.arrayContaining([
        'What your students can do',
        'What you can do',
        "When things don't go to plan",
      ]),
    )
    expect(within(item(LIST[3]!.text)).getByText('Our guess')).toBeTruthy()
    expect(screen.getAllByText('Our guess')).toHaveLength(1)
    expect(
      within(item(LIST[1]!.text)).getByText(
        "You first said: 'only after posting their own'",
      ),
    ).toBeTruthy()
    expect(screen.getAllByText(/^You first said/)).toHaveLength(1)
    expect(screen.getByText('Nothing is built yet')).toBeTruthy()
    expect(
      screen.getByText(
        'Next, you choose its name. Then we write the plan from this list.',
      ),
    ).toBeTruthy()
    noStories()
  })

  it('yes, with nothing changed, sends nothing changed', async () => {
    const { sent } = show()
    await press("Yes, that's it")
    expect(sent).toEqual([{ words: null, edits: NONE }])
  })

  it('a line changed, one left out, one put back and one added go together with yes', async () => {
    const { sent } = show()
    await press(/^Change it.*Post one/)
    const typed = document.activeElement as HTMLTextAreaElement
    expect(typed.value).toBe(LIST[0]!.text)
    type(typed, ' Post two. ')
    await press(/^Leave it out.*Read everyone's/)
    await press(/^Leave it out.*A late reflection/)
    await press(/^Put it back.*A late reflection/)
    await press(/^Add something.*What you can do/)
    const added = screen.getByLabelText('What else should people be able to do?')
    expect(document.activeElement).toBe(added)
    type(added, 'Print them')
    await press("Yes, that's it")
    expect(sent).toEqual([
      {
        words: null,
        edits: {
          changed: { S1: ' Post two. ' },
          removed: ['S3'],
          added: [{ about: 'you', text: 'Print them' }],
        },
      },
    ])
  })

  it('a line left out is struck through, still there to read, and Put it back has the focus', async () => {
    show()
    await press(/^Leave it out.*Post one/)
    expect(screen.getByText(LIST[0]!.text).tagName).toBe('S')
    expect(document.activeElement).toBe(button(/^Put it back.*Post one/))
    await press(/^Put it back.*Post one/)
    expect(screen.getByText(LIST[0]!.text).tagName).not.toBe('S')
    expect(document.activeElement).toBe(button(/^Change it.*Post one/))
  })

  it('no line left, a blank line or one too long: yes waits', async () => {
    show()
    const yes = () => (button("Yes, that's it") as HTMLButtonElement).disabled
    await press(/^Change it.*Post one/)
    const box = document.activeElement as HTMLElement
    type(box, ' ')
    expect(yes()).toBe(true)
    type(box, 'x'.repeat(64_001))
    expect(yes()).toBe(true)
    expect(screen.getAllByText(/^64,1?\d\d of 64,000 characters: more/)).not.toEqual([])
    type(box, 'Post two.')
    expect(yes()).toBe(false)
    await press(/^Put it back/)
    for (const line of LIST)
      await press(new RegExp(`^Leave it out.*${line.text.slice(0, 12)}`))
    expect(yes()).toBe(true)
    await press(/^Add something.*What you can do/)
    expect(yes()).toBe(true)
    type(screen.getByLabelText('What else should people be able to do?'), 'Print them')
    expect(yes()).toBe(false)
  })

  it('a long line of ours can be opened and changed by a word, and more than ten can be added (Rich, 2026-12-22)', async () => {
    const long = 'Read why, in as many words as it takes. '.repeat(40).trim()
    const { sent } = show({ list: [line('S1', 'you', long)] })
    await press(/^Change it/)
    type(document.activeElement as HTMLElement, `${long} Now.`)
    for (let n = 0; n < 12; n++) {
      await press(/^Add something.*What you can do/)
      type(document.activeElement as HTMLElement, `Added ${n}.`)
    }
    expect((button("Yes, that's it") as HTMLButtonElement).disabled).toBe(false)
    await press("Yes, that's it")
    expect(sent[0]!.edits.changed).toEqual({ S1: `${long} Now.` })
    expect(sent[0]!.edits.added).toHaveLength(12)
  })

  it('a list too long in all is said under it, though no line is', async () => {
    show({
      list: ['a', 'b', 'c'].map((id, n) => line(`S${n}`, 'you', id.repeat(21_400))),
    })
    expect((button("Yes, that's it") as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(words.limits.over('64,200', '64,000'))).toBeTruthy()
  })

  it('that’s not it asks what we got wrong, waits for words, and sends them with the edits so far', async () => {
    const { sent } = show()
    await press(/^Leave it out.*Post one/)
    await press("That's not it")
    expect(screen.getByRole('heading', { name: 'What did we get wrong?' })).toBeTruthy()
    const box = screen.getByLabelText('In your own words')
    expect(document.activeElement).toBe(box)
    expect((button('Carry on') as HTMLButtonElement).disabled).toBe(true)
    type(box, 'It is for my TAs.')
    await press(/^Put it back.*Post one/)
    await press(/^Leave it out.*A late/)
    expect((box as HTMLTextAreaElement).value).toBe('It is for my TAs.')
    await press('Carry on')
    expect(sent).toEqual([
      { words: 'It is for my TAs.', edits: { ...NONE, removed: ['S4'] } },
    ])
  })

  it('a list back after an edit: said aloud, the marked line focused, theirs no longer pending, and still a way to say no', async () => {
    const { sent, now } = show()
    await press(/^Change it.*Post one/)
    type(document.activeElement as HTMLElement, 'Post two.')
    await press(/^Add something.*What you can do/)
    type(screen.getByLabelText('What else should people be able to do?'), 'Print them')
    await press("Yes, that's it")
    now({
      version: 2,
      list: [
        line('S1', 'students', 'Post two.'),
        ...LIST.slice(1),
        line('S5', 'you', 'Print them'),
      ],
      changed: ['S4'],
      removed: ['Print them all.'],
    })
    const status = screen.getByRole('status')
    expect(status.textContent).toContain(
      'We changed the marked lines to fit what you told us.',
    )
    expect(within(item(LIST[3]!.text)).getByText('Changed')).toBeTruthy()
    expect(document.activeElement).toBe(item(LIST[3]!.text))
    expect(within(item('Print them all.')).getByText('Taken out')).toBeTruthy()
    expect(button("That's not it")).toBeTruthy()
    await press("Yes, that's it")
    expect(sent.at(-1)).toEqual({ words: null, edits: NONE })
  })

  it('what we cannot do is said above the list, in the words we already use', () => {
    show({ cannot: ['send you an email'] })
    expect(screen.getByRole('status').textContent).toContain(
      "One thing we can't do yet: send you an email. Everything else, we can.",
    )
  })

  it('their own line that asked for it is beside it, taken out, in their words; nothing else is said to have changed', () => {
    const mine = 'Read them all on one page, and be emailed when one is late.'
    show({ version: 2, cannot: ['send an email'], couldNot: [mine] })
    expect(within(item(mine)).getByText('Taken out')).toBeTruthy()
    expect(screen.getByText(mine).tagName).toBe('S')
    expect(
      screen.queryByText('We changed the marked lines to fit what you told us.'),
    ).toBeNull()
  })

  it('written again after "That’s not it", it says so', () => {
    show({ version: 2, again: true })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      "Here's what we think you need now",
    )
  })

  it('another window moved it on: said, and what they had not sent is kept where its line is still the same', async () => {
    const { now, refuse, sent } = show()
    await press(/^Change it.*Post one/)
    type(document.activeElement as HTMLElement, 'Post two.')
    await press(/^Leave it out.*Read everyone's/)
    await press(/^Add something.*When things/)
    type(screen.getByLabelText('What else should people be able to do?'), 'Say so')
    refuse(new OurRefusal('STORIES_CHANGED', 409))
    await press("Yes, that's it")
    // S3 is another line now: leaving it out would leave out what they never read.
    now({ version: 2, list: [LIST[0]!, line('S3', 'you', 'Print them.'), LIST[3]!] })
    expect(screen.getByRole('alert').textContent).toBe(words.stories.changedElsewhere)
    await press("Yes, that's it")
    expect(sent.at(-1)!.edits).toEqual({
      changed: { S1: 'Post two.' },
      removed: [],
      added: [{ about: 'edges', text: 'Say so' }],
    })
  })

  it('a failure keeps everything they had typed; the same again sends the page as it is now', async () => {
    const { sent, again, now } = show()
    await press("That's not it")
    type(screen.getByLabelText('In your own words'), 'It is for my TAs.')
    await press('Carry on')
    now({}, { refusal: { code: 'MODEL_UNREACHABLE' } })
    type(screen.getByLabelText('In your own words'), 'It is for my two TAs.')
    act(() => again.current?.())
    expect(sent.at(-1)).toEqual({ words: 'It is for my two TAs.', edits: NONE })
  })

  it('what they sent, and we never answered, is still there after a reload', () => {
    show({
      sent: {
        words: 'It is for my TAs.',
        edits: { changed: { S1: 'Post two.' }, removed: ['S3'], added: [] },
      },
    })
    expect((screen.getByLabelText('In your own words') as HTMLInputElement).value).toBe(
      'It is for my TAs.',
    )
    expect(screen.getByDisplayValue('Post two.')).toBeTruthy()
    expect(button(/^Put it back.*Read everyone's/)).toBeTruthy()
  })

  it('while we work on it there is nothing to press, and nothing they typed is gone', async () => {
    const { now } = show()
    await press(/^Change it.*Post one/)
    type(document.activeElement as HTMLElement, 'Post two.')
    now({}, { working: 'Writing down what we understood' })
    expect(screen.getByText('Writing down what we understood')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toEqual([])
    expect((screen.getByDisplayValue('Post two.') as HTMLTextAreaElement).readOnly).toBe(
      true,
    )
  })
})
