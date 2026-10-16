import type { Schemas } from '@manifest/contract'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf, refusedLine } from '../../platform/refusal.js'
import { linkTo, remember, type Then } from '../../router.js'
import { words } from '../../words.js'
import { TroubleNotice, type Trouble } from '../trouble.js'
import { rowsOf, type Row } from './checklist.js'
import { DryRun } from './dry-run.js'
import { LoadRehearsal } from './load-rehearsal.js'
import { LetStudentsIn, whenOf } from './live.js'
import { RowView } from './row.js'
import { SignOff, type Decided } from './sign-off.js'
import { Steps } from './step-card.js'
import { AssessmentCard } from './assessment.js'
import { RegistrationCard } from './registration.js'
import { staleOf, type Stale } from './stale.js'
import { inForce, stepsOf, type Step } from './steps.js'

const g = words.goingLive

type Seen = {
  /** "18 September, 3:12pm"; null when its date cannot be read; undefined when nothing is on trying-out. */
  version: string | null | undefined
  /** The candidate's own date, where known (m139: a date never changes). */
  createdAt: string | null
  /** F5b: the three steps in UBC's order, one current (D2). */
  steps: [Step, Step, Step]
  /** F5b Task 7: whether the current step's draft still says what would be sent (Decision 12). */
  stale: Stale
  /**
   * Minors m197: for a change to the students' registration in force, the newest valid manifest's
   * commit as this reading read it (`getSpec`), so a refusal's way out is held against it; null when
   * not read, or its read failed.
   */
  newest: string | null
  rows: Row[]
  /** The candidate's sign-off, for *[Talk it through]*'s words (Task 8). */
  decided: Decided
  /** Why the sign-off could not be read, when it could not (m11: said with a reference). */
  unread: Trouble | null
  /** The candidate whose sign-off `decided` was read for; null when none was (m139). */
  signed: string | null
  /**
   * The checklist's own word that the app has launched: the App reads the project once per slug,
   * so a launch since (another tab; Task 10's press) is known here first (sitting 3's minor).
   */
  launched: boolean
  /** Every blocking item met: *[Let your students in]* (Task 10). */
  ready: boolean
  /** What would go live, and its day, as this reading has it. */
  candidate: { releaseId: string; when: string | null } | null
  /** The live address, when the addresses could be read. */
  production: Schemas['Environment'] | undefined
}
type Loaded =
  | { state: 'loading' }
  | { state: 'trouble'; trouble: Trouble }
  | { state: 'ready'; seen: Seen }

/** Warn of a refusal for whoever is looking; a session that ended is the shell's (thrown). */
function settle<T>(result: PromiseSettledResult<T>): T | undefined {
  if (result.status === 'fulfilled') return result.value
  const refusal = refusalOf(result.reason)
  if (refusal.kind === 'signed-out') throw result.reason
  if (refusal.kind === 'refused') console.warn(refusedLine(refusal))
  return undefined
}

/**
 * GOING LIVE'S READS, IN THE PERSON'S SESSION (Decision 16): the checklist and the three records,
 * which the page cannot stand without; then the candidate's date, its sign-off (Task 8) and the
 * students' address, which date a sentence, decide one row, or fill one in. Each read again
 * names the candidate of that reading, so a version changed on trying-out reads its own sign-off.
 * No event stream in F5. **MINORS m139:** a read that cannot read the candidate's date keeps the
 * one read `before` (a date never changes); a quiet one (the page shown again) that cannot read its
 * sign-off keeps the decision read before for it, as m17 keeps a whole page.
 */
async function read(
  platform: Platform,
  project: Schemas['Project'],
  now: Date,
  timeZone: string | undefined,
  before: Seen | undefined,
  quietly: boolean,
): Promise<Seen> {
  const [readiness, records, [environments]] = await Promise.all([
    platform.getLaunchReadiness(project.id),
    platform.getLaunchRecords(project.id),
    Promise.allSettled([platform.listEnvironments(project.id)]),
  ])
  let version: string | null | undefined
  let createdAt: string | null = null
  // Nothing on trying-out: nothing to sign off, and nobody has decided.
  let decided: Decided = null
  let unread: Trouble | null = null
  let signed: string | null = null
  let release: Schemas['Release'] | undefined
  const id = readiness.candidateReleaseId
  if (id !== null) {
    const same = before?.candidate?.releaseId === id
    const [candidate, approval] = await Promise.allSettled([
      platform.getRelease(id),
      platform.getApproval(id),
    ])
    if (approval!.status === 'fulfilled') {
      decided = approval!.value
      signed = id
    } else if (quietly && before !== undefined && before.signed === id) {
      // Its line for us, and the decision as it stood: nothing reported (m17).
      settle(approval!)
      decided = before.decided
      signed = id
    } else {
      settle(approval!)
      decided = 'unread'
      // A session that ended has thrown (settle): anything else is said with a reference (m11).
      unread = refusalOf(approval!.reason) as Trouble
    }
    release = settle(candidate!)
    createdAt = release?.createdAt ?? (same ? before!.createdAt : null)
    // "the version from 18 September, 3:12pm" → "18 September, 3:12pm"; undated → null.
    version = createdAt === null ? null : whenOf(createdAt, now, timeZone)
  }
  const production = settle(environments!)?.find((e) => e.kind === 'production')
  // F5b: each step reads its record and its checklist item, never "Done" while the item is unmet;
  // each is theirs to start and send (Task 7).
  const steps = stepsOf({ records, readiness, now, timeZone })
  const held = await staleFor(platform, project, steps, records, id, release, before)
  return {
    version,
    createdAt,
    steps,
    stale: held.stale,
    newest: held.newest,
    rows: rowsOf(readiness, {
      hostname: production?.hostname ?? null,
      approval: decided,
      timeZone,
      now,
    }),
    decided,
    unread,
    signed,
    launched: readiness.launched,
    ready: readiness.ready,
    candidate:
      readiness.candidateReleaseId === null
        ? null
        : { releaseId: readiness.candidateReleaseId, when: version ?? null },
    production,
  }
}

/**
 * The current step's draft, theirs to check and send; null when there is none. **And a change asking
 * UBC for nothing new** (F5b Task 9, the re-review): nothing to send, but still held against the
 * newest version, which may have moved on since and need UBC again.
 */
function draftedOf(step: Step | undefined) {
  const record = step?.record ?? null
  return step === undefined ||
    !(
      step.action === 'check-and-send' ||
      (step.kind === 'needs-change' && step.action === null)
    ) ||
    record === null
    ? null
    : 'draft' in record
      ? record.draft
      : record.package
}

/**
 * F5b TASK 7: THE CURRENT STEP'S DRAFT, STILL WHAT WOULD BE SENT? (Decision 12, Review Focus 2). Read
 * only for a draft theirs to check and send (S1: M4): trying-out's against the newest valid manifest
 * (`getSpec`), the assessment's and the students' against the version on trying-out's build
 * (`getBuild`); **the assessment's with nothing on trying-out against `getSpec`** (MINORS m184: the
 * contract's `fromCommit`); **a change to the students' registration in force against `getSpec`**
 * too (F5b Task 9, D9.4: the platform draws a change from the newest valid manifest). The students'
 * address with nothing on trying-out needs no read. A read that fails claims nothing, **unless the
 * reading before told this same draft of this same step** (MINORS m165, m139's pattern): its word
 * stands, so a draft just called changed is never offered.
 */
async function staleFor(
  platform: Platform,
  project: Schemas['Project'],
  steps: readonly Step[],
  records: Schemas['LaunchRecords'],
  candidateReleaseId: string | null,
  release: Schemas['Release'] | undefined,
  before: Seen | undefined,
): Promise<{ stale: Stale; newest: string | null }> {
  const step = steps.find((s) => s.current)
  if (step === undefined) return { stale: null, newest: null }
  const drafted = draftedOf(step)
  const read = async <T,>(ask: () => Promise<T>) =>
    settle((await Promise.allSettled([Promise.resolve().then(ask)]))[0]!)
  let candidateCommit: string | null = null
  let specCommit: string | null = null
  // A commit this draft is held against, read and not answered (or its release unread).
  let unread = false
  // F5b Task 9 (D9.4): a change to the students' registration in force is drawn from the newest
  // valid manifest, so it is held against that, never the version on trying-out.
  const change = step.id === 'production' && inForce(step.record)
  if (
    drafted !== null &&
    (step.id === 'staging' ||
      change ||
      (step.id === 'assessment' && candidateReleaseId === null))
  ) {
    specCommit = (await read(() => platform.getSpec(project.id)))?.commitSha ?? null
    unread = specCommit === null
  } else if (drafted !== null && release !== undefined) {
    candidateCommit =
      (await read(() => platform.getBuild(release.buildId)))?.commitSha ?? null
    unread = candidateCommit === null
  } else if (drafted !== null && candidateReleaseId !== null) unread = true
  // Minors m197: nothing drafted on the students' registration in force while the newest version needs
  // it changed: the newest version is still read, so a refusal's way out (nothing new to ask) is
  // held against it.
  else if (change && step.kind === 'needs-change')
    specCommit = (await read(() => platform.getSpec(project.id)))?.commitSha ?? null
  const was = before?.steps.find((s) => s.current)
  const assessment = records.privacyAssessment
  const now = staleOf({
    step: step.id,
    drafted,
    candidateCommit,
    specCommit,
    candidateReleaseId,
    approvedReference:
      assessment?.state === 'approved' ? assessment.externalTicketRef : null,
    change,
  })
  // Only the commit's word is kept: what needs no commit (drafted before approval) is this
  // reading's own (the review's Minor 6).
  const stale =
    unread &&
    before?.stale === 'changed' &&
    was?.id === step.id &&
    draftedOf(was)?.generatedAt === drafted?.generatedAt
      ? 'changed'
      : now
  return { stale, newest: change ? specCommit : null }
}

/**
 * THE CHANGED ROW LIT (moment 14): a row whose state or sentence differs from the reading before
 * the gate refused a press. A row new to this reading is lit too.
 */
function lightUp(rows: Row[], before: Row[]): Row[] {
  return rows.map((row) => {
    const was = before.find((b) => b.id === row.id)
    return was === undefined || was.state !== row.state || was.words !== row.words
      ? { ...row, lit: true }
      : row
  })
}

/**
 * GOING LIVE, MOMENTS 10, 11 AND 14 (F5 Tasks 6 and 10; F5b Task 3): what stands between the app
 * and its students, from the day the draft exists. The version that would go live; the three steps
 * in UBC's order, one card at a time (F5b, D2); the short jobs, each in our words; and, once every
 * blocking item is met, *[Let your students in]*. Nothing else is a stopgap, and **on a switched-off
 * app nothing is pressed** (F5b Decision 16): every step and row says where it stands, with no
 * button. Read again whenever the page is shown again.
 */
export function GoingLive({
  platform,
  ours,
  project,
  expire,
  now = () => new Date(),
  timeZone,
  then = null,
}: {
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  expire: () => void
  now?: () => Date
  timeZone?: string | undefined
  /**
   * Where the step-up sent them back to: `live` to finish letting their students in (Decision 10),
   * `dry-run` to run the dry run (Task 7, Spec action 8 (b)), `load-rehearsal` to run the test with
   * everyone at once (m280).
   */
  then?: Then
}) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  // BACK FROM SIGNING IN AGAIN: said once, and `then` taken out of the address without a
  // navigation (the focus stays put), so a reload is not "back" again.
  // Said once: a gate refusal draws the card again, and it is not "back" again then (m10).
  const [back, setBack] = useState(then === 'live')
  const [backToDryRun] = useState(then === 'dry-run')
  const [backToLoad] = useState(then === 'load-rehearsal')
  useEffect(() => {
    if (back || backToDryRun || backToLoad)
      remember(`/apps/${encodeURIComponent(project.slug)}/going-live`)
  }, [back, backToDryRun, backToLoad, project.slug])
  // PRESSED IN THIS PAGE: the card that let them in stays, whatever the page reads meanwhile,
  // until it ends in its own words (a launch heard mid-press never unmounts it).
  const [pressed, setPressed] = useState(false)
  // THE GATE REFUSED A PRESS: the rows as they were, to light the one that changed.
  const [gate, setGate] = useState<Row[] | null>(null)
  // LAUNCHED, BY THE PROJECT OR BY THE CHECKLIST, AND KEPT: the App reads the project once per
  // slug, so a launch since is heard here first; once heard it stays said (a launch is not undone
  // in F5), and nothing more is read, so a later read that fails can never turn it back.
  const [heard, setHeard] = useState(false)
  const launched = (project.launchedAt ?? null) !== null || heard
  // SWITCHED OFF (F5b Decision 16): the platform refuses every press, so none is drawn.
  const off = project.state === 'archived'

  // Seen now, for a handler that outlives a render.
  const seenNow = useRef<Seen | undefined>(undefined)
  seenNow.current = loaded.state === 'ready' ? loaded.seen : undefined
  // m17: the next read is one nobody asked for (the page shown again).
  const quiet = useRef(false)

  useEffect(() => {
    if (launched) return
    let live = true
    const quietly = quiet.current
    quiet.current = false
    read(platform, project, now(), timeZone, seenNow.current, quietly).then(
      (seen) => {
        if (!live) return
        if (seen.launched) setHeard(true)
        // Ready again: the gate's line and its lit rows are history (the final review's M1).
        if (seen.ready) setGate(null)
        setLoaded({ state: 'ready', seen })
      },
      (error: unknown) => {
        if (!live) return
        const refusal = refusalOf(error)
        if (refusal.kind === 'signed-out') expire()
        // m17: a quiet read that fails keeps a good page as it stands, and reports nothing (each
        // showing would file another while Manifest is out of reach): its line for us, and the
        // next showing reads again. The trouble is said on a read they asked for.
        else if (quietly && seenNow.current !== undefined) {
          if (refusal.kind === 'refused') console.warn(refusedLine(refusal))
        } else setLoaded({ state: 'trouble', trouble: refusal })
      },
    )
    return () => {
      live = false
    }
    // `now` is a clock, read once per attempt: never a reason to read again.
  }, [platform, project, timeZone, expire, attempt, launched])

  const retry = useCallback(() => {
    setLoaded({ state: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  // SHOWN AGAIN, READ AGAIN (Decision 16): an administrator records things while they are away.
  // Quietly: what is on the page stays until the new reading answers.
  useEffect(() => {
    const shown = () => {
      if (document.visibilityState !== 'visible') return
      quiet.current = true
      setAttempt((n) => n + 1)
    }
    document.addEventListener('visibilitychange', shown)
    return () => document.removeEventListener('visibilitychange', shown)
  }, [])

  const onGate = useCallback(() => {
    const seen = seenNow.current
    setBack(false)
    setPressed(false)
    setGate(seen?.rows ?? [])
    // The gate said it is not ready: no button while the checklist is read again.
    setLoaded((l) =>
      l.state === 'ready' ? { state: 'ready', seen: { ...l.seen, ready: false } } : l,
    )
    setAttempt((n) => n + 1)
  }, [])
  const onHold = useCallback((hold: boolean) => {
    setPressed(hold)
    if (hold) setGate(null)
  }, [])
  const onLanded = useCallback(() => setHeard(true), [])
  // Something a press heard moved the checklist (the dry run's answer; trying-out's version changed
  // under *[Let your students in]*): read it again, quietly.
  const readAgain = useCallback(() => setAttempt((n) => n + 1), [])

  const slug = encodeURIComponent(project.slug)
  const tryingOut = `/apps/${slug}/preview?tab=trying-out`
  const seen =
    loaded.state === 'ready'
      ? gate === null
        ? loaded.seen
        : { ...loaded.seen, rows: lightUp(loaded.seen.rows, gate) }
      : undefined
  // THE LAST GOOD READING, AND THE LIVE ADDRESS: a card the page holds (a press under way, or its
  // end) is drawn from them when a reading since fails (the final review's I2, Review Focus 3).
  const lastSeen = useRef<Seen | undefined>(undefined)
  if (seen !== undefined) lastSeen.current = seen
  const lastProduction = useRef<Schemas['Environment'] | undefined>(undefined)
  if (seen?.production !== undefined) lastProduction.current = seen.production
  const basis = seen ?? lastSeen.current
  const production = lastProduction.current
  // The card: held to its end once a press is under way; otherwise only as the offer, on a first
  // launch this reading says is ready (never beside "It's live.", never when not ready: I1).
  const offer =
    production !== undefined &&
    basis !== undefined &&
    (pressed || (seen !== undefined && !launched && seen.ready && !off))
  return (
    <div className="going-live">
      <h1 className="page-title">{g.title}</h1>
      {launched && !pressed ? (
        // Decision 2: after launch the page stays, says so, and points at the Overview.
        <p className="body-lead">
          {g.live} <a {...linkTo(`/apps/${slug}`)}>{g.toOverview}</a>
        </p>
      ) : launched || loaded.state === 'loading' ? null : ( // Nothing said until it is read: it may turn out launched (no first launch's lead).
        <p className="body-lead">{g.lead}</p>
      )}
      {loaded.state === 'trouble' ? (
        <TroubleNotice trouble={loaded.trouble} onRetry={retry} />
      ) : null}
      {gate !== null && !launched ? (
        <p className="body-lead going-live__gate" role="status">
          {g.letIn.gate}
        </p>
      ) : null}
      {offer ? (
        <LetStudentsIn
          platform={platform}
          ours={ours}
          project={project}
          ready={basis.ready}
          launched={launched}
          candidate={basis.candidate}
          production={production}
          back={back}
          expire={expire}
          now={now}
          timeZone={timeZone}
          onHold={onHold}
          onGate={onGate}
          onLanded={onLanded}
          onChanged={readAgain}
        />
      ) : null}
      {!launched && seen !== undefined ? (
        <WhatStands
          seen={seen}
          tryingOut={tryingOut}
          card={(step, note) =>
            // F5b Tasks 6 and 7: each step's card; none on a switched-off app (Decision 16). The
            // step's note is a registration card's to say, or not (m196).
            off ? (
              note
            ) : step.id === 'assessment' ? (
              <>
                {note}
                <AssessmentCard
                  step={step}
                  platform={platform}
                  ours={ours}
                  project={project}
                  stale={seen.stale}
                  expire={expire}
                  onChanged={readAgain}
                />
              </>
            ) : (
              <RegistrationCard
                key={step.id}
                step={step}
                note={note}
                newestCommit={seen.newest}
                environment={step.id}
                platform={platform}
                ours={ours}
                project={project}
                stale={seen.stale}
                expire={expire}
                onChanged={readAgain}
              />
            )
          }
          job={(row) =>
            off ? (
              <RowView key={row.id} row={{ ...row, action: null }} />
            ) : row.id === 'rehearsal' ? (
              <DryRun
                key={row.id}
                row={row}
                platform={platform}
                ours={ours}
                project={project}
                production={seen.production}
                candidate={seen.candidate?.releaseId ?? null}
                back={backToDryRun}
                expire={expire}
                onRan={readAgain}
              />
            ) : row.id === 'load-rehearsal' ? (
              <LoadRehearsal
                key={row.id}
                row={row}
                platform={platform}
                ours={ours}
                project={project}
                candidate={seen.candidate?.releaseId ?? null}
                back={backToLoad}
                expire={expire}
                onRan={readAgain}
              />
            ) : row.id === 'admin-approval' ? (
              <SignOff
                key={row.id}
                row={row}
                decided={seen.decided}
                unread={seen.unread}
                candidate={seen.candidate?.releaseId ?? null}
                platform={platform}
                ours={ours}
                project={project}
                expire={expire}
                onAsked={readAgain}
              />
            ) : (
              <RowView key={row.id} row={row} />
            )
          }
        />
      ) : null}
    </div>
  )
}

/**
 * What stands between the app and its students: the version, the three steps (F5b), the short
 * jobs, each drawn by its own component where it has one (the dry run's, Task 7; the sign-off's,
 * Task 8).
 */
function WhatStands({
  seen,
  tryingOut,
  card,
  job,
}: {
  seen: Seen
  tryingOut: string
  /** What the current step's card offers (F5b Tasks 6 and 7), and the step's note (m196). */
  card: (step: Step, note: ReactNode) => ReactNode
  job: (row: Row) => ReactNode
}) {
  const id = useId()
  return (
    <>
      {seen.version === undefined ? (
        <p className="body-lead">
          {g.noVersion} <a {...linkTo(tryingOut)}>{g.toTryingOut}</a>
        </p>
      ) : (
        <p className="body-lead">{g.version(seen.version)}</p>
      )}
      <Steps steps={seen.steps}>{card}</Steps>
      <section className="going-live__jobs" aria-labelledby={id}>
        <h2 id={id} className="heading">
          {g.shortJobs.title}
        </h2>
        <p className="body-small going-live__jobs-lead">{g.shortJobs.lead}</p>
        {/* One list, named by the heading, and never drawn empty (m2): code review is set apart in
            it by its row, last (`rowsOf`'s order). */}
        {seen.rows.length === 0 ? null : (
          <ul className="going-live__rows" aria-labelledby={id}>
            {seen.rows.map(job)}
          </ul>
        )}
      </section>
    </>
  )
}
