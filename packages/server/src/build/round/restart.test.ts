import { describe, expect, it } from 'vitest'
import {
  NEW_TOKEN,
  ALICE,
  read,
  commit,
  done,
  ask,
  until,
  harness,
  agreed,
  viewOf,
  leadPrompts,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('a restart (Review Focus 3)', () => {
  it('a working run is interrupted at boot; Carry on with a new token re-reads the build it started, and never builds that commit again', async () => {
    const first = await startedRound({ script: STRAIGHT })
    await until(
      () => first.h.started.length === 1,
      () => first.h.did,
    )
    // The process ends: a new server over the same file, with the same platform.
    const second = harness(
      { script: { lead: [] }, sessionIds: 'after' },
      first.h.file,
      first.h.store,
    )
    second.started.push(...first.h.started)
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, first.id)?.status).toBe('interrupted')
    // A restart under its work: a problem of ours, said with a reference (m12).
    expect(viewOf(second, first.id)?.forgotten).toBe(false)
    expect(second.store.getConversation(first.id, ALICE.id)?.state).toBe('building')

    second.buildStatus.set('build-1', 'succeeded')
    second.rounds.carryOn(second.store.getConversation(first.id, ALICE.id)!, NEW_TOKEN)
    await untilStatus(second, first.id, 'done')
    expect(second.did).toContain('getBuild build-1')
    expect(second.did.filter((d) => d.startsWith('startBuild'))).toEqual([])
    expect(second.releasesMade).toEqual([
      { buildId: 'build-1', summary: expect.any(String) },
    ])
    // The session before the restart is ended by its id, before a new one is started with the
    // new token; that one is ended when the round is built.
    expect(second.ended).toEqual(['session-1', 'after-1'])
    const did = second.did
    expect(did.indexOf('endAgentSession session-1')).toBeLessThan(
      did.findIndex((d) => d.startsWith('startAgentSession')),
    )
    expect(second.sessionStarts[0]?.token).toBe(NEW_TOKEN)
    expect(second.store.latestRun(first.id)?.sessionIds).toEqual(['session-1', 'after-1'])
  })

  it("W8: interrupted after a commit, Carry on's first move still says what this round committed (kept with the run)", async () => {
    const first = await startedRound({
      script: { lead: [read('server.js'), commit(), read('routes/weeks.js')] },
    })
    // The fourth move is asked, and never answered: the server ends there.
    await until(
      () => leadPrompts(first.h).length === 4,
      () => first.h.did,
    )
    const second = harness(
      { script: { lead: [] }, sessionIds: 'after' },
      first.h.file,
      first.h.store,
    )
    second.rounds.interruptedOnBoot()
    second.rounds.carryOn(second.store.getConversation(first.id, ALICE.id)!, NEW_TOKEN)
    await until(
      () => leadPrompts(second).length === 1,
      () => second.did,
    )
    expect(leadPrompts(second)[0]).toMatch(/What you have committed this round/)
    expect(leadPrompts(second)[0]).toMatch(
      /^- c100000: One page listing the weeks \(public\/weeks\.html\)$/m,
    )
  })

  it('reaching the front of the line with no token held (withoutToken): interrupted, marked forgotten, since no work was under way (m12)', () => {
    const h = harness({ script: { lead: [] } })
    const conversation = agreed(h)
    h.rounds.withoutToken(conversation)
    expect(viewOf(h, conversation.id)).toMatchObject({
      status: 'interrupted',
      forgotten: true,
    })
  })

  it('m56: a conversation left agreed with no run (a crash between the Yes and its start) is interrupted at a restart, and Carry on starts it', async () => {
    const first = harness({ script: { lead: [] } })
    const conversation = agreed(first)
    const second = harness(
      { script: { lead: [commit(), done()] }, autoBuild: true },
      first.file,
      first.store,
    )
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, conversation.id)).toMatchObject({
      status: 'interrupted',
      forgotten: true,
    })
    expect(second.store.getConversation(conversation.id, ALICE.id)?.state).toBe(
      'building',
    )
    second.tokens.put(conversation.id, NEW_TOKEN)
    second.rounds.carryOn(
      second.store.getConversation(conversation.id, ALICE.id)!,
      NEW_TOKEN,
    )
    await untilStatus(second, conversation.id, 'done')
  })

  it('m56: one agreed whose round is working is a restart under its work, once', () => {
    const h = harness({ script: { lead: [] } })
    const conversation = agreed(h)
    h.store.saveRun({
      id: 'run-1',
      conversationId: conversation.id,
      round: 1,
      step: 'pages',
      moves: 0,
      tries: { build: 0, draft: 0, conflict: 0 },
      status: 'working',
      sessionIds: [],
      model: null,
      last: null,
      sameRefusal: null,
      builder: 'ours',
      place: null,
      detail: null,
    })
    const second = harness({ script: { lead: [] } }, h.file, h.store)
    second.rounds.interruptedOnBoot()
    expect(second.store.listRuns(conversation.id)).toHaveLength(1)
    expect(viewOf(second, conversation.id)).toMatchObject({ status: 'interrupted' })
  })

  it('a forgotten run that carried on and was working at a restart is a restart under its work: not forgotten (m12)', () => {
    const h = harness({ script: { lead: [] } })
    const conversation = agreed(h)
    h.rounds.withoutToken(conversation)
    h.store.saveRun({ ...h.store.latestRun(conversation.id)!, status: 'working' })
    const second = harness({ script: { lead: [] } }, h.file, h.store)
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, conversation.id)).toMatchObject({
      status: 'interrupted',
      forgotten: false,
    })
  })

  it('a paused run is interrupted at boot too, and its conversation is building again', async () => {
    const first = await startedRound({
      script: { lead: [ask('Is a late post still a post?', null)] },
    })
    await untilStatus(first.h, first.id, 'paused')
    const second = harness({ script: { lead: [] } }, first.h.file, first.h.store)
    second.rounds.interruptedOnBoot()
    expect(viewOf(second, first.id)?.status).toBe('interrupted')
    expect(second.store.getConversation(first.id, ALICE.id)?.state).toBe('building')
  })
})

describe('the store is enough (a reconnect, or a restart)', () => {
  it("the round's view is folded from the store alone, and says nothing before a round", async () => {
    const h = harness({ script: STRAIGHT })
    const conversation = agreed(h)
    expect(viewOf(h, conversation.id)).toBeNull()
  })
})
