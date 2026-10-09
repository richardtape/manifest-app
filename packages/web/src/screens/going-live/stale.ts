import type { StepId } from './steps.js'

/**
 * A DRAFT THAT NO LONGER SAYS WHAT WOULD BE SENT (F5b Task 7, Decision 12; Review Focus 2):
 * - `changed`: drawn from a commit that is not the one it would be drawn from now;
 * - `before-approval`: a registration drawn before the assessment was approved (its PIA number
 *   is not the approved one), which the platform refuses `LAUNCH_DRAFT_STALE`;
 * - `nothing-on-trying-out`: the students' address with no version on trying-out to draw from.
 */
export type Stale = 'changed' | 'before-approval' | 'nothing-on-trying-out' | null

/**
 * TOLD BY STRUCTURE, PURE, never by the platform's `warnings` text (FE-9). (S1: M4, measured on
 * 7100) the assessment's and production's drafts are drawn from the version on trying-out, whose
 * commit is its build's; staging's from the newest valid manifest (`getSpec`'s commit). A commit we
 * could not read claims nothing, and neither does a missing approved number.
 */
export function staleOf(input: {
  step: StepId
  drafted: { fromCommit: string; privacyAssessmentReference?: string | null } | null
  /** (S1: M4) The version on trying-out's build's `commitSha` (steps 1 and 3). */
  candidateCommit: string | null
  /** (S1: M4) `getSpec`'s `commitSha`: staging's draft's source (step 2). */
  specCommit: string | null
  candidateReleaseId: string | null
  /** The assessment's `externalTicketRef` once it is approved. */
  approvedReference: string | null
}): Stale {
  const { step, drafted } = input
  if (step === 'production' && input.candidateReleaseId === null)
    return 'nothing-on-trying-out'
  if (drafted === null) return null
  const now = step === 'staging' ? input.specCommit : input.candidateCommit
  if (now !== null && now !== drafted.fromCommit) return 'changed'
  if (
    step !== 'assessment' &&
    input.approvedReference !== null &&
    (drafted.privacyAssessmentReference ?? null) !== input.approvedReference
  )
    return 'before-approval'
  return null
}
