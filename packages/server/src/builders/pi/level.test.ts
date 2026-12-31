import { describe, expect, it, vi } from 'vitest'
import { until, viewOf } from '../../build/testing/harness.js'
import { levelIn } from './level.js'
import { LINE, made, piRound, say, works } from './pi-round.testing.js'
import type { Level } from './place-is.js'
import type { Pretended } from './pretend-place.testing.js'
import { roomRound } from './pretend-rooms.testing.js'

/** THE APP'S DATA LEVEL, as the room is told it. */

/** What the reading of the file is known by, among pi's programs. */
const READS = 'head -c'
const yaml = (level: string) =>
  `name: reading-responses\ndata:\n  classification: ${level}\n`

describe('what a manifest.yaml says', () => {
  it.each<[string, string, Level]>([
    ['one of the platform’s', yaml('high'), 'high'],
    ['the strictest', yaml('very-high'), 'very-high'],
    ['an older name', yaml('internal'), 'medium'],
    ['another older name', yaml('confidential'), 'very-high'],
    ['no level we know', yaml('secret'), null],
    ['none at all', 'name: weeks\n', null],
    ['no text', '', null],
    ['what does not parse', 'data: [\n', null],
    ['one far too large', `${yaml('low')}#${'x'.repeat(70_000)}\n`, null],
  ])('%s', (_, text, level) => {
    expect(levelIn(text)).toBe(level)
  })
})

/** A place that has a level, as a room has. */
const withLevel =
  (said: Level[], given: unknown[], fails: () => boolean = () => false) =>
  ({ place }: Pretended) => {
    const { up } = place
    place.up = (run, its) => {
      given.push(its.level)
      return up(run, its)
    }
    place.level = async (_run, level) => {
      if (fails()) throw new Error('away')
      said.push(level)
    }
  }

describe('while pi works', () => {
  it('the room begins with the saved app’s; what pi writes is said as it changes, and once', async () => {
    const said: Level[] = []
    const given: unknown[] = []
    const round = await piRound(
      [
        [
          { say: 'x' },
          { write: 'manifest.yaml', text: yaml('high') },
          say(LINE),
          { pause: 400 },
          { write: 'manifest.yaml', text: yaml('low') },
          { pause: 400 },
          works,
        ],
      ],
      { files: { 'manifest.yaml': yaml('medium') } },
      { onPlace: withLevel(said, given), levelMs: 50 },
    )
    await until(
      () => said.length === 2,
      () => said,
      30_000,
    )
    await new Promise((done) => setTimeout(done, 200))
    expect(given).toEqual(['medium'])
    expect(said).toEqual(['high', 'low'])
    round.stop()
    await round.reaches('stopped')
  })

  it('is looked at no more often than it may be', async () => {
    const said: Level[] = []
    const round = await piRound(
      [[{ say: 'x' }, say(LINE), { pause: 500 }, works]],
      {},
      { onPlace: withLevel(said, []), levelMs: 60_000 },
    )
    const reads = () => round.its.given.filter((one) => one.includes(READS)).length
    await until(
      () => viewOf(round.h, round.id)?.line === LINE && reads() > 0,
      () => round.its.did,
      30_000,
    )
    await new Promise((done) => setTimeout(done, 200))
    expect(reads()).toBe(1)
    round.stop()
    await round.reaches('stopped')
  })

  it('and is said after a go, though nobody looked since pi wrote it', async () => {
    const said: Level[] = []
    const round = await piRound(
      [[{ pause: 300 }, { write: 'manifest.yaml', text: yaml('high') }, ...made()]],
      { files: { 'manifest.yaml': yaml('medium') } },
      { onPlace: withLevel(said, []), levelMs: 60_000 },
    )
    await round.reaches('done')
    expect(said).toEqual(['high'])
  })

  it('a file that has gone, a folder and one too large are no level', async () => {
    const said: Level[] = []
    const round = await piRound(
      [[{ say: 'x' }, say(LINE), works]],
      { files: { 'manifest.yaml': yaml('medium') } },
      { onPlace: withLevel(said, []), levelMs: 20 },
    )
    const { its } = round
    await until(
      () => viewOf(round.h, round.id)?.line === LINE,
      () => its.did,
      30_000,
    )
    const run = round.run()
    const reaches = (n: number) =>
      until(
        () => said.length === n,
        () => said,
        30_000,
      )
    its.remove(run, 'manifest.yaml')
    await reaches(1)
    its.write(run, 'manifest.yaml', yaml('low'))
    await reaches(2)
    its.remove(run, 'manifest.yaml')
    its.write(run, 'manifest.yaml/in-it', 'x')
    await reaches(3)
    its.remove(run, 'manifest.yaml')
    its.write(run, 'manifest.yaml', yaml('low'))
    await reaches(4)
    its.write(run, 'manifest.yaml', `${yaml('low')}#${'x'.repeat(70_000)}\n`)
    await reaches(5)
    expect(said).toEqual([null, 'low', null, 'low', null])
    round.stop()
    await round.reaches('stopped')
  })

  it('what fails of it ends nothing: it is said once in our log, and tried again', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const said: Level[] = []
    let tries = 0
    const round = await piRound(
      [
        [
          { say: 'x' },
          { write: 'manifest.yaml', text: yaml('high') },
          { pause: 600 },
          ...made(),
        ],
      ],
      {},
      { onPlace: withLevel(said, [], () => (tries += 1) < 4), levelMs: 20 },
    )
    await round.reaches('done')
    expect(said).toEqual(['high'])
    expect(warned.mock.calls.filter(([line]) => /level/.test(String(line)))).toHaveLength(
      1,
    )
    warned.mockRestore()
  })

  it('one that never answers holds up neither pi nor the end of its work', async () => {
    const round = await piRound(
      [made()],
      {},
      {
        onPlace: (its) => {
          withLevel([], [])(its)
          const { run } = its.place
          its.place.run = (id, command) => {
            const pipe = run(id, command)
            return command.join(' ').includes(READS)
              ? {
                  ...pipe,
                  lines: (async function* () {})(),
                  closed: new Promise(() => {}),
                }
              : pipe
          }
        },
        levelMs: 20,
        levelWaitMs: 50,
      },
    )
    await round.reaches('done')
    expect(round.h.commits).toHaveLength(1)
  })

  it('one that answers after the go is said to nobody: the room may be the next leg’s by then', async () => {
    const said: Level[] = []
    let answer: () => void = () => {}
    const answered = new Promise<void>((done) => (answer = done))
    const round = await piRound(
      [[{ say: 'x' }, say(LINE), works]],
      {},
      {
        onPlace: (its) => {
          withLevel(said, [])(its)
          const { run } = its.place
          its.place.run = (id, command) => {
            const pipe = run(id, command)
            return command.join(' ').includes(READS)
              ? {
                  ...pipe,
                  lines: (async function* () {
                    yield* yaml('high').split('\n')
                  })(),
                  closed: answered.then(() => 0),
                }
              : pipe
          }
        },
        levelMs: 20,
      },
    )
    await until(
      () =>
        viewOf(round.h, round.id)?.line === LINE &&
        round.its.given.some((one) => one.includes(READS)),
      () => round.its.did,
      30_000,
    )
    round.stop()
    await round.reaches('stopped')
    answer()
    await new Promise((done) => setTimeout(done, 50))
    expect(said).toEqual([])
  })

  it('a place with no such thing is asked nothing', async () => {
    const round = await piRound([made()], {}, { levelMs: 1 })
    await round.reaches('done')
    expect(round.its.given.join('\n')).not.toContain(READS)
  })
})

describe('in a room', () => {
  it('it is opened with the saved app’s level, and told what pi wrote', async () => {
    const round = await roomRound(
      [
        [
          { write: 'manifest.yaml', text: yaml('confidential') },
          { pause: 300 },
          ...made(),
        ],
      ],
      { files: { 'manifest.yaml': yaml('internal') } },
      { levelMs: 50 },
    )
    await round.reaches('done')
    await round.forgotten()
    expect(round.room.opens.map(({ level }) => level)).toEqual(['medium'])
    expect(round.room.sets.filter((to) => 'level' in to)).toEqual([
      { level: 'very-high' },
    ])
  })
})
