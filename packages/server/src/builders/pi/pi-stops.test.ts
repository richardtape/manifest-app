import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import { BASE, NEW_TOKEN, said, until, viewOf } from '../../build/testing/harness.js'
import {
  asks,
  DONE_WORDS,
  LINE,
  made,
  piRound,
  restarted,
  say,
  works,
} from './pi-round.testing.js'
import { refusal } from './pretend-place.testing.js'

/** It has written a page and said a line, in that order: who sees the line knows the page is there. It is still at work. */
const midway = [{ write: 'public/weeks.html', text: 'half\n' }, say(LINE), works]

describe('Stop', () => {
  it('Stop: pi is told to stop, its process is gone within 5 s, and nothing it wrote is saved', async () => {
    const { h, id, its, reaches, stop } = await piRound([midway])
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => its.did,
      30_000,
    )
    const pressed = Date.now()
    stop()
    await reaches('stopped')
    expect(its.alive()).toBe(0)
    expect(Date.now() - pressed).toBeLessThan(5_000)
    expect(its.heard().map(({ type }) => type)).toContain('abort')
    expect(h.attempts).toEqual([])
    // What it wrote stays where it was, for Carry on.
    expect(its.did.at(-1)).toMatch(/^rest /)
    expect(its.read(its.ups[0]!.run, 'public/weeks.html')).toBe('half\n')
  })

  it('pi that will not stop is ended all the same', async () => {
    const { h, id, its, reaches, stop } = await piRound([
      [say(LINE), { deaf: true }, works],
    ])
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => its.did,
      30_000,
    )
    stop()
    await reaches('stopped')
    expect(its.alive()).toBe(0)
  })

  it('while its containers are made: no pi is started', async () => {
    let let_go = () => {}
    const { its, reaches, stop } = await piRound(
      [made()],
      {},
      {
        onPlace: (place) => {
          place.over.up = () => new Promise<void>((done) => (let_go = done))
        },
      },
    )
    await until(
      () => its.did.length > 0,
      () => its.did,
    )
    stop()
    let_go()
    await reaches('stopped')
    expect(its.started()).toBe(0)
  })
})

describe('Carry on', () => {
  it('Carry on after Stop goes on in the same conversation, on the app as it is now', async () => {
    const files: Record<string, string> = {}
    let head = BASE
    const { h, id, its, reaches, stop, carryOn } = await piRound(
      [midway, [{ say: DONE_WORDS }]],
      { files, tree: () => ({ commitSha: head }) },
    )
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => its.did,
      30_000,
    )
    stop()
    await reaches('stopped')
    files['public/theirs.html'] = 'theirs\n'
    head = 'ab'.padEnd(40, '0')
    carryOn(NEW_TOKEN)
    await reaches('done')
    expect(its.resumed()).toEqual([
      null,
      expect.stringMatching(/^\/sessions\/.+\.jsonl$/),
    ])
    expect(its.prompts()[1]).toMatch(/Go on from where we were, on the app as it is now/)
    expect(its.prompts()[1]).not.toContain('brief.md')
    // What it had written before the Stop is saved now, on their commit.
    expect(h.commits).toHaveLength(1)
    expect(h.attempts[0]!.baseCommit).toBe(head)
    expect(h.commits[0]!.changes.map(({ path }) => path)).toEqual(['public/weeks.html'])
  })

  it('a restart of our server, then Carry on: the same', async () => {
    const round = await piRound([midway, [{ say: DONE_WORDS }]])
    await until(
      () => viewOf(round.h, round.id)?.line === LINE,
      () => round.its.did,
      30_000,
    )
    round.stop()
    await round.reaches('stopped')
    const after = restarted(round)
    await after.reaches('done')
    expect(round.its.resumed()).toEqual([
      null,
      expect.stringMatching(/^\/sessions\/.+\.jsonl$/),
    ])
    expect(round.its.prompts()).toHaveLength(2)
    expect(round.its.prompts()[1]).toContain('Go on from where we were')
    expect(after.h.commits).toHaveLength(1)
    // The line it had said is still the last they saw.
    expect(said(after.h, round.id).at(-1)).toMatchObject({ line: LINE })
  })

  it('when its place is gone it begins again from the brief, on the app as it is, with all they wrote', async () => {
    const { h, id, its, reaches, stop, carryOn, run, told, conversation } = await piRound(
      [
        [
          { until: 'steer' },
          { deliver: true },
          say(LINE),
          works,
          works,
          { pause: 10_000 },
        ],
        made(),
      ],
    )
    await told(1)
    h.rounds.message(conversation, 'Newest first.')
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => its.did,
      30_000,
    )
    expect(h.store.latestRun(id)?.detail?.heard).toBe(1)
    stop()
    await reaches('stopped')
    await its.place.down(run())
    carryOn()
    await reaches('done')
    expect(its.prompts()[1]).toMatch(/^Read \/job\/brief\.md, whole/)
    expect(its.prompts()[1]).toContain('> Newest first.')
    expect(its.resumed()).toEqual([null, null])
  })

  it('when its conversation has gone and somebody else changed the same page: it is told where they met', async () => {
    const files: Record<string, string> = {}
    let head = BASE
    const { h, id, its, reaches, stop, carryOn, run } = await piRound(
      [midway, [{ write: 'public/weeks.html', text: 'both\n' }, { say: DONE_WORDS }]],
      { files, tree: () => ({ commitSha: head }) },
    )
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => its.did,
      30_000,
    )
    stop()
    await reaches('stopped')
    for (const one of its.conversations(run())) its.remove(run(), `/sessions/${one}`)
    files['public/weeks.html'] = 'theirs\n'
    head = 'ab'.padEnd(40, '0')
    carryOn()
    await reaches('done')
    expect(its.prompts()[1]).toMatch(
      /^Read \/job\/brief\.md[^]*Somebody else changed the app[^]*"public\/weeks\.html"/,
    )
    expect(h.commits.flatMap(({ changes }) => changes)).toMatchObject([
      { content: 'both\n' },
    ])
  })

  it.each([
    ['gone', null],
    ['begun, and without the brief', '{"type":"session","id":"x"}\n'],
  ])(
    'when its container is as it was and only its conversation is %s: the brief again, on what is there',
    async (_, left) => {
      const { h, id, its, reaches, stop, carryOn, run } = await piRound([
        midway,
        [{ say: DONE_WORDS }],
      ])
      await until(
        () => viewOf(h, id)?.line === LINE,
        () => its.did,
        30_000,
      )
      stop()
      await reaches('stopped')
      for (const one of its.conversations(run())) {
        const path = `/sessions/${one}`
        if (left === null) its.remove(run(), path)
        else its.write(run(), path, left)
      }
      carryOn()
      await reaches('done')
      expect(its.prompts()[1]).toMatch(
        /^Read \/job\/brief\.md, whole\. We have worked on this before: look first/,
      )
      expect(its.resumed()).toEqual([null, null])
      expect(h.commits[0]!.changes).toMatchObject([{ content: 'half\n' }])
    },
  )
})

describe('a look that did not succeed', () => {
  it('is no word that the conversation has gone: we wait, and pi goes on in it', async () => {
    let failing = false
    const { h, id, its, reaches, stop, carryOn } = await piRound(
      [midway, [{ say: DONE_WORDS }]],
      { waits: { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, againMs: [100] } },
      { onPlace: ({ over }) => void (over.looks = () => (failing ? 1 : 0)) },
    )
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => its.did,
      30_000,
    )
    stop()
    await reaches('stopped')
    failing = true
    carryOn()
    await reaches('needs-you', 'unreachable')
    failing = false
    await reaches('done')
    expect(its.resumed()).toEqual([null, expect.stringMatching(/\.jsonl$/)])
    expect(its.prompts()[1]).toContain('Go on from where we were')
  })
})

describe('what clears the others', () => {
  it('leaves a run alone while pi is at work on it, and may have it once the leg is over', async () => {
    const { h, id, its, builder, reaches, stop, run } = await piRound([midway])
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => its.did,
      30_000,
    )
    await builder.places!.rest(run())
    await builder.places!.sweep(() => false)
    expect(its.did).not.toContain(`down ${run()}`)
    expect(its.alive()).toBe(1)
    stop()
    await reaches('stopped')
    await builder.places!.sweep(() => false)
    expect(its.did.at(-1)).toBe(`down ${run()}`)
  })
})

describe('the cap', () => {
  it('at the cap: the card that names the money, and Carry on starts another session with the key changed at the proxy', async () => {
    const { h, id, its, reaches, carryOn } = await piRound([
      [
        { proxy: refusal(429, 'budget_exceeded') },
        { fail: '429 budget_exceeded: out of budget' },
      ],
      made(),
    ])
    await reaches('needs-you', 'checkpoint')
    // All that is left of the month, which is less than a whole one.
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'checkpoint', capUsd: 9.6 })
    expect(h.sessionStarts[0]!.options).toEqual({ capUsd: 10, durationMinutes: 240 })
    expect(its.alive()).toBe(0)
    carryOn()
    await reaches('done')
    expect(h.sessionStarts).toHaveLength(2)
    expect(its.ups.map(({ key }) => key)).toEqual(['sk-test-key-1', 'sk-test-key-2'])
    expect(its.prompts()[1]).toContain('Go on from where we were')
  })
})

describe('a secret', () => {
  const ASKED = 'We need the key of the library.'
  const asking = [say(LINE), asks(ASKED, null, 'LIBRARY_KEY'), { say: 'never said' }]

  it('stops the work and keeps the container; once it is set, pi is told so by its name alone', async () => {
    const { h, id, its, reaches, conversation, run } = await piRound([asking, made()])
    await reaches('paused')
    expect(h.attempts).toEqual([])
    expect(its.alive()).toBe(0)
    expect(its.did).not.toContain(`down ${run()}`)
    const [question] = viewOf(h, id)!.questions
    h.rounds.answer(conversation, question!.id, 'the-value-of-it')
    await reaches('done')
    expect(its.prompts()[1]).toBe(
      'The secret LIBRARY_KEY is now set where the app reads it. Go on.',
    )
    expect(its.resumed()).toEqual([
      null,
      expect.stringMatching(/^\/sessions\/.+\.jsonl$/),
    ])
    expect(h.store.latestRun(id)?.detail?.heard).toBe(1)
  })

  it('asked for again while it is not set waits, and is no second question', async () => {
    const { h, id, reaches, stop, carryOn } = await piRound([
      asking,
      [asks('Its key, please.', null, 'LIBRARY_KEY'), ...made()],
    ])
    await reaches('paused')
    stop()
    await reaches('stopped')
    carryOn()
    await reaches('paused')
    expect(viewOf(h, id)?.questions).toHaveLength(1)
  })
})

describe('Docker away', () => {
  it('is said as a wait of ours, and the work begins by itself once it is back', async () => {
    let away = true
    const { h, id, its, reaches } = await piRound(
      [made()],
      { waits: { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, againMs: [300] } },
      {
        onPlace: (place) => {
          place.over.up = () => {
            if (away) throw new ModelError('MODEL_UNREACHABLE')
          }
        },
      },
    )
    await reaches('needs-you', 'unreachable')
    expect(viewOf(h, id)?.needs).toMatchObject({ what: 'model', resumes: true })
    away = false
    await reaches('done')
    expect(its.prompts()).toHaveLength(1)
  })
})
