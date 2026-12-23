import { describe, expect, it } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import {
  TOKEN,
  ALICE,
  SANDBOX,
  commit,
  done,
  viewOf,
  stateOf,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('m55: a deploy cut before it answered', () => {
  it('Carry on adopts the instance it made on the draft address, and never deploys the release again', async () => {
    const MADE = {
      id: 'instance-9',
      releaseId: 'release-1',
      state: 'healthy' as const,
      serving: true,
    }
    let made = false
    const { h, id } = await startedRound({
      script: { lead: [commit(), done()] },
      deploy: (_releaseId, n) => {
        // The platform made it; our deadline cut the answer.
        made = true
        if (n === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return { id: `instance-${n}`, releaseId: 'release-1', state: 'healthy' }
      },
      listInstances: () => (made ? [MADE] : []),
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(1)
    expect(h.outputs).toEqual(['instance-9'])
  })

  it('none made: Carry on deploys it', async () => {
    let tries = 0
    const { h, id } = await startedRound({
      script: { lead: [commit(), done()] },
      deploy: () => {
        // Its first try made nothing, so the harness counts no instance: count the tries here.
        if (++tries === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return { id: `instance-${tries}`, releaseId: 'release-1', state: 'healthy' }
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(2)
  })
})

describe("the draft's sign-in starts (FE-37, found by Rich's click)", () => {
  it('Checking it answers also sees sign-in start: refused is needs you, waiting on Manifest, with a reference, never built; Carry on checks again', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      signIn: (n) => (n === 1 ? 'refused' : 'ok'),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'SIGN_IN_REFUSED' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(h.did).toContain(`signIn ${SANDBOX.url}`)
    expect(stateOf(h, id)).not.toBe('built')
    expect(h.ended).toEqual([])

    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(stateOf(h, id)).toBe('built')
    expect(h.did.filter((d) => d.startsWith('signIn'))).toHaveLength(2)
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('a sign-in it cannot judge (no redirect to the IdP, or our own fetch failing) never holds the round', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      signIn: () => 'unknown',
    })
    await untilStatus(h, id, 'done')
    expect(stateOf(h, id)).toBe('built')
    // Said in the trace, so a check that can never reach the draft is seen, not silent.
    const traced = h.store
      .listTrace(h.store.latestRun(id)!.id)
      .map((t) => t.entry as { operation?: string; code?: string | null })
      .filter((e) => e.operation === 'signIn')
    expect(traced).toEqual([expect.objectContaining({ code: 'SIGN_IN_UNKNOWN' })])
  })
})
