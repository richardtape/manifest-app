import type { Schemas } from '@manifest/contract'
import { words } from '../../words.js'
import type { Five } from './checklist.js'

/**
 * THE THREE STEPS, IN UBC'S ORDER (F5b Task 2, D2; the design's §1), derived here and nowhere else,
 * and pure: the privacy assessment, then the trying-out address's registration, then the students'
 * address's. Each step's state is read from its own record (and, for the assessment and the
 * students' address, the checklist's verdict on it: **never done while the checklist says unmet**,
 * F5's S3); the current step is the first one not done, and only it is a card. Nothing measured in
 * days moves, so no step is ever working.
 *
 * **Every step is the person's to start and send** (FE-46 landed; F5b Task 7 drew the registrations'
 * cards, so F5's admission is gone for good, Decision 3): nothing on file, a draft, UBC's questions,
 * a sent-back or handed-back record and a lapsed registration each need them, with its action.
 *
 * **The students' address while UBC's registration is in force** (Task 9) is read by its checklist
 * item, as the platform reads it (F16(b)): covering what goes live, it is done whatever change is in
 * flight; not covering it with nothing asked, it needs them, its [Start] drafting the change (I1 (a)).
 */

export const VANCOUVER = 'America/Vancouver'
export type StepId = 'assessment' | 'staging' | 'production'

/** What a step's record says, before words: what the card's body and other pages key on. */
export type StepKind =
  | 'nothing'
  | 'drafted'
  /** (FE-46) With the Manifest team. */
  | 'sent'
  | 'submitted'
  /** UBC came back with questions (`change_requested` from `submitted`). */
  | 'asked'
  /** A change on file with UBC (`change_requested` from `active`). */
  | 'change'
  /** The assessment sent back by the Privacy Office (`draft` again, its day sent kept). */
  | 'sent-back'
  /** (S3) Handed back by the Manifest team, unsubmitted (FE-46 (i)): `draft` again, `sentAt` kept. */
  | 'handed-back'
  | 'expired'
  | 'done'
  /** Done on its record, unmet on the checklist (F5's S3): the assessment's alone (MINORS m186). */
  | 'done-unmet'
  /**
   * (Task 9, I1 (a)) UBC's registration in force no longer covers what goes live, and nothing is
   * asked: theirs, its [Start] drafting the change.
   */
  | 'needs-change'
  /** (S1: M2) An app that signs nobody in: neither registration is needed. */
  | 'not-needed'
  | 'unknown'

export interface Step {
  id: StepId
  /** UBC's order: the assessment, then staging's registration, then production's (Spec action 9). */
  n: 1 | 2 | 3
  /** The first step not done; exactly one while any is not done, none when all are. */
  current: boolean
  kind: StepKind
  /** Never working: nothing measured in days moves (20-states.md). */
  state: Exclude<Five, 'working'>
  /** Who has it now, in words (Words proposed for Rich): "you", "the Manifest team", "UBC's Privacy Office"… */
  owner: string
  /** ClockItem's chip; a line's chip when not current. */
  chip: string
  /** ClockItem's clockLabel / clockMeta: "since 5 October" · "waiting 2 days". Empty on a step to come with nothing on file. */
  label: string
  meta: string
  /** Vancouver days it has waited, when it is waiting and its day can be read. */
  days: number | null
  /** One sentence more on the card ("The Manifest team will be in touch…"); null when none. */
  note: string | null
  /** A step to come: what it waits for ("Next, once your trying-out address is registered."). */
  next: string | null
  /** What the current step's card offers: a draft to start, or one to check and send. */
  action: 'start' | 'check-and-send' | null
  /** The record behind it, for the card's body (Tasks 6, 7). */
  record: Schemas['IamRegistration'] | Schemas['PrivacyAssessment'] | null
}

export interface StepsInput {
  records: Schemas['LaunchRecords']
  /** The checklist: its items alone are read. */
  readiness: { items: readonly Schemas['LaunchReadinessItem'][] }
  now: Date
  timeZone?: string | undefined
}

const g = words.goingLive
const s = g.steps
const ORDER: readonly StepId[] = ['assessment', 'staging', 'production']

/** "18 September", in their own time zone: each moment by its own offset, never now's (F5's). */
export function dayWords(at: string, timeZone?: string): string | null {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-US', {
    ...(timeZone === undefined ? {} : { timeZone }),
    day: 'numeric',
    month: 'long',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  return `${part('day')} ${part('month')}`
}

/** The calendar day a moment falls on in Vancouver, as a count of days since the epoch. */
function vancouverDay(date: Date): number {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', {
    timeZone: VANCOUVER,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(date)
    .split('-')
    .map(Number)
  return Date.UTC(y!, m! - 1, d!) / 86_400_000
}

/** A record's moment as its Vancouver day (NaN when it cannot be read, which compares as false). */
const dayOf = (at: string): number => {
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? Number.NaN : vancouverDay(date)
}

/**
 * Calendar days in Vancouver from `from` to `now` (Decision 2), whatever the person's own zone:
 * days, never hours, so a send at noon is "today" until Vancouver's midnight and a day across a
 * change of the clocks is still one day. 0 when `now` is earlier; null when `from` cannot be read.
 */
export function vancouverDays(from: string, now: Date): number | null {
  const at = new Date(from)
  if (Number.isNaN(at.getTime())) return null
  return Math.max(0, vancouverDay(now) - vancouverDay(at))
}

/**
 * UBC'S REGISTRATION IN FORCE (F5b Task 9; the platform's `registrationInForce`, F16(b)): registered,
 * and not lapsed since (a lapse clears `registeredAt`). A change to it with the Manifest team, filed
 * with UBC, or sent back with UBC's questions does not unregister it.
 */
export function inForce(record: Step['record']): boolean {
  return (
    record !== null &&
    'registeredAt' in record &&
    record.registeredAt !== null &&
    record.state !== 'expired'
  )
}

/**
 * A CHANGE THAT ASKS UBC FOR NOTHING NEW (F5b Task 9, the review's I1; the platform's
 * `LAUNCH_CHANGE_EMPTY`): the same attributes as UBC registered, at the same ACS and SLO. The
 * platform draws a change from the newest valid manifest, so it can ask nothing new while the version
 * on trying-out still asks more: then nothing is to be sent, and the way out is trying-out.
 */
export function asksNothingNew(
  pkg: Schemas['RegistrationPackage'],
  record: Pick<Schemas['IamRegistration'], 'registeredAttributes' | 'acsUrl' | 'sloUrl'>,
): boolean {
  const set = (names: readonly string[]) => [...new Set(names)].sort().join('\n')
  return (
    set(pkg.attributes.map((attribute) => attribute.name)) ===
      set(record.registeredAttributes) &&
    pkg.acsUrl === record.acsUrl &&
    pkg.sloUrl === record.sloUrl
  )
}

type Own = Omit<Step, 'id' | 'n' | 'current' | 'next' | 'record'>

/** One step alone, from its record and its checklist item: `current` and `next` are `stepsOf`'s. */
export function stepOf(
  id: StepId,
  input: {
    records: Schemas['LaunchRecords']
    items: readonly Schemas['LaunchReadinessItem'][]
    now: Date
    timeZone?: string | undefined
  },
): Step {
  const { records, items, now, timeZone } = input
  const record =
    id === 'assessment'
      ? records.privacyAssessment
      : id === 'staging'
        ? records.stagingRegistration
        : records.iamRegistration
  return {
    id,
    n: id === 'assessment' ? 1 : id === 'staging' ? 2 : 3,
    current: false,
    next: null,
    record,
    ...own(id, record, records, items, now, timeZone),
  }
}

function own(
  id: StepId,
  record: Step['record'],
  records: Schemas['LaunchRecords'],
  items: readonly Schemas['LaunchReadinessItem'][],
  now: Date,
  timeZone: string | undefined,
): Own {
  const words = s[id]
  // The checklist's verdict: staging's registration has no item of its own (`active` is done).
  const item = items.find(
    (i) =>
      i.id ===
      (id === 'assessment'
        ? 'privacy-assessment'
        : id === 'production'
          ? 'iam-registration'
          : undefined),
  )
  const base = { note: null, days: null, action: null } as const
  /** Theirs to draft again and send: UBC's questions, sent back, run out. */
  const theirs = (kind: StepKind, label: string, note: string): Own => ({
    ...base,
    kind,
    state: 'attention',
    owner: s.owners.you,
    chip: g.state.attention,
    label,
    meta: '',
    note,
    action: 'start',
  })
  /** A draft theirs to check and send. */
  const ready: Own = {
    ...base,
    kind: 'drafted',
    state: 'attention',
    owner: s.owners.you,
    chip: s.readyChip,
    label: s.ready,
    meta: '',
    action: 'check-and-send',
  }
  /** A wait from a day: its label and its Vancouver days, none when the day cannot be read. */
  const wait = (at: string | null, label: (day: string) => string) => {
    const day = at === null ? null : dayWords(at, timeZone)
    const days = at === null || day === null ? null : vancouverDays(at, now)
    return {
      label: day === null ? '' : label(day),
      meta: days === null ? '' : s.waiting(days),
      days,
    }
  }

  // (S1: M2, read from the platform's NOT_CWL_ITEM) An app that signs nobody in: the checklist's
  // registration item is met with no registration in force, and neither address registers anything.
  // MINORS m134 (measured on 7100): an app that signed people in, drafted, then stopped keeps its
  // drafts, so the key is no registration in force, never none on file. A CWL app's item is met
  // only once production's is (`readiness.ts`: `active` before a launch, `registeredAt` after it).
  const production = records.iamRegistration
  const signsNobodyIn =
    id !== 'assessment' &&
    (production === null ||
      (production.state !== 'active' && production.registeredAt === null)) &&
    items.some((i) => i.id === 'iam-registration' && i.state === 'met') &&
    (record === null || record.state === 'draft')
  if (signsNobodyIn)
    return {
      ...base,
      kind: 'not-needed',
      state: 'steady',
      owner: words.whose,
      chip: s.notNeeded,
      label: s.notNeededSaid,
      meta: '',
    }

  const hasDraft =
    record !== null &&
    ('draft' in record ? record.draft !== null : record.package !== null)
  const drafted = hasDraft && record.state === 'draft'
  // (S3) Drafted again since it last went anywhere (sent to the team, or recorded straight to UBC;
  // then sent back, or handed back, and [Start] again: the review's I4): a fresh draft, theirs to
  // check and send, whatever came before it. (Task 7) Drafting again keeps a registration's state
  // (the platform replaces only its package), so the same holds after UBC's questions or a lapse.
  const draftedAt =
    record === null
      ? null
      : 'draft' in record
        ? (record.draft?.generatedAt ?? null)
        : (record.package?.generatedAt ?? null)
  const went = [record?.sentAt ?? null, record?.submittedAt ?? null]
    .filter((at): at is string => at !== null)
    .map((at) => Date.parse(at))
  const fresh =
    hasDraft &&
    draftedAt !== null &&
    went.length > 0 &&
    went.every((at) => Date.parse(draftedAt) > at)
  // MINORS m166: handed back by the Manifest team to where it was sent from (UBC's questions, or a
  // lapse), its package the one sent: sent to them on a later Vancouver day than it last went to
  // UBC (the team's submission is stamped at noon of its day, as the assessment's: S1, M1).
  const handedBack =
    !fresh &&
    hasDraft &&
    record?.sentAt != null &&
    record.submittedAt !== null &&
    dayOf(record.sentAt) > dayOf(record.submittedAt)
  const backFromTeam: Own = {
    ...ready,
    kind: 'handed-back',
    label: s.handedBack,
    note: s.handedBackNote,
  }

  // F5b TASK 9: THE STUDENTS' ADDRESS WHILE UBC'S REGISTRATION IS IN FORCE, READ BY ITS ITEM. The
  // platform holds a first launch to the registration in force (F16(b)), never to `active` alone.
  if (
    id === 'production' &&
    item !== undefined &&
    record !== null &&
    'registeredAt' in record &&
    inForce(record)
  ) {
    const at = record.registeredAt
    const registered = words.done(at === null ? null : dayWords(at, timeZone))
    // D9.1: covering what goes live, it is done whatever change is in flight; its line says where
    // (a state from a newer contract: nothing, as nothing of it can be read).
    if (item.state === 'met')
      return {
        ...base,
        kind: 'done',
        state: 'steady',
        owner: words.whose,
        chip: s.done,
        label: registered,
        meta:
          record.state === 'sent'
            ? s.changeWith(s.owners.team)
            : record.state === 'change_requested' &&
                record.changeRequestedFrom === 'submitted'
              ? s.changeQuestions
              : record.state === 'change_requested' || record.state === 'submitted'
                ? s.changeWith(words.whose)
                : '',
      }
    // Not covering it, and nothing asked: theirs (I1 (a)). A change in flight is whoever has it,
    // below, as before; a verdict neither met nor unmet holds nothing back (the review's M2).
    if (item.state === 'unmet' && record.state === 'active') {
      const needsChange: Own = {
        ...base,
        kind: 'needs-change',
        state: 'attention',
        owner: s.owners.you,
        chip: g.state.attention,
        label: registered,
        meta: s.needsChange,
        note: s.startChange,
        action: 'start',
      }
      // D9.3: a change drawn since it last went anywhere (UBC's registering it included), theirs to
      // check and send; one the Manifest team handed back (live again, sent since UBC registered
      // it), theirs to check and send again (A7's `askedOf` reads a hand-back the same way).
      const since = [record.sentAt, record.submittedAt, at].filter(
        (when): when is string => when !== null,
      )
      if (
        draftedAt !== null &&
        record.package !== null &&
        since.every((when) => Date.parse(draftedAt) > Date.parse(when))
      )
        // The review's I1: drawn from the newest version, asking UBC for nothing new, it is nothing
        // to send (`LAUNCH_CHANGE_EMPTY`) or start again: the card says the way out, trying-out.
        return asksNothingNew(record.package, record)
          ? { ...needsChange, note: null, action: null }
          : ready
      if (
        hasDraft &&
        record.sentAt !== null &&
        at !== null &&
        Date.parse(record.sentAt) > Date.parse(at)
      )
        return backFromTeam
      return needsChange
    }
  }

  if (
    record === null ||
    (record.state === 'draft' && !drafted && record.submittedAt === null)
  ) {
    // Nothing recorded, and the checklist counts it met: nothing more is needed (F5's).
    if (item?.state === 'met')
      return {
        ...base,
        kind: 'done',
        state: 'steady',
        owner: words.whose,
        chip: s.done,
        label: s.nothingNeeded,
        meta: '',
      }
    return {
      ...base,
      kind: 'nothing',
      state: 'attention',
      owner: s.owners.you,
      chip: s.notStarted,
      label: s.nothingStarted,
      meta: s.duration,
      action: 'start',
    }
  }

  switch (record.state as string) {
    case 'draft':
      // (S1: M1, measured: a return to `draft` keeps the day it went to UBC.) Sent back by the
      // Privacy Office: it went to UBC on or after the day it was last sent to the Manifest team.
      if (
        !fresh &&
        record.submittedAt !== null &&
        (record.sentAt === null || dayOf(record.submittedAt) >= dayOf(record.sentAt))
      )
        return theirs('sent-back', s.sentBack, s.sentBackNote)
      // (S3, FE-46 (i)) Handed back by the Manifest team: sent to them since any submission, and
      // drafted still, so theirs to check and send again.
      if (!fresh && record.sentAt !== null && drafted) return backFromTeam
      return ready
    case 'sent':
      // FE-46 as it landed (contract 1.8.0): with the Manifest team since the owner's send.
      return {
        ...base,
        kind: 'sent',
        state: 'waiting',
        owner: s.owners.team,
        chip: s.withTeam,
        note: words.onward,
        ...wait(record.sentAt, s.sent),
      }
    case 'submitted':
      return {
        ...base,
        kind: 'submitted',
        state: 'waiting',
        owner: words.whose,
        chip: words.with,
        // Waiting since the day it was sent: the record's own, else the checklist's `since`.
        ...wait(record.submittedAt ?? item?.since ?? null, s.since),
      }
    case 'change_requested':
      if ('changeRequestedFrom' in record && record.changeRequestedFrom === 'submitted')
        return fresh
          ? ready
          : handedBack
            ? backFromTeam
            : theirs('asked', s.asked, s.askedNote)
      // A change on file, with UBC (F5's S3), counted from the day it was filed: the platform stamps
      // `submittedAt` then, and a later edit of the record moves only `updatedAt` (the review's I2).
      return {
        ...base,
        kind: 'change',
        state: 'waiting',
        owner: words.whose,
        chip: words.with,
        ...wait(record.submittedAt ?? item?.since ?? record.updatedAt, s.changeAsked),
      }
    case 'expired':
      // MINORS m166: drafted again since, it still says it ran out.
      return fresh
        ? { ...ready, kind: 'expired', label: s.runOut.said, note: s.runOut.again }
        : handedBack
          ? backFromTeam
          : theirs('expired', s.runOut.said, s.runOut.again)
    case 'active':
    case 'approved': {
      const at = 'registeredAt' in record ? record.registeredAt : record.approvedAt
      const done = words.done(at === null ? null : dayWords(at, timeZone))
      // Done on the record, unmet on the checklist: the Manifest team has it, never done.
      if (item?.state === 'unmet')
        return {
          ...base,
          kind: 'done-unmet',
          state: 'waiting',
          owner: s.owners.team,
          chip: s.withTeam,
          label: done,
          meta: s.needsChange,
        }
      return {
        ...base,
        kind: 'done',
        state: 'steady',
        owner: words.whose,
        chip: s.done,
        label: done,
        meta: '',
      }
    }
    default: {
      // A state from a newer contract: only what is true.
      const day = dayWords(record.updatedAt, timeZone)
      return {
        ...base,
        kind: 'unknown',
        state: 'notyet',
        owner: '',
        chip: s.cantTell,
        label: day === null ? '' : s.recorded(day),
        meta: s.duration,
      }
    }
  }
}

/**
 * THE SEQUENCE: each step alone, then the first one not done is current (one card at a time,
 * `ClockItem`'s *"Two at most"*). A later step with nothing on file says only what it waits for:
 * **the nearest step before it not done**, never one already done (the review's I1); one with
 * something on file beyond a draft says its own state, and nothing it waits for (the design's §1).
 * **Only the current step is ever theirs** (the platform refuses a step out of order), so a later
 * one that would need them is not yet.
 */
export function stepsOf(input: StepsInput): [Step, Step, Step] {
  const each = ORDER.map((id) =>
    stepOf(id, {
      records: input.records,
      items: input.readiness.items,
      now: input.now,
      timeZone: input.timeZone,
    }),
  )
  const at = each.findIndex((step) => step.state !== 'steady')
  const steps = each.map((step, i): Step => {
    if (at === -1 || i < at || step.state === 'steady') return step
    if (i === at) return { ...step, current: true }
    // Nothing on file (or a draft): its line says only what it waits for.
    if (step.kind === 'nothing' || step.kind === 'drafted') {
      const before = each
        .slice(0, i)
        .reverse()
        .find((earlier) => earlier.state !== 'steady')!
      return {
        ...step,
        next: s.waitsFor[before.id === 'assessment' ? 'assessment' : 'staging'],
        state: 'notyet',
        chip: s.notStarted,
        label: '',
        meta: '',
        days: null,
        note: null,
        action: null,
      }
    }
    return step.state === 'attention'
      ? { ...step, state: 'notyet', chip: g.state.notyet, action: null }
      : step
  })
  return [steps[0]!, steps[1]!, steps[2]!]
}

/**
 * THE OVERVIEW'S BAND (Task 3; F5's Decision 3): while any step is not done and the app has not
 * launched. *[Start them]* while step 1 has nothing on file; else *[Going live]*. Its state is
 * the current step's: *needs you* only while that step is theirs.
 */
export function bandOf(
  steps: readonly Step[],
  launched: boolean,
): { button: 'start' | 'going-live'; state: Five } | null {
  if (launched) return null
  const current = steps.find((step) => step.current)
  if (current === undefined) return null
  return {
    button: current.n === 1 && current.kind === 'nothing' ? 'start' : 'going-live',
    state: current.state,
  }
}

/**
 * DECISION 15: A STEP THEIRS TO ACT ON raises F6's going-live need (*"…something on its way to your
 * students needs you"*) on the Overview and *Your apps*, beside the rows': the current step only.
 */
export function needsThem(steps: readonly Step[]): boolean {
  return steps.some((step) => step.current && step.state === 'attention')
}

/** A step's state inside another page's sentence (*Trying out*'s line): "with UBC's identity team, waiting 4 days". */
export function phraseOf(step: Step): string {
  const p = s.phrase
  const waited = step.days === null ? null : s.waiting(step.days)
  switch (step.kind) {
    case 'nothing':
    case 'drafted':
      return step.state === 'attention' ? p.yours : p.notStarted
    case 'submitted':
    case 'change':
      return p.with(s[step.id].whose, waited)
    case 'sent':
      return p.with(s.owners.team, waited)
    case 'asked':
    case 'sent-back':
    case 'handed-back':
    case 'expired':
    case 'done-unmet':
      return step.state === 'attention' ? p.yours : p.with(s.owners.team, null)
    case 'needs-change':
      // Not yet theirs, never "with the Manifest team", who do not have it (the review's M3).
      return step.state === 'attention' ? p.yours : p.notStarted
    case 'done':
      return p.done
    case 'not-needed':
      return p.notNeeded
    case 'unknown':
      return p.cantTell
  }
}
