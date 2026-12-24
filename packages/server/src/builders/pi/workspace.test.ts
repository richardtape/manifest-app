import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { Place } from './place.js'
import { workspace } from './workspace.js'

const [OLD, NEW] = ['a'.repeat(40), 'b'.repeat(40)]
const bytes = (text: string) => Buffer.from(text)

/** A place that keeps what it is given, and answers each command as the test says. */
function pretendPlace(
  answers: (command: string[]) => { said?: object[]; code?: number },
) {
  const did: string[] = []
  const files = new Map<string, string>()
  const place = {
    run(_run: string, command: string[]) {
      const [, script, ...rest] = command
      did.push(`${script!.split('/').at(-1)} ${rest.join(' ')}`)
      const { said = [], code = 0 } = answers(command)
      return {
        write: () => undefined,
        lines: (async function* () {
          for (const one of said) yield JSON.stringify(one)
        })(),
        closed: Promise.resolve(code),
        end: () => void did.push('end'),
      }
    },
    async put(_run: string, given: { path: string; bytes: Buffer }[]) {
      did.push(
        `put ${given.map(({ path }) => path.replace(/[0-9a-f]{64}/, '#')).join(' ')}`,
      )
      for (const one of given) files.set(one.path, one.bytes.toString())
    },
    async there() {
      did.push('there')
    },
  } as unknown as Place
  return { did, files, place, it: workspace(place, 'one') }
}

const recorded = (overlaps: string[], more = {}) => ({
  from: OLD,
  to: NEW,
  overlaps,
  writes: [],
  leaving: [],
  ...more,
})
const ok = (command: string[]) =>
  command.includes('begin')
    ? { said: [{ begun: OLD }] }
    : command.includes('plan')
      ? { said: [recorded(['a.js'])] }
      : command.includes('base')
        ? { said: [{ commit: null }] }
        : { said: [{ end: 0 }] }

describe('which commit the workspace is on', () => {
  it('is written last, so a begin that did not finish is none', async () => {
    const { did, files, it: mine } = pretendPlace(ok)
    await mine.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    expect(did).toEqual([
      `put /job/files/# /job/apps/${OLD}.json`,
      `history.mjs begin ${OLD}`,
      'put /job/app /job/merge.json /job/taken.json',
    ])
    expect(files.get('/job/app')).toBe(OLD)
    expect(await mine.base()).toBe(OLD)
  })

  it('is asked of the place after our server began again', async () => {
    const { it: mine } = pretendPlace(() => ({ said: [{ commit: NEW, files: {} }] }))
    expect(await mine.base()).toBe(NEW)
  })

  it.each([
    [[{ commit: '../../etc', files: {} }]],
    [[{ commit: NEW, files: { 'a.js': 'no hash' } }]],
    [[]],
  ])('and an answer that is none is an error: %j', async (said) => {
    await expect(pretendPlace(() => ({ said })).it.base()).rejects.toThrow()
  })

  it('must be a commit’s own', async () => {
    const { it: mine, did } = pretendPlace(ok)
    await expect(mine.begin([], '../app')).rejects.toThrow('not a commit')
    expect(did).toEqual([])
  })
})

describe('somebody else’s commit', () => {
  it('sends only what is not there yet, and names what overlaps', async () => {
    const { did, files, it: mine } = pretendPlace(ok)
    await mine.begin(
      [
        { path: 'a.js', bytes: bytes('a') },
        { path: 'b.js', bytes: bytes('b') },
      ],
      OLD,
    )
    did.length = 0
    const said = await mine.bringIn(
      [
        { path: 'a.js', bytes: bytes('new') },
        { path: 'b.js', bytes: bytes('b') },
      ],
      NEW,
    )
    expect(said).toEqual({ overlaps: ['a.js'] })
    expect(did).toEqual([
      `put /job/files/# /job/apps/${NEW}.json`,
      `merge.mjs plan ${OLD} ${NEW}`,
      // What will be done is kept before any of it is.
      'put /job/merge.json',
      `merge.mjs apply ${OLD} ${NEW}`,
      'put /job/app /job/merge.json /job/taken.json',
    ])
    expect(files.get('/job/merge.json')).toBe('null')
    expect(await mine.base()).toBe(NEW)
  })

  it('when another merge was under way as our server died, that one is finished first', async () => {
    const THIRD = 'c'.repeat(40)
    const files = { 'a.js': createHash('sha256').update('a').digest('hex') }
    let under = true
    const { did, it: mine } = pretendPlace((command) => {
      const [from, to] = command.slice(-2)
      if (command.includes('apply')) under = false
      if (!command.includes('plan')) return ok(command)
      return under && to === THIRD
        ? { said: [{ unfinished: { commit: NEW, files } }] }
        : { said: [{ ...recorded([]), from, to, overlaps: to === NEW ? ['a.js'] : [] }] }
    })
    await mine.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    did.length = 0
    const told: string[][] = []
    const said = await mine.bringIn(
      [{ path: 'a.js', bytes: bytes('b') }],
      THIRD,
      (overlaps) => void told.push(overlaps),
    )
    expect(did.filter((one) => one.startsWith('merge.mjs'))).toEqual([
      `merge.mjs plan ${OLD} ${THIRD}`,
      `merge.mjs plan ${OLD} ${NEW}`,
      `merge.mjs apply ${OLD} ${NEW}`,
      `merge.mjs plan ${NEW} ${THIRD}`,
      `merge.mjs apply ${NEW} ${THIRD}`,
    ])
    expect(told).toEqual([['a.js'], []])
    expect(said).toEqual({ overlaps: ['a.js'] })
    expect(await mine.base()).toBe(THIRD)
  })

  it('one that is said to be unfinished without end is not believed', async () => {
    const { it: mine } = pretendPlace((command) =>
      command.includes('plan')
        ? { said: [{ unfinished: { commit: 'd'.repeat(40), files: {} } }] }
        : ok(command),
    )
    await mine.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    await expect(mine.bringIn([], NEW)).rejects.toThrow('could not be brought in')
  })

  it.each(['plan', 'apply'])(
    'that could not be merged (%s) is said, and the base stays the old one',
    async (step) => {
      const { did, it: mine } = pretendPlace((command) =>
        command.includes(step) ? { code: 1 } : ok(command),
      )
      await mine.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
      await expect(mine.bringIn([], NEW)).rejects.toThrow('could not be brought in')
      expect(did.filter((one) => one.startsWith('put /job/app '))).toHaveLength(1)
      // Docker may be what went: the place is asked, and says so in its own way.
      expect(did).toContain('there')
      expect(await mine.base()).toBe(OLD)
    },
  )

  it('what both sides made together is kept by its hash, and checked', async () => {
    const both = createHash('sha256').update('both').digest('hex')
    const write = { path: 'a.js', hash: both, had: null }
    const plans = (bytes: string) =>
      pretendPlace((command) =>
        command.includes('plan')
          ? {
              said: [
                { hash: both, bytes: Buffer.from(bytes).toString('base64') },
                recorded([], { writes: [write] }),
              ],
            }
          : ok(command),
      )
    const good = plans('both')
    await good.it.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    await good.it.bringIn([{ path: 'a.js', bytes: bytes('t') }], NEW)
    expect(good.files.get(`/job/files/${both}`)).toBe('both')
    const forged = plans('another')
    await forged.it.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    await expect(
      forged.it.bringIn([{ path: 'a.js', bytes: bytes('t') }], NEW),
    ).rejects.toThrow('could not be brought in')
  })

  it.each<[string, object]>([
    ['an overlap the app never had', recorded(['made up'])],
    [
      'a file the app never had',
      recorded([], { writes: [{ path: '../x', hash: 'a'.repeat(64), had: null }] }),
    ],
    [
      'a hash that is none',
      recorded([], { writes: [{ path: 'a.js', hash: '../../x', had: null }] }),
    ],
    ['another merge', { ...recorded([]), to: OLD }],
    ['nothing of what we know', {}],
  ])('%s is not taken, and nothing is done', async (_, said) => {
    const { did, it: mine } = pretendPlace((command) =>
      command.includes('plan') ? { said: [said] } : ok(command),
    )
    await mine.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    await expect(
      mine.bringIn([{ path: 'a.js', bytes: bytes('b') }], NEW),
    ).rejects.toThrow('could not be brought in')
    expect(did.join('\n')).not.toContain('apply')
  })
})

describe('a step in the workspace that failed', () => {
  /** Each step fails its first time, and only then. */
  const once = () => {
    const seen = new Set<string>()
    return pretendPlace((command) => {
      const its = command.slice(1).join(' ')
      if (seen.has(its)) return ok(command)
      seen.add(its)
      return { said: [{ half: true }], code: 1 }
    })
  }
  it('is asked once more when all is up, since each may be asked again; and then it goes on', async () => {
    const { did, it: mine } = once()
    expect(await mine.base()).toBeNull()
    await mine.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    expect(await mine.changes()).toEqual([{ op: 'delete', path: 'a.js' }])
    expect(await mine.bringIn([{ path: 'a.js', bytes: bytes('b') }], NEW)).toEqual({
      overlaps: ['a.js'],
    })
    const begins = did.filter((one) => one === `history.mjs begin ${OLD}`)
    expect(begins).toHaveLength(2)
    expect(did.filter((one) => one === 'there').length).toBeGreaterThanOrEqual(4)
  })

  it.each([
    [
      'one with an answer',
      'files.mjs base',
      (mine: ReturnType<typeof workspace>) => mine.base(),
    ],
    [
      'the list of what changed',
      'files.mjs list',
      async (mine: ReturnType<typeof workspace>) => {
        await mine.begin([], OLD)
        return mine.changes()
      },
    ],
  ])(
    'is ended, with what it left running, before the next is asked: %s',
    async (_, fails, asks) => {
      const did: string[] = []
      let failed = false
      const place = {
        run(_run: string, [, script, command]: string[]) {
          const its = `${script!.split('/').at(-1)} ${command}`
          const fails = !failed && its !== 'history.mjs begin'
          if (fails && (its === 'files.mjs list' || did.length === 0)) failed = true
          const breaks = fails && failed
          did.push(its)
          let ending = Promise.resolve()
          return {
            lines: (async function* () {
              yield JSON.stringify(
                its === 'files.mjs list' ? { end: 0 } : { commit: null },
              )
            })(),
            get closed() {
              return ending.then(() => (breaks ? 1 : 0))
            },
            end() {
              // It had gone by itself, and what it started had not.
              ending = new Promise((done) =>
                setTimeout(() => {
                  did.push('gone')
                  done()
                }, 20),
              )
            },
          }
        },
        put: async () => undefined,
        there: async () => void did.push('there'),
      } as unknown as Place
      await asks(workspace(place, 'one'))
      expect(did.slice(-4)).toEqual([fails, 'gone', 'there', fails])
    },
  )

  it('is not asked again when the place says that it is not up', async () => {
    const { did, it: mine, place } = once()
    place.there = async () => {
      throw new Error('Docker is away')
    }
    await expect(mine.base()).rejects.toThrow('Docker is away')
    expect(did).toEqual(['files.mjs base', 'end'])
  })
})

describe('a commit of our own', () => {
  it('moves only the base: no file of the workspace is written', async () => {
    const { did, files, it: mine } = pretendPlace(ok)
    await mine.begin(
      [
        { path: 'a.js', bytes: bytes('a') },
        { path: 'b.js', bytes: bytes('b') },
      ],
      OLD,
    )
    did.length = 0
    await mine.landed(
      [
        { op: 'delete', path: 'a.js' },
        { op: 'write', path: 'p.png', content: 'AP8=', encoding: 'base64' },
      ],
      NEW,
    )
    expect(did).toEqual([
      `put /job/files/# /job/apps/${NEW}.json`,
      `history.mjs base ${OLD} ${NEW}`,
      'put /job/app /job/merge.json /job/taken.json',
    ])
    expect(
      Object.keys(JSON.parse(files.get(`/job/apps/${NEW}.json`)!) as object),
    ).toEqual(['b.js', 'p.png'])
    expect(await mine.base()).toBe(NEW)
  })

  it.each([true, false])(
    'the plan is ours whole, and it is said whether pi’s own was set aside: %s',
    async (setAside) => {
      const kept: unknown[] = []
      const {
        did,
        files,
        it: mine,
      } = pretendPlace((command) => {
        if (command.includes('take')) kept.push(JSON.parse(files.get('/job/taken.json')!))
        return command.includes('aside') ? { said: [{ setAside }] } : ok(command)
      })
      await mine.begin([{ path: 'docs/plan.md', bytes: bytes('old') }], OLD)
      expect(await mine.agreed('new', NEW)).toEqual({ setAside })
      // What is answered is kept before the file is changed: afterwards nobody could tell.
      expect(did.slice(-5, -1)).toEqual([
        `put /job/files/# /job/apps/${NEW}.json`,
        `merge.mjs aside ${OLD} ${NEW} docs/plan.md`,
        'put /job/taken.json',
        `merge.mjs take ${OLD} ${NEW} docs/plan.md`,
      ])
      expect(kept).toEqual([{ from: OLD, to: NEW, setAside }])
      // Done, it is forgotten: another from the same commits is not answered by it.
      expect(files.get('/job/taken.json')).toBe('null')
      expect(files.get(`/job/apps/${NEW}.json`)).toContain(
        createHash('sha256').update('new').digest('hex'),
      )
      expect(await mine.base()).toBe(NEW)
    },
  )
})

describe('changes', () => {
  it('needs an app to compare with', async () => {
    const { it: mine } = pretendPlace(ok)
    await expect(mine.changes()).rejects.toThrow('begin')
    await expect(mine.bringIn([], NEW)).rejects.toThrow('begin')
  })

  it('a list whose program failed is not taken, whatever it said', async () => {
    const { it: mine } = pretendPlace((command) =>
      command.includes('list') ? { said: [{ end: 0 }], code: 1 } : ok(command),
    )
    await mine.begin([{ path: 'a.js', bytes: bytes('a') }], OLD)
    await expect(mine.changes()).rejects.toThrow('could not be read')
  })

  it('a program that never answers is ended', async () => {
    vi.useFakeTimers()
    try {
      let go = () => {}
      const gone = new Promise<void>((done) => (go = done))
      const { it: mine } = pretendPlace(ok)
      await mine.begin([], OLD)
      const place = {
        run: () => ({
          write: () => undefined,
          lines: (async function* () {
            await gone
            yield* []
          })(),
          closed: gone.then(() => null),
          end: go,
        }),
        there: async () => undefined,
      } as unknown as Place
      const asked = expect(workspace(place, 'one').base()).rejects.toThrow('could not be')
      await vi.advanceTimersByTimeAsync(121_000)
      await asked
    } finally {
      vi.useRealTimers()
    }
  })

  it('one that cannot be sent ends the program that was telling us', async () => {
    const { did, it: mine } = pretendPlace((command) =>
      command.includes('list')
        ? { said: [{ path: 'l', kind: 'link' }, { end: 1 }] }
        : ok(command),
    )
    await mine.begin([], OLD)
    await expect(mine.changes()).rejects.toThrow('"l" is a link')
    expect(did).toContain('end')
  })
})
