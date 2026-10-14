import { fixtures } from '@manifest/mock'
import { describe, expect, it } from 'vitest'
import { staleOf, stillAhead } from './stale.js'

/**
 * F5b TASK 7: A STALE DRAFT, TOLD BY STRUCTURE (Decision 12; Review Focus 2), never by the platform's
 * `warnings` text (FE-9). (S1: M4, measured) the assessment's and production's drafts are drawn from
 * the version on trying-out (its build's commit); staging's from the newest valid manifest
 * (`getSpec`'s commit). A registration carries the assessment's PIA number once it is approved.
 */
const DRAWN = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const NEWER = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const PIA = 'PIA-2026-0088'
const RELEASE = '55555555-5555-4555-8555-555555555555'
const base = {
  candidateCommit: DRAWN,
  specCommit: DRAWN,
  candidateReleaseId: RELEASE,
  approvedReference: PIA,
}
const drafted = (
  over: { fromCommit?: string; privacyAssessmentReference?: string | null } = {},
) => ({
  fromCommit: DRAWN,
  privacyAssessmentReference: PIA,
  ...over,
})

describe('staleOf (Decision 12, Review Focus 2)', () => {
  it('nothing drafted: nothing stale', () => {
    for (const step of ['assessment', 'staging', 'production'] as const)
      expect(staleOf({ ...base, step, drafted: null })).toBeNull()
  })

  it('drawn from the version there now: nothing stale', () => {
    for (const step of ['assessment', 'staging', 'production'] as const)
      expect(staleOf({ ...base, step, drafted: drafted() })).toBeNull()
  })

  it('the assessment and the students’ address: changed when trying-out’s version is not the one drawn from', () => {
    for (const step of ['assessment', 'production'] as const)
      expect(staleOf({ ...base, step, candidateCommit: NEWER, drafted: drafted() })).toBe(
        'changed',
      )
  })

  it('trying-out’s address: changed when the newest valid manifest is not the one drawn from, whatever trying-out holds (S1: M4)', () => {
    expect(
      staleOf({ ...base, step: 'staging', specCommit: NEWER, drafted: drafted() }),
    ).toBe('changed')
    expect(
      staleOf({ ...base, step: 'staging', candidateCommit: NEWER, drafted: drafted() }),
    ).toBeNull()
  })

  it('the assessment with nothing on trying-out: held against the newest valid manifest (minors m184)', () => {
    const none = { ...base, candidateReleaseId: null, candidateCommit: null }
    expect(
      staleOf({ ...none, step: 'assessment', specCommit: NEWER, drafted: drafted() }),
    ).toBe('changed')
    expect(staleOf({ ...none, step: 'assessment', drafted: drafted() })).toBeNull()
    // With a version on trying-out, its build's commit alone, whatever the manifest says.
    expect(
      staleOf({ ...base, step: 'assessment', specCommit: NEWER, drafted: drafted() }),
    ).toBeNull()
  })

  it('(Task 9, D9.4) a change to the students’ registration in force: held against the newest valid manifest, never trying-out’s version', () => {
    const change = { ...base, step: 'production' as const, change: true }
    // The app has moved on past trying-out: the change is drawn from the newest, so it is now's.
    expect(staleOf({ ...change, candidateCommit: NEWER, drafted: drafted() })).toBeNull()
    expect(staleOf({ ...change, specCommit: NEWER, drafted: drafted() })).toBe('changed')
    // Never "put a version on trying-out first": a change is not drawn from it.
    expect(
      staleOf({
        ...change,
        candidateReleaseId: null,
        candidateCommit: null,
        drafted: drafted(),
      }),
    ).toBeNull()
    expect(
      staleOf({
        ...change,
        candidateReleaseId: null,
        candidateCommit: null,
        drafted: null,
      }),
    ).toBeNull()
    // Not a change: trying-out's, as before.
    expect(
      staleOf({
        ...base,
        step: 'production',
        change: false,
        candidateCommit: NEWER,
        drafted: drafted(),
      }),
    ).toBe('changed')
  })

  it('a commit we could not read claims nothing (getSpec refused, SPEC_INVALID, the build unread)', () => {
    expect(
      staleOf({ ...base, step: 'staging', specCommit: null, drafted: drafted() }),
    ).toBeNull()
    expect(
      staleOf({ ...base, step: 'production', candidateCommit: null, drafted: drafted() }),
    ).toBeNull()
    expect(
      staleOf({ ...base, step: 'assessment', candidateCommit: null, drafted: drafted() }),
    ).toBeNull()
  })

  it('a registration drafted before the assessment was approved: its PIA number is not the approved one', () => {
    for (const step of ['staging', 'production'] as const) {
      expect(
        staleOf({
          ...base,
          step,
          drafted: drafted({ privacyAssessmentReference: null }),
        }),
      ).toBe('before-approval')
      expect(
        staleOf({
          ...base,
          step,
          drafted: drafted({ privacyAssessmentReference: 'PIA-OLD' }),
        }),
      ).toBe('before-approval')
    }
  })

  it('no approved number to compare with: nothing claimed; the assessment has no number of its own', () => {
    expect(
      staleOf({
        ...base,
        step: 'staging',
        approvedReference: null,
        drafted: drafted({ privacyAssessmentReference: null }),
      }),
    ).toBeNull()
    expect(
      staleOf({ ...base, step: 'assessment', drafted: { fromCommit: DRAWN } }),
    ).toBeNull()
  })

  it('changed and drafted before approval: changed is said (either way it is drafted again)', () =>
    expect(
      staleOf({
        ...base,
        step: 'production',
        candidateCommit: NEWER,
        drafted: drafted({ privacyAssessmentReference: null }),
      }),
    ).toBe('changed'))

  it('the students’ address with nothing on trying-out: nothing to draw it from, drafted or not', () => {
    expect(
      staleOf({
        ...base,
        step: 'production',
        candidateReleaseId: null,
        candidateCommit: null,
        drafted: null,
      }),
    ).toBe('nothing-on-trying-out')
    expect(
      staleOf({
        ...base,
        step: 'production',
        candidateReleaseId: null,
        candidateCommit: null,
        drafted: drafted(),
      }),
    ).toBe('nothing-on-trying-out')
    // Trying-out's own registration and the assessment are drawn from the newest valid manifest then.
    for (const step of ['assessment', 'staging'] as const)
      expect(
        staleOf({ ...base, step, candidateReleaseId: null, drafted: drafted() }),
      ).toBeNull()
  })

  it('never reads the platform’s warnings: a draft with warnings and nothing stale is null (FE-9)', () => {
    const pkg = fixtures.registrationPackage(
      'production',
      'assessed',
      '2026-10-03T16:30:00.000Z',
    )
    expect(pkg.warnings.length).toBeGreaterThan(0)
    expect(
      staleOf({
        step: 'production',
        drafted: pkg,
        candidateCommit: pkg.fromCommit,
        specCommit: pkg.fromCommit,
        candidateReleaseId: RELEASE,
        approvedReference: pkg.privacyAssessmentReference,
      }),
    ).toBeNull()
  })
})

/**
 * THE WHOLE-BRANCH REVIEW'S I2 (F5b sitting 5): A DRAFT A CARD JUST MADE is drawn while the page's
 * reading knows nothing as new: until the reading has it, or the record moved since (sent,
 * submitted, sent back, UBC's questions: the platform stamps `updatedAt` at every one, and at a
 * draft after its `generatedAt`). Never once the reading has moved past it, however long the tab
 * stayed open, or whether the page saw each step between.
 */
describe('stillAhead (the whole-branch review’s I2)', () => {
  const MADE = '2026-10-03T16:30:00.000Z'
  it('nothing on file yet: the draft just made is drawn', () => {
    expect(stillAhead(MADE, null)).toBe(true)
  })
  it('a reading from before the draft: drawn', () => {
    expect(stillAhead(MADE, { updatedAt: '2026-10-01T19:00:00.000Z' })).toBe(true)
  })
  it('the reading has it (the record stamped as it was drafted, or after): never drawn again', () => {
    expect(stillAhead(MADE, { updatedAt: MADE })).toBe(false)
    expect(stillAhead(MADE, { updatedAt: '2026-10-03T16:30:00.004Z' })).toBe(false)
  })
  it('the record moved since (sent, then sent back): never drawn again', () => {
    expect(stillAhead(MADE, { updatedAt: '2026-10-07T18:00:00.000Z' })).toBe(false)
  })
  it('a moment it cannot read claims nothing: the reading is believed', () => {
    expect(stillAhead('not a moment', { updatedAt: '2026-10-01T19:00:00.000Z' })).toBe(
      false,
    )
    expect(stillAhead(MADE, { updatedAt: 'not a moment' })).toBe(false)
  })
})
