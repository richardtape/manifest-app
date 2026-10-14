import type { Schemas } from '@manifest/contract'

/**
 * F6b TASK 14 (D14.2): WHERE A NEW DETAIL'S ASK HAS GOT TO, pure: production's registration as the
 * page reads it (FE-47 as it landed), beside the details the round stopped for.
 * - `ask`: theirs to ask for; `after` says why again (the Manifest team handed the last one back, or
 *   UBC's identity team asked about it).
 * - `team`: with the Manifest team, since the send; `ubc`: with UBC's identity team, since it went;
 *   `other` (m177, FE-60): that request does not ask for every detail the card names (another one).
 * - `agreed`: UBC registers every detail the card names, so the round can carry on.
 */
export type Asked =
  | { kind: 'ask'; after: 'handed-back' | 'questions' | null }
  | { kind: 'team'; sentAt: string | null; other?: true }
  | { kind: 'ubc'; since: string | null; other?: true }
  | { kind: 'agreed' }

export function askedOf(
  registration: Schemas['IamRegistration'] | null,
  details: string[],
  /** When its conversation began: a hand-back before it is not its own (the review's I5). */
  since: string | null = null,
): Asked {
  if (registration === null) return { kind: 'ask', after: null }
  const { state } = registration
  // MINORS m177 (FE-60): the request out names what it asks for; one that does not hold every
  // detail the card names is another request (none named: this card's, as before).
  const requested = registration.requestedAttributes
  const other =
    requested !== null && !details.every((detail) => requested.includes(detail))
      ? { other: true as const }
      : {}
  if (state === 'sent') return { kind: 'team', sentAt: registration.sentAt, ...other }
  if (
    state === 'submitted' ||
    (state === 'change_requested' && registration.changeRequestedFrom === 'active')
  )
    return { kind: 'ubc', since: registration.submittedAt, ...other }
  if (state === 'change_requested') return { kind: 'ask', after: 'questions' }
  if (state !== 'active') return { kind: 'ask', after: null }
  const registered = new Set(registration.registeredAttributes)
  if (details.length > 0 && details.every((detail) => registered.has(detail)))
    return { kind: 'agreed' }
  // Live again with nothing new registered since its last send: the team handed it back.
  const { sentAt, registeredAt } = registration
  const back =
    sentAt !== null &&
    registeredAt !== null &&
    Date.parse(sentAt) > Date.parse(registeredAt) &&
    (since === null || Date.parse(sentAt) >= Date.parse(since))
  return { kind: 'ask', after: back ? 'handed-back' : null }
}

/**
 * D14.1: what a change drafted from the live registration asks UBC for that it has not registered,
 * in the package's order, each once: the only part of it that is new.
 */
export function freshOf(drafted: Schemas['IamRegistration']): string[] {
  const registered = new Set(drafted.registeredAttributes)
  const names = (drafted.package?.attributes ?? []).map((attribute) => attribute.name)
  return [...new Set(names)].filter((name) => !registered.has(name))
}

/**
 * MINORS m179: what else a change drafted from the live registration would change, beyond the new
 * details: a registered detail it no longer asks for (in the registration's order), and where people
 * come back to after signing in or out, moved from what UBC registered. Nothing before UBC has
 * registered anything (the record then holds the draft's own addresses).
 */
export type Also = { dropped: string[]; moved: boolean }

export function alsoOf(drafted: Schemas['IamRegistration']): Also {
  const pkg = drafted.package
  if (pkg === null || drafted.registeredAt === null) return { dropped: [], moved: false }
  const asked = new Set(pkg.attributes.map((attribute) => attribute.name))
  return {
    dropped: drafted.registeredAttributes.filter((name) => !asked.has(name)),
    moved: pkg.acsUrl !== drafted.acsUrl || pkg.sloUrl !== drafted.sloUrl,
  }
}

/** MINORS m179: the same else, as the card names it (none named is nothing else). */
export function sameAlso(found: Also, named: Also | null): boolean {
  const shown = named ?? { dropped: [], moved: false }
  return (
    found.moved === shown.moved &&
    found.dropped.length === shown.dropped.length &&
    found.dropped.every((name) => shown.dropped.includes(name))
  )
}
