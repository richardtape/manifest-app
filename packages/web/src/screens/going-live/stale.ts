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
  /** (S1: M4) `getSpec`'s `commitSha`: staging's draft's source (step 2), and the assessment's with nothing on trying-out (m184). */
  specCommit: string | null
  candidateReleaseId: string | null
  /** The assessment's `externalTicketRef` once it is approved. */
  approvedReference: string | null
  /**
   * (F5b Task 9, D9.4) A change to the students' registration in force (`inForce`): the platform
   * draws it from the newest valid manifest, never the version on trying-out.
   */
  change?: boolean
}): Stale {
  const { step, drafted } = input
  const change = step === 'production' && input.change === true
  if (step === 'production' && !change && input.candidateReleaseId === null)
    return 'nothing-on-trying-out'
  if (drafted === null) return null
  // MINORS m184: the assessment with nothing on trying-out is drawn from the newest valid manifest
  // (the contract's `fromCommit`), so it is held against that.
  const now =
    step === 'staging' ||
    change ||
    (step === 'assessment' && input.candidateReleaseId === null)
      ? input.specCommit
      : input.candidateCommit
  if (now !== null && now !== drafted.fromCommit) return 'changed'
  if (
    step !== 'assessment' &&
    input.approvedReference !== null &&
    (drafted.privacyAssessmentReference ?? null) !== input.approvedReference
  )
    return 'before-approval'
  return null
}

/**
 * THE WHOLE-BRANCH REVIEW'S I2 (F5b sitting 5): A DRAFT A CARD JUST MADE is drawn while the page's
 * reading knows nothing as new: until the reading has it, or the record has moved since. The
 * platform stamps a record's `updatedAt` at every move (sent, submitted, sent back, UBC's questions)
 * and at a draft after its `generatedAt`, so a reading stamped at or after the draft has it, or has
 * moved past it, however long the tab stayed open and whatever it read between. A moment that does
 * not parse claims nothing: the reading is believed.
 */
export function stillAhead(
  generatedAt: string,
  record: { updatedAt: string } | null,
): boolean {
  const made = Date.parse(generatedAt)
  if (Number.isNaN(made)) return false
  if (record === null) return true
  const read = Date.parse(record.updatedAt)
  return !Number.isNaN(read) && read < made
}
