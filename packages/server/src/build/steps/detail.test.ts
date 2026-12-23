import { describe, expect, it } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import {
  TOKEN,
  ALICE,
  BASE,
  EXPLAINED,
  commit,
  done,
  until,
  type Script,
  type H,
  viewOf,
  stepOf,
  startedRound,
  untilStatus,
} from '../testing/harness.js'

describe('a new detail about the people who sign in (F6b Task 9, Decision 9)', () => {
  const C1 = 'c1'.padEnd(40, '0')
  const ASKED = {
    commitSha: C1,
    attributes: ['ubcEduCwlPuid', 'mail', 'eduPersonAffiliation', 'givenName', 'sn'],
  }
  const REGISTERED = ['ubcEduCwlPuid', 'mail', 'eduPersonAffiliation', 'givenName']
  /** As measured on 7100 (S1: M1): the code in machineDetail, the attributes only in free text. */
  const REASON = (named: string) =>
    `SPEC_ATTRIBUTE_NOT_REGISTERED: manifest.yaml asks for 1 CWL attribute(s) UBC IAM did not register for 'reading-responses': ${named}. Registered: eduPersonAffiliation, givenName, mail, ubcEduCwlPuid.`
  const lead: Script = {
    lead: [commit(), done(), commit(), done()],
    explaining: [EXPLAINED, EXPLAINED],
  }
  async function refuse(h: H, n: number, detail: Record<string, unknown>) {
    await until(
      () => h.started.length === n,
      () => h.did,
    )
    h.buildStatus.set(`build-${n}`, 'failed')
    h.emit('build.failed', { buildId: `build-${n}`, ...detail })
  }

  it('stops at once after one build, needing them: what the manifest asks that production has not registered', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
    // Never three tries: no retry can pass, so the lead is not asked to fix it, nor anything built again.
    expect(h.started).toHaveLength(1)
    expect(h.commits).toHaveLength(1)
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
    expect(h.did).toContain(`getSpec ${TOKEN.slice(0, 10)}`)
    expect(h.did).toContain(`getLaunchRecords ${TOKEN.slice(0, 10)}`)
  })

  it('after an ordinary failed try in the same leg, the stop clears that try’s note (minors m100)', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, { code: 'BUILD_FAILED', reason: 'npm ci failed' })
    await until(
      () => stepOf(h, id, 'build')?.note === EXPLAINED.note,
      () => viewOf(h, id),
    )
    await refuse(h, 2, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await untilStatus(h, id, 'needs-you')
    // (Its details are read at the first commit, so this second build names none.)
    expect(viewOf(h, id)?.needs?.kind).toBe('detail')
    expect(stepOf(h, id, 'build')?.note).toBeNull()
  })

  it('never from the free-text reason: a reason naming another detail changes nothing', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, {
      code: 'SPEC_ATTRIBUTE_NOT_REGISTERED',
      reason: REASON('eduPersonAffiliation, givenName'),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
  })

  it('a manifest read at another commit, or reads refused: it still stops at once, naming no detail', async () => {
    const elsewhere = await startedRound({
      script: lead,
      asked: () => ({ ...ASKED, commitSha: 'f'.repeat(40) }),
      registered: () => REGISTERED,
    })
    await refuse(elsewhere.h, 1, {
      code: 'SPEC_ATTRIBUTE_NOT_REGISTERED',
      reason: REASON('sn'),
    })
    await untilStatus(elsewhere.h, elsewhere.id, 'needs-you')
    expect(viewOf(elsewhere.h, elsewhere.id)?.needs).toEqual({
      kind: 'detail',
      details: [],
    })

    const refused = await startedRound({
      script: lead,
      asked: () => {
        throw new PlatformRefusal('FORBIDDEN', 403)
      },
      registered: () => REGISTERED,
    })
    await refuse(refused.h, 1, {
      code: 'SPEC_ATTRIBUTE_NOT_REGISTERED',
      reason: REASON('sn'),
    })
    await untilStatus(refused.h, refused.id, 'needs-you')
    expect(viewOf(refused.h, refused.id)?.needs).toEqual({ kind: 'detail', details: [] })
    expect(refused.h.started).toHaveLength(1)
  })

  it('carried on from it, or from a Stop after it, the round builds anew: never the failed build read again as a try (the review’s M2)', async () => {
    // As the platform's tree: its head is the last commit made (a resume builds what it reads).
    let head = BASE
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
      commit: (n) => void (head = `c${n}`.padEnd(40, '0')),
      tree: () => ({ commitSha: head }),
    })
    await refuse(h, 1, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    // Built again, as it was: UBC may have agreed meanwhile.
    await until(
      () => h.started.length === 2,
      () => ({ view: viewOf(h, id), did: h.did }),
    )
    expect(h.commits).toHaveLength(1)
    await refuse(h, 2, { code: 'SPEC_ATTRIBUTE_NOT_REGISTERED', reason: REASON('sn') })
    await until(
      () => viewOf(h, id)?.status === 'needs-you' && h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
    expect(stepOf(h, id, 'build')?.tries).toBe(0)

    // Stopped (as [Leave it out] does), then carried on: built anew again.
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    await untilStatus(h, id, 'stopped')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => h.started.length === 3,
      () => ({ view: viewOf(h, id), did: h.did }),
    )
    expect(h.commits).toHaveLength(1)
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
  })

  it('a refusal missed on the stream, found by reading the build: still the new detail at once, from the two reads (the review’s M1)', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.watches.at(-1)!.handlers.reconnected()
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'detail', details: ['sn'] })
    expect(h.started).toHaveLength(1)
    expect(h.commits).toHaveLength(1)
    expect(stepOf(h, id, 'build')?.tries).toBe(0)
  })

  it('a failure read from the build while every detail asked is registered: a try, as before', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => [...REGISTERED, 'sn'],
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.watches.at(-1)!.handlers.reconnected()
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.tries).toBe(1)
  })

  it('any other failed build is still a try, the lead asked to fix it (Decision 7)', async () => {
    const { h, id } = await startedRound({
      script: lead,
      asked: () => ASKED,
      registered: () => REGISTERED,
    })
    await refuse(h, 1, { code: 'BUILD_FAILED', reason: 'npm ci failed' })
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(stepOf(h, id, 'build')?.tries).toBe(1)
    expect(h.did).not.toContain(`getSpec ${TOKEN.slice(0, 10)}`)
  })
})
