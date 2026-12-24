import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Instance } from '../../platform/releases.js'
import { dumpAll } from '../../store/testing.js'
import {
  TOKEN,
  GATEWAY,
  SANDBOX,
  FILES,
  PAGE,
  write,
  read,
  commit,
  ACCOUNT,
  done,
  ask,
  held,
  until,
  viewOf,
  stepOf,
  stateOf,
  said,
  leadPrompts,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('the five steps, each on its own signal (Decision 5)', () => {
  it('ticks each step on its signal, never before, and ends built with the session ended', async () => {
    const deploy = held<Instance>()
    const { h, id } = await startedRound({
      script: STRAIGHT,
      deploy: () => deploy.promise,
    })

    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    // Writing the pages ticked on done after a landed commit; holds on its own check.
    expect(stepOf(h, id, 'pages')?.state).toBe('done')
    expect(stepOf(h, id, 'holds')?.state).toBe('done')
    expect(stepOf(h, id, 'build')?.state).toBe('now')
    expect(h.started[0]?.commitSha).toBe('c1'.padEnd(40, '0'))

    // Another build's success is not this build's.
    h.emit('build.succeeded', { buildId: 'build-99' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(stepOf(h, id, 'build')?.state).toBe('now')
    expect(h.releasesMade).toEqual([])

    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => stepOf(h, id, 'draft')?.state === 'now',
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.state).toBe('done')
    // The version's summary is the round's one account.
    expect(h.releasesMade).toEqual([{ buildId: 'build-1', summary: ACCOUNT }])

    // The deploy answered before the instance was healthy: draft waits for ITS instance.
    deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'starting' })
    await until(
      () => h.deployed.length === 1,
      () => h.did,
    )
    h.emit('instance.healthy', { instanceId: 'instance-66' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(stepOf(h, id, 'draft')?.state).toBe('now')
    expect(h.outputs).toEqual([])

    h.deployed[0]!.state = 'healthy'
    h.emit('instance.healthy', { instanceId: 'instance-1' })
    await untilStatus(h, id, 'done')

    const view = viewOf(h, id)!
    expect(view.steps.map((s) => s.state)).toEqual([
      'done',
      'done',
      'done',
      'done',
      'done',
    ])
    expect(view.line).toBe('The pages are written.')
    expect(view.draft).toEqual({
      address: SANDBOX.url,
      serving: true,
      lastAttempt: 'healthy',
    })
    expect(h.outputs).toEqual(['instance-1'])
    expect(stateOf(h, id)).toBe('built')
    expect(h.ended).toEqual(['session-1'])
    expect(h.watches.every((w) => w.closed)).toBe(true)
    // The round folds into the conversation as one line (Decision 16).
    expect(said(h, id).at(-1)).toMatchObject({
      from: 'we',
      kind: 'built',
      round: 1,
      line: 'The pages are written.',
    })
    // Its steps travel whole in RoundView: never as F2's step frames.
    expect(h.frames.filter((f) => f.kind === 'step')).toEqual([])
    const last = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(last?.kind === 'state' && last.round?.status).toBe('done')
  })

  it("the line under Writing the pages is each commit's, while the lead works; done's replaces it (moment 6: a line now)", async () => {
    const next = held<unknown>()
    const last = held<unknown>()
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit(),
          () => next.promise,
          commit([write('public/post.html', PAGE)], {
            line: 'Writing the page they post on.',
          }),
          () => last.promise,
        ],
      },
      autoBuild: true,
    })
    await until(
      () => h.commits.length === 1,
      () => h.did,
    )
    await until(
      () => viewOf(h, id)?.line === 'Writing the page students post on.',
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'pages')?.state).toBe('now')

    next.resolve(read('server.js'))
    await until(
      () => h.commits.length === 2,
      () => h.did,
    )
    await until(
      () => viewOf(h, id)?.line === 'Writing the page they post on.',
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'pages')?.state).toBe('now')

    last.resolve(done())
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.line).toBe('The pages are written.')
  })

  it('the lead’s view is the capable model’s, 512,000 tokens, when its session lists default-chat-large, and 48,000 on any other (Rich, sitting 6 and 2026-12-23)', async () => {
    const BIG = {
      'routes/a.js': `// a\n${'a'.repeat(30_000)}\n`,
      'routes/b.js': `// b\n${'b'.repeat(30_000)}\n`,
      'routes/c.js': `// c\n${'c'.repeat(30_000)}\n`,
    }
    const script = {
      lead: [
        read('routes/a.js', 'routes/b.js', 'routes/c.js'),
        read('server.js'),
        commit(),
        done(),
      ],
    }
    const { h, id } = await startedRound({ script, files: BIG, autoBuild: true })
    await until(
      () => leadPrompts(h).length >= 2,
      () => h.did,
    )
    for (const content of Object.values(BIG)) expect(leadPrompts(h)[1]).toContain(content)
    const { h: onprem, id: onpremId } = await startedRound({
      script,
      files: BIG,
      autoBuild: true,
      models: ['default-chat-onprem', 'default-embed'],
    })
    await until(
      () => leadPrompts(onprem).length >= 2,
      () => onprem.did,
    )
    expect(leadPrompts(onprem)[1]).toMatch(
      /Read or written, and not shown for want of room: /,
    )
    expect(
      Object.values(BIG).filter((c) => leadPrompts(onprem)[1]!.includes(c)).length,
    ).toBeLessThan(3)
    // Both rounds end before the test does: a round left running writes to a store its cleanup closed.
    await untilStatus(h, id, 'done')
    await untilStatus(onprem, onpremId, 'done')
  })

  it('each file a read asks for is traced by its path, never its content: a loop of reads can be seen (sitting 6, the real walk)', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js', 'public/weeks.html'),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const entries = h.store.listTrace(h.store.latestRun(id)!.id).map((t) => t.entry)
    const reads = entries
      .map((e) => e as { kind: string; operation?: string; named?: string | null })
      .filter((e) => e.kind === 'platform' && e.operation === 'getFile')
      .map((e) => e.named)
    expect(reads).toEqual(['server.js', 'public/weeks.html', 'server.js'])
    expect(JSON.stringify(entries)).not.toContain('express')
  })

  it("another name in manifest.yaml is never sent, and the lead is told the app's own (381F-2DC7)", async () => {
    const named = (name: string) =>
      commit([
        { op: 'write', path: 'manifest.yaml', content: `manifest: 1\nname: ${name}\n` },
      ])
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('manifest.yaml'),
          named('post-reflections-now'),
          named('reading-responses'),
          done(),
        ],
      },
      files: { 'manifest.yaml': 'manifest: 1\nname: reading-responses\n' },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts[0]).toContain("The app's name in manifest.yaml is reading-responses.")
    expect(prompts[2]).toContain("manifest.yaml's name must be exactly reading-responses")
    expect(JSON.stringify(h.commits)).not.toContain('post-reflections-now')
  })

  it('an answer that was not one of the moves costs a move and is told, and the round goes on', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          new ModelError('MODEL_ANSWER_INVALID'),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[1]).toMatch(/Your answer was not one of the moves/)
  })

  /** Neither is a move: the first is no kind of ours, the second a line past its length. */
  const NO_MOVE = { move: { kind: 'zanzibar-9917' } }
  const LONG_LINE = done('zanzibar-9917 '.repeat(100))

  it('why an answer was refused twice is in the trace, in our words alone; the next move is told once, as before', async () => {
    const { h, id } = await startedRound({
      script: { lead: [NO_MOVE, LONG_LINE, read('server.js'), commit(), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const entries = h.store.listTrace(h.store.latestRun(id)!.id).map((t) => t.entry)
    expect(entries.filter((e) => (e as { kind: string }).kind === 'answer')).toEqual([
      {
        kind: 'answer',
        agent: 'lead',
        refused:
          'these parts do not fit the form: move.kind (invalid_union); then: these parts do not fit the form: move.line (too_big)',
      },
    ])
    const told = leadPrompts(h)[1]!
    expect(told.match(/Your answer was not one of the moves/g)).toHaveLength(1)
    expect(told).not.toContain('You have answered this once already')
    expect(JSON.stringify(dumpAll(h.file))).not.toContain('zanzibar')
  })

  it('answers refused to the move limit: the problem keeps why', async () => {
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 80 }, () => NO_MOVE) },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({
        code: 'ROUND_MOVES',
        reason: 'these parts do not fit the form: move.kind (invalid_union)',
      }),
    ])
  })

  it('a request the provider refused (FE-34, a 422) is the round’s refusal at once: one call, never re-asked to the move limit', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          new ModelError('MODEL_ANSWER_INVALID', 422),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({
      kind: 'refused',
      code: 'MODEL_ANSWER_INVALID',
    })
    expect(leadPrompts(h)).toHaveLength(1)
  })

  it('the sign-in specialist’s request refused (FE-34, a 422): the round’s refusal, never "ask it again"', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          {
            move: {
              kind: 'ask_cwl',
              brief: {
                whoGetsIn: 'Anyone with a CWL.',
                youSee: 'Every response.',
                studentsSee: 'Their own.',
                namedEmails: [],
              },
            },
          },
          read('server.js'),
          done(),
        ],
        cwl: [new ModelError('MODEL_ANSWER_INVALID', 422)],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({
      kind: 'refused',
      code: 'MODEL_ANSWER_INVALID',
    })
    expect(leadPrompts(h)).toHaveLength(1)
  })

  it("the specialist's proposal stays in the lead's view across a read, and leaves once committed (the real platform's ping-pong)", async () => {
    const STAFF = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: [] }),
    )
    const { h, id } = await startedRound({
      script: {
        lead: [
          {
            move: {
              kind: 'ask_cwl',
              brief: {
                whoGetsIn: 'Anyone with a CWL.',
                youSee: 'Every response.',
                studentsSee: 'Their own.',
                namedEmails: [],
              },
            },
          },
          read('server.js'),
          commit([STAFF], {
            line: 'Setting who is staff.',
            account: 'Only you see every response',
          }),
          done(),
        ],
        cwl: [{ changes: [STAFF], summary: 'Only you see every response.' }],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts).toHaveLength(4)
    // After the read, the proposal is still there to commit.
    expect(prompts[2]).toMatch(/proposal, not yet committed/i)
    expect(prompts[2]).toContain('{"puids":["ins000001"],"emails":[]}')
    // Committed: it leaves.
    expect(prompts[3]).not.toMatch(/not yet committed/i)
  })

  it("a proposed file already as it is leaves the proposal, and once all of it is in place the lead is told it is settled (the real platform's recommits)", async () => {
    const STAFF = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: [] }),
    )
    const ASK_CWL = {
      move: {
        kind: 'ask_cwl',
        brief: {
          whoGetsIn: 'Anyone with a CWL.',
          youSee: 'Every response.',
          studentsSee: 'Their own.',
          namedEmails: [],
        },
      },
    }
    const { h, id } = await startedRound({
      script: {
        lead: [ASK_CWL, commit([STAFF]), read('server.js'), commit(), done()],
        cwl: [{ changes: [STAFF], summary: 'Only you see every response.' }],
      },
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts[1]).toMatch(/proposal, not yet committed/i)
    expect(prompts[2]).not.toMatch(/proposal, not yet committed/i)
    expect(prompts[2]).toMatch(/specialist's proposal is committed/i)
    expect(prompts[3]).toMatch(/specialist's proposal is committed/i)
  })

  it('the questions it asked this round stay in its view, with what we went on with, so it never asks them again', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          ask('When do posts close?', 'No deadline until you give one.'),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    for (const prompt of prompts.slice(2)) {
      expect(prompt).toMatch(/What you have asked this round/)
      expect(prompt).toContain('When do posts close?')
      expect(prompt).toContain('No deadline until you give one.')
    }
    expect(prompts[0]).not.toMatch(/What you have asked this round/)
  })

  it("What changed is done's one account (Rich); the exact changes are each commit's account, then its files, in order", async () => {
    const thinking = held<unknown>()
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('public/weeks.html', PAGE)], {
            account: 'One page listing the weeks.',
          }),
          // F4's `unread`: server.js is already in the app, so it is read before it is rewritten.
          read('server.js'),
          commit(
            [
              write('config/staff.json', '{"puids":["ins000001"],"emails":[]}'),
              write('server.js', FILES['server.js']! + '// staff\n'),
            ],
            { account: 'The rule about who sees what.' },
          ),
          () => thinking.promise,
        ],
      },
      autoBuild: true,
    })
    // While it writes, nothing is said to have changed yet: the exact changes grow commit by commit.
    await until(
      () => (stepOf(h, id, 'pages')?.exact?.length ?? 0) === 5,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'pages')?.changed).toBeNull()
    thinking.resolve(
      done('The pages are written.', null, 'Students post on a weekly page.'),
    )
    await untilStatus(h, id, 'done')
    expect(stepOf(h, id, 'pages')?.changed).toBe('Students post on a weekly page.')
    expect(stepOf(h, id, 'pages')?.exact).toEqual([
      'One page listing the weeks.',
      'public/weeks.html',
      'The rule about who sees what.',
      'config/staff.json',
      'server.js',
    ])
  })

  it('Writing the pages stays now on a done with nothing committed: the lead is told, and ticks after a commit lands', async () => {
    const { h, id } = await startedRound({
      script: { lead: [done(), commit(), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts).toHaveLength(3)
    expect(prompts[1]).toMatch(/nothing (is|has been) committed/i)
    expect(h.started).toHaveLength(1)
  })

  it('Checking it holds together: an import that names no file sends the lead back, before any build', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit([write('routes/posts.js', "import { x } from './missing.js'\n")]),
          done(),
          commit([write('routes/posts.js', 'export const posts = []\n')]),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts[2]).toContain('./missing.js')
    expect(h.started).toHaveLength(1)
    expect(h.started[0]?.commitSha).toBe('c2'.padEnd(40, '0'))
  })

  it('a lead that keeps writing an import that holds nothing is bounded by its 40 moves, never sent back for ever (Review Focus 2)', async () => {
    const broken = commit([
      write('routes/posts.js', "import { x } from './missing.js'\n"),
    ])
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 30 }, () => [broken, done()]).flat() },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(leadPrompts(h)).toHaveLength(40)
    expect(h.started).toEqual([])
  })

  it('starts by itself on a session of $2 and 240 minutes, with the most capable model it lists', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    expect(h.sessionStarts).toEqual([
      { token: TOKEN, options: { capUsd: 2, durationMinutes: 240 } },
    ])
    expect(h.models).toEqual([
      { key: 'sk-test-key-1', baseUrl: GATEWAY, model: 'default-chat-large' },
    ])
    expect(h.store.latestRun(id)).toMatchObject({
      round: 1,
      sessionIds: ['session-1'],
      model: 'default-chat-large',
    })
    expect(stateOf(h, id)).toBe('building')
  })
})
