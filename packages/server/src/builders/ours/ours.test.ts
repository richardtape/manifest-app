import { describe, expect, it } from 'vitest'
import { savedBefore } from '../../build/testing/changes.js'
import {
  ALICE,
  TOKEN,
  ask,
  commit,
  done,
  held,
  leadPrompts,
  read,
  startedRound,
  until,
  untilStatus,
  viewOf,
  write,
} from '../../build/testing/harness.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { dumpAll } from '../../store/testing.js'

const STAFF = write('config/staff.json', '{"puids":["ins000001"],"emails":[]}')
const PROPOSED = { changes: [STAFF], summary: 'Only you see every response.' }
const ASK_CWL = {
  move: {
    kind: 'ask_cwl',
    brief: { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c', namedEmails: [] },
  },
}
const READ = "--- server.js\nimport express from 'express'"
const PROPOSAL = "The sign-in specialist's proposal, not yet committed"

describe('ours: what the lead has in mind, from one leg to the next', () => {
  it('a file it read and a proposal are still shown after a pause, and after a Carry on', async () => {
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          ASK_CWL,
          ask('Is a late post still a post?', null),
          new ModelError('MODEL_STALLED'),
          read('routes/weeks.js'),
        ],
        cwl: [PROPOSED],
      },
    })
    await untilStatus(h, id, 'paused')
    h.rounds.answer(conversation, viewOf(h, id)!.questions[0]!.id, 'It is.')
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => leadPrompts(h).length === 6,
      () => h.did,
    )
    for (const prompt of leadPrompts(h).slice(3)) {
      expect(prompt).toContain(READ)
      expect(prompt).toContain(PROPOSAL)
    }
  })

  it('somebody else’s commit: no file is shown as it was, and the proposal still is', async () => {
    const { h } = await startedRound({
      script: { lead: [read('server.js'), ASK_CWL, commit()], cwl: [PROPOSED] },
      tree: (n) => ({ commitSha: `${n}`.repeat(40) }),
      commit: () => {
        throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
    })
    await until(
      () => leadPrompts(h).length === 4,
      () => h.did,
    )
    expect(leadPrompts(h)[2]).toContain(READ)
    expect(leadPrompts(h)[3]).not.toContain(READ)
    expect(leadPrompts(h)[3]).toContain(PROPOSAL)
  })

  it('files found already as proposed settle the proposal, though nothing landed', async () => {
    const { h } = await startedRound({
      script: { lead: [ASK_CWL, commit([STAFF])], cwl: [PROPOSED] },
      commit: () => {
        throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 409)
      },
    })
    await until(
      () => leadPrompts(h).length === 3,
      () => h.did,
    )
    expect(leadPrompts(h)[2]).not.toContain(PROPOSAL)
    expect(leadPrompts(h)[2]).toContain("The sign-in specialist's proposal is committed.")
  })
})

describe('ours: its limits', () => {
  it('a third same refusal asks, two of them from before a restart', async () => {
    const { h, id } = savedBefore(
      { script: { lead: [done()] } },
      'Nothing is committed yet in this round: write the pages as commits first, then answer done.',
    )
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(leadPrompts(h)).toHaveLength(1)
    expect(leadPrompts(h)[0]).toContain('Your last move (read): Read server.js.')
    expect(h.store.latestRun(id)).toMatchObject({ moves: 13, sameRefusal: { count: 3 } })
  })

  it('an answer that is no move costs one, and a message shown with it is still unread', async () => {
    const first = held<unknown>()
    const { h, id, conversation } = await startedRound({
      script: { lead: [() => first.promise, new ModelError('MODEL_ANSWER_INVALID')] },
    })
    await until(
      () => leadPrompts(h).length === 1,
      () => h.did,
    )
    h.rounds.message(conversation, 'And the count, please.')
    first.resolve(read('server.js'))
    await until(
      () => leadPrompts(h).length === 3,
      () => h.did,
    )
    expect(leadPrompts(h)[1]).toContain('- "And the count, please."')
    expect(leadPrompts(h)[2]).toContain('- "And the count, please."')
    expect(h.store.latestRun(id)).toMatchObject({
      moves: 2,
      last: { kind: 'answer' },
      detail: { heard: 0 },
    })
  })

  it('only spaces, which its schema lets through, are taken as they always were', async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          commit(undefined, { line: ' ', account: ' ' }),
          done('The pages are written.', null, ' '),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.store.latestRun(id)?.detail).toMatchObject({
      account: '',
      committed: [{ account: '' }],
    })
  })

  it('a conflict costs no move, and leaves no row for the move', async () => {
    const { h, id } = await startedRound({
      script: { lead: [read('server.js'), commit()] },
      commit: () => {
        throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
    })
    await until(
      () => leadPrompts(h).length === 3,
      () => h.did,
    )
    const run = h.store.latestRun(id)!
    expect(run).toMatchObject({ moves: 1, last: { kind: 'commit' }, sameRefusal: null })
    const moves = h.store
      .listTrace(run.id)
      .map(({ entry }) => entry as { kind: string; move?: string })
      .filter(({ kind }) => kind === 'move')
    expect(moves).toEqual([{ kind: 'move', move: 'read', verdict: 'ran' }])
    expect(dumpAll(h.file)['runs']).toContain('Writing the page students post on.')
  })
})
