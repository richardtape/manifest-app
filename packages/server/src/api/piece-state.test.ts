import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from '../store/db.js'
import { scratchDir } from '../store/testing.js'
import { pieceOf, type Asked } from './piece-state.js'

/**
 * F4 DECISION 6: EACH CHANGE IS ONE `asked` MESSAGE, and a conversation's piece of work is their
 * fold, as F2 folds the intake: a reconnect or a restart rebuilds it from the store alone.
 */
const ALICE = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  displayName: 'Alice',
  email: 'alice@example.test',
}
const PROJECT = '22222222-2222-4222-8222-222222222222'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function fresh(): Store {
  const { dir, remove } = scratchDir()
  const store = openStore(join(dir, 'app.sqlite'))
  cleanups.push(() => {
    store.close()
    remove()
  })
  store.rememberPerson(ALICE)
  return store
}

const asked = (change: number, words: string, fix: Asked['fix'] = null): Asked => ({
  kind: 'asked',
  change,
  words,
  fix,
})

describe('pieceOf', () => {
  it('a first conversation, with nothing asked since, is its first piece', () => {
    const store = fresh()
    const first = store.createConversation(ALICE.id, 'A page for readings.')
    store.addMessage(first.id, 'we', { kind: 'skip' })
    expect(pieceOf(store, first.id)).toEqual({
      kind: 'first',
      change: 0,
      asked: [],
      incidentId: null,
      environment: null,
      dryRun: null,
      outage: null,
      loadRehearsal: null,
      stopped: null,
      attribute: null,
    })
  })

  it('a change is its latest number, with every word asked for it in order; earlier changes are done', () => {
    const store = fresh()
    const c = store.createChange(
      ALICE.id,
      PROJECT,
      'Word count',
      'Also show a word count',
    )
    store.addMessage(c.id, 'person', asked(1, 'Also show a word count'))
    store.addMessage(c.id, 'person', {
      kind: 'message',
      round: 1,
      text: 'Bigger, please',
    })
    store.addMessage(c.id, 'person', asked(2, 'Now a bigger title'))
    store.addMessage(c.id, 'person', asked(2, 'And bold'))
    expect(pieceOf(store, c.id)).toEqual({
      kind: 'change',
      change: 2,
      asked: ['Now a bigger title', 'And bold'],
      incidentId: null,
      environment: null,
      dryRun: null,
      outage: null,
      loadRehearsal: null,
      stopped: null,
      attribute: null,
    })
  })

  it("a fix carries the incident's id, and our words", () => {
    const store = fresh()
    const c = store.createChange(ALICE.id, PROJECT, 'It didn’t start', 'ours')
    store.addMessage(
      c.id,
      'we',
      asked(1, 'It didn’t start on the trying-out address', { incidentId: 'incident-1' }),
    )
    expect(pieceOf(store, c.id)).toEqual({
      kind: 'fix',
      change: 1,
      asked: ['It didn’t start on the trying-out address'],
      incidentId: 'incident-1',
      // F4's fixes name no address: every one was the trying-out address's (F5 Decision 13).
      environment: 'staging',
      dryRun: null,
      outage: null,
      loadRehearsal: null,
      stopped: null,
      attribute: null,
    })
  })

  it('a fix for the live address says so: the incident is read where it happened (F5 Decision 13)', () => {
    const store = fresh()
    const c = store.createChange(ALICE.id, PROJECT, 'It didn’t start', 'ours')
    store.addMessage(
      c.id,
      'we',
      asked(1, 'It didn’t start on the live address', {
        incidentId: 'incident-2',
        environment: 'production',
      }),
    )
    expect(pieceOf(store, c.id)).toEqual({
      kind: 'fix',
      change: 1,
      asked: ['It didn’t start on the live address'],
      incidentId: 'incident-2',
      environment: 'production',
      dryRun: null,
      outage: null,
      loadRehearsal: null,
      stopped: null,
      attribute: null,
    })
  })

  it("a dry run's fix carries what it saw, on the live setup, and no incident (F5 Task 7)", () => {
    const store = fresh()
    const c = store.createChange(ALICE.id, PROJECT, 'The dry run', 'ours')
    const dryRun = {
      rehearsalId: 'rehearsal-1',
      signInStatus: null,
      attributesReleased: [],
      attributesAsked: ['mail'],
    }
    store.addMessage(c.id, 'we', {
      kind: 'asked',
      change: 1,
      words: 'The dry run didn’t sign anyone in',
      fix: { dryRun },
    })
    expect(pieceOf(store, c.id)).toEqual({
      kind: 'fix',
      change: 1,
      asked: ['The dry run didn’t sign anyone in'],
      incidentId: null,
      environment: 'production',
      dryRun,
      outage: null,
      loadRehearsal: null,
      stopped: null,
      attribute: null,
    })
  })

  it("an outage's fix is the live address's, carries its two moments, and no incident (F6 Decision 9)", () => {
    const store = fresh()
    const c = store.createChange(ALICE.id, PROJECT, 'Your students', 'ours')
    const outage = { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' }
    store.addMessage(c.id, 'we', {
      kind: 'asked',
      change: 1,
      words: "Your students couldn't reach it",
      fix: { outage },
    } satisfies Asked)
    expect(pieceOf(store, c.id)).toEqual({
      kind: 'fix',
      change: 1,
      asked: ["Your students couldn't reach it"],
      incidentId: null,
      environment: 'production',
      dryRun: null,
      outage,
      loadRehearsal: null,
      stopped: null,
      attribute: null,
    })
  })

  it("m280: a load rehearsal's fix is the trying-out address's, carries its run and the platform's reason, and no incident", () => {
    const store = fresh()
    const c = store.createChange(ALICE.id, PROJECT, 'The test', 'ours')
    const loadRehearsal = {
      loadRehearsalId: 'load-1',
      reason: '66.6% of requests were answered (12990 of 19500); the mark is 99%',
    }
    store.addMessage(c.id, 'we', {
      kind: 'asked',
      change: 1,
      words: 'The test with everyone at once didn’t keep up',
      fix: { loadRehearsal },
    } satisfies Asked)
    expect(pieceOf(store, c.id)).toEqual({
      kind: 'fix',
      change: 1,
      asked: ['The test with everyone at once didn’t keep up'],
      incidentId: null,
      environment: 'staging',
      dryRun: null,
      outage: null,
      loadRehearsal,
      stopped: null,
      attribute: null,
    })
    // A change asked after it carries none.
    store.addMessage(c.id, 'person', asked(2, 'Now a bigger title'))
    expect(pieceOf(store, c.id)).toMatchObject({ change: 2, loadRehearsal: null })
  })

  it('m167: a change from [Take it out] carries the attribute it stops asking UBC for, by its name, with their further words; a change asked after it carries none', () => {
    const store = fresh()
    const c = store.createChange(ALICE.id, PROJECT, 'Stop asking UBC', 'ours')
    const words = 'Stop asking UBC for their first name: nothing in the app uses it.'
    store.addMessage(c.id, 'person', {
      ...asked(1, words),
      attribute: { name: 'givenName' },
    } satisfies Asked)
    store.addMessage(c.id, 'person', asked(1, 'And keep their last name'))
    expect(pieceOf(store, c.id)).toEqual({
      kind: 'change',
      change: 1,
      asked: [words, 'And keep their last name'],
      incidentId: null,
      environment: null,
      dryRun: null,
      outage: null,
      loadRehearsal: null,
      stopped: null,
      attribute: 'givenName',
    })
    store.addMessage(c.id, 'person', asked(2, 'Now a bigger title'))
    expect(pieceOf(store, c.id)).toMatchObject({ change: 2, attribute: null })
  })
})
