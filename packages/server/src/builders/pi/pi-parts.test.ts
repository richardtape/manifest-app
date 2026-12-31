import { describe, expect, it, vi } from 'vitest'
import { MOST, saidRefused } from '../../build/checks/words.js'
import { ModelError } from '../../model/client.js'
import type { ModelHeard } from '../builder.js'
import { wholeApp } from './app-files.js'
import { guideFiles } from './guides.js'
import { brokeOff, heardFrom, isFailed, refusedBy } from './heard.js'
import type { Rooms } from '../rooms.js'
import { pi } from './index.js'
import { answer, pretendPlace, refusal } from './pretend-place.testing.js'
import { partsOf, sayingsOf } from './sayings.js'
import {
  isNotHere,
  NOTHING,
  OUR_OWN,
  reportOf,
  sayAgain,
  sayCannotAgain,
} from './telling.js'
import { hashOfWords, remembering, whereFrom } from './where.js'

describe('what the proxy says of an answer', () => {
  it('is read whole, with the kind of a refusal; and nothing that is no such line', () => {
    const line = refusal(429, 'budget_exceeded')
    expect(heardFrom(JSON.stringify(line))).toEqual(line)
    expect(heardFrom(JSON.stringify(answer()))).toEqual(answer())
    expect(
      heardFrom(JSON.stringify({ ...answer(), refused: 'Key sk-x has ended' })),
    ).toEqual(answer())
    for (const odd of ['', 'x', '{}', '[]', '{"model":1}'])
      expect(heardFrom(odd)).toBeNull()
  })

  it.each<[string, ModelHeard, Partial<ModelError>]>([
    ['the cap', refusal(429, 'budget_exceeded'), { code: 'MODEL_BUDGET_EXHAUSTED' }],
    [
      'too many at once',
      refusal(429, 'throttling_error'),
      { code: 'MODEL_UNREACHABLE', fallback: null },
    ],
    ['a key that ended', refusal(401, 'expired_key'), { code: 'MODEL_KEY_REFUSED' }],
    [
      'a provider’s own 401',
      refusal(401, 'provider_error'),
      { code: 'MODEL_UNREACHABLE' },
    ],
    [
      'a model not ours',
      refusal(403, 'key_model_access_denied'),
      { code: 'MODEL_NOT_AVAILABLE' },
    ],
    ['nobody there', refusal(502), { code: 'MODEL_UNREACHABLE', fallback: null }],
    [
      'broken off',
      answer({ status: 502 }),
      { code: 'MODEL_UNREACHABLE', fallback: false },
    ],
    ['quiet from the start', refusal(504), { code: 'MODEL_STALLED', fallback: null }],
  ])('%s', (_, line, error) => {
    expect(isFailed(line)).toBe(true)
    expect(refusedBy(line, 'anything')).toMatchObject(error)
  })

  it('with no line, by what pi passed on; and nothing when that names nothing', () => {
    const said = (words: string) => refusedBy(answer(), words)?.code
    expect(said('429: {"error":{"message":"budget_exceeded: out of budget"}}')).toBe(
      'MODEL_BUDGET_EXHAUSTED',
    )
    expect(said('401 expired_key: the gateway refused us')).toBe('MODEL_KEY_REFUSED')
    expect(said('503 service unavailable')).toBe('MODEL_UNREACHABLE')
    expect(said('finish_reason: content_filter')).toBeUndefined()
    expect(isFailed(answer({ status: 499 }))).toBe(false)
    expect(brokeOff()).toMatchObject({ code: 'MODEL_UNREACHABLE', fallback: false })
  })
})

describe('what is kept in the run’s row', () => {
  const kept = (place: string | null = null) => {
    let row = place
    const desk = { place: () => row, keepPlace: (its: string | null) => void (row = its) }
    return { where: remembering(desk), row: () => row }
  }

  it('comes back as it was', () => {
    const { where, row } = kept()
    where.set({
      session: '/sessions/a-1.jsonl',
      told: true,
      report: hashOfWords('x'),
      holds: 2,
      secrets: [{ name: 'KEY', ask: hashOfWords('?'), told: false }],
    })
    expect(whereFrom(row())).toEqual(where.is)
    expect(where.is).toMatchObject({ holds: 2, saving: null })
  })

  it.each([
    '',
    'no JSON',
    '[]',
    'null',
    '{"session":"/etc/passwd","holds":-1,"told":"yes","secrets":[1],"overlaps":3}',
    '{"session":"/sessions/../../x.jsonl"}',
    '{"session":"/home/agent/.pi/sessions/x.jsonl"}',
  ])(
    'what cannot be read is as at the beginning, and a save may be unknown: %j',
    (row) => {
      expect(whereFrom(row)).toEqual({
        ...whereFrom(null),
        saving: { paths: [], deleted: [], account: null },
      })
    },
  )

  it('a conversation kept from when pi had them in its home is still known: it is looked for, and not found', () => {
    for (const session of ['/sessions/a.jsonl', '/home/agent/sessions/a.jsonl'])
      expect(whereFrom(JSON.stringify({ session })).session).toBe(session)
  })

  it('a save from before we kept what it deleted is read as one that deleted nothing', () => {
    expect(whereFrom('{"saving":{"paths":["a.js"],"account":"x"}}').saving).toEqual({
      paths: ['a.js'],
      deleted: [],
      account: 'x',
    })
  })

  it('a path or a line shaped like a credential is not in the row, and the rest is', () => {
    const { where, row } = kept()
    where.set({ untouched: ['public/sk-1.js', 'b.js'], line: 'Making sk-1 now.' })
    expect(row()).not.toContain('sk-')
    expect(row()).toContain('b.js')
    expect(where.is.untouched).toHaveLength(2)
  })
})

describe('pi’s words for the person', () => {
  it('what cannot be done is a line of its own, wherever it stands', () => {
    expect(partsOf(' Weeks have pages.\n\nWe can’t: send texts ')).toEqual({
      account: 'Weeks have pages.',
      cannot: 'send texts',
    })
    expect(partsOf("**We can't:** send texts")).toEqual({
      account: '',
      cannot: 'send texts',
    })
    expect(partsOf(null)).toEqual({ account: '', cannot: null })
    expect(partsOf("We can't:")).toEqual({ account: '', cannot: null })
  })

  const say = (
    last: string | null,
    answers: (string | null)[],
    shown: string | null = null,
  ) => {
    const ask = vi.fn<(question: string) => Promise<string | null>>(
      async () => answers.shift() ?? null,
    )
    return {
      ask,
      said: sayingsOf(last, { kind: 'change', shown: () => shown, ask }),
    }
  }
  it('what cannot be done is asked for once more, with its length; then it is left out', async () => {
    const long = `Weeks have pages.\nWe can't: ${'send a text '.repeat(20)}`
    const again = say(long, ["We can't: send texts"])
    expect(await again.said).toMatchObject({
      account: 'Weeks have pages.',
      cannot: 'send texts',
    })
    expect(again.ask.mock.calls[0]![0]).toContain(`at most ${MOST.cannot} characters`)
    const never = say(long, ['npm'])
    expect(await never.said).toMatchObject({ cannot: null })
    expect(never.ask).toHaveBeenCalledOnce()
  })
  it('that there is none after all is an answer, and is not shown to them', async () => {
    const long = `Weeks have pages.\nWe can't: ${'sign in for real '.repeat(20)}`
    for (const none of ['None', 'None.', "We can't: none", ''])
      expect(await say(long, [none]).said).toMatchObject({
        account: 'Weeks have pages.',
        cannot: null,
      })
    expect(partsOf("Weeks have pages.\nWe can't: none.").cannot).toBeNull()
  })
  it('a last message with no words is asked about too', async () => {
    const { said, ask } = say(null, ['Weeks have pages.'], 'Writing.')
    expect(await said).toEqual({
      line: 'Writing.',
      account: 'Weeks have pages.',
      cannot: null,
    })
    expect(ask).toHaveBeenCalledOnce()
  })
  it('our own sentences may be shown', () => {
    for (const words of Object.values(OUR_OWN)) {
      expect(saidRefused('account', words)).toBeNull()
      expect(saidRefused('line', words)).toBeNull()
    }
  })
})

describe('what we send back to pi', () => {
  it.each([
    ['a report', reportOf('Building it failed.')],
    ['a file that is not here', isNotHere('public/film.mp4')],
    ['that nothing changed', NOTHING],
    ['a sentence to say again', sayAgain('it names a file', 200)],
  ])('%s: its sentence is still on the whole piece of work', (_, told) => {
    expect(told).toMatch(/the whole piece of work, as they asked for it/)
    expect(told).toMatch(/never on (?:this|the last) correction/)
  })
})

describe('how pi is asked for its ending', () => {
  it.each([
    ['after a report', reportOf('Building it failed.')],
    ['when nothing changed', NOTHING],
    ['a sentence again', sayAgain('it names a file', 200)],
    ['what cannot be done again', sayCannotAgain('it is too long', 120)],
  ])('%s: never what could not be tried here', (_, told) => {
    expect(told).toMatch(/could not be tried here/)
    expect(told).toMatch(/never told to them/)
  })
  it('and what cannot be done is only what they asked for', () => {
    expect(sayCannotAgain('it is too long', 120)).toMatch(
      /only for something they asked for that the app will not do/,
    )
  })
})

describe('the guides, as pi’s skills', () => {
  const packageJson = {
    dependencies: { 'ubc-web-components': '1.0.0', express: '4.22.2' },
  }
  const pieces = [
    { name: 'components', path: 'pieces/components/SKILL.md', guide: '# Parts: "all"' },
    {
      name: 'components',
      path: 'pieces/components/GUIDE.md',
      guide: 'Each setting.',
      builder: true as const,
    },
    { name: 'live', path: 'optional/live/SKILL.md', guide: 'Not in this app.' },
  ]
  const files = guideFiles({ pack: '## AGENTS.md\n\nThe stack.', pieces }, packageJson)

  it('the blueprint’s, and each piece the app has, one with two files beside each other', () => {
    expect(
      files.map(({ path }) => path.replace('/home/agent/.pi/agent/skills/', '')),
    ).toEqual([
      'blueprint/SKILL.md',
      'piece-components/SKILL.md',
      'piece-components/GUIDE.md',
    ])
  })
  it('each SKILL.md begins as pi reads one: its folder’s name, and what it is for', () => {
    for (const { path, bytes } of files.filter((one) => one.path.endsWith('SKILL.md'))) {
      const [, name, description] =
        /^---\nname: ([a-z0-9-]+)\ndescription: (".+")\n---\n\n/.exec(bytes.toString()) ??
        []
      expect(path).toContain(`/${name}/`)
      expect((JSON.parse(description!) as string).length).toBeLessThan(1024)
    }
    expect(files[1]!.bytes.toString()).toContain('GUIDE.md, beside this file')
    expect(files[2]!.bytes.toString()).toBe('Each setting.\n')
  })
  it('a third file only for an app of its version, and the first says when to read it', () => {
    const extras = {
      name: 'components',
      path: 'pieces/components/EXTRAS.md',
      guide: 'A chat.',
      builder: true as const,
    }
    const those = (version: string) =>
      guideFiles({ pack: '', pieces: [...pieces, { ...extras, version }] }, packageJson)
    const [first, , third] = those('1.0.0')
    expect(first!.bytes.toString()).toMatch(/EXTRAS\.md, beside it, .*only when/)
    expect(third!.path).toMatch(/\/piece-components\/EXTRAS\.md$/)
    expect(third!.bytes.toString()).toBe('A chat.\n')
    expect(those('1.1.0')).toHaveLength(2)
    expect(those('1.1.0')[0]!.bytes.toString()).not.toContain('EXTRAS.md')
  })
  it('the same app gives the same, since it stands in what is sent each time', () => {
    expect(
      guideFiles({ pack: '## AGENTS.md\n\nThe stack.', pieces }, packageJson),
    ).toEqual(files)
  })
})

describe('the app’s files', () => {
  it('a few at a time, in order; one that is not whole is named', async () => {
    const paths = Array.from({ length: 40 }, (_, n) => `a/${n}.js`)
    let [now, most] = [0, 0]
    const app = await wholeApp(
      {
        paths: () => paths,
        async bytes(path) {
          most = Math.max(most, (now += 1))
          await new Promise((done) => setTimeout(done, 1))
          now -= 1
          return path === 'a/7.js'
            ? { unreadable: 'too-large' }
            : { bytes: Buffer.from(path) }
        },
      },
      () => {},
    )
    expect(app.files.map(({ path }) => path)).toEqual(
      paths.filter((one) => one !== 'a/7.js'),
    )
    expect(app.unread).toEqual(['a/7.js'])
    expect(most).toBeGreaterThan(1)
    expect(most).toBeLessThanOrEqual(8)
  })
  it('one that fails, or a Stop, ends the asking', async () => {
    let asked = 0
    const paths = () => Array.from({ length: 40 }, (_, n) => `${n}`)
    const bytes = async () => {
      asked += 1
      throw new Error('away')
    }
    await expect(wholeApp({ paths, bytes }, () => {})).rejects.toThrow('away')
    expect(asked).toBeLessThanOrEqual(8)
    const stop = () => {
      throw new Error('stopped')
    }
    await expect(wholeApp({ paths, bytes }, stop)).rejects.toThrow('stopped')
  })
})

describe('the places of pi', () => {
  it('asks for nothing as it is made; what is in use is neither stopped nor taken away', async () => {
    const { place, did } = pretendPlace()
    const { places } = pi(place)
    expect(did).toEqual([])
    await places!.rest('one')
    expect(did).toEqual(['rest one'])
    expect(places!.unsaved('{"saving":{"paths":["a.js"],"account":null}}')).toBe(true)
    expect(places!.unsaved(JSON.stringify(whereFrom(null)))).toBe(false)
  })

  it('in rooms: asks for nothing without one, and with one does what it is told to it alone', async () => {
    const asked: string[] = []
    const { place, did } = pretendPlace()
    const { places } = pi((rooms) => {
      asked.push((rooms as unknown as { of: string }).of)
      return place
    })
    await places!.rest('one')
    await places!.down('one')
    expect(await places!.sweep(() => false)).toEqual([])
    expect([asked, did]).toEqual([[], []])
    const lent = { of: 'one' } as unknown as Rooms
    await places!.rest('one', lent)
    await places!.down('one', lent)
    expect(asked).toEqual(['one', 'one'])
    expect(did).toEqual(['rest one', 'down one'])
  })
})
