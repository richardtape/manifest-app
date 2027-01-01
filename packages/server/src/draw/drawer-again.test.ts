import { describe, expect, it } from 'vitest'
import type { Place } from '../builders/index.js'
import { cleanPage } from './clean.js'
import type { Drawn } from './drawer.js'
import { inRoom } from './in-room.js'
import type { Programs } from './programs.js'
import {
  designOf,
  draws,
  drawingRoom,
  IDEAS,
  page,
  PAGES,
  SAID,
  type PiScript,
} from './room.testing.js'

/** HOW A DESIGN IS GONE ON WITH, and what is no new design. */
const isLost = (one: string) => one.startsWith('lost')
const isDrawn = (one: string) => one.startsWith('drawn')
const MiB = 1024 * 1024

describe('the next step waits until the last pi has gone, and all that it started', () => {
  it('before its design is read, and before it is asked again', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design !== 'one') return draws(pi)
      pi.leaves(300)
      if (pi.again === 0) return { stop: 'length' }
      return draws(pi)
    })
    expect(await room.draw()).toBe('done')
    expect(room.did.filter((one) => /\bone\b/.test(one))).toEqual([
      ...['pi: one', 'gone: what one left', 'read out: one'],
      ...['pi: one', 'gone: what one left', 'read out: one'],
    ])
  })
})

describe('a busy machine', () => {
  it('a pi that takes longer to be seen gone than a Stop may does not stop the room for the others', async () => {
    const room = await drawingRoom(
      (pi) => {
        if (pi.design === 'two') pi.leaves(500)
        return draws(pi)
      },
      { place: { endedMs: 100 } },
    )
    expect(await room.draw()).toBe('done')
    expect(room.told.filter(isDrawn)).toHaveLength(3)
  })
})

describe('a pi that will not go on', () => {
  it('its conversation cannot be gone on with: it begins as new', async () => {
    const room = await drawingRoom(draws)
    await room.draw({ done: ['one', 'two'] })
    room.told.length = 0
    // It says that it is there, and pi does not find it by that.
    room.write(
      '/sessions/other.jsonl',
      `${JSON.stringify({ type: 'session', id: 'lost-one' })}\n`,
    )
    const its = { ideas: IDEAS, sessions: { one: 'lost-one' }, done: ['two', 'three'] }
    expect(await room.draw(its)).toBe('done')
    expect(room.of('one').map(({ into }) => into)).toEqual([['--fork', 'ideas']])
    expect(room.told.filter(isDrawn)).toEqual(['drawn one'])
  })

  it('never begins: it is asked twice, and lost with its code', async () => {
    const room = await drawingRoom(draws)
    await room.draw({ done: ['one', 'two'] })
    const asked = room.commands.length
    // Every conversation that it may be told to copy is one that it does not find.
    room.write(
      '/sessions/other.jsonl',
      `${JSON.stringify({ type: 'session', id: 'ideas' })}\n`,
    )
    room.write('/sessions/t_ideas.jsonl', null)
    expect(await room.draw({ ideas: IDEAS, done: ['two', 'three'] })).toBe('done')
    const pis = room.commands.slice(asked).filter((one) => one.includes('--session-dir'))
    expect(pis).toHaveLength(2)
    expect(room.told.filter(isLost)).toEqual([
      'lost one: pi ended with code 1 before it had begun, 2 times in a row',
    ])
  })

  it('is killed each time: its code is in our records', async () => {
    const room = await drawingRoom((pi) =>
      pi.design === 'one' ? { stop: 'none', code: 137 } : draws(pi),
    )
    await room.draw()
    expect(room.told.filter(isLost)).toEqual([
      'lost one: 6 of its 6 pages were not there after it had gone on 3 times; its last pi ended with code 137',
    ])
  })
})

describe('what holds it up', () => {
  it('one command after another was stuck: it goes on, told so', async () => {
    const room = await drawingRoom((pi) =>
      pi.design === 'one' && pi.again === 0 ? { stop: 'none', code: 75 } : draws(pi),
    )
    expect(await room.draw()).toBe('done')
    const [first, next] = room.of('one')
    expect(next!.into).toEqual(['--session', first!.session])
    expect(next!.prompt).toContain('Three commands in a row never returned')
    expect(next!.prompt).toContain('in the background')
    expect(next!.prompt).not.toContain('cut off')
    expect(room.told.filter(isDrawn)).toHaveLength(3)
  })

  const command = { toolCallId: 'a', toolName: 'bash' }
  const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

  it('a command may be silent for longer than the model: whether it moves is looked at in there', async () => {
    const room = await drawingRoom(
      async (pi) => {
        if (pi.design !== 'one') return draws(pi)
        pi.say({ type: 'tool_execution_start', ...command })
        await Promise.race([pause(900), pi.ended])
        pi.say({ type: 'tool_execution_end', ...command })
        return draws(pi)
      },
      { quietMs: 300, stuckMs: 2_000 },
    )
    expect(await room.draw()).toBe('done')
    expect(room.of('one')).toHaveLength(1)
  })

  it.each([
    ['a command, and nobody looks at it any more', command],
    ['another tool, that never comes back', { toolCallId: 'a', toolName: 'read' }],
  ])('%s: that pi is ended, and the next is told', async (_, tool) => {
    const room = await drawingRoom(
      async (pi) => {
        if (pi.design !== 'one' || pi.again > 0) return draws(pi)
        pi.say({ type: 'tool_execution_start', ...tool })
        await pi.ended
      },
      { quietMs: 200, stuckMs: 100 },
    )
    expect(await room.draw()).toBe('done')
    expect(room.of('one')[1]!.prompt).toContain('Your last step never came back')
  })

  it('a tool whose end was never read is over with the next turn: then it is the model that is quiet', async () => {
    const room = await drawingRoom(
      async (pi) => {
        if (pi.design !== 'one') return draws(pi)
        pi.say({ type: 'tool_execution_start', ...command })
        pi.say({ type: 'turn_start' })
        await pi.ended
      },
      { quietMs: 200, stuckMs: 60_000 },
    )
    await expect(room.draw()).rejects.toMatchObject({ code: 'MODEL_STALLED' })
  })
})

describe('whether it gets on', () => {
  const WORD = /^[0-9a-f]{64}$/

  it('what there is of each is told as it is asked for and after each pi, also of one whose model went away', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design === 'two') {
        pi.write('/workspace/two/front.html', 'begun')
        return { error: '503: away' }
      }
      if (pi.design !== 'one') return draws(pi)
      if (pi.again === 1) pi.write('/workspace/one/front.html', 'begun')
      if (pi.again < 3) return { stop: 'length' }
      return draws(pi)
    })
    await expect(room.draw()).rejects.toMatchObject({ code: 'MODEL_UNREACHABLE' })
    const [none, still, begun, same, whole] = room.signs['one']!
    expect([none, still]).toEqual([null, null])
    expect(begun).toMatch(WORD)
    expect(same).toBe(begun)
    expect(whole).toMatch(WORD)
    expect(whole).not.toBe(begun)
    expect(room.signs['two']).toEqual([null, expect.stringMatching(WORD)])
  })

  it.each([
    ['its word', 0, ['"' + 'a'.repeat(64) + '"'], 'a'.repeat(64)],
    ['that there is nothing', 0, ['null'], null],
    ['words of a stranger’s', 0, ['"a word of a stranger’s"'], undefined],
    ['more than that', 0, [`"${'a'.repeat(64)}"`, 'and more'], undefined],
    ['a number', 0, ['7'], undefined],
    ['nothing at all', 0, [], undefined],
    ['it, and that it failed', 1, ['null'], undefined],
  ])('a room that says %s', async (_, code, lines, is) => {
    const programs = { ran: async () => ({ code, lines }) } as unknown as Programs
    const room = inRoom({} as Place, programs, { stepMs: 1, installMs: 1 })
    expect(await room.sign('one')).toBe(is)
  })

  it('the commands that were stuck are told as they come, each once; and what is no number of ours is not', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design !== 'one') return draws(pi)
      for (const many of [1, 3, 3, 2, 0.5, -1, '9', null, 1e9, 4])
        pi.say({ type: 'stuck', many })
      if (pi.again === 0) return { stop: 'length' }
      return draws(pi)
    })
    await room.draw()
    expect(room.told.filter((one) => one.startsWith('stuck'))).toEqual([
      ...['stuck 1', 'stuck 2', 'stuck 1'],
      ...['stuck 1', 'stuck 2', 'stuck 1'],
    ])
  })
})

it('ideas that were refused, and that pi has not touched since, are not refused again', async () => {
  const wrong = JSON.stringify({ ...SAID, pages: SAID.pages.slice(1) })
  const room = await drawingRoom((pi) => {
    if (pi.design !== 'ideas' || pi.again === 2) return draws(pi)
    if (pi.again === 0) pi.write('/workspace/ideas.json', wrong)
    return { stop: 'length' }
  })
  expect(await room.draw()).toBe('done')
  expect(room.of('ideas')).toHaveLength(3)
  expect(room.told.filter(isDrawn)).toHaveLength(3)
})

it('a design whose files are too large together is told that, and not that its pages are not there', async () => {
  const room = await drawingRoom((pi) => {
    draws(pi)
    if (pi.design !== 'three' || pi.again > 0) return
    for (const key of PAGES)
      for (const size of ['laptop', 'phone'])
        pi.write(`/workspace/three/${key}.${size}.html`, page('x'.repeat(1.9 * MiB)))
  })
  expect(await room.draw()).toBe('done')
  const { prompt } = room.of('three')[1]!
  expect(prompt).toContain('- the design’s files are too large together')
  expect(prompt).toContain('8 MiB')
  expect(prompt).not.toContain('it is not there')
})

describe('a redraw that is an exact copy', () => {
  const html = (key: string, size: string) => page(`two ${key} ${size}`)
  const two: Drawn = {
    ...{ id: 'two', design: designOf(1), is: IDEAS.pages, files: [] },
    pages: PAGES.flatMap((key) =>
      (['laptop', 'phone'] as const).map((size) => {
        const its = cleanPage(Buffer.from(html(key, size)))
        return { key, size, html: 'html' in its ? its.html : '' }
      }),
    ),
  }
  const from = { designs: [two], ...{ from: 'two', id: 'redraw-1', words: 'Larger.' } }
  const saysWhatItIs: PiScript = (pi) =>
    pi.write(
      '/workspace/redraw-1/design.json',
      JSON.stringify({ ...SAID.designs[0]!, signsIn: true, pages: SAID.pages }),
    )
  const frozenOfTwo = (write: (path: string, text: string) => void, at = 'two') => {
    for (const { key, size } of two.pages)
      write(`/workspace/${at}/${key}.${size}.html`, html(key, size))
  }

  it('the folders it may copy have no frozen pages any more, so none is taken for its own', async () => {
    const seen: string[][] = []
    const room = await drawingRoom((pi) => {
      if (pi.design === 'ideas') return draws(pi)
      if (pi.design !== 'redraw-1') return
      seen.push(room.list('/workspace/two'))
      // As `cp -r` does, and then it is cut off.
      for (const { key, size } of two.pages)
        if (room.has(`/workspace/two/${key}.${size}.html`))
          pi.write(`/workspace/redraw-1/${key}.${size}.html`, html(key, size))
      void saysWhatItIs(pi)
      if (pi.again === 0) return { stop: 'length' }
      pi.draws('redraw-1')
    })
    await room.draw({ ideas: IDEAS, done: ['one', 'two', 'three'] })
    frozenOfTwo(room.write)
    room.write('/workspace/two/old/front.laptop.html', 'older')
    room.write('/workspace/two/front.laptop.png', 'a picture')
    expect(await room.draw({ from })).toBe('done')
    expect(seen[0]).toEqual(['design.json', 'front.laptop.png', 'old'])
    expect(room.list('/workspace/two/old')).toEqual([])
    expect(room.of('redraw-1')[1]!.prompt).toContain(
      'front.html, frozen for a laptop: it is not there',
    )
    expect(room.drawn[0]!.pages[0]!.html).toContain('redraw-1 welcome laptop')
  })

  it('one whose pages are all those of the old one is refused, and pi is told that nothing has changed', async () => {
    const room = await drawingRoom((pi) => {
      void saysWhatItIs(pi)
      if (pi.again === 0) frozenOfTwo(pi.write, 'redraw-1')
      else pi.draws('redraw-1')
    })
    expect(await room.draw({ from })).toBe('done')
    expect(room.pis).toHaveLength(2)
    expect(room.pis[1]!.prompt).toContain('- nothing has changed')
    expect(room.drawn).toHaveLength(1)
    expect(room.drawn[0]!.pages[0]!.html).toContain('redraw-1')
  })

  it('what it froze itself before a restart stays, and is handed over', async () => {
    const room = await drawingRoom(async (pi) => {
      void saysWhatItIs(pi)
      pi.draws('redraw-1')
      await pi.ended
    })
    const first = room.draw({ from })
    await expect
      .poll(() => room.has('/workspace/redraw-1/style.css'), { timeout: 10_000 })
      .toBe(true)
    room.wants.stop = true
    await first
    room.wants.stop = false
    const sessions = { 'redraw-1': room.pis[0]!.session }
    expect(await room.draw({ from, sessions })).toBe('done')
    expect(room.pis).toHaveLength(1)
    expect(room.told.filter(isDrawn)).toEqual(['drawn redraw-1'])
  })
})
