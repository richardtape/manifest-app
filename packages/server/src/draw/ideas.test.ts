import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { IDEAS_MOST, ideasIn, type Ideas } from './ideas.js'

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

  const PLACES: [string, (file: File, to: string) => unknown][] = [
    ['page 2, title', (file, to) => (file.pages[1]!['title'] = to)],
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
