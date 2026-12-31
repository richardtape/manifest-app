import { describe, expect, it, vi } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import { storeTrace } from '../../runtime/trace.js'
import { BASE, EXPLAINED, until, viewOf } from '../../build/testing/harness.js'
import {
  DONE_WORDS,
  LINE,
  made,
  piRound,
  restarted,
  say,
  works,
} from './pi-round.testing.js'

const OTHERS = 'dddd'.padEnd(40, '0')

describe('a manifest.yaml written in the ordinary ways', () => {
  it('with a wrapped description, a model and a level, is saved at the first try', async () => {
    const text = [
      'name: reading-responses',
      'description: A page where students answer',
      '  the reading of the week',
      'ai:',
      '  models: [ubc-luna]',
      'data:',
      '  classification: high',
      '',
    ].join('\n')
    const { h, its, reaches } = await piRound([
      [{ write: 'manifest.yaml', text }, ...made()],
    ])
    await reaches('done')
    expect(its.prompts()).toHaveLength(1)
    expect(h.attempts).toHaveLength(1)
    expect(h.commits[0]!.changes).toContainEqual(
      expect.objectContaining({ path: 'manifest.yaml' }),
    )
  })
})

describe('what our checks send back', () => {
  const secret = (n: number) => [
    { write: `routes/a${n}.js`, text: "const key = 'sk-abcdef'\n" },
    { say: DONE_WORDS },
  ]

  it('goes to pi as a report in the same go, and what it mends is saved', async () => {
    const { h, id, its, reaches } = await piRound([
      secret(1),
      [{ remove: 'routes/a1.js' }, ...made()],
    ])
    await reaches('done')
    expect(its.prompts()[1]).toMatch(
      /^Manifest could not take it as it is\.[^]*a value shaped like a secret[^]*routes\/a1\.js/,
    )
    expect(h.commits).toHaveLength(1)
    // In one go: the round read the app once.
    expect(h.trees()).toBe(1)
    const rows = storeTrace(h.store).list(h.store.latestRun(id)!.id)
    expect(rows).toContainEqual(
      expect.objectContaining({ kind: 'move', move: 'save', verdict: 'guarded' }),
    )
  })

  it('to pi whose conversation has gone meanwhile, with the brief before it', async () => {
    const { its, reaches } = await piRound(
      [secret(1), [{ remove: 'routes/a1.js' }, ...made()]],
      {},
      {
        onPlace: (place) => {
          const { run } = place.place
          place.place.run = (id, command) => {
            if (command.includes('list'))
              for (const one of place.conversations(id))
                place.remove(id, `/sessions/${one}`)
            return run(id, command)
          }
        },
      },
    )
    await reaches('done')
    expect(its.prompts()[1]).toMatch(
      /^Read \/job\/brief\.md, whole\. We have worked on this before[^]*Manifest could not take it/,
    )
    expect(its.resumed()).toEqual([null, null])
  })

  it('three times at most, the same or another; then the person is asked, and why is kept', async () => {
    const { h, id, its, reaches } = await piRound([
      secret(1),
      [{ say: DONE_WORDS }],
      secret(1),
      [{ say: DONE_WORDS }],
      made(),
    ])
    await reaches('needs-you', 'moves')
    expect(its.prompts()).toHaveLength(4)
    expect(h.attempts).toEqual([])
    expect(viewOf(h, id)?.reference).not.toBeNull()
    expect(its.alive()).toBe(0)
  })

  it('a link, which no commit can hold, is said too', async () => {
    const { its, reaches, told } = await piRound([
      [{ pause: 60 }, ...made()],
      [{ remove: 'link.js' }, { say: DONE_WORDS }],
    ])
    await told(1)
    const { symlinkSync } = await import('node:fs')
    symlinkSync('/etc/hosts', `${its.folder(its.ups[0]!.run)}/link.js`)
    await reaches('done')
    expect(its.prompts()[1]).toContain('is a link')
  })

  it('a file of the app’s that could not be brought whole is not taken for deleted, nor written over', async () => {
    const { h, its, reaches } = await piRound(
      [
        [{ write: 'public/film.txt', text: 'mine' }, ...made()],
        [{ remove: 'public/film.txt' }, { say: DONE_WORDS }],
      ],
      { files: { 'public/film.txt': 'x' }, unreadable: ['public/film.txt'] },
    )
    await reaches('done')
    expect(its.prompts()[0]).toMatch(/too large to be here[^]*"public\/film\.txt"/)
    expect(its.prompts()[1]).toContain('"public/film.txt"')
    expect(h.commits.flatMap(({ changes }) => changes.map(({ path }) => path))).toEqual([
      'public/weeks.html',
    ])
  })
})

describe('when nothing has changed', () => {
  it('pi is not asked for a better sentence first: there is nothing to say one of', async () => {
    const { its, reaches } = await piRound([[{ say: 'npm.' }], made()])
    await reaches('done')
    expect(its.prompts()).toHaveLength(2)
    expect(its.prompts()[1]).toMatch(/^Nothing in the app has changed/)
  })

  it('but what cannot be done is still asked for again, when the work before it is saved', async () => {
    const long = `Done.\nWe can't: ${'send a text '.repeat(20)}`
    const round = await piRound(
      [made(), [{ say: long }], [{ say: "We can't: send texts" }]],
      {
        commit: (n) => {
          if (n === 1) round.h.rounds.message(round.conversation, 'And send a text.')
        },
      },
    )
    await round.reaches('done')
    expect(round.its.prompts()[2]).toContain('what we can')
    expect(viewOf(round.h, round.id)?.needs).toMatchObject({ what: 'send texts' })
    expect(viewOf(round.h, round.id)?.steps[0]?.changed).toBe(DONE_WORDS)
  })

  it('pi is told so once, and may still do it', async () => {
    const { h, its, reaches } = await piRound([[{ say: DONE_WORDS }], made()])
    await reaches('done')
    expect(its.prompts()[1]).toContain('there is nothing to save')
    expect(h.commits).toHaveLength(1)
  })

  it('and the second time the person is asked', async () => {
    const { h, its, reaches } = await piRound([
      [{ say: DONE_WORDS }],
      [{ say: DONE_WORDS }],
      made(),
    ])
    await reaches('needs-you', 'moves')
    expect(its.prompts()).toHaveLength(2)
    expect(h.attempts).toEqual([])
  })

  it('though something had failed: the same', async () => {
    const { h, its, reaches } = await piRound(
      [made(), [{ say: DONE_WORDS }], [{ say: DONE_WORDS }], made('y')],
      { autoBuild: false, script: { explaining: [EXPLAINED] } },
    )
    await until(
      () => h.started.length === 1,
      () => h.did,
      30_000,
    )
    h.buildStatus.set('build-1', 'failed')
    h.emit('build.failed', { buildId: 'build-1', reason: 'npm ci failed' })
    await reaches('needs-you', 'moves')
    expect(its.prompts()).toHaveLength(3)
    expect(its.prompts()[1]).toContain('Building it failed')
    expect(its.prompts()[2]).toContain('there is nothing to save')
  })
})

describe('somebody else changed the app first', () => {
  /** The first save meets theirs, which has this in it. */
  const meeting = (
    theirs: Record<string, string>,
    turns: Parameters<typeof piRound>[0],
  ) => {
    const files: Record<string, string> = {}
    let moved = false
    return piRound(turns, {
      files,
      commit: (n) => {
        if (n > 1) return
        moved = true
        Object.assign(files, theirs)
        throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
      tree: () => ({ commitSha: moved ? OTHERS : BASE }),
    })
  }

  it('the go ends as a conflict; at the next their commit is brought in, and pi’s work is saved on it', async () => {
    const { h, its, reaches, run } = await meeting({ 'public/theirs.html': 'theirs\n' }, [
      made(),
    ])
    await reaches('done')
    expect(h.attempts.map(({ baseCommit }) => baseCommit)).toEqual([BASE, OTHERS])
    expect(h.commits[0]!.changes).toMatchObject([
      { op: 'write', path: 'public/weeks.html', content: '<h1>Weeks</h1>\n' },
    ])
    expect(its.did).toContain(`run node merge.mjs apply ${BASE} ${OTHERS}`)
    // Nothing overlapped, so there was nothing to say to pi, nor to pay for.
    expect(its.prompts()).toHaveLength(1)
    expect(run()).toBe(its.ups[0]!.run)
  })

  it('a mark our merge left is never saved: it goes back to pi, by the file’s name', async () => {
    const { h, its, reaches } = await meeting({ 'public/weeks.html': 'theirs\n' }, [
      made('ours\n'),
      [{ say: DONE_WORDS }],
      made('both\n<<<<<<<\n'),
    ])
    await reaches('done')
    expect(its.prompts()[2]).toMatch(/could not take it[^]*public\/weeks\.html/)
    // A line of an app's own that only looks like one is the app's.
    expect(h.commits.map(({ changes }) => changes)).toMatchObject([
      [{ content: 'both\n<<<<<<<\n' }],
    ])
  })

  it('pi is told which files overlap, and what it settles is saved', async () => {
    const { h, its, reaches } = await meeting({ 'public/weeks.html': 'theirs\n' }, [
      made('ours\n'),
      made('both\n'),
    ])
    await reaches('done')
    expect(its.prompts()[1]).toMatch(
      /Somebody else changed the app[^]*"public\/weeks\.html"/,
    )
    expect(h.commits[0]!.changes).toMatchObject([{ content: 'both\n' }])
  })
})

describe('a save whose answer was lost', () => {
  it('that landed is learned of at the next go: nothing is made twice', async () => {
    const files: Record<string, string> = {}
    let lost = false
    const { h, its, reaches, carryOn } = await piRound([made(), [{ say: DONE_WORDS }]], {
      files,
      commit: (n) => {
        if (n === 1) {
          lost = true
          files['public/weeks.html'] = '<h1>Weeks</h1>\n'
          throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
        }
        throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
      },
      tree: () => ({ commitSha: lost ? OTHERS : BASE }),
    })
    await reaches('needs-you', 'unreachable')
    expect(JSON.parse(h.store.runsWithPlace()[0]!.place)).toMatchObject({
      saving: { paths: ['public/weeks.html'], deleted: [], account: DONE_WORDS },
    })
    carryOn()
    await reaches('done')
    expect(h.attempts).toHaveLength(2)
    expect(h.attempts[1]!.changes).toHaveLength(1)
    // What it had made and said is kept: it is asked for no more.
    expect(its.prompts()).toHaveLength(1)
  })
})

describe('a workspace that did not take our own commit', () => {
  it('has it before pi goes on: a message that came meanwhile ends in no question, and what changed stays', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const files: Record<string, string> = {}
      const round = await piRound(
        [made(), [{ say: 'You are welcome.' }]],
        {
          files,
          commit: (n) => {
            if (n > 1) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
            files['public/weeks.html'] = '<h1>Weeks</h1>\n'
            round.h.rounds.message(round.conversation, 'Thank you!')
          },
        },
        {
          onPlace: ({ place }) => {
            const { run } = place
            place.run = (id, command) => ({
              ...run(id, command),
              ...(command.includes('base') && command.length > 3
                ? { closed: Promise.resolve(1) }
                : {}),
            })
          },
        },
      )
      await round.reaches('done')
      expect(round.its.prompts()).toHaveLength(2)
      expect(round.h.attempts).toHaveLength(1)
      expect(viewOf(round.h, round.id)?.steps[0]?.changed).toBe(DONE_WORDS)
    } finally {
      warned.mockRestore()
    }
  })

  it('stops nothing: the work is saved, and is done', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const { h, reaches } = await piRound(
        [made()],
        {},
        {
          onPlace: ({ place }) => {
            const { run } = place
            place.run = (id, command) => ({
              ...run(id, command),
              ...(command.includes('base') && command.length > 3
                ? { closed: Promise.resolve(1) }
                : {}),
            })
          },
        },
      )
      await reaches('done')
      expect(h.commits).toHaveLength(1)
      expect(warned).toHaveBeenCalledWith(expect.stringContaining('our own commit'))
    } finally {
      warned.mockRestore()
    }
  })
})

describe('a save whose answer was lost, and that is not learned of at once', () => {
  const NAMES = ['public/weeks.html']
  /** The first commit lands unheard; `then` says what the platform answers to each one after it. */
  async function lost(
    then: (n: number, paths: string[]) => void,
    { page = '<h1>Weeks</h1>\n', more = {} as Record<string, string> } = {},
  ) {
    const files: Record<string, string> = { ...more }
    let landed = false
    const round = await piRound(
      [
        made(page),
        ...Array.from({ length: 6 }, () => [{ say: 'Nothing was left to do.' }]),
      ],
      {
        files,
        commit: (n, { changes }) => {
          if (n === 1) {
            landed = true
            files['public/weeks.html'] = page
            throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
          }
          then(
            n,
            changes.map(({ path }) => path),
          )
          throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
        },
        tree: () => ({ commitSha: landed ? OTHERS : BASE }),
      },
    )
    await round.reaches('needs-you', 'unreachable')
    return round
  }
  const truth = ({ h, id }: Awaited<ReturnType<typeof lost>>) => {
    expect(viewOf(h, id)!.steps[0]).toMatchObject({
      changed: DONE_WORDS,
      exact: [DONE_WORDS, ...NAMES],
    })
  }

  it('the platform away again as we ask: the next Carry on learns of it', async () => {
    const round = await lost((n) => {
      if (n === 2) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
    })
    round.carryOn()
    await round.reaches('needs-you', 'unreachable')
    round.carryOn()
    await round.reaches('done')
    truth(round)
  })

  it('Stop as we ask: the same', async () => {
    let stopping = true
    const round = await lost(() => {
      if (!stopping) return
      stopping = false
      round.stop()
      throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
    })
    round.carryOn()
    await round.reaches('stopped')
    round.carryOn()
    await round.reaches('done')
    truth(round)
  })

  it('a file that is refused when we ask with it: another is asked with', async () => {
    const round = await lost((_, paths) => {
      if (paths.includes('public/weeks.html'))
        throw new PlatformRefusal('REQUEST_INVALID', 400)
    })
    round.carryOn()
    await round.reaches('done')
    expect(round.h.attempts.length).toBeGreaterThan(2)
  })

  it('and when it had not landed after all, pi is told that nothing changed, and asked for it', async () => {
    const round = await piRound(
      [made(), [{ remove: 'public/weeks.html' }, { say: 'x' }], made()],
      {
        commit: (n) => {
          if (n === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
          if (n === 2) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
        },
      },
    )
    await round.reaches('needs-you', 'unreachable')
    // Forgotten at a Stop, what pi said of it is asked for again: so pi may change it once more.
    round.stop()
    await round.reaches('stopped')
    round.carryOn()
    await round.reaches('done')
    expect(round.its.prompts()[2]).toContain('there is nothing to save')
    expect(round.h.commits).toHaveLength(1)
  })

  it('one that only deleted a file: what they read names that file, and none that nobody changed', async () => {
    const files: Record<string, string> = { 'public/old.html': 'old' }
    let landed = false
    const round = await piRound(
      [
        [say(LINE), { remove: 'public/old.html' }, { say: DONE_WORDS }],
        [{ say: 'Nothing was left to do.' }],
      ],
      {
        files,
        commit: (n) => {
          if (n > 1) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
          landed = true
          delete files['public/old.html']
          throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
        },
        tree: () => ({ commitSha: landed ? OTHERS : BASE }),
      },
    )
    await round.reaches('needs-you', 'unreachable')
    round.carryOn()
    await round.reaches('done')
    expect(viewOf(round.h, round.id)!.steps[0]).toMatchObject({
      changed: DONE_WORDS,
      exact: [DONE_WORDS, 'public/old.html'],
    })
    expect(round.h.store.latestRun(round.id)?.detail?.committed?.at(-1)?.changes).toEqual(
      [{ op: 'delete', path: 'public/old.html' }],
    )
  })

  it('though an earlier one of the round had landed: the later is what they read, with its own files', async () => {
    const files: Record<string, string> = {}
    let landed = false
    const second = 'Each week now has a word count.'
    const round = await piRound(
      [
        made(),
        [{ write: 'public/count.html', text: 'n\n' }, { say: second }],
        [{ say: 'Nothing was left to do.' }],
      ],
      {
        files,
        commit: (n) => {
          if (n === 1) {
            files['public/weeks.html'] = '<h1>Weeks</h1>\n'
            round.h.rounds.message(round.conversation, 'And a word count.')
          } else if (n === 2) {
            landed = true
            files['public/count.html'] = 'n\n'
            throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
          } else throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
        },
        tree: () => ({ commitSha: landed ? OTHERS : BASE }),
      },
    )
    await round.reaches('needs-you', 'unreachable')
    round.carryOn()
    await round.reaches('done')
    expect(viewOf(round.h, round.id)!.steps[0]).toMatchObject({
      changed: second,
      exact: [DONE_WORDS, 'public/weeks.html', second, 'public/count.html'],
    })
  })

  it('a later save sent back does not make us forget it', async () => {
    const round = await lost(() => {})
    round.its.add(
      ...[
        [{ write: 'routes/a.js', text: "const key = 'sk-abcdef'\n" }, { say: 'x' }],
        [{ remove: 'routes/a.js' }, { say: 'Nothing was left to do.' }],
      ],
    )
    round.its.first(2)
    round.carryOn()
    await round.reaches('done')
    truth(round)
  })
})

describe('our own check that the code holds together', () => {
  const broken = (n: number) => [
    say(LINE),
    { write: 'server.js', text: `import './routes/not-here.js'\n// ${n}\n` },
    { say: DONE_WORDS },
  ]
  it('ends at its third failure in a row: the person is asked, and pi is not paid for a fourth', async () => {
    const { h, its, reaches, carryOn } = await piRound([broken(1), broken(2), broken(3)])
    await reaches('needs-you', 'moves')
    expect(its.prompts()).toHaveLength(3)
    expect(its.prompts()[1]).toContain('server.js loads ./routes/not-here.js')
    expect(h.commits).toHaveLength(3)
    // Carry on tells pi what failed, and counts from the beginning.
    its.add([{ write: 'server.js', text: 'export default 1\n' }, { say: DONE_WORDS }])
    carryOn()
    await reaches('done')
    expect(its.prompts()).toHaveLength(4)
    expect(its.prompts()[3]).toContain('server.js loads ./routes/not-here.js')
  })

  it('counts across a restart of our server', async () => {
    const round = await piRound([broken(1), broken(2), [works], broken(3)])
    await round.told(3)
    round.stop()
    await round.reaches('stopped')
    const after = restarted(round, {
      files: { 'server.js': "import './routes/not-here.js'\n// 2\n" },
    })
    await after.reaches('needs-you', 'moves')
    expect(round.its.prompts()).toHaveLength(4)
  })
})
