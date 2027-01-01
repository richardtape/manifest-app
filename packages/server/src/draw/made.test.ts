import { describe, expect, it } from 'vitest'
import { PAGE_MOST } from './clean.js'
import { madeOf } from './made.js'
import { page } from './room.testing.js'

const PAGES = [{ key: 'front', title: 'The front page', who: 'students' }]
const of = (path: string, text: string | Buffer) =>
  JSON.stringify({ path, base64: Buffer.from(text).toString('base64') })
const WHOLE = [
  of('front.laptop.html', page('wide')),
  of('front.phone.html', page('thin')),
]
const paths = async (...lines: string[]) =>
  (await madeOf([...WHOLE, ...lines], PAGES)).files.map(({ path }) => path)

describe('what a room prints of a design', () => {
  it('its pages, cleaned, at both sizes; its other files as they are; and no frozen page among those', async () => {
    const made = await madeOf(
      [
        of('front.laptop.html', page('wide').replace('<p>', '<script>x()</script><p>')),
        ...[WHOLE[1]!, of('front.html', '<script>y()</script>')],
        ...[of('style.css', 'p{}'), of('old.phone.html', page('old'))],
      ],
      PAGES,
    )
    expect(made.lacks).toEqual([])
    expect(made.pages.map(({ key, size }) => [key, size])).toEqual([
      ['front', 'laptop'],
      ['front', 'phone'],
    ])
    expect(made.pages[0]!.html).toContain('wide')
    expect(made.pages[0]!.html).not.toContain('script')
    expect(made.files).toEqual([
      {
        path: 'front.html',
        base64: Buffer.from('<script>y()</script>').toString('base64'),
      },
      { path: 'style.css', base64: Buffer.from('p{}').toString('base64') },
    ])
  })

  it('a page that there was no room for is there, and all the files are too large together', async () => {
    const left = JSON.stringify({ path: 'front.phone.html', size: 9e6 })
    const { lacks, pages } = await madeOf([WHOLE[0]!, left], PAGES)
    expect(pages).toHaveLength(1)
    expect(lacks).toEqual([
      'the design’s files are too large together: all of them, with the pictures, may be 8 MiB at most',
      'front.html, frozen for a phone: there was no room for it',
    ])
    // A stranger's line: no file of theirs is made of it.
    expect(await paths(JSON.stringify({ path: 'a.css', size: 1 }))).toEqual([])
  })

  it('takes a name as pi may write one', async () => {
    const names = ['fonts/Open Sans-400.woff2', 'a_b/c.d/e@2x.png', 'x+y.svg']
    expect(await paths(...names.map((name) => of(name, 'x')))).toEqual(names)
  })

  it.each([
    ...['/etc/hosts.css', '../one/front.html', 'a/../../b.css', 'a/./b.css', 'a//b.css'],
    ...['..', '', '.hidden.css', 'a/.git/b.css', 'a\\b.css', 'a\nb.css', 'a\0b.css'],
    ...['ｆront.css', 'a\u202eb.css', ' a.css', 'a /b.css', `${'a'.repeat(200)}.css`],
    ...['run.js', 'style.css/more.css', 'front.html/', '-rf.css', '~/a.css', '$a.css'],
  ])('and no other: %j', async (path) => {
    expect(await paths(of(path, 'x'))).toEqual([])
  })

  it.each([
    ['no JSON', 'left out'],
    ['not in the form', '{"path":7,"base64":"eA=="}'],
    ['nothing', 'null'],
    ['no base64', '{"path":"a.css","base64":"eA"}'],
    ['base64 with more in it', '{"path":"a.css","base64":"eA==\\n<script>"}'],
  ])('a line that is %s is as no file', async (_, line) => {
    expect(await paths(line)).toEqual([])
  })

  it('the first of two by one name, and at most 500', async () => {
    const many = Array.from({ length: 600 }, (_, n) => of(`${n}.css`, 'x'))
    expect(await paths(of('a.css', 'one'), of('a.css', 'two'), ...many)).toHaveLength(
      498 - 1,
    )
    const made = await madeOf([of('front.phone.html', page('one')), ...WHOLE], PAGES)
    expect(made.pages.find(({ size }) => size === 'phone')!.html).toContain('one')
  })

  it.each([
    ['is not there', [WHOLE[0]!], 'it is not there'],
    [
      'is too large',
      [WHOLE[0]!, of('front.phone.html', Buffer.alloc(5 * PAGE_MOST, 32))],
      'it is too large',
    ],
    [
      'is a little too large',
      [WHOLE[0]!, of('front.phone.html', Buffer.alloc(PAGE_MOST + 1, 32))],
      'it cannot be shown, for it is too large',
    ],
    [
      'is no base64',
      [WHOLE[0]!, '{"path":"front.phone.html","base64":"a"}'],
      'it cannot be read',
    ],
    [
      'is not text',
      [WHOLE[0]!, of('front.phone.html', Buffer.from([0xff, 0xfe]))],
      'it cannot be shown, for it is not text',
    ],
  ])('a page that %s is missing, and we say why', async (_, lines, why) => {
    const made = await madeOf(lines, PAGES)
    expect(made.pages).toHaveLength(1)
    expect(made.lacks).toEqual([`front.html, frozen for a phone: ${why}`])
  })
})
