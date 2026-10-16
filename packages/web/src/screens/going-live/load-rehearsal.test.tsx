// @vitest-environment jsdom
import type { Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'
import {
  forgetLoadRehearsals,
  LoadRehearsal,
  loadRehearsalRow,
} from './load-rehearsal.js'

/**
 * M280, A TEST WITH EVERYONE AT ONCE (the platform's load rehearsal, contract 1.10.0; Rich's words of 2026-10-16, manifest
 * `c3c25955`): its row, read from the checklist item alone, as the dry run's is. Since B's Task 6 (`30aa352`) a large
 * course's or a public app's item is `unmet` until a run of the version on trying-out passes: **theirs to start once a
 * version is there**, and nothing to press otherwise. The press itself is `load-rehearsal-press.test.tsx`'s.
 */
const g = words.goingLive
const STATES = ['met', 'unmet', 'not_built'] as const
const item = (
  state: Schemas['LaunchReadinessItem']['state'],
): Schemas['LaunchReadinessItem'] => ({
  id: 'load-rehearsal',
  title: 'Load rehearsal passed',
  owner: 'Manifest',
  blocking: true,
  state,
  why: 'An app for a large course is rehearsed before launch: this app has not been rehearsed yet (runLoadRehearsal).',
  since: null,
})

afterEach(() => {
  cleanup()
  forgetLoadRehearsals()
})

/**
 * Nothing is pressed here: a platform or a server asked anything fails the test, but the one read a row with its press
 * makes, for a run already under way (none).
 */
const untouchable = new Proxy(
  {},
  {
    get: (_target, name) =>
      name === 'listLoadRehearsals'
        ? () => Promise.resolve({ loadRehearsals: [] })
        : () => {
            throw new Error(`asked ${String(name)}`)
          },
  },
)

/** The row, drawn as the page draws it: one item of a list. */
function drawn(row: ReturnType<typeof loadRehearsalRow>) {
  render(
    <ul>
      <LoadRehearsal
        row={row}
        platform={untouchable as Platform}
        ours={untouchable as Ours}
        project={fixtures.PROJECT}
        back={false}
        expire={() => undefined}
        onRan={() => undefined}
      />
    </ul>,
  )
  return screen.getByRole('listitem')
}

describe('the test with everyone at once’s row, read from the checklist item (m280)', () => {
  it('nothing on trying-out: not yet, once a version is there; yours, about ten minutes', () =>
    expect(loadRehearsalRow(item('unmet'), false)).toMatchObject({
      id: 'load-rehearsal',
      state: 'notyet',
      name: 'A test with everyone at once',
      words: 'Once a version is on your trying-out address.',
      owner: 'you, about ten minutes',
      action: null,
      apart: false,
    }))

  it('a version on trying-out, not yet passed: needs you, Rich’s sentence, and theirs to start', () =>
    expect(loadRehearsalRow(item('unmet'), true)).toMatchObject({
      state: 'attention',
      words:
        'We pretend to be your whole class arriving together, on your trying-out address. Nothing new can go on it until it ends.',
      owner: 'you, about ten minutes',
      action: 'load-rehearsal',
    }))

  it('passed: done, it kept up', () =>
    expect(loadRehearsalRow(item('met'), true)).toMatchObject({
      state: 'steady',
      words: 'Done. It kept up with your whole class arriving together.',
      owner: 'you, about ten minutes',
      action: null,
    }))

  it('not tracked by Manifest: not yet, nobody yet (rowsOf holds a blocking one as the Manifest team’s)', () =>
    expect(loadRehearsalRow(item('not_built'), true)).toMatchObject({
      state: 'notyet',
      words: 'Manifest doesn’t check this one yet.',
      owner: 'nobody yet',
      action: null,
    }))

  it('m283: a run under way, read from the app’s runs: working, as the press draws it, and nothing to press', () => {
    expect(loadRehearsalRow(item('unmet'), true, true)).toMatchObject({
      state: 'working',
      words:
        'Pretending to be your whole class arriving together. It takes about ten minutes.',
      owner: 'you, about ten minutes',
      action: null,
    })
    // Only the row that would need them: passed, or nothing on trying-out, reads as without it.
    for (const [state, candidate] of [
      ['met', true],
      ['unmet', false],
      ['not_built', true],
    ] as const)
      expect(loadRehearsalRow(item(state), candidate, true)).toEqual(
        loadRehearsalRow(item(state), candidate),
      )
  })

  it('never read from the checklist’s why (FE-9): a run under way, failed or outgrown reads as one not yet run', () => {
    for (const why of [
      'A load rehearsal is running now — staging has production’s shape and the arrival is being put on it.',
      'The load rehearsal did not pass on October 15, 2026: 66.6% of requests were answered. Run it again (runLoadRehearsal).',
    ])
      expect(loadRehearsalRow({ ...item('unmet'), why }, true)).toEqual(
        loadRehearsalRow(item('unmet'), true),
      )
  })
})

describe('the test with everyone at once’s row, drawn', () => {
  it.each([
    ['unmet', true, 'Needs you'],
    ['unmet', false, 'Not yet'],
    ['met', true, 'Done'],
    ['not_built', true, 'Not yet'],
  ] as const)(
    '%s (a version there: %s): its state in a word, its name, one sentence and its owner',
    (state, candidate, chip) => {
      const row = loadRehearsalRow(item(state), candidate)
      const li = drawn(row)
      expect(within(li).getByText(chip)).toBeTruthy()
      expect(within(li).getByText(g.rows.loadRehearsal.name)).toBeTruthy()
      expect(within(li).getByText(row.words)).toBeTruthy()
      expect(within(li).getByText(row.owner)).toBeTruthy()
    },
  )

  it('one button, [Run the test], only when it is theirs to start: a version there, not yet passed; never a link or a mailto', () => {
    for (const state of STATES)
      for (const candidate of [true, false]) {
        const li = drawn(loadRehearsalRow(item(state), candidate))
        const where = `${state} × ${candidate ? 'a version' : 'none'}`
        const buttons = within(li)
          .queryAllByRole('button')
          .map((b) => b.textContent)
        expect(buttons, where).toEqual(
          state === 'unmet' && candidate ? ['Run the test'] : [],
        )
        expect(within(li).queryAllByRole('link'), where).toEqual([])
        expect(li.innerHTML, where).not.toMatch(/mailto:/i)
        cleanup()
      }
  })

  it('none of the platform’s words, and never its why (C3, FE-9)', () => {
    for (const state of STATES)
      for (const candidate of [true, false]) {
        const li = drawn(loadRehearsalRow(item(state), candidate))
        const said = li.textContent ?? ''
        expect(machineryIn(said), state).toEqual([])
        expect(said, state).not.toMatch(/rehears|load|§|staging|release|production/i)
        cleanup()
      }
  })
})
