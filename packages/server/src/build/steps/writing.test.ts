import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { dumpAll } from '../../store/testing.js'
import {
  TOKEN,
  ALICE,
  BASE,
  PAGE,
  read,
  commit,
  done,
  until,
  viewOf,
  stepOf,
  leadPrompts,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('m204: a commit that landed with its answer lost', () => {
  it('its recommit, refused as leaving every file as it was while the head has moved since the round last knew it, counts as landed: done ends the round', async () => {
    const { h, id } = await startedRound({
      script: { lead: [commit(), commit(), done()] },
      tree: (n) => ({ commitSha: (n === 1 ? 'a' : 'b').repeat(40) }),
      commit: (n) => {
        // The platform wrote the first; its answer never reached us.
        if (n === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        if (n === 2) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'unreachable', what: 'platform' })
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.attempts).toHaveLength(2)
    // Kept with the run as the lead's, at the head it found.
    expect(h.store.latestRun(id)?.detail?.committed).toEqual([
      expect.objectContaining({ sha: 'b'.repeat(40) }),
    ])
    expect(h.started.map((build) => build.commitSha)).toEqual(['b'.repeat(40)])
  })

  it('refused so with the head where the round last knew it, nothing landed: done is still sent back', async () => {
    const { h } = await startedRound({
      script: { lead: [commit(), done()] },
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length >= 3,
      () => h.did,
    )
    expect(leadPrompts(h)[2]).toContain(
      'Nothing is committed yet in this round: write the pages as commits first, then answer done.',
    )
  })
})

describe('someone else changed the app (SOURCE_CONFLICT)', () => {
  it('the tree is read again, and the lead redoes its commit on the new base; three is needs you', async () => {
    const { h, id } = await startedRound({
      script: { lead: [commit(), commit(), commit()] },
      tree: (n) => ({ commitSha: `${n}`.repeat(40) }),
      commit: () => {
        throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'conflict' })
    // Rich: a conflict is no try on the pages; the person sees nothing unless it is three.
    expect(stepOf(h, id, 'pages')?.tries).toBe(0)
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(h.trees()).toBe(3)
    expect(h.attempts.map((c) => c.baseCommit)).toEqual([
      '1'.repeat(40),
      '2'.repeat(40),
      '3'.repeat(40),
    ])
    expect(leadPrompts(h)[1]).toMatch(/someone else changed/i)
  })

  it('W8: after it, no file is shown as it was (none is as it is now) until it is read again; a commit before it is still said', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [read('server.js'), commit(), commit(), read('routes/weeks.js'), done()],
      },
      tree: (n) => ({ commitSha: `${n}`.repeat(40) }),
      commit: (n) => {
        if (n === 2) throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    // Before it: the file read, and the page committed.
    expect(prompts[2]).toContain('--- server.js')
    expect(prompts[2]).toContain(`--- public/weeks.html\n${PAGE}`)
    // After it: neither, though the commit before it is still in the app, and said.
    expect(prompts[3]).toMatch(/someone else changed/i)
    expect(prompts[3]).not.toContain('--- server.js')
    expect(prompts[3]).not.toContain('--- public/weeks.html')
    expect(prompts[3]).toMatch(
      /^- c100000: One page listing the weeks \(public\/weeks\.html\)$/m,
    )
    // Read again, it is shown again.
    expect(prompts[4]).toContain('--- routes/weeks.js')
  })
})

describe('m19: the platform’s passing git failure (SOURCE_GIT_FAILED: “retry once”)', () => {
  const GIT_FAILED = () => new PlatformRefusal('SOURCE_GIT_FAILED', 409)

  it('a file read failing once is asked once more: the round carries on, no card', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      fileRead: (path, n) => {
        if (path === 'package.json' && n === 1) throw GIT_FAILED()
      },
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.needs).toBeNull()
    expect(
      h.did.filter((d) => d === 'getFile package.json').length,
    ).toBeGreaterThanOrEqual(2)
  })

  it('the tree failing once is asked once more: the round carries on, no card', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      tree: (n) => {
        if (n === 1) throw GIT_FAILED()
        return { commitSha: BASE }
      },
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.needs).toBeNull()
  })

  it('failing again is the platform’s: needs you, with a reference, after two reads and no third', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw GIT_FAILED()
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'SOURCE_GIT_FAILED' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(h.did.filter((d) => d.startsWith('getTree'))).toHaveLength(2)
  })

  it("FE-30: the platform's request id is kept beside the reference, and nothing else of it", async () => {
    const ID = '1f758a00-2575-409b-bf48-dfbc4218b118'
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('SOURCE_GIT_FAILED', 409, ID)
      },
    })
    await untilStatus(h, id, 'needs-you')
    const reference = viewOf(h, id)?.reference
    expect(reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({
        reference,
        code: 'SOURCE_GIT_FAILED',
        place: 'server',
        platform_request_id: ID,
      }),
    ])
  })

  it("m125: a start the platform refused as the model's keeps its request id beside the reference", async () => {
    const ID = '1f758a00-2575-409b-bf48-dfbc4218b118'
    const { h, id } = await startedRound({
      script: STRAIGHT,
      startRefused: new ModelError('MODEL_NOT_AVAILABLE', 503, null, ID),
    })
    await untilStatus(h, id, 'needs-you')
    const reference = viewOf(h, id)?.reference
    expect(reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({ reference, platform_request_id: ID }),
    ])
  })

  it('a commit is never asked again (a write has its own dry run and key)', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      commit: (n) => {
        if (n === 1) throw GIT_FAILED()
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'SOURCE_GIT_FAILED' })
    expect(h.attempts).toHaveLength(1)
  })
})
