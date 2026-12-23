import { describe, expect, it } from 'vitest'
import { NO_DETAIL } from '../../api/round-state.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { RunDetail } from '../../store/db.js'
import {
  TOKEN,
  ALICE,
  PAGE,
  write,
  read,
  commit,
  done,
  held,
  until,
  harness,
  agreed,
  viewOf,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe("the kind of change: the sensitive fields the round's commits change (F6b Task 8, Decision 8)", () => {
  it("keeps the union over the round's commits, in the platform's order, said from the first commit that names one", async () => {
    const second = held<unknown>()
    const last = held<unknown>()
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit(),
          () => second.promise,
          commit([write('public/post.html', PAGE)]),
          commit([write('public/about.html', PAGE)]),
          () => last.promise,
        ],
      },
      sensitive: (n) => (n === 1 ? ['egress.allow'] : n === 2 ? [] : ['services']),
      autoBuild: true,
    })
    await until(
      () => h.commits.length === 1,
      () => h.did,
    )
    await until(
      () => (viewOf(h, id)?.sensitive ?? []).length > 0,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])
    expect(viewOf(h, id)?.status).toBe('working')
    const told = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(told?.kind === 'state' && told.round?.sensitive).toEqual(['egress.allow'])

    second.resolve(read('server.js'))
    await until(
      () => h.commits.length === 3,
      () => h.did,
    )
    await until(
      () => (viewOf(h, id)?.sensitive ?? []).length === 2,
      () => viewOf(h, id),
    )
    // The platform's order (services before egress.allow), not the order they came in.
    expect(viewOf(h, id)?.sensitive).toEqual(['services', 'egress.allow'])

    last.resolve(done())
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['services', 'egress.allow'])
  })

  it('keeps a field it does not know after the seven, once, and a round with none says none', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit(),
          commit([write('public/post.html', PAGE)]),
          commit([write('public/about.html', PAGE)]),
          done(),
        ],
      },
      sensitive: (n) =>
        n === 1 ? ['quotas', 'blueprint'] : n === 2 ? ['quotas'] : ['ai.models'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['ai.models', 'blueprint', 'quotas'])

    // None, as the platform says it since 1.8.0 (FE-54): nothing against the approved release.
    const plain = await startedRound({
      script: STRAIGHT,
      sinceApproved: () => [],
      autoBuild: true,
    })
    await untilStatus(plain.h, plain.id, 'done')
    expect(viewOf(plain.h, plain.id)?.sensitive).toEqual([])
  })

  it('a round saved before F6b, with no sensitive fields kept, reads as none', () => {
    const h = harness({ script: STRAIGHT })
    const conversation = agreed(h)
    const before: Partial<RunDetail> = { ...NO_DETAIL }
    delete before.sensitive
    h.store.saveRun({
      id: 'run-saved-before-f6b',
      conversationId: conversation.id,
      round: 1,
      step: 'answers',
      moves: 0,
      tries: {},
      status: 'done',
      sessionIds: [],
      model: null,
      last: null,
      sameRefusal: null,
      builder: 'ours',
      place: null,
      detail: before as RunDetail,
    })
    expect(viewOf(h, conversation.id)?.sensitive).toBeNull()
  })

  it('a round begun before the app launched says nothing of the kind, whatever its commits change (the review’s I1)', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => ['services', 'auth.attributes'],
      launchedAt: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })

  it('a project it could not read: nothing said', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => ['egress.allow'],
      launchedAt: () => {
        throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 503)
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })

  it("a later round keeps what this conversation's rounds since launch changed: never under-says (the review's I1)", async () => {
    let launched: string | null = null
    const { h, id, conversation } = await startedRound({
      script: { lead: [commit(), done(), commit(), done(), commit(), done()] },
      sensitive: (n) => (n === 1 ? ['services'] : n === 2 ? ['egress.allow'] : []),
      launchedAt: () => launched,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    // Round 1 began before launch: its starter's fields are launch's, not this change's.
    expect(viewOf(h, id)?.sensitive).toBeNull()

    launched = '2026-09-18T22:30:00.000Z'
    h.rounds.start(h.store.getConversation(id, ALICE.id) ?? conversation, TOKEN)
    await until(
      () => viewOf(h, id)?.round === 2 && viewOf(h, id)?.status === 'done',
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])

    h.rounds.start(h.store.getConversation(id, ALICE.id) ?? conversation, TOKEN)
    await until(
      () => viewOf(h, id)?.round === 3 && viewOf(h, id)?.status === 'done',
      () => viewOf(h, id),
    )
    // Round 3 changed nothing sensitive; the draft still carries round 2's.
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])
  })
})

describe('the kind of change against the release last approved (FE-54; minors m104)', () => {
  it('an addition and its own removal cancel: the newest commit’s change since approval, not the commits added up', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [commit(), commit([write('public/post.html', PAGE)]), done()],
      },
      // The first commit asks for a detail; the second takes it out again ([Leave it out]'s).
      sensitive: () => ['auth.attributes'],
      sinceApproved: (n) => (n === 1 ? ['auth.attributes'] : []),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual([])
  })

  it('in the platform’s order, each once', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => [],
      sinceApproved: () => ['egress.allow', 'quotas', 'services'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['services', 'egress.allow', 'quotas'])
  })

  it('the platform not saying (null: nothing approved yet, or the mock): the commits added up, as before, never under-saying', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => ['egress.allow'],
      sinceApproved: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])
  })

  it('the platform’s null after launch (its gate’s no-baseline asks an administrator) with nothing in the commits: nothing said, never “straight to your students” (the review’s I1)', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sensitive: () => [],
      sinceApproved: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })

  it("a later round's commit replaces an earlier round's word: the draft against the approved release now", async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [commit(), done(), commit(), done()] },
      sensitive: () => ['egress.allow'],
      sinceApproved: (n) => (n === 1 ? ['egress.allow'] : []),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toEqual(['egress.allow'])

    h.rounds.start(h.store.getConversation(id, ALICE.id) ?? conversation, TOKEN)
    await until(
      () => viewOf(h, id)?.round === 2 && viewOf(h, id)?.status === 'done',
      () => viewOf(h, id),
    )
    // Round 2's commit took it out again: nothing against the approved release.
    expect(viewOf(h, id)?.sensitive).toEqual([])
  })

  it('a later round with no commit keeps the newest word of a round since launch; a run saved before FE-54 counts as the commits added up', () => {
    const h = harness({ script: STRAIGHT })
    const conversation = agreed(h)
    const save = (round: number, detail: Partial<RunDetail>) =>
      h.store.saveRun({
        id: `run-${round}`,
        conversationId: conversation.id,
        round,
        step: 'answers',
        moves: 0,
        tries: {},
        status: 'done',
        sessionIds: [],
        model: null,
        last: null,
        sameRefusal: null,
        builder: 'ours',
        place: null,
        detail: { ...NO_DETAIL, launched: true, ...detail } as RunDetail,
      })
    save(1, { sensitive: ['services', 'egress.allow'], sinceApproved: ['egress.allow'] })
    save(2, { sensitive: [] })
    expect(viewOf(h, conversation.id)?.sensitive).toEqual(['egress.allow'])
    // The newest word is the platform's null: the commits added up, every round since launch.
    save(3, { sensitive: ['ai.models'], sinceApproved: null })
    expect(viewOf(h, conversation.id)?.sensitive).toEqual([
      'services',
      'egress.allow',
      'ai.models',
    ])
  })

  it('a round begun before launch still says nothing of the kind', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      sinceApproved: () => ['services'],
      launchedAt: () => null,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.sensitive).toBeNull()
  })
})
