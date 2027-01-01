import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pipe } from '../builders/index.js'
import type { PageIs } from './ideas.js'
import { looking } from './looking.js'
import { draws, drawingRoom, IDEAS, PAGES, type PiScript } from './room.testing.js'

/** HOW FAR A DRAWING IS, from what is there in its room: a few numbers of a stranger's, that nothing waits for. */
const PROGRAM = fileURLToPath(new URL('./kit/written.mjs', import.meta.url))

describe('written.mjs', () => {
  let root = ''
  beforeEach(() => (root = mkdtempSync(join(tmpdir(), 'written-'))))
  afterEach(() => rmSync(root, { recursive: true, force: true }))
  const write = (path: string, text: string | Buffer) => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const says = (from: string, designs: string, ...pages: string[]) => {
    const its = spawnSync('node', [PROGRAM, root, from, designs, ...pages], {
      timeout: 10_000,
    })
    return [its.status, its.stdout.toString()]
  }

  it('counts the pages of each design that are written, and no others', () => {
    write('one/front.html', 'a')
    write('one/desk.html', 'a')
    write('one/other.html', 'a')
    write('one/front.laptop.html', 'a')
    write('three/desk.html', '')
    write('three/front.html', 'a')
    expect(says('-', 'one,two,three', 'front', 'desk', 'welcome')).toEqual([
      0,
      '[2,0,1]\n',
    ])
  })

  it('of one drawn from another, those that are no longer as they were in that', () => {
    for (const page of ['front', 'desk', 'staff', 'gone'])
      write(`one/${page}.html`, 'the same')
    write('redraw-1/front.html', 'the same')
    write('redraw-1/desk.html', 'the sane')
    write('redraw-1/staff.html', 'longer than it was')
    write('redraw-1/new.html', 'a')
    expect(says('one', 'redraw-1', 'front', 'desk', 'staff', 'gone', 'new')).toEqual([
      0,
      '[3]\n',
    ])
  })

  it('follows no link, waits for no pipe, and reads nothing that is large', () => {
    write('real/front.html', 'a')
    symlinkSync(join(root, 'real'), join(root, 'one'))
    write('two/desk.html', 'a')
    symlinkSync(join(root, 'real/front.html'), join(root, 'two/front.html'))
    mkdirSync(join(root, 'three/front.html'), { recursive: true })
    spawnSync('mkfifo', [join(root, 'three/desk.html')])
    expect(says('-', 'one,two,three', 'front', 'desk')).toEqual([0, '[0,1,0]\n'])
    write('big/front.html', Buffer.alloc(3 * 1024 * 1024, 'a'))
    write('redraw-1/front.html', Buffer.alloc(3 * 1024 * 1024, 'b'))
    expect(says('big', 'redraw-1', 'front')).toEqual([0, '[0]\n'])
  })
})

/** A look that answers when the test says so. */
function looks({ everyMs = 1 } = {}) {
  const commands: string[][] = []
  const told: string[] = []
  let tellings = 0
  const ended: string[] = []
  const open: ((lines: string[], code?: number | null) => void)[] = []
  const its = looking({
    everyMs,
    told: (pages) => {
      tellings += 1
      told.push(...pages.map(({ id, ready, of }) => `${id} ${ready}/${of}`))
    },
    run(command) {
      commands.push(command)
      let answer: (its: { lines: string[]; code: number | null }) => void = () => {}
      const answered = new Promise<{ lines: string[]; code: number | null }>(
        (done) => (answer = done),
      )
      open.push((lines, code = 0) => answer({ lines, code }))
      return {
        write: () => undefined,
        lines: (async function* () {
          yield* (await answered).lines
        })(),
        closed: answered.then(({ code }) => code),
        end: (how) => void ended.push(how ?? 'at once'),
      } satisfies Pipe
    },
  })
  return { ...{ its, commands, told, ended, open }, tellings: () => tellings }
}
const THREE: PageIs[] = ['welcome', 'front', 'desk'].map((key) => ({
  ...{ key, title: key, who: 'students' },
}))
const tick = (ms = 20) => new Promise((done) => setTimeout(done, ms))

describe('a look', () => {
  it('asks for every design under way, and tells what there is of each', async () => {
    const s = looks()
    s.its.at(['one', 'three'], THREE)
    await vi.waitFor(() => expect(s.commands).toHaveLength(1))
    expect(s.commands[0]).toEqual([
      ...['node', '/job/written.mjs', '/workspace', '-', 'one,three'],
      ...['welcome', 'front', 'desk'],
    ])
    s.open[0]!(['[2,0]'])
    await vi.waitFor(() => expect(s.told).toEqual(['one 2/3', 'three 0/3']))
    // Together: each telling is a whole frame to the page.
    expect(s.tellings()).toBe(1)
    s.its.over()
  })

  it('is never begun while another is under way, and never ended by us', async () => {
    const s = looks()
    s.its.at(['one'], THREE)
    await tick(50)
    expect(s.commands).toHaveLength(1)
    s.open[0]!(['[1]'])
    await vi.waitFor(() => expect(s.commands).toHaveLength(2))
    s.its.over()
    await tick()
    expect(s.ended).toEqual([])
  })

  it('a design that is drawn is looked at no more, and with none left nobody looks', async () => {
    const s = looks()
    s.its.at(['one', 'two'], THREE)
    await vi.waitFor(() => expect(s.commands).toHaveLength(1))
    s.its.done('one')
    s.open[0]!(['[3,1]'])
    await vi.waitFor(() => expect(s.commands).toHaveLength(2))
    expect(s.told).toEqual(['two 1/3'])
    expect(s.commands[1]![4]).toBe('two')
    s.its.done('two')
    s.open[1]!(['[3]'])
    await tick()
    expect(s.commands).toHaveLength(2)
    s.its.over()
  })

  it.each([
    ['more than there are', ['[4]'], 0],
    ['less than none', ['[-1]'], 0],
    ['half a page', ['[1.5]'], 0],
    ['words', ['["a word of a stranger\'s"]'], 0],
    ['too many', ['[1,1]'], 0],
    ['no list', ['{"one":1}'], 0],
    ['nothing', [], 0],
    ['what is not JSON', ['oh'], 0],
    ['a number, as it failed', ['[1]'], 1],
    ['a number, and its talk broke off', ['[1]'], null],
  ])('%s says nothing, and the next is as good', async (_, lines, code) => {
    const s = looks()
    s.its.at(['one'], THREE)
    await vi.waitFor(() => expect(s.open).toHaveLength(1))
    s.open[0]!(lines, code)
    await vi.waitFor(() => expect(s.open).toHaveLength(2))
    expect(s.told).toEqual([])
    s.open[1]!(['[1]'])
    await vi.waitFor(() => expect(s.told).toEqual(['one 1/3']))
    s.its.over()
  })

  it('one that prints on and on is ended, and nothing of it is told', async () => {
    const s = looks()
    s.its.at(['one'], THREE)
    await vi.waitFor(() => expect(s.open).toHaveLength(1))
    s.open[0]!(['[1]', ...Array.from({ length: 30 }, () => ' '.repeat(100))])
    await vi.waitFor(() => expect(s.ended[0]).toBe('calmly'))
    expect(s.told).toEqual([])
    s.its.over()
  })

  it('a room that takes none, or a listener that throws, harms nothing', async () => {
    let asked = 0
    const its = looking({
      everyMs: 1,
      told: () => undefined,
      run() {
        asked += 1
        throw new Error('its room has gone')
      },
    })
    its.at(['one'], THREE)
    await vi.waitFor(() => expect(asked).toBeGreaterThan(2))
    its.over()
  })

  it('once it is over nothing is asked, and a look under way tells nothing', async () => {
    const s = looks()
    s.its.at(['one'], THREE)
    await vi.waitFor(() => expect(s.open).toHaveLength(1))
    s.its.over()
    s.open[0]!(['[1]'])
    await tick()
    expect([s.told, s.commands.length]).toEqual([[], 1])
  })
})

describe('in a drawing', () => {
  const pages = (told: string[]) => told.filter((one) => one.startsWith('written'))

  it('each design’s pages are told as they are written, and in a redraw those that are another', async () => {
    const room: Awaited<ReturnType<typeof drawingRoom>> = await drawingRoom(
      async (pi) => {
        if (pi.design === 'ideas') return draws(pi)
        if (pi.design === 'redraw-1') {
          for (const key of PAGES)
            pi.write(`/workspace/redraw-1/${key}.html`, `<p>the source of ${key}</p>`)
          pi.write('/workspace/redraw-1/front.html', 'another')
        } else pi.write(`/workspace/${pi.design}/front.html`, 'a')
        const has = pi.design === 'redraw-1' ? 'redraw-1 1/3' : `${pi.design} 1/3`
        await vi.waitFor(() => expect(room.told).toContain(`written ${has}`), 10_000)
        if (pi.design === 'redraw-1') {
          pi.write(
            '/workspace/redraw-1/design.json',
            JSON.stringify({
              ...{ name: 'Another', say: 'It is another.', signsIn: true },
              pages: IDEAS.pages.map(({ key, title, who }) => ({
                ...{ file: `${key}.html`, title, for: who },
              })),
              ...{ organised: 'By date.', look: 'Red.' },
            }),
          )
        }
        return draws(pi)
      },
      { pagesMs: 20 },
    )
    expect(await room.draw()).toBe('done')
    expect(room.drawn).toHaveLength(3)
    const from = { designs: room.drawn.slice(), from: 'one', id: 'redraw-1', words: 'w' }
    expect(await room.draw({ ideas: IDEAS, from })).toBe('done')
    expect(room.drawn.at(-1)!.id).toBe('redraw-1')
    // None that a design has not.
    for (const one of pages(room.told)) expect(one).toMatch(/^written [\w-]+ [0-3]\/3$/)
  }, 30_000)

  it('a look that never comes back holds up neither an end nor a Stop, and none is begun beside it', async () => {
    const script: PiScript = async (pi) => {
      if (pi.design !== 'ideas')
        await vi.waitFor(() => expect(room.silent.asked).toBeGreaterThan(0), 10_000)
      return draws(pi)
    }
    const room: Awaited<ReturnType<typeof drawingRoom>> = await drawingRoom(script, {
      pagesMs: 10,
    })
    room.silent.is = true
    expect(await room.draw()).toBe('done')
    expect([room.drawn.length, room.silent.asked]).toEqual([3, 1])
    expect(pages(room.told)).toEqual([])
    const stopped: typeof room = await drawingRoom(
      async (pi) => {
        if (pi.design === 'ideas') return draws(pi)
        await vi.waitFor(() => expect(stopped.silent.asked).toBe(1), 10_000)
        stopped.wants.stop = true
        await pi.ended
      },
      { pagesMs: 10 },
    )
    stopped.silent.is = true
    expect(await stopped.draw()).toBe('stopped')
    expect(stopped.silent.asked).toBe(1)
  }, 30_000)
})
