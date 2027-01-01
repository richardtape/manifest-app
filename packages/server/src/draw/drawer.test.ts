import { describe, expect, it } from 'vitest'
import type { Drawn } from './drawer.js'
import { designFile, type Ideas } from './ideas.js'
import { drawKit } from './kit.js'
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

const KIT = drawKit()
const lost = (told: string[]) => told.filter((one) => one.startsWith('lost'))
const drawnOf = ({ told }: { told: string[] }) =>
  told.filter((one) => one.startsWith('drawn')).sort()
const ALL = ['drawn one', 'drawn three', 'drawn two']

describe('three at once', () => {
  it('one conversation has the ideas, three copies of it draw at the same moment, and each is handed over', async () => {
    let all = () => {}
    const three = new Promise<void>((done) => (all = done))
    const room = await drawingRoom(async (pi) => {
      pi.door()
      if (pi.design !== 'ideas') {
        // Nobody goes on before all three are there: one after another would never end.
        if (room.alive.length === 3) all()
        await three
      }
      return draws(pi)
    })
    expect(await room.draw()).toBe('done')
    expect(room.seen).toEqual({ together: [], most: 3 })
    expect(room.pis.map(({ into }) => into)).toEqual([
      ['--session-id', 'ideas'],
      ...[1, 2, 3].map(() => ['--fork', 'ideas']),
    ])
    expect(room.pis[0]!.prompt).toBe(KIT.ideas)
    for (const id of ['one', 'two', 'three'])
      expect(room.of(id).map(({ prompt }) => prompt)).toEqual([KIT.draw(id)])
    expect(drawnOf(room)).toEqual(ALL)
    expect(lost(room.told)).toEqual([])
    expect(room.told.indexOf('ideas')).toBeLessThan(
      room.told.findIndex((one) => one.startsWith('session')),
    )
    for (const id of ['one', 'two', 'three'])
      expect(room.told).toContain(`session ${id} ${room.of(id)[0]!.session}`)
    expect(room.told.filter((one) => one.startsWith('heard'))).toHaveLength(4)
  }, 30_000)

  it('what is handed over: what it is, its pages cleaned at both sizes, and what they were made from', async () => {
    const room = await drawingRoom(draws)
    await room.draw()
    const two = room.drawn.find(({ id }) => id === 'two')!
    expect(two.design).toEqual(designOf(1))
    expect(two.is).toEqual(IDEAS.pages)
    expect(two.pages.map(({ key, size }) => `${key} ${size}`)).toEqual(
      PAGES.flatMap((key) => [`${key} laptop`, `${key} phone`]),
    )
    expect(two.pages[0]!.html).toContain('two welcome laptop')
    expect(two.pages[0]!.html).toContain('Content-Security-Policy')
    expect(two.files.map(({ path }) => path).sort()).toEqual(
      [
        ...PAGES.flatMap((key) => [
          `${key}.html`,
          `${key}.laptop.png`,
          `${key}.phone.png`,
        ]),
        'style.css',
      ].sort(),
    )
  })

  it('pi is started by our own program, never with `pi` first, and with nothing of ours but the prompts and its `bash`', async () => {
    const room = await drawingRoom(draws)
    await room.draw()
    const asked = room.commands.filter((one) => one.includes('--session-dir'))
    expect(asked[0]).toEqual([
      ...['node', '/job/pi.mjs', 'ideas', '300000', 'pi', '-p', '--mode', 'json'],
      ...['--no-approve', '-nc', '-ns', '-ne', '-e', '/job/bash.mjs'],
      ...['--model', 'manifest/default-chat-large'],
      ...['--session-dir', '/sessions', '--system-prompt', KIT.system],
      ...['--append-system-prompt', ''],
      ...['--session-id', 'ideas', '--', KIT.ideas],
    ])
    expect(asked.map((command) => command[2]).sort()).toEqual([
      ...['ideas', 'one', 'three', 'two'],
    ])
    for (const command of room.commands) {
      expect(command[0]).not.toBe('pi')
      expect(JSON.stringify(command)).not.toContain(room.orders().key)
    }
  })

  it('a model at UBC thinks briefly', async () => {
    const room = await drawingRoom(draws)
    await room.draw({ model: 'default-chat-onprem' })
    const asked = room.commands.filter((one) => one.includes('--session-dir'))
    expect(asked).toHaveLength(4)
    for (const command of asked)
      expect(command.join(' ')).toContain(
        '--model manifest/default-chat-onprem --thinking low ',
      )
  })

  it('the room has our programs, the brief, and the components of the app’s own version', async () => {
    const room = await drawingRoom(draws)
    await room.draw()
    expect(room.list('/job')).toEqual(
      ['brief.md', 'room.json', ...KIT.files.map(({ path }) => path.slice(5))].sort(),
    )
    expect(room.read('/job/brief.md')).toBe('# The brief\n')
    expect(room.npm.asked()).toMatch(/--ignore-scripts.* ubc-web-components@0\.5\.6\n$/)
    expect(room.list('/workspace/ui')).toEqual([
      '.version',
      'EXTRAS.md',
      'GUIDE.md',
      'SKILL.md',
      'chat',
      'theme.css',
      'ubc.js',
    ])
    expect(room.read('/workspace/ui/theme.css')).toBe('ubc-web-components@0.5.6\n')
    expect(room.read('/workspace/package.json')).toContain('private')
  })

  it('at the end the room is stopped and kept: whoever asked takes it away', async () => {
    const room = await drawingRoom(draws)
    await room.draw()
    expect(room.alive).toEqual([])
    await expect.poll(room.runs).toBe(false)
    expect(await room.isThere()).toBe(true)
    await room.remove()
    expect(await room.isThere()).toBe(false)
  })
})

describe('one that is not whole', () => {
  it('was cut off: it goes on in its own conversation, once the last pi has gone, told what is missing', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design !== 'two' || pi.again > 0) return draws(pi)
      pi.write('/workspace/two/front.laptop.html', page('only this'))
      return { stop: 'length' }
    })
    expect(await room.draw()).toBe('done')
    const [first, next] = room.of('two')
    expect(next!.into).toEqual(['--session', first!.session])
    expect(next!.session).toBe(first!.session)
    expect(next!.prompt).toContain('Go on with design "two", in /workspace/two/')
    expect(next!.prompt).toContain('- front.html, frozen for a phone: it is not there')
    expect(next!.prompt).toContain('- staff.html, frozen for a laptop: it is not there')
    expect(next!.prompt).not.toContain('front.html, frozen for a laptop')
    expect(room.seen.together).toEqual([])
    expect(drawnOf(room)).toEqual(ALL)
  })

  it('never comes: it is lost after going on three times, and the other two are drawn', async () => {
    const room = await drawingRoom((pi) => (pi.design === 'one' ? undefined : draws(pi)))
    expect(await room.draw()).toBe('done')
    expect(room.of('one').map(({ into }) => into[0])).toEqual([
      ...['--fork', '--session', '--session', '--session'],
    ])
    expect(drawnOf(room)).toEqual(['drawn three', 'drawn two'])
    expect(lost(room.told)).toEqual([
      'lost one: 6 of its 6 pages were not there after it had gone on 3 times',
    ])
  })

  it('a page of 5 MB is as one missing, and pi is told that it is too large', async () => {
    const room = await drawingRoom((pi) => {
      draws(pi)
      if (pi.design === 'three' && pi.again === 0)
        pi.write('/workspace/three/front.phone.html', page('x'.repeat(5 * 1024 * 1024)))
    })
    await room.draw()
    expect(room.of('three')[1]!.prompt).toContain(
      '- front.html, frozen for a phone: it is too large',
    )
    expect(drawnOf(room)).toEqual(ALL)
  })

  it('what it printed has no end: that is as nothing there, and our server holds no more of it', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design !== 'ideas') return draws(pi)
      pi.write(
        '/workspace/ideas.json',
        pi.again === 0 ? ' '.repeat(3e6) : JSON.stringify(SAID),
      )
    })
    await room.draw()
    expect(room.of('ideas')[1]!.prompt).toContain('ideas.json is too long')
    expect(drawnOf(room)).toEqual(ALL)
  })
})

describe('the ideas', () => {
  const wrong = JSON.stringify({ ...SAID, pages: SAID.pages.slice(1) })

  it('refused once: pi is told why, in the same conversation, and may put it right', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design === 'ideas' && pi.again === 0)
        pi.write('/workspace/ideas.json', wrong)
      else return draws(pi)
    })
    await room.draw()
    const [, next] = room.of('ideas')
    expect(next!.into).toEqual(['--session-id', 'ideas'])
    expect(next!.session).toBe('ideas')
    expect(next!.prompt).toContain('there must be 3 to 7 pages when people sign in')
    expect(next!.prompt).not.toContain(KIT.ideas)
    expect(drawnOf(room)).toEqual(ALL)
  })

  it('refused twice: all three are lost, and nothing is drawn', async () => {
    // Wrong in another way the second time, or it would have written nothing new.
    const room = await drawingRoom((pi) =>
      pi.write('/workspace/ideas.json', wrong + ' '.repeat(pi.again)),
    )
    expect(await room.draw()).toBe('done')
    expect(room.pis).toHaveLength(2)
    expect(room.told).toEqual(
      ['one', 'two', 'three'].map(
        (id) =>
          `lost ${id}: there were no ideas to draw: there must be 3 to 7 pages when people sign in`,
      ),
    )
  })

  it('cut off before they are written: it goes on, three times at most', async () => {
    const room = await drawingRoom(() => ({ stop: 'length' }))
    expect(await room.draw()).toBe('done')
    expect(room.pis).toHaveLength(4)
    expect(room.pis[1]!.prompt).toContain('There is no /workspace/ideas.json yet')
    expect(lost(room.told)).toHaveLength(3)
  })
})

describe('after a restart', () => {
  /** What a first drawing left: two in the middle, one drawn, and the room as it is. */
  async function cutOff(script: PiScript) {
    let isAfter = false
    const room = await drawingRoom(async (pi) => {
      if (isAfter) return script(pi)
      if (pi.design === 'ideas' || pi.design === 'one') return draws(pi)
      pi.write(`/workspace/${pi.design}/half.html`, 'half')
      await pi.ended
    })
    const first = room.draw()
    await expect.poll(() => room.told.length, { timeout: 10_000 }).toBe(5)
    await expect.poll(() => drawnOf(room)).toEqual(['drawn one'])
    room.wants.stop = true
    expect(await first).toBe('stopped')
    room.wants.stop = false
    isAfter = true
    const [two] = room.of('two')
    room.told.length = room.pis.length = room.commands.length = 0
    return {
      room,
      kept: { ideas: IDEAS, sessions: { two: two!.session }, done: ['one'] },
    }
  }

  it('the ideas and the one drawn are not asked for again; one goes on, and one begins', async () => {
    const { room, kept } = await cutOff(draws)
    expect(await room.draw(kept)).toBe('done')
    expect(room.pis.map(({ design }) => design).sort()).toEqual(['three', 'two'])
    expect(room.of('two')[0]!.into).toEqual(['--session', kept.sessions.two])
    expect(room.of('two')[0]!.prompt).toContain('Go on with design "two"')
    expect(room.of('three')[0]!.into).toEqual(['--fork', 'ideas'])
    expect(room.told).not.toContain('ideas')
    expect(drawnOf(room)).toEqual(['drawn three', 'drawn two'])
    // The components are there, at this version: npm is not asked again.
    expect(room.npm.asked().trim().split('\n')).toHaveLength(1)
  })

  it('a design that was whole when we were cut off is handed over, and pi is not asked', async () => {
    const { room, kept } = await cutOff(draws)
    for (const key of PAGES)
      for (const size of ['laptop', 'phone'])
        room.write(`/workspace/two/${key}.${size}.html`, page('whole'))
    await room.draw(kept)
    expect(room.pis.map(({ design }) => design)).toEqual(['three'])
    expect(drawnOf(room)).toEqual(['drawn three', 'drawn two'])
  })

  it('a room that was lost: the ideas we kept are put in it, and each design begins without the others’', async () => {
    const { room, kept } = await cutOff(draws)
    await room.remove()
    expect(await room.draw(kept)).toBe('done')
    for (const id of ['two', 'three']) {
      expect(room.of(id).map(({ into }) => into)).toEqual([[]])
      expect(room.of(id)[0]!.prompt).toBe(KIT.draw(id))
    }
    const put = JSON.parse(room.read('/workspace/ideas.json')) as typeof SAID
    expect(put.pages).toEqual(SAID.pages)
    expect(put.designs).toEqual(SAID.designs)
    expect(drawnOf(room)).toEqual(['drawn three', 'drawn two'])
  })

  it('no ideas were kept, and pi had written them: they are used', async () => {
    const { room } = await cutOff(draws)
    await room.draw()
    expect(room.of('ideas')).toEqual([])
    expect(room.told[0]).toBe('ideas')
    expect(drawnOf(room)).toEqual(ALL)
  })

  it('no ideas were kept, and there are none: pi goes on with them in the conversation it had', async () => {
    let isAfter = false
    const room = await drawingRoom(async (pi) => {
      if (isAfter) return draws(pi)
      await pi.ended
    })
    const first = room.draw()
    await expect.poll(() => room.pis.length, { timeout: 10_000 }).toBe(1)
    room.wants.stop = true
    await first
    room.wants.stop = false
    isAfter = true
    await room.draw()
    expect(room.of('ideas')[1]!.into).toEqual(['--session-id', 'ideas'])
    expect(room.of('ideas')[1]!.prompt).toContain('There is no /workspace/ideas.json yet')
    expect(drawnOf(room)).toEqual(ALL)
  })

  it('what was kept of a conversation is no conversation’s name, or another’s: it is not used', async () => {
    const { room, kept } = await cutOff(draws)
    const two = kept.sessions.two
    for (const sessions of [
      { two: '--help', three: '../../etc/passwd' },
      { two: 'ideas', three: 'ideas' },
    ]) {
      room.pis.length = 0
      await room.draw({ ...kept, sessions })
      expect(room.pis.map(({ into }) => into)).toEqual([
        ['--fork', 'ideas'],
        ['--fork', 'ideas'],
      ])
    }
    room.pis.length = 0
    await room.draw({ ...kept, sessions: { two, three: two } })
    expect(room.seen.together).toEqual([])
  })
})

describe('a redraw', () => {
  const file = (path: string, text: string) => ({
    path,
    base64: Buffer.from(text).toString('base64'),
  })
  const kept = (id: string, n: number): Drawn => {
    return {
      ...{ id, design: designOf(n), is: IDEAS.pages, pages: [] },
      files: [file('front.html', `${id}’s front`), file('fonts/a b.woff2', 'font')],
    }
  }
  const from = {
    designs: [kept('one', 0), kept('two', 1), kept('three', 2)],
    ...{ from: 'two', id: 'redraw-1', words: 'The third’s colours.\n# And larger' },
  }
  const AGAIN = {
    ...{ name: 'A calendar, in slips', say: 'The same calendar, as slips.' },
    signsIn: true,
    pages: [...SAID.pages, { file: 'judge.html', title: 'To judge', for: 'judges' }],
    ...{ organised: 'By date still.', look: 'Green.' },
  }
  const keys = [...PAGES, 'judge']
  const redraws: PiScript = (pi) => {
    pi.write(`/workspace/redraw-1/design.json`, JSON.stringify(AGAIN))
    pi.draws('redraw-1', keys)
  }

  it('is one design more, given all there are and their words, by the pages that it says it has', async () => {
    const room = await drawingRoom(redraws)
    expect(await room.draw({ from, ideas: IDEAS, done: ['one', 'two', 'three'] })).toBe(
      'done',
    )
    expect(room.pis.map(({ into, prompt }) => [into, prompt])).toEqual([
      [[], KIT.redraw('two', 'redraw-1')],
    ])
    for (const { id, design, is } of from.designs) {
      expect(room.read(`/workspace/${id}/front.html`)).toBe(`${id}’s front`)
      expect(room.read(`/workspace/${id}/fonts/a b.woff2`)).toBe('font')
      expect(room.read(`/workspace/${id}/design.json`)).toBe(designFile(design, is))
    }
    expect(room.read('/job/change.md')).toContain(
      '> The third’s colours.\n> # And larger',
    )
    expect(drawnOf(room)).toEqual(['drawn redraw-1'])
    const [design] = room.drawn
    expect(design!.design.name).toBe(AGAIN.name)
    expect(design!.is.map(({ key }) => key)).toEqual(keys)
    expect(design!.pages).toHaveLength(8)
    expect(room.told).toContain(`session redraw-1 ${room.pis[0]!.session}`)
  })

  it('that has the name of another goes on, told so; and one that never says what it is, is lost', async () => {
    const room = await drawingRoom((pi) => {
      pi.draws('redraw-1', keys)
      pi.write(
        '/workspace/redraw-1/design.json',
        JSON.stringify({ ...AGAIN, name: pi.again === 0 ? 'A Calendar' : AGAIN.name }),
      )
    })
    await room.draw({ from })
    expect(room.pis[1]!.into).toEqual(['--session', room.pis[0]!.session])
    expect(room.pis[1]!.prompt).toContain(
      '- design.json: name: another design has it already',
    )
    expect(drawnOf(room)).toEqual(['drawn redraw-1'])

    const never = await drawingRoom((pi) => pi.draws('redraw-1', keys))
    await never.draw({ from })
    expect(never.pis[1]!.prompt).toContain('- design.json: it is not there')
    expect(lost(never.told)).toEqual([
      'lost redraw-1: it did not say what it is after it had gone on 3 times',
    ])
  })

  it('after a restart goes on in the conversation it had', async () => {
    const room = await drawingRoom(async (pi) => {
      if (pi.again > 0) return redraws(pi)
      await pi.ended
    })
    const first = room.draw({ from })
    await expect.poll(() => room.told.length, { timeout: 10_000 }).toBe(1)
    room.wants.stop = true
    await first
    room.wants.stop = false
    await room.draw({ from, sessions: { 'redraw-1': room.pis[0]!.session } })
    expect(room.pis[1]!.into).toEqual(['--session', room.pis[0]!.session])
    expect(drawnOf(room)).toEqual(['drawn redraw-1'])
  })

  it.each([
    ['from one that is not there', { ...from, from: 'redraw-2' }],
    ['by a name that is none of ours', { ...from, id: '../one' }],
    [
      'with a design of such a name',
      { ...from, designs: [...from.designs, kept('a/b', 0)] },
    ],
    ['over one there is', { ...from, designs: [...from.designs, kept('redraw-1', 0)] }],
  ])('%s is a mistake of ours, and no room is opened', async (_, from) => {
    const room = await drawingRoom(redraws)
    await expect(room.draw({ from })).rejects.toThrow('not a design of ours')
    expect(await room.isThere()).toBe(false)
  })
})

it('the ideas we kept are the ones that pi is told of, if its own file says another', async () => {
  const room = await drawingRoom(draws)
  await room.draw({ done: ['one', 'two', 'three'] })
  const other: Ideas = {
    ...IDEAS,
    designs: IDEAS.designs.map((one) => ({ ...one, look: 'Red.' })),
  }
  await room.draw({ ideas: other, done: ['one', 'two'] })
  expect(room.read('/workspace/ideas.json')).toContain('Red.')
})
