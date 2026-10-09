import { fixtures } from '@manifest/mock'
import { describe, expect, it } from 'vitest'
import { staleOf } from './stale.js'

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
