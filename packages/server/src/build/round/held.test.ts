import { describe, expect, it } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import { createLine, type Line } from '../line.js'
import {
  TOKEN,
  ALICE,
  PROJECT,
  read,
  commit,
  done,
  until,
  harness,
  agreed,
  stateOf,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('m58: what a round holds in memory', () => {
  it('a round built, or stopped, is forgotten here; one that needs them is kept', async () => {
    const built = await startedRound({ script: STRAIGHT, autoBuild: true })
    await untilStatus(built.h, built.id, 'done')
    expect(built.h.rounds.held()).toBe(0)

    const stopped = await startedRound({
      script: { lead: [read('server.js'), commit(), done()] },
    })
    await until(
      () => stopped.h.started.length === 1,
      () => stopped.h.did,
    )
    stopped.h.rounds.stop(stopped.conversation)
    await untilStatus(stopped.h, stopped.id, 'stopped')
    await until(
      () => stopped.h.rounds.held() === 0,
      () => stopped.h.did,
    )

    const waiting = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    })
    await untilStatus(waiting.h, waiting.id, 'needs-you')
    expect(waiting.h.rounds.held()).toBe(1)
  })

  it('Carry on after a Stop reads afresh from what was saved, and goes on with the build it started', async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [read('server.js'), commit(), done()] },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => h.did.filter((d) => d === 'getBuild build-1').length > 0,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    expect(h.started).toHaveLength(1)
  })
})

describe('the round frees its app (F4 Task 6, Decision 5)', () => {
  it('built: once its work has ended, the line starts the next change, with no request', async () => {
    const begun: string[] = []
    const h = harness({
      script: STRAIGHT,
      autoBuild: true,
      ended: (conversation) => line.released(conversation.projectId),
    })
    const conversation = agreed(h)
    h.tokens.put(conversation.id, TOKEN)
    const line: Line = createLine({
      store: h.store,
      hub: h.hub,
      now: () => new Date(),
      begin: (next) => {
        begun.push(next.id)
        h.store.setState(next.id, 'planning')
      },
    })
    const next = h.store.createChange(
      ALICE.id,
      PROJECT.id,
      'Word count',
      'Also a word count.',
    )
    expect(line.join(next)).toBe('waiting')
    h.rounds.start(conversation, TOKEN)
    await untilStatus(h, conversation.id, 'done')
    await until(
      () => begun.length > 0,
      () => begun,
    )
    expect(stateOf(h, conversation.id)).toBe('built')
    expect(begun).toEqual([next.id])
  })
})
