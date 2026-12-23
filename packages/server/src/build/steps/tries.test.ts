import { describe, expect, it } from 'vitest'
import {
  TOKEN,
  ALICE,
  WORDS,
  LOG,
  EXPLAINED,
  read,
  commit,
  done,
  until,
  type Script,
  type H,
  viewOf,
  stepOf,
  stateOf,
  said,
  leadPrompts,
  startedRound,
  untilStatus,
} from '../testing/harness.js'

describe('three tries, then ask (Decision 7)', () => {
  const failing: Script = {
    lead: [commit(), done(), commit(), done(), commit(), done(), commit(), done()],
    explaining: [EXPLAINED, EXPLAINED, EXPLAINED],
  }

  async function failBuild(h: H, n: number) {
    await until(
      () => h.started.length === n,
      () => h.did,
    )
    h.buildStatus.set(`build-${n}`, 'failed')
    h.emit('build.failed', { buildId: `build-${n}`, reason: 'npm ci failed' })
  }

  it("W8 (the review's I1): sent back by a failed build, the lead is told what failed after its commits until one lands, and a done before then says so", async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          commit(),
          done(),
          read('routes/weeks.js'),
          done(),
          commit(),
          done(),
        ],
        explaining: [EXPLAINED],
      },
    })
    await failBuild(h, 1)
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    const prompts = leadPrompts(h)
    // After the read that follows the failure: still said, below what it committed.
    expect(prompts[4]).toMatch(/What you have committed this round/)
    expect(prompts[4]).toMatch(
      /^Since your last commit, this failed, and nothing is committed after it:$/m,
    )
    expect(prompts[4]).toContain('Building it failed.')
    // A done before a commit lands is told why, never "nothing is committed yet".
    expect(prompts[5]).toContain(
      'Nothing is committed since it failed: fix it with a commit, then answer done.',
    )
    expect(prompts[5]).not.toContain('Nothing is committed yet in this round')
    // A commit landed: the failure leaves the view.
    expect(prompts[6]).not.toMatch(/Since your last commit, this failed/)
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
  })

  it("W8 (the review's I1): Carry on after three failed builds tells the lead what failed last, though its last move is none", async () => {
    const { h, id } = await startedRound({ script: failing })
    await failBuild(h, 1)
    await failBuild(h, 2)
    await failBuild(h, 3)
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => leadPrompts(h).length >= 7,
      () => h.did,
    )
    const after = leadPrompts(h)[6]!
    expect(after).toContain('Your last move: none yet.')
    expect(after).toMatch(
      /^Since your last commit, this failed, and nothing is committed after it:$/m,
    )
    expect(after).toContain('Building it failed.')
    await until(
      () => h.started.length === 4,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-4' })
    await untilStatus(h, id, 'done')
  })

  it('three failed builds: needs you, with the note, the tries, the exact words, and whether anything is serving', async () => {
    const { h, id } = await startedRound({ script: failing })
    await failBuild(h, 1)
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    // The explaining agent's sentence is the one line in the conversation.
    expect(said(h, id).filter((m) => m.kind === 'explained')).toEqual([
      { from: 'we', kind: 'explained', round: 1, step: 'build', ...EXPLAINED },
    ])
    expect(stepOf(h, id, 'build')).toMatchObject({ tries: 1, note: EXPLAINED.note })
    // The lead was given the platform's words and the explanation.
    expect(leadPrompts(h)[2]).toContain('npm error Missing: marked@14.1.0 from lock file')
    expect(leadPrompts(h)[2]).toContain(EXPLAINED.sentence)

    await failBuild(h, 2)
    await failBuild(h, 3)
    await untilStatus(h, id, 'needs-you')
    const view = viewOf(h, id)!
    expect(view.needs).toEqual({ kind: 'tries', step: 'build', servingBefore: false })
    expect(view.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(stepOf(h, id, 'build')).toMatchObject({
      state: 'halted',
      tries: 3,
      note: EXPLAINED.note,
      exact: expect.arrayContaining([LOG[1]]),
    })
    expect(stateOf(h, id)).toBe('building')
    // The session is kept for Try a different way: never a new one without asking.
    expect(h.ended).toEqual([])

    // Try a different way: the count starts again, and the lead is told what failed.
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN, 'different')
    await until(
      () => h.started.length === 4,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
    const after = leadPrompts(h)[6]!
    expect(after).toMatch(/trying a different way/i)
    // A later round of a first build still shows what they first wrote.
    expect(after).toContain(
      `What they first wrote, in their words. Where the plan differs, the plan wins, and what the plan leaves out was left out on purpose:\n${WORDS}\n`,
    )
    expect(after.match(/could not be put together/g)?.length).toBeGreaterThanOrEqual(3)
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('a failed draft: the incident is read, the lead is given its words and its prompt, and the step says it failed', async () => {
    let failures = 1
    const { h, id } = await startedRound({
      script: { lead: [commit(), done(), commit(), done()], explaining: [EXPLAINED] },
      deploy: (releaseId, n) => ({
        id: `instance-${n}`,
        releaseId,
        state: failures-- > 0 ? 'failed' : 'healthy',
      }),
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'draft')).toMatchObject({ tries: 1, note: EXPLAINED.note })
    const prompt = leadPrompts(h)[2]!
    expect(prompt).toContain('ERR_MODULE_NOT_FOUND')
    expect(prompt).toContain('The app could not start: a module it imports is missing.')
    expect(viewOf(h, id)?.draft).toMatchObject({ lastAttempt: 'failed', serving: false })
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.draft).toMatchObject({ lastAttempt: 'healthy', serving: true })
  })
})
