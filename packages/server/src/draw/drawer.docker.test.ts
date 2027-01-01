import { readFileSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { aRun, docker, KEY, testPlace } from '../builders/pi/docker.testing.js'
import type { Rooms } from '../builders/rooms.js'
import { roomDrawer, type DrawEvents, type DrawOrders, type Drawn } from './drawer.js'
import type { Ideas } from './ideas.js'
import { drawKit } from './kit.js'

/**
 * THE REAL pi, DRAWING IN ITS REAL IMAGE, with a model of ours that says what a test wants (`pnpm --filter
 * @manifest-app/server test:docker`): that its own `--session-id`, `--fork` and `--session` do what we ask of them, that
 * our components come from the mirror, and that what is frozen there is a design here. Nobody is paid.
 */
const IDEAS = {
  signsIn: false,
  pages: ['front', 'staff'].map((one) => ({
    ...{ file: `${one}.html`, title: 'A page', for: 'students' },
  })),
  designs: ['one', 'two', 'three'].map((id) => ({
    ...{ id, name: `Design ${id}`, say: 'What it is like.', organised: '', look: '' },
  })),
  pick: { id: 'one', why: 'It is the plainest.' },
}
const pageOf = (id: string) =>
  `<!doctype html><html lang="en"><head><title>A page</title><link rel="stylesheet" href="../ui/theme.css"><script type="module" src="../ui/ubc.js"></script></head><body><ubc-app name="Gear"><h1>Design ${id}</h1></ubc-app></body></html>`
const drawing = (id: string) =>
  `mkdir -p ${id} && echo '${pageOf(id)}' | tee ${id}/front.html > ${id}/staff.html && node /job/freeze.mjs ${id} front.html staff.html`

interface Asked {
  messages: { role: string; content: unknown }[]
  tools: { function: { name: string } }[]
}
const textOf = (content: unknown) =>
  typeof content === 'string'
    ? content
    : (content as { text?: string }[]).map(({ text }) => text ?? '').join('')
/** What the person's side said in a conversation, and the last of it. */
const said = ({ messages }: Asked) =>
  messages.filter(({ role }) => role === 'user').map(({ content }) => textOf(content))

/** What the model answers to a prompt: a command to run, and then that it is done; or an answer that is cut off. */
let answers: (prompt: string) => { run: string } | 'cut off'
/** What it answers to what a command said; null, as unless a test says otherwise: that it is done. */
let goesOn: (result: string, prompt: string) => { run: string } | null = () => null
/** How many new drawings must have asked before any is answered. */
let together = 1
const waiting: (() => void)[] = []
const asked: Asked[] = []
const model = createServer((req, res) => {
  let body = ''
  req.on('data', (piece) => (body += piece))
  req.on('end', () => {
    const one = JSON.parse(body) as Asked
    asked.push(one)
    const goOn = () => answer(one, res)
    if (one.messages.at(-1)!.role !== 'user' || !/^Now draw/.test(said(one).at(-1)!))
      return goOn()
    waiting.push(goOn)
    if (waiting.length >= together) for (const next of waiting.splice(0)) next()
  })
})
function answer(one: Asked, res: ServerResponse) {
  const isNew = one.messages.at(-1)!.role === 'user'
  const prompt = said(one).at(-1)!
  const how = isNew
    ? answers(prompt)
    : goesOn(textOf(one.messages.at(-1)!.content), prompt)
  const call = (command: string) => ({
    tool_calls: [
      {
        ...{ index: 0, id: `call-${asked.length}`, type: 'function' },
        function: { name: 'bash', arguments: JSON.stringify({ command }) },
      },
    ],
  })
  const [delta, finish_reason] =
    how === null
      ? [{ content: 'It is done.' }, 'stop']
      : how === 'cut off'
        ? [{ content: 'I would begin with' }, 'length']
        : [call(how.run), 'tool_calls']
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  for (const choice of [{ delta }, { delta: {}, finish_reason }])
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, ...choice }] })}\n\n`)
  res.end('data: [DONE]\n\n')
}

const work = aRun()
const { place, log } = testPlace()
const drawer = roomDrawer(place)
/** One that looks every 3 seconds at whether a command moves its design on. */
const looker = roomDrawer(place, { stuckMs: 3_000 })
let orders: DrawOrders
const told = {
  ideas: null as Ideas | null,
  sessions: {} as Record<string, string>,
  ...{ drawn: [] as Drawn[], lost: [] as string[], heard: 0, stop: false },
  ...{ stuck: 0, signs: [] as (string | null)[] },
}
const on: DrawEvents = {
  ideas: (ideas) => void (told.ideas = ideas),
  session: (id, session) => void (told.sessions[id] = session),
  written: () => undefined,
  sign: (_id, sign) => void told.signs.push(sign),
  stuck: (many) => void (told.stuck += many),
  drawn: (design) => void told.drawn.push(design),
  lost: (id, why) => void told.lost.push(`${id}: ${why}`),
  heard: () => void (told.heard += 1),
  stopped: () => told.stop,
}
beforeAll(async () => {
  await new Promise<void>((done) => model.listen(0, '127.0.0.1', done))
  const { port } = model.address() as AddressInfo
  orders = {
    ...{ work, model: 'default-chat-large', key: KEY, rooms: {} as Rooms },
    ...{ baseUrl: `http://127.0.0.1:${port}/v1`, brief: '# The brief\n' },
    ...{ components: '0.5.6', ideas: null, sessions: {}, done: [] },
  }
})
afterAll(async () => {
  await place.down(work)
  await new Promise((done) => model.close(done))
}, 60_000)

it('three copies of one conversation draw at once, and the one that was cut off goes on in its own', async () => {
  together = 3
  answers = (prompt) => {
    if (prompt.startsWith('Read /job/brief.md. Do not draw yet.'))
      return { run: `echo '${JSON.stringify(IDEAS)}' > ideas.json` }
    const id = /design "(\w+)"/.exec(prompt)![1]!
    return id === 'two' && prompt.startsWith('Now draw')
      ? 'cut off'
      : { run: drawing(id) }
  }
  expect(await drawer.draw(orders, on), log.join('\n')).toBe('done')
  expect(told.lost).toEqual([])
  expect(told.drawn.map(({ id }) => id).sort()).toEqual(['one', 'three', 'two'])
  for (const { id, pages, files } of told.drawn) {
    expect(pages).toHaveLength(4)
    for (const { html } of pages) expect(html).toContain(`Design ${id}`)
    // Our components were there, and are in the page as they were seen.
    expect(pages[0]!.html).toContain('shadowrootmode')
    expect(files.map(({ path }) => path)).toContain('front.laptop.png')
  }
  // Each has the ideas' own prompt before its own, and none has another's. The one that went on has all three.
  const last = (id: string) =>
    said(
      asked
        .filter((one) => said(one).some((its) => its.includes(`design "${id}"`)))
        .at(-1)!,
    )
  const begins = (prompts: string[]) =>
    prompts.map((one) => one.split(' ').slice(0, 2).join(' '))
  expect(begins(last('one'))).toEqual(['Read /job/brief.md.', 'Now draw'])
  expect(begins(last('two'))).toEqual(['Read /job/brief.md.', 'Now draw', 'Go on'])
  expect(last('two').at(-1)).toContain(
    '- front.html, frozen for a laptop: it is not there',
  )
  expect(new Set(Object.values(told.sessions)).size).toBe(3)
  expect(told.heard).toBe(asked.length)
}, 240_000)

it('each was told what is ours to tell a drawing, and nothing of how an app is built', () => {
  // The build's own, which the image has for every pi: a sentence of it, so that this cannot pass by its being renamed.
  const builds = 'You are the lead builder'
  expect(
    readFileSync(new URL('../builders/pi/kit/SYSTEM.md', import.meta.url), 'utf8'),
  ).toContain(builds)
  expect(asked.length).toBeGreaterThan(7)
  for (const one of asked) {
    const system = one.messages.filter(
      ({ role }) => role !== 'user' && role !== 'assistant',
    )
    const words = system
      .filter(({ role }) => role !== 'tool')
      .map(({ content }) => textOf(content))
      .join('\n')
    expect(JSON.stringify(one)).not.toContain(builds)
    // pi's own two parts are all that is added: which model it is, and where it works.
    expect(
      words.replace(drawKit().system.trim(), 'OURS').replace(/\s+/g, ' ').trim(),
    ).toBe(
      'OURS <model> You are powered by the model default-chat-large (provider: manifest). </model> <cwd> /workspace </cwd>',
    )
    expect(one.tools.map((tool) => tool.function.name).sort()).toEqual([
      'bash',
      'edit',
      'find',
      'grep',
      'ls',
      'read',
      'write',
    ])
  }
})

it('a version of the components that npm never had is a fault of ours, by npm’s own word', async () => {
  const error = await drawer
    .draw({ ...orders, components: '99.0.0' }, on)
    .catch((one: unknown) => one)
  expect(error).toEqual(new Error('npm has no such version of the components'))
}, 90_000)

it('Stop ends all of them and what they started; and each goes on later in the conversation it had', async () => {
  together = 1
  answers = () => ({ run: '(sleep 601 &) ; sleep 602' })
  const left = { ...orders, ideas: told.ideas, done: ['one'] }
  const agent = `mfa-pi-${work}-agent`
  const running = () => docker('exec', agent, 'ps', '-eo', 'args').catch(() => '')
  const before = told.drawn.length
  // By others: those of the first drawing are whole.
  const first = { ...left, done: ['one'], sessions: {} }
  const going = drawer.draw(first, on)
  await expect
    .poll(async () => (await running()).match(/^sleep 60[12]$/gm)?.length, {
      timeout: 60_000,
    })
    .toBe(4)
  const pressed = performance.now()
  told.stop = true
  expect(await going).toBe('stopped')
  expect(performance.now() - pressed).toBeLessThan(5_500)
  expect(await running()).not.toMatch(/sleep 60[12]|\bpi\b/)
  told.stop = false

  answers = (prompt) => {
    expect(prompt).toMatch(/^Go on with design/)
    return { run: drawing(/design "(\w+)"/.exec(prompt)![1]!) }
  }
  // Nothing is whole, so that each has to be gone on with.
  asked.length = 0
  const sessions = { ...told.sessions }
  await place.up(work, { ...left, stopped: () => false })
  const wipe = place.run(work, ['sh', '-c', 'rm -rf two three'])
  expect(await wipe.closed).toBe(0)
  expect(await drawer.draw({ ...left, sessions }, on), log.join('\n')).toBe('done')
  expect(told.sessions).toEqual(sessions)
  expect(
    told.drawn
      .slice(before)
      .map(({ id }) => id)
      .sort(),
  ).toEqual(['three', 'two'])
}, 240_000)

describe('a command that holds a design up', () => {
  const ENDED = 'We ended this command'
  const idOf = (prompt: string) => /design "(\w+)"/.exec(prompt)![1]!
  const fresh = () => {
    asked.length = told.drawn.length = told.lost.length = 0
    return { ...orders, ideas: told.ideas, sessions: {}, done: [] as string[] }
  }
  const wiped = async () => {
    await place.up(work, { ...orders, stopped: () => false })
    const wipe = place.run(work, ['sh', '-c', 'rm -rf one two three'])
    expect(await wipe.closed).toBe(0)
  }

  it('is ended alone, and pi goes on; one that is silent and writes its design is left alone', async () => {
    await wiped()
    together = 1
    const results: Record<string, string[]> = { one: [], two: [], three: [] }
    answers = (prompt) =>
      ({
        // A server in the foreground, which prints without end.
        one: { run: 'while true; do echo GET /; sleep 0.2; done' },
        // Real work over four looks, and not a word.
        two: {
          run: `mkdir -p two; for n in 1 2 3 4 5 6 7 8 9 10 11 12; do echo $n$n > two/n$n.svg; sleep 1; done; ${drawing('two')}`,
        },
        // Silent, and changes nothing, while the second changes its own.
        three: { run: 'sleep 603' },
      })[idOf(prompt)]!
    goesOn = (result, prompt) => {
      const id = idOf(prompt)
      results[id]!.push(result)
      return result.includes(ENDED) ? { run: drawing(id) } : null
    }
    expect(await looker.draw(fresh(), on), log.join('\n')).toBe('done')
    expect(told.drawn.map(({ id }) => id).sort()).toEqual(['one', 'three', 'two'])
    for (const id of ['one', 'three']) {
      expect(results[id]).toHaveLength(2)
      expect(results[id]![0]).toContain(ENDED)
      expect(results[id]![0]).toContain('exited with code 124')
    }
    expect(results['one']![0]).toContain('GET /')
    expect(results['two']).toHaveLength(1)
    expect(results['two']![0]).not.toContain(ENDED)
    // No pi was asked to go on: each got over it by itself.
    expect(asked.some((one) => /^Go on/.test(said(one).at(-1)!))).toBe(false)
  }, 240_000)

  it('again and again: pi is ended after three, and goes on in its conversation, told so', async () => {
    await wiped()
    let stuck = 0
    answers = (prompt) => {
      if (prompt.startsWith('Now draw')) return { run: 'sleep 604' }
      expect(prompt).toContain('Three commands in a row never returned')
      return { run: drawing(idOf(prompt)) }
    }
    goesOn = (result) => {
      if (!result.includes(ENDED)) return null
      stuck += 1
      return { run: 'sleep 604' }
    }
    const left = { ...fresh(), done: ['two', 'three'] }
    told.signs.length = told.stuck = 0
    expect(await looker.draw(left, on), log.join('\n')).toBe('done')
    expect(stuck).toBe(2)
    // The third ends that pi with it, and is counted too.
    expect(told.stuck).toBe(3)
    // Nothing there; nothing after the pi that was stuck; and then the design.
    expect(told.signs).toEqual([null, null, expect.stringMatching(/^[0-9a-f]{64}$/)])
    expect(told.lost).toEqual([])
    expect(told.drawn.map(({ id }) => id)).toEqual(['one'])
  }, 120_000)
})
