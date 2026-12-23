import { describe, expect, it } from 'vitest'
import {
  ALICE,
  BASE,
  EXPLAINED,
  PAGE,
  TOKEN,
  WORDS,
  agreed,
  harness,
  said,
  startedRound,
  until,
  untilStatus,
  viewOf,
  write,
} from '../build/testing/harness.js'
import { savedBefore, TREE_PLAN } from '../build/testing/changes.js'
import { finished, pretend, saves } from '../build/testing/pretend.js'
import { ModelError } from '../model/client.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { dumpAll } from '../store/testing.js'
import type { Kept } from './builder.js'
import { builderNamed } from './index.js'

const PAGES = write('public/weeks.html', PAGE)
const FAILED = { buildId: 'build-1', reason: 'npm ci failed' }

describe('a round, whoever its builder is', () => {
  it('runs a round with a builder that saves once and says done: built, with its line and account', async () => {
    const { builder, did, turns } = pretend(async ({ desk }) => {
      await saves(desk, PAGES)
      return finished()
    })
    const { h, id } = await startedRound({ script: {}, builder, autoBuild: true })
    await untilStatus(h, id, 'done')
    expect(h.commits.map((c) => c.changes)).toEqual([[PAGES]])
    expect(said(h, id).at(-1)).toMatchObject({
      kind: 'built',
      line: 'The pages are written.',
      cannot: null,
    })
    expect(viewOf(h, id)?.steps[0]).toMatchObject({
      state: 'done',
      changed: 'One page listing the weeks, where students post.',
    })
    expect(turns[0]?.job).toMatchObject({ kind: 'first', words: [WORDS] })
    expect(turns[0]?.instruction).toEqual({ report: null, failures: [] })
    expect(did).toEqual(['open 1', 'go 1', 'close 1'])
  })

  it('gives a failed build back to the same Working, not a new one', async () => {
    const { builder, did, turns } = pretend(async ({ turn, desk }) => {
      await saves(desk, write('public/weeks.html', `${PAGE}${turn}`))
      return finished()
    })
    const { h, id } = await startedRound({
      script: { explaining: [EXPLAINED] },
      builder,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.emit('build.failed', FAILED)
    await until(
      () => h.started.length === 2,
      () => h.did,
    )
    expect(did).toEqual(['open 1', 'go 1', 'go 1'])
    expect(turns[1]?.instruction.report).toMatch(/^Building it failed\. Fix it/)
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(did.at(-1)).toBe('close 1')
  })

  it('says again what failed after a pause, until a commit lands', async () => {
    const { builder, did, turns } = pretend(async ({ turn, desk }) => {
      if (turn === 2) {
        desk.ask('Who marks them?', null, null)
        return { kind: 'waiting' }
      }
      await saves(desk, PAGES)
      return turn === 3 ? { kind: 'limit', reason: null } : finished()
    })
    const { h, id, conversation } = await startedRound({
      script: { explaining: [EXPLAINED] },
      builder,
      // Nobody else changes the app: its head is our own newest commit.
      tree: (n) => ({ commitSha: n === 1 ? BASE : `c${n - 1}`.padEnd(40, '0') }),
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.emit('build.failed', FAILED)
    await untilStatus(h, id, 'paused')
    h.rounds.answer(conversation, viewOf(h, id)!.questions[0]!.id, 'I do.')
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => turns.length === 4,
      () => did,
    )
    const reports = turns.map(({ instruction }) => instruction.report)
    expect(reports[1]).toMatch(/^Building it failed/)
    expect(reports[2]).toBe(reports[1])
    expect(reports[3]).toBeNull()
    expect(did.slice(0, 9)).toEqual([
      ...['open 1', 'go 1', 'go 1', 'close 1'],
      ...['open 2', 'go 2', 'close 2'],
      ...['open 3', 'go 3'],
    ])
  })

  it('reads a run saved before the split: 12 moves, its last report, two of the same refusal', async () => {
    let kept: Kept | undefined
    const { builder } = pretend(({ desk }) => {
      kept = desk.kept()
      return { kind: 'limit', reason: null }
    })
    const { h, id } = await savedBefore({ script: {}, builder }, 'say it plainly')
    await untilStatus(h, id, 'needs-you')
    expect(kept).toEqual({
      moves: 12,
      last: { kind: 'read', report: 'Read server.js.' },
      sameRefusal: { reason: 'say it plainly', count: 2 },
      heard: 1,
    })
  })

  it('tells the builder to forget when the tree moved under it', async () => {
    const { builder, did, turns } = pretend(async ({ desk }) =>
      'moved' in (await saves(desk, PAGES)) ? { kind: 'conflict' } : finished(),
    )
    const { h, id } = await startedRound({
      script: {},
      builder,
      tree: (n) => ({ commitSha: `${n}`.repeat(40) }),
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(did).toEqual(['open 1', 'go 1', 'forget 1', 'go 1', 'close 1'])
    expect(h.attempts.map((c) => c.baseCommit[0])).toEqual(['1', '2'])
    expect(turns[1]?.desk.standing().tries.conflict).toBe(1)
  })

  it('and when it moved between two legs: the next one is told before it goes on', async () => {
    const { builder, did } = pretend(() => ({ kind: 'limit', reason: null }))
    const { h, id } = await startedRound({
      script: {},
      builder,
      tree: (n) => ({ commitSha: `${n}`.repeat(40) }),
    })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => did.at(-1) === 'close 2',
      () => did,
    )
    expect(did).toEqual([
      'open 1',
      'go 1',
      'close 1',
      'open 2',
      'forget 2',
      'go 2',
      'close 2',
    ])
  })

  it('tells it the plan’s new text when their words join it, and not to forget', async () => {
    const { builder, did } = pretend(async ({ desk }) => {
      await until(
        () => desk.messages().length === 1,
        () => 'no message',
      )
      await saves(desk, PAGES)
      return finished({ heard: 1 })
    })
    const { h, id, conversation } = await startedRound({
      script: {},
      builder,
      files: { 'docs/plan.md': TREE_PLAN },
      autoBuild: true,
    })
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    await untilStatus(h, id, 'done')
    expect(did).toEqual([
      'open 1',
      'go 1',
      'agreed 1 # Reading responses: the plan we agreed',
      'close 1',
    ])
  })

  it('a message it had not read starts another go', async () => {
    const { builder, turns } = pretend(async ({ desk }) => {
      await saves(desk, write('public/weeks.html', `${PAGE}${desk.messages().length}`))
      return finished({ heard: desk.messages().length })
    })
    const { h, id, conversation } = await startedRound({ script: {}, builder })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.message(conversation, 'And the count, please.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(turns.map(({ instruction }) => instruction.report)).toEqual([null, null])
    expect(turns[1]?.desk.messages()).toEqual([{ text: 'And the count, please.' }])
  })

  it('a limit asks the person, and why the answers were refused is kept beside the reference', async () => {
    const { builder } = pretend(() => ({ kind: 'limit', reason: 'no line' }))
    const { h, id } = await startedRound({ script: {}, builder })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({ code: 'ROUND_MOVES', reason: 'no line' }),
    ])
  })

  it('a refusal it hands back is said as one it throws; and it is closed after either', async () => {
    for (const thrown of [true, false]) {
      const error = new ModelError('MODEL_NOT_AVAILABLE')
      const { builder, did } = pretend(() => {
        if (thrown) throw error
        return { kind: 'refused', error }
      })
      const { h, id } = await startedRound({ script: {}, builder })
      await untilStatus(h, id, 'needs-you')
      expect(viewOf(h, id)?.needs).toEqual({
        kind: 'refused',
        code: 'MODEL_NOT_AVAILABLE',
      })
      expect(did.at(-1)).toBe('close 1')
    }
  })

  it('a round that has only to build opens no builder', async () => {
    const { builder, did } = pretend(() => finished())
    const h = harness({ script: {}, builder, autoBuild: true })
    const conversation = agreed(h)
    h.rounds.withoutToken(conversation)
    h.store.saveRun({ ...h.store.latestRun(conversation.id)!, step: 'build' })
    h.tokens.put(conversation.id, TOKEN)
    h.rounds.carryOn(h.store.getConversation(conversation.id, ALICE.id)!, TOKEN)
    await untilStatus(h, conversation.id, 'done')
    expect(did).toEqual([])
  })
})

describe('which builder', () => {
  it('ours, by its name; one we do not know is thrown', () => {
    expect(builderNamed('ours').name).toBe('ours')
    expect(() => builderNamed('theirs')).toThrow("there is no builder named 'theirs'")
  })
})
