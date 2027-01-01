import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  designFile,
  IDEAS_MOST,
  ideasIn,
  redrawnIn,
  type Ideas,
  type Redrawn,
} from './ideas.js'

type File = Record<string, unknown> & {
  pages: Record<string, unknown>[]
  designs: Record<string, unknown>[]
  pick: Record<string, unknown>
}
/** An `ideas.json` as pi wrote it in the trial, before there was a page to sign in from. */
const theirs = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`./testing/ideas-${name}.json`, import.meta.url), 'utf8'),
  ) as File
const WELCOME = {
  file: 'welcome.html',
  title: 'Before you sign in',
  for: 'people new to it',
}
const PICK = { id: 'two', why: 'It shows what is free before anything else.' }
/** The same, as it would be written now. The first two sets were not asked which one we would pick. */
const now = (name: string): File => {
  const file = theirs(name)
  return Object.assign({ pick: { ...PICK } }, file, {
    signsIn: true,
    pages: [WELCOME, ...file.pages],
  })
}

/** A plain one, with something of it changed. */
function some(change: (file: File) => void = () => {}): string {
  const file = now('booking')
  change(file)
  return JSON.stringify(file)
}
const refused = (text: string) => {
  const its = ideasIn(text)
  if (!('refused' in its)) throw new Error('it was taken')
  return its.refused
}
const taken = (text: string): Ideas => {
  const its = ideasIn(text)
  if ('refused' in its) throw new Error(its.refused)
  return its
}
const page = (file: string) => ({ file, title: 'A page', for: 'students' })

describe('what pi answers', () => {
  it.each([
    ['booking', ['welcome', 'front', 'student', 'instructor']],
    ['showcase', ['welcome', 'front', 'team', 'judge', 'floor', 'instructor', 'atrium']],
    ['campus', ['welcome', 'front', 'mine', 'desk']],
    ['with-a-pick', ['welcome', 'front', 'student', 'desk']],
  ])('the trial’s own, with what we ask for since: %s', (name, keys) => {
    const its = taken(JSON.stringify(now(name)))
    expect(its.signsIn).toBe(true)
    expect(its.pages.map(({ key }) => key)).toEqual(keys)
    expect(its.designs.map(({ id }) => id)).toEqual(['one', 'two', 'three'])
  })

  it('is kept as we name it, and what we have no use for is left out', () => {
    const its = taken(some())
    expect(its.pages[2]).toEqual({
      key: 'student',
      title: 'Book gear and see what’s due',
      who: 'students',
    })
    expect(Object.keys(its)).toEqual(['signsIn', 'pages', 'designs', 'pick'])
    expect(Object.keys(its.designs[0]!)).toEqual([
      ...['id', 'name', 'say', 'organised', 'look'],
    ])
    expect(its.pick).toEqual(PICK)
  })

  // The page says "We'd pick this one: " before it.
  it.each([
    [
      'We’d choose Days First: students can see what is free.',
      'students can see what is free.',
    ],
    ["We'd pick days first: It starts from the day.", 'It starts from the day.'],
    ['We would choose “Days First”: it is plain.', 'it is plain.'],
    // Not surely that beginning: as it was written.
    ['We’d choose Another One: it is plain.', 'We’d choose Another One: it is plain.'],
    [
      'We’d choose Days First because it is plain.',
      'We’d choose Days First because it is plain.',
    ],
    ['We’d choose Days First: …', 'We’d choose Days First: …'],
    ['Days First: it is plain.', 'Days First: it is plain.'],
  ])('why we would pick it is the reason alone: %s', (said, why) => {
    const its = taken(
      some((file) => {
        file.designs.find(({ id }) => id === 'two')!['name'] = 'Days First'
        file.pick = { id: 'two', why: said }
      }),
    )
    expect(its.pick).toEqual({ id: 'two', why })
  })

  it('a name with signs of its own in it is a name', () => {
    const name = 'What’s on? (A+B)'
    const its = taken(
      some((file) => {
        file.designs.find(({ id }) => id === 'two')!['name'] = name
        file.pick = { id: 'two', why: `We’d pick ${name}: it is plain.` }
      }),
    )
    expect(its.pick.why).toBe('it is plain.')
  })

  it('is in our order, whatever order it came in', () => {
    const its = taken(some((file) => void file.designs.reverse()))
    expect(its.designs.map(({ id }) => id)).toEqual(['one', 'two', 'three'])
  })
})

describe('is refused', () => {
  it.each([
    ['nothing', ''],
    ['no JSON', 'Here are the ideas: {'],
    ['a list', '[]'],
    ['null', 'null'],
    ['more than anybody would write', JSON.stringify(' '.repeat(IDEAS_MOST))],
  ])('%s', (_, text) => expect(refused(text)).toMatch(/ideas\.json/))

  it('without a part of it, by the name of the part', () => {
    expect(refused(some((file) => delete file['signsIn']))).toContain('signsIn')
    expect(refused(some((file) => delete file.designs[1]!['say']))).toContain(
      'designs.1.say',
    )
    expect(refused(some((file) => delete (file as { pick?: unknown }).pick))).toContain(
      'pick',
    )
  })

  it('too few pages, or too many: 3 to 7 where people sign in, 2 to 6 where nobody does', () => {
    const count = (n: number, signsIn: boolean) =>
      ideasIn(
        some((file) => {
          file['signsIn'] = signsIn
          file.pages = [
            ...(signsIn ? [WELCOME] : []),
            page('front.html'),
            ...['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((one) => page(`${one}.html`)),
          ].slice(0, n)
        }),
      )
    for (const n of [3, 7]) expect(count(n, true)).not.toHaveProperty('refused')
    for (const n of [2, 6]) expect(count(n, false)).not.toHaveProperty('refused')
    for (const n of [2, 8])
      expect(count(n, true)).toEqual({ refused: expect.stringContaining('3 to 7') })
    for (const n of [1, 7])
      expect(count(n, false)).toEqual({ refused: expect.stringContaining('2 to 6') })
  })

  it('no front page', () => {
    expect(refused(some((file) => void (file.pages[1]!['file'] = 'home.html')))).toMatch(
      /front\.html/,
    )
  })

  it('no page before signing in where people sign in, or one where nobody does', () => {
    expect(refused(some((file) => void file.pages.shift()))).toMatch(/welcome\.html/)
    expect(refused(some((file) => void (file['signsIn'] = false)))).toMatch(
      /welcome\.html/,
    )
  })

  it('two pages of one name', () => {
    expect(
      refused(some((file) => void (file.pages[3]!['file'] = 'student.html'))),
    ).toMatch(/two pages/)
  })

  it.each([
    ...['../front.html', '/etc/x.html', 'a/b.html', 'Front.html', '1.html', '.html'],
    ...['front.laptop.html', 'front', 'front.htm', `${'a'.repeat(32)}.html`, 'a\n.html'],
  ])('a page whose name is no name of ours: %j', (file) => {
    const why = refused(some((its) => void (its.pages[2]!['file'] = file)))
    expect(why).toMatch(/^page 3: /)
  })

  it('any but the three designs, each once', () => {
    const three = /"one", "two" and "three"/
    expect(refused(some((file) => void file.designs.pop()))).toMatch(three)
    expect(refused(some((file) => void (file.designs[2]!['id'] = 'two')))).toMatch(three)
    expect(refused(some((file) => void (file.designs[2]!['id'] = 'four')))).toMatch(three)
    expect(
      refused(some((file) => void file.designs.push({ ...file.designs[0] }))),
    ).toMatch(three)
    expect(refused(some((file) => void (file.pick['id'] = 'four')))).toMatch(three)
  })

  it('a sentence of more than 140 characters, and takes one of 140', () => {
    for (const [where, set] of [
      ['design 2, say', (file: File, to: string) => (file.designs[1]!['say'] = to)],
      ['pick, why', (file: File, to: string) => (file.pick['why'] = to)],
    ] as const) {
      expect(ideasIn(some((file) => void set(file, 'a'.repeat(140))))).not.toHaveProperty(
        'refused',
      )
      const why = refused(some((file) => void set(file, 'a'.repeat(141))))
      expect(why).toContain(where)
      expect(why).toContain('at most 140 characters')
    }
  })

  it('the page before signing in and the front page have our own titles, whatever pi called them; the others have its own', () => {
    for (const title of ['Gear for everybody', 'By ubc-luna', '', 'a'.repeat(200)]) {
      const text = some((file) => {
        file.pages[0]!['title'] = title
        file.pages[1]!['title'] = title
      })
      expect(taken(text).pages.map((one) => one.title)).toEqual([
        ...['Before you sign in', 'The front page'],
        ...['Book gear and see what’s due', 'Run the equipment room'],
      ])
    }
  })

  const PLACES: [string, (file: File, to: string) => unknown][] = [
    ['page 3, title', (file, to) => (file.pages[2]!['title'] = to)],
    ['page 2, for', (file, to) => (file.pages[1]!['for'] = to)],
    ['design 1, name', (file, to) => (file.designs[0]!['name'] = to)],
    ['design 1, say', (file, to) => (file.designs[0]!['say'] = to)],
    ['pick, why', (file, to) => (file.pick['why'] = to)],
  ]
  it.each(PLACES)(
    'words a person may not read, in every place they read: %s',
    (at, set) => {
      for (const words of [
        ...['The Docker board', 'It works', 'See style.css', 'By ubc-luna', '', '  '],
        ...['Two\nlines', 'Two\u2028lines', 'Back\u202ewards'],
      ])
        expect(refused(some((file) => void set(file, words))), words).toContain(at)
    },
  )

  it.each([
    ['between Latin letters', 'Gear\u200cby date'],
    ['at a word’s end', 'می\u200c شود'],
    ['at a word’s beginning', '\u200cمی'],
    ['twice', 'می\u200c\u200cشود'],
    ['between a letter that uses it and one that does not', 'می\u200cb'],
    ['between digits', '۱\u200c۲'],
    ['after an emoji alone', 'Gear 🎥\u200d'],
    ['between an emoji and a letter', '🎥\u200dGear'],
    ['of the other kind, between two emoji', '👩\u200c👧'],
  ])('a joiner with no work to do: %s', (_, words) => {
    for (const [at, set] of PLACES)
      expect(refused(some((file) => void set(file, words))), at).toBe(
        `${at}: there is a sign in it that nobody can see: take it out`,
      )
  })

  it('says which it is: another line, or a sign that cannot be seen', () => {
    const why = (words: string) =>
      refused(some((file) => void (file.designs[0]!['say'] = words)))
    for (const words of ['Two\nlines', 'Two\rlines', 'Two\u2028lines'])
      expect(why(words)).toBe('design 1, say: say it in one line of plain text')
    for (const words of ['Gear\u200bby date', 'Ge\u00adar', 'Back\u202ewards', 'A\tb'])
      expect(why(words)).toMatch(/a sign in it that nobody can see/)
  })

  it('by its length before its words are looked at, so a long one costs us nothing', () => {
    const long = 'a.'.repeat(30_000)
    for (const [at, set] of PLACES) {
      const began = performance.now()
      const why = refused(some((file) => void set(file, long)))
      expect(performance.now() - began, at).toBeLessThan(500)
      expect(why).toMatch(new RegExp(`^${at}: say it in fewer words`))
    }
  }, 60_000)

  it.each([
    ['a space of no width', 'Gear\u200bby date'],
    ['a joiner', 'Gear\u200dby date'],
    ['a direction mark', 'Gear\u200f by date'],
    ['a soft hyphen', 'Ge\u00adar'],
    ['half a character', 'Gear \ud83c'],
    ['a Hangul filler', 'Gear\u3164'],
    ['its half-width one', 'Gear\uffa0'],
    ['a blank of Braille', 'Gear \u2800'],
    ['a tag', 'Gear\u{e0041}'],
    ['a variation of nothing', 'Gear\ufe0f'],
    ['a joiner of marks', 'Gear\u034f'],
    ['nothing but fillers', '\u3164\u3164'],
    ['nothing but a mark', '\u0301'],
    ['nothing but signs', ' \u2014 '],
  ])('what nobody would see, in every place they read: %s', (_, words) => {
    for (const [at, set] of PLACES)
      expect(refused(some((file) => void set(file, words))), at).toMatch(
        new RegExp(`^${at}: `),
      )
  })

  it.each([
    ...[
      'L’été à Noël, ça\u00a0!',
      'E\u0301te\u0301',
      '日程表',
      '한국어',
      'العربية',
      'हिन्दी',
    ],
    ...['Gear ☀\ufe0f by date', 'Top 1\ufe0f\u20e3', 'Gear 🎥', '24 hours'],
    // Persian, Sinhala, Malayalam and Hindi, which cannot be written without one.
    ...['می\u200cشود', 'ශ\u0dca\u200dරී', 'ന\u0d4d\u200dറെ', 'क\u094d\u200dष'],
    ...['By 🧑🏽\u200d🎓', 'For 🏳\ufe0f\u200d🌈', 'A 👩\u200d👩\u200d👧 page'],
  ])('and takes what is honest: %s', (words) => {
    for (const [at, set] of PLACES)
      expect(ideasIn(some((file) => void set(file, words))), at).not.toHaveProperty(
        'refused',
      )
  })

  it.each([
    ...['Equipment Wall', ' equipment  WALL', 'Equipment\u00a0Wall'],
    ...['Ｅｑｕｉｐｍｅｎｔ Wall'],
  ])('two designs of one name, however it is written: %j', (name) => {
    expect(now('booking').designs[1]!['name']).toBe('Equipment Wall')
    const text = some((file) => void (file.designs[2]!['name'] = name))
    expect(refused(text)).toBe('design 3, name: another design has it already')
  })

  it('two names that differ only by a joiner are one', () => {
    const text = some((file) => {
      file.designs[1]!['name'] = 'می\u200cشود'
      file.designs[2]!['name'] = 'میشود'
    })
    expect(refused(text)).toBe('design 3, name: another design has it already')
  })

  it('and never says a word of what it read', () => {
    const word = 'Zanzibar'
    for (const change of [
      (file: File) => (file.pages[2]!['file'] = `${word}.html`),
      (file: File) => (file.pages[2]!['title'] = `${word} api`),
      (file: File) => (file.pages[2]!['for'] = 7 as unknown),
      (file: File) => (file.designs[0]!['id'] = word),
      (file: File) => (file.designs[0]!['say'] = word.repeat(40)),
      (file: File) => (file.pick['why'] = `${word} by UBC-Luna`),
      (file: File) => (file['signsIn'] = word),
    ])
      expect(refused(some((file) => void change(file)))).not.toMatch(/zanzibar|luna/i)
    expect(refused(`{"${word}": ${word}}`)).not.toContain(word)
  })
})

describe('what pi answers of a design drawn again', () => {
  const NAMES = ['Gear by Date', 'Equipment Wall', 'Loan Slip Stack']
  const FILE = {
    signsIn: true,
    pages: [WELCOME, page('front.html'), page('student.html')],
    name: 'Gear by Shoot',
    say: 'The same board, by shoot, with who has each item.',
    organised: 'By shoot.\nEach has its dates.',
    look: 'As it was.',
  }
  type Its = Omit<typeof FILE, 'pages'> & { pages: Record<string, unknown>[] }
  const redrawn = (change: (file: Its) => void = () => {}) => {
    const file: Its = structuredClone(FILE)
    change(file)
    return redrawnIn(JSON.stringify(file), NAMES)
  }
  const why = (change: (file: Its) => void) => {
    const its = redrawn(change)
    if (!('refused' in its)) throw new Error('it was taken')
    return its.refused
  }

  it('its name, its words and its own pages', () => {
    expect(redrawn()).toEqual({
      design: {
        name: FILE.name,
        say: FILE.say,
        organised: FILE.organised,
        look: FILE.look,
      },
      pages: [
        { key: 'welcome', title: 'Before you sign in', who: 'people new to it' },
        { key: 'front', title: 'The front page', who: 'students' },
        { key: 'student', title: 'A page', who: 'students' },
      ],
    })
  })

  it('may have a page more, or one less, within the same limits', () => {
    const count = (n: number) =>
      redrawn((file) => {
        const more = ['a', 'b', 'c', 'd', 'e', 'f'].map((one) => page(`${one}.html`))
        file.pages = [WELCOME, page('front.html'), ...more].slice(0, n)
      })
    for (const n of [3, 4, 7]) expect(count(n)).not.toHaveProperty('refused')
    for (const n of [2, 8])
      expect(count(n)).toEqual({ refused: expect.stringContaining('3 to 7') })
  })

  it('is held to all that the first three are', () => {
    expect(why((file) => void (file.pages[1]!['file'] = 'home.html'))).toMatch(
      /front\.html/,
    )
    expect(why((file) => void (file.signsIn = false))).toMatch(/welcome\.html/)
    expect(why((file) => void (file.pages[2]!['file'] = '../x.html'))).toMatch(
      /^page 3: /,
    )
    expect(why((file) => void (file.pages[2]!['title'] = 'The api'))).toMatch(
      /page 3, title/,
    )
    expect(why((file) => void (file.say = 'a'.repeat(141)))).toMatch(/^say: .*140/)
    expect(why((file) => void (file.name = 'It works'))).toMatch(/^name: /)
    expect(why((file) => void (file.name = 'Zanzibar\u2028'.repeat(2)))).not.toMatch(
      /zanz/i,
    )
  })

  it('has a name that no other has, however it is written', () => {
    for (const name of [
      ...['Gear by Date', ' gear  BY date ', 'Equipment Wall'],
      ...['Gear\u00a0by Date', 'Ｇｅａｒ by Date', 'Loan Slip Stac\u212a'],
    ])
      expect(
        why((file) => void (file.name = name)),
        name,
      ).toBe('name: another design has it already')
    expect(redrawnIn(JSON.stringify({ ...FILE, name: NAMES[0] }), [])).not.toHaveProperty(
      'refused',
    )
  })

  it('is said to be design.json where it is none', () => {
    for (const text of ['', '{', '[]', JSON.stringify(' '.repeat(IDEAS_MOST))])
      expect(redrawnIn(text, [])).toEqual({
        refused: expect.stringMatching(/^design\.json /),
      })
    expect(redrawnIn(JSON.stringify({ ...FILE, look: undefined }), [])).toEqual({
      refused: 'design.json has not the form we asked for: look',
    })
  })

  it('a design we have is written for the room in the same form', () => {
    const ideas = taken(some())
    const first = ideas.designs[0]!
    const text = designFile(first, ideas.pages)
    const { name, say, organised, look } = first
    const design = { name, say, organised, look }
    expect(redrawnIn(text, [])).toEqual({ design, pages: ideas.pages } satisfies Redrawn)
    // Copied as it is, it names itself as the one it came from.
    expect(redrawnIn(text, [first.name])).toHaveProperty('refused')
    const nobody = ideas.pages.filter(({ key }) => key !== 'welcome')
    expect(redrawnIn(designFile(first, nobody), [])).toMatchObject({ pages: nobody })
  })
})
