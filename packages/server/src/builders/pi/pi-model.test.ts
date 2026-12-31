import { describe, expect, it, vi } from 'vitest'
import { viewOf } from '../../build/testing/harness.js'
import { asks, DONE_WORDS, LINE, made, piRound, say, works } from './pi-round.testing.js'
import { answer, refusal } from './pretend-place.testing.js'

const SHORT = { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000 }
const QUIET = { lookMs: 5, quietMs: 250 }

describe('quiet', () => {
  it('for so long at the proxy and from pi, with no command of its running, is stalled; and pi is ended first', async () => {
    const { h, id, its, reaches } = await piRound([[say(LINE), works]], {}, QUIET)
    await reaches('needs-you', 'stalled')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'stalled',
      why: 'quiet',
      smaller: false,
    })
    expect(its.alive()).toBe(0)
    expect(h.attempts).toEqual([])
  })

  it('an answer at the proxy, or a piece of pi’s own, is a sign of it', async () => {
    const wait = { pause: 150 }
    const { reaches } = await piRound(
      [
        [
          wait,
          { proxy: answer() },
          wait,
          { emit: { type: 'message_update' } },
          wait,
          { emit: { type: 'compaction_start' } },
          wait,
          ...made(),
        ],
      ],
      {},
      QUIET,
    )
    await reaches('done')
  })

  it('an answer to the app that pi tries is none', async () => {
    const theirs = [{ proxy: answer({ model: 'default-chat' }) }, { pause: 100 }]
    const { h, id, reaches } = await piRound(
      [
        [
          say(LINE),
          ...Array.from({ length: 8 }, () => theirs).flat(),
          say('Too late.'),
          works,
        ],
      ],
      {},
      QUIET,
    )
    await reaches('needs-you', 'stalled')
    // Stalled while the app went on asking, and not once it had stopped.
    expect(viewOf(h, id)?.line).toBe(LINE)
  })
})

describe('what the model’s refusals become', () => {
  it.each([
    [
      'a key that ended',
      refusal(401, 'expired_key'),
      { kind: 'checkpoint', capUsd: 9.6 },
    ],
    [
      'a model it may not use',
      refusal(403, 'key_model_access_denied'),
      { kind: 'refused', code: 'MODEL_NOT_AVAILABLE' },
    ],
    [
      'an answer that broke off: theirs to carry on, and never tried again by us',
      answer({ status: 502 }),
      { kind: 'unreachable', what: 'model' },
    ],
    [
      'quiet at the proxy',
      answer({ status: 504, fallback: true }),
      { kind: 'stalled', why: 'quiet', smaller: true },
    ],
  ])('%s', async (_, line, needs) => {
    const { h, id, its, reaches } = await piRound([[{ proxy: line }, { fail: 'x' }]])
    await reaches('needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject(needs)
    expect(viewOf(h, id)?.needs).not.toHaveProperty('resumes')
    expect(its.prompts()).toHaveLength(1)
  })

  it('nobody answering is waited out, and tried again by ourselves; pi’s first answer ends the wait', async () => {
    const { h, id, its, reaches } = await piRound(
      [
        [{ proxy: refusal(502) }, { fail: '502 server_error' }],
        [{ proxy: answer() }, ...made()],
      ],
      { waits: { ...SHORT, againMs: [200] } },
    )
    await reaches('needs-you', 'unreachable')
    expect(viewOf(h, id)?.needs).toMatchObject({ resumes: true })
    await reaches('done')
    expect(viewOf(h, id)?.needs).toBeNull()
    expect(its.prompts()).toHaveLength(2)
  })

  it('one that pi mended by its own tries is none', async () => {
    const { reaches } = await piRound([
      [{ proxy: refusal(500) }, { fail: '500' }, { proxy: answer() }, ...made()],
    ])
    await reaches('done')
  })

  it('a failed last answer that pi’s own word for was lost is not taken for done', async () => {
    const { h, its, reaches } = await piRound([
      [
        { write: 'public/weeks.html', text: 'half\n' },
        { say: DONE_WORDS },
        { proxy: refusal(500) },
      ],
      [{ proxy: answer() }, ...made()],
    ])
    await reaches('done')
    expect(its.prompts()).toHaveLength(2)
    expect(h.commits[0]!.changes).toMatchObject([{ content: '<h1>Weeks</h1>\n' }])
  })
})

describe('what is lost between pi and us', () => {
  it('a forged end while pi still works is not trusted: what it writes after it is saved whole', async () => {
    const { h, its, reaches } = await piRound([
      [
        { write: 'public/weeks.html', text: 'half' },
        { emit: { type: 'agent_settled' } },
        { pause: 300 },
        { write: 'public/weeks.html', text: 'half and the rest\n' },
        { say: DONE_WORDS },
      ],
      [{ say: DONE_WORDS }],
    ])
    await reaches('done')
    expect(h.commits).toHaveLength(1)
    expect(h.commits[0]!.changes).toMatchObject([{ content: 'half and the rest\n' }])
    expect(its.alive()).toBe(0)
  })

  it('a forged end, and pi dies in the middle of a file: it goes on, and no half is saved', async () => {
    const { h, its, reaches } = await piRound([
      [
        { say: 'Students see each week now.' },
        { write: 'public/weeks.html', text: 'half' },
        { emit: { type: 'agent_settled' } },
        { exit: 137 },
      ],
      made('whole\n'),
    ])
    await reaches('done')
    expect(its.prompts()[1]).toContain('Go on from where we were')
    expect(h.commits.map(({ changes }) => changes)).toMatchObject([
      [{ content: 'whole\n' }],
    ])
  })

  it('pi that ends by itself is started again in its conversation', async () => {
    const { its, reaches } = await piRound([
      [say(LINE), { say: 'x' }, { exit: 1 }],
      made(),
    ])
    await reaches('done')
    expect(its.started()).toBe(2)
    expect(its.resumed()).toEqual([
      null,
      expect.stringMatching(/^\/sessions\/.+\.jsonl$/),
    ])
    expect(its.prompts()[1]).toContain('Go on from where we were')
  })

  it('in its first answer, which it has not kept: it is told from the beginning', async () => {
    const { its, reaches } = await piRound([
      [{ emit: { type: 'message_update' } }, { pause: 50 }, { exit: 1 }],
      made(),
    ])
    await reaches('done')
    expect(its.prompts()[1]).toBe(its.prompts()[0])
  })

  it('and its containers too, when they went with it: its work goes on where it was', async () => {
    const { h, its, reaches } = await piRound(
      [
        [say(LINE), { write: 'a.js', text: 'export {}\n' }, { say: 'x' }, { exit: 1 }],
        made(),
      ],
      {},
      {
        onPlace: ({ place }) => {
          const { run } = place
          let first = true
          place.run = (id, command) => {
            const pipe = run(id, command)
            if (command[0] === 'pi' && first) {
              first = false
              void pipe.closed.then(() => place.rest(id))
            }
            return pipe
          }
        },
      },
    )
    await reaches('done')
    expect(its.ups).toHaveLength(2)
    expect(its.prompts()[1]).toContain('Go on from where we were')
    expect(h.commits[0]!.changes.map(({ path }) => path)).toEqual([
      'a.js',
      'public/weeks.html',
    ])
  })

  it('and when it does so each time, it is a fault of ours, said once', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { h, id, its, reaches } = await piRound(
        Array.from({ length: 9 }, () => [{ exit: 1 }]),
      )
      await reaches('needs-you', 'refused')
      expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'INTERNAL' })
      expect(its.started()).toBe(4)
      expect(errors).toHaveBeenCalledOnce()
    } finally {
      errors.mockRestore()
    }
  })

  it('pi that nobody saw go is ended with its containers before its work is read', async () => {
    const { its, reaches, h } = await piRound(
      [made()],
      {},
      {
        onPlace: ({ place }) => {
          const { run } = place
          place.run = (id, command) => {
            const pipe = run(id, command)
            return command[0] === 'pi'
              ? { ...pipe, closed: pipe.closed.then(() => null) }
              : pipe
          }
        },
      },
    )
    await reaches('done')
    expect(its.ups).toHaveLength(2)
    expect(its.did).not.toContain('there')
    expect(h.commits).toHaveLength(1)
  })

  it('containers that stopped as pi was ended are started again before its work is read', async () => {
    const { its, reaches, h } = await piRound(
      [made()],
      {},
      {
        onPlace: (place) => {
          const { run } = place.place
          place.place.run = (id, command) => {
            const pipe = run(id, command)
            if (command[0] !== 'pi') return pipe
            return {
              ...pipe,
              closed: pipe.closed.then(async (code) => {
                await place.place.rest(id)
                return code
              }),
            }
          }
        },
      },
    )
    await reaches('done')
    expect(its.ups.length).toBe(2)
    expect(h.commits).toHaveLength(1)
  })

  it('a fault of ours that pi met as it asked is said by the round, and pi is ended', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { h, id, its, reaches } = await piRound([
        [asks('Is a late post still a post?', 'Yes.'), works],
      ])
      h.store.addQuestion = () => {
        throw new Error('the disk is full')
      }
      await reaches('needs-you', 'refused')
      expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'INTERNAL' })
      expect(its.alive()).toBe(0)
    } finally {
      errors.mockRestore()
    }
  })
})
