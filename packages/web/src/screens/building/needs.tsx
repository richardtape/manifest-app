import type { Needs, RoundView } from '@manifest-app/server/progress'
import { Button, Card, StateChip } from '@manifest-app/ui'
import { Children, useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { words } from '../../words.js'
import { monthResetsAt, whenWords } from '../describe/model.js'
import { SupportReference, useReported } from '../reference.js'
import { dayWords, vancouverDays } from '../going-live/steps.js'
import type { Also, Asked } from './asked.js'
import { detailWords } from './detail.js'
import { ADMIN, MODEL_NONE, money, SIGN_IN_REFUSED } from './model.js'

/**
 * What a card's buttons do: Carry on, Try again, Try a different way; Stop here. Every card of
 * a round that still holds its app offers Stop here (F4 Decision 5), or the changes waiting
 * behind it could only move on by Carry on, which spends (the whole-branch review's I1).
 */
export interface Presses {
  /** Absent for a conversation that is not the reader's (F6b D3): only its person carries it on. */
  build?: (way?: 'different') => void
  /** Absent unless it is theirs, or they own the app (F6b D3). */
  stop?: () => void
  /** F6b Decision 10: [Leave it out], their own alone; `leaving` while its change starts. */
  leaveOut?: () => void
  leaving?: boolean
  /** F6b Task 14 (D14.1, D14.8): [Ask UBC's identity team], their own alone; `asking` while it sends. */
  ask?: () => void
  asking?: boolean
  /** MINORS m179: what else the press found the draft would change, now named on the card. */
  askAlso?: Also | null
}

/** `plain` is still: a Stop they chose (Rich), which is neither a problem nor a wait. */
type Tone = 'attention' | 'waiting' | 'plain'

/** One card: what is true, its reference where it is a problem, and its buttons. */
function NeedsCard({
  tone,
  first = null,
  said,
  reference,
  actions,
  children,
}: {
  tone: Tone
  /** Said before the rest: who stopped it (F6b Decision 6). */
  first?: string | null
  said: string
  reference: string | null
  /** Its buttons' row, for a card that moves the focus among them (m106). */
  actions?: RefObject<HTMLDivElement | null>
  children?: ReactNode
}) {
  return (
    <Card tone={tone}>
      {first === null ? null : <p className="body-lead">{first}</p>}
      <p className="body-lead">{said}</p>
      {reference === null ? null : <SupportReference reference={reference} />}
      {Children.toArray(children).length === 0 ? null : (
        <div ref={actions} className="describe__actions">
          {children}
        </div>
      )}
    </Card>
  )
}

/** Each press, drawn only where the reader may make it (F6b D3). */
const build = (presses: Presses, label: string, way?: 'different') => {
  const pressed = presses.build
  return pressed === undefined ? null : (
    <Button kind="primary" onClick={() => (way === undefined ? pressed() : pressed(way))}>
      {label}
    </Button>
  )
}
const carryOn = (presses: Presses) => build(presses, words.building.carryOn)
const stopHere = (presses: Presses) =>
  presses.stop === undefined ? null : (
    <Button kind="secondary" onClick={presses.stop}>
      {words.building.stopHere}
    </Button>
  )

/**
 * Our server restarted under their work (Review Focus 3): a problem, so a reference of ours; or
 * (m12) only its token forgotten while it waited its turn: the same words, nothing to report.
 */
function Interrupted({ presses, forgotten }: { presses: Presses; forgotten: boolean }) {
  return forgotten ? (
    <InterruptedCard presses={presses} reference={null} />
  ) : (
    <InterruptedReported presses={presses} />
  )
}

function InterruptedReported({ presses }: { presses: Presses }) {
  const reference = useReported({ code: 'ROUND_INTERRUPTED' })
  return <InterruptedCard presses={presses} reference={reference} />
}

function InterruptedCard({
  presses,
  reference,
}: {
  presses: Presses
  reference: string | null
}) {
  return (
    <NeedsCard
      tone="attention"
      said={words.building.needs.interrupted}
      reference={reference}
    >
      {carryOn(presses)}
      {stopHere(presses)}
    </NeedsCard>
  )
}

/**
 * F6b DECISION 9, AND TASK 14 (FE-47): UBC's identity team must agree first, and the person asks
 * them through the Manifest team (D14.1), reading where it has got to from production's
 * registration (D14.2: `asked`, the page's reading; undefined while it is read, when nothing is
 * theirs to ask yet). [Leave it out] stays beside it (D14.7). MINORS m106: THE FOCUS FOLLOWS A
 * PRESS (the sign-off's pattern): onto its working words while it works, and back to the card's
 * first button when it did not go through (its notice says why), never lost to the page.
 */
function DetailCard({
  details,
  asked,
  presses,
  now,
  timeZone,
}: {
  details: Extract<Needs, { kind: 'detail' }>['details']
  asked: Asked | undefined
  presses: Presses
  now: () => Date
  timeZone: string | undefined
}) {
  const d = words.building.detail
  const steps = words.goingLive.steps
  const working =
    presses.asking === true ? d.asking : presses.leaving === true ? d.leavingOut : null
  const workingRef = useRef<HTMLSpanElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const was = useRef(working !== null)
  useEffect(() => {
    const before = was.current
    was.current = working !== null
    if (working !== null && !before) workingRef.current?.focus()
    else if (working === null && before)
      actionsRef.current?.querySelector('button')?.focus()
  }, [working])
  /** F5b's wait, in its words: "sent 5 October" · "waiting 2 days", in Vancouver days. */
  const since = (from: string | null, said: (day: string) => string): string[] => {
    if (from === null) return []
    const day = dayWords(from, timeZone)
    const waited = vancouverDays(from, now())
    return [
      ...(day === null ? [] : [said(day)]),
      ...(waited === null ? [] : [steps.waiting(waited)]),
    ]
  }
  const lines: string[] =
    asked?.kind === 'agreed'
      ? [d.agreed]
      : [
          d.needs(detailWords(details)),
          ...(presses.askAlso == null || asked?.kind !== 'ask'
            ? []
            : [
                ...(presses.askAlso.dropped.length === 0
                  ? []
                  : [d.alsoDrops(detailWords(presses.askAlso.dropped))]),
                ...(presses.askAlso.moved ? [d.alsoMoves] : []),
              ]),
          ...(asked?.kind === 'team' && asked.other === true
            ? // MINORS m177 (FE-60): another request out; this one can be asked once it is answered.
              [
                [d.otherTeam, ...since(asked.sentAt, steps.sent)].join(' · '),
                d.otherAfter,
              ]
            : asked?.kind === 'ubc' && asked.other === true
              ? [
                  [d.otherUbc, ...since(asked.since, steps.since)].join(' · '),
                  d.otherAfter,
                ]
              : asked?.kind === 'team'
                ? [
                    [steps.withTeam, ...since(asked.sentAt, steps.sent)].join(' · '),
                    steps.production.onward,
                  ]
                : asked?.kind === 'ubc'
                  ? [
                      [steps.production.with, ...since(asked.since, steps.since)].join(
                        ' · ',
                      ),
                    ]
                  : asked?.kind === 'ask' && asked.after === 'handed-back'
                    ? [steps.handedBack, steps.handedBackNote]
                    : asked?.kind === 'ask' && asked.after === 'questions'
                      ? [steps.asked, steps.askedNote]
                      : []),
        ]
  const waiting = asked?.kind === 'team' || asked?.kind === 'ubc'
  const ask = asked?.kind === 'ask' ? presses.ask : undefined
  // Only what the reader may press (F6b D3), and no empty row when that is nothing (the review's m9).
  const pressable =
    asked?.kind === 'agreed'
      ? presses.build !== undefined || presses.stop !== undefined
      : ask !== undefined || presses.leaveOut !== undefined || presses.stop !== undefined
  return (
    <Card tone={waiting ? 'waiting' : 'attention'}>
      {/* Each line as NeedsCard draws its two (the walk: a plain <p> stood apart from the rest). */}
      {lines.map((line, i) => (
        <p key={i} className="body-lead">
          {line}
        </p>
      ))}
      {working === null && !pressable ? null : (
        <div ref={actionsRef} className="describe__actions">
          {working !== null ? (
            <span ref={workingRef} tabIndex={-1} role="status">
              <StateChip state="working" label={working} />
            </span>
          ) : asked?.kind === 'agreed' ? (
            <>
              {carryOn(presses)}
              {stopHere(presses)}
            </>
          ) : (
            <>
              {ask === undefined ? null : (
                <Button kind="primary" onClick={ask}>
                  {d.ask}
                </Button>
              )}
              {presses.leaveOut === undefined ? null : (
                <Button
                  kind={ask === undefined ? 'primary' : 'secondary'}
                  onClick={presses.leaveOut}
                >
                  {d.leaveOut}
                </Button>
              )}
              {/* F4 Decision 5: a round that holds its app can always be stopped here. */}
              {stopHere(presses)}
            </>
          )}
        </div>
      )}
    </Card>
  )
}

/**
 * M10 (F4's deferred Minor): A NEED THIS PAGE DOES NOT KNOW, from a newer server. Never nothing:
 * our generic words and buttons, with the reference our server recorded, or one of ours,
 * reported once, the kind as its operation (camel-cased, as our server takes one).
 */
function Undrawn({
  kind,
  reference,
  presses,
}: {
  kind: string
  reference: string | null
  presses: Presses
}) {
  if (reference !== null)
    return (
      <NeedsCard tone="attention" said={words.refused.body} reference={reference}>
        {carryOn(presses)}
        {stopHere(presses)}
      </NeedsCard>
    )
  return <UndrawnReported kind={kind} presses={presses} />
}

function UndrawnReported({ kind, presses }: { kind: string; presses: Presses }) {
  const operation = kind
    .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 64)
  const reference = useReported({
    code: 'NEEDS_NOT_DRAWN',
    ...(/^[a-z]/.test(operation) ? { operation } : {}),
  })
  return (
    <NeedsCard tone="attention" said={words.refused.body} reference={reference}>
      {carryOn(presses)}
      {stopHere(presses)}
    </NeedsCard>
  )
}

/** A need, in words: the walk-through's, Rich's, or ours (words.ts marks which). */
function needCard(
  needs: Exclude<Needs, { kind: 'token' }>,
  reference: string | null,
  presses: Presses,
  now: () => Date,
  timeZone: string | undefined,
  asked: Asked | undefined,
): ReactNode {
  const said = words.building.needs
  switch (needs.kind) {
    case 'tries':
      return (
        <NeedsCard
          tone="attention"
          said={said.tries(needs.step, needs.servingBefore)}
          reference={reference}
        >
          {build(presses, words.building.tryDifferent, 'different')}
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'checkpoint':
      return (
        <NeedsCard
          tone="attention"
          said={said.checkpoint(
            money(needs.capUsd),
            needs.monthLeftUsd === null ? null : money(needs.monthLeftUsd),
          )}
          reference={null}
        >
          {carryOn(presses)}
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'withdrawn':
      // Not a problem, and not the $2: the platform's rule for an app's data level (Rich: ask first).
      return (
        <NeedsCard tone="attention" said={said.withdrawn} reference={null}>
          {carryOn(presses)}
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'month': {
      // Before a first session there is no reset: the contract's rule, the first of the month.
      const resets =
        needs.resetsAt === null ? monthResetsAt(now()) : new Date(needs.resetsAt)
      return (
        <NeedsCard
          tone="attention"
          said={said.month(whenWords(resets, timeZone))}
          reference={reference}
        >
          {stopHere(presses)}
        </NeedsCard>
      )
    }
    case 'conflict':
      return (
        <NeedsCard tone="attention" said={said.conflict} reference={reference}>
          {build(presses, words.building.tryAgain)}
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'moves':
      return (
        <NeedsCard tone="attention" said={said.moves} reference={reference}>
          {carryOn(presses)}
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'unreachable':
      // Rich, 2026-12-21, and of the platform 2026-12-30: our server tries again by itself, so there is nothing to carry
      // on; only Stop. Of the platform it is said in the platform's own words.
      if (needs.resumes === true)
        return (
          <NeedsCard
            tone="waiting"
            said={needs.what === 'model' ? words.paused : said.unreachable.platform}
            reference={reference}
          >
            {stopHere(presses)}
          </NeedsCard>
        )
      return (
        <NeedsCard
          tone="waiting"
          said={said.unreachable[needs.what]}
          reference={reference}
        >
          {carryOn(presses)}
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'line':
    case 'rooms':
      // Rich, 2026-12-30: it starts by itself, so there is nothing to carry on; no problem, so no reference.
      return (
        <NeedsCard tone="waiting" said={said[needs.kind]} reference={null}>
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'stalled':
      // F5 Decision 14: Carry on asks again (a retry re-pays, so it is theirs to press).
      return (
        <NeedsCard
          tone="attention"
          said={
            needs.smaller
              ? words.stalled.smaller(words.building.carryOn)
              : words.stalled[needs.why]
          }
          reference={reference}
        >
          {carryOn(presses)}
          {stopHere(presses)}
        </NeedsCard>
      )
    case 'cannot':
      return (
        <NeedsCard tone="waiting" said={said.cannot(needs.what)} reference={reference} />
      )
    case 'detail':
      return (
        <DetailCard
          details={needs.details}
          asked={asked}
          presses={presses}
          now={now}
          timeZone={timeZone}
        />
      )
    case 'refused':
      if (needs.code === SIGN_IN_REFUSED || needs.code === MODEL_NONE)
        return (
          <NeedsCard
            tone="waiting"
            said={needs.code === MODEL_NONE ? said.noModel : said.signInRefused}
            reference={reference}
          >
            {carryOn(presses)}
            {stopHere(presses)}
          </NeedsCard>
        )
      return ADMIN.has(needs.code) ? (
        <NeedsCard tone="waiting" said={said.waitingOnAdmin} reference={reference}>
          {carryOn(presses)}
          {stopHere(presses)}
        </NeedsCard>
      ) : (
        <NeedsCard tone="attention" said={words.refused.body} reference={reference}>
          {carryOn(presses)}
          {stopHere(presses)}
        </NeedsCard>
      )
    default: {
      // Every kind above, or typecheck says so; a newer server's kind is still drawn (M10).
      const unknown: never = needs
      return (
        <Undrawn
          kind={String((unknown as { kind?: unknown }).kind)}
          reference={reference}
          presses={presses}
        />
      )
    }
  }
}

/** A need that waits on someone other than its person: said as it is, to whoever reads it. */
const waitsOnOthers = (
  needs: Exclude<Needs, { kind: 'token' }>,
  asked: Asked | undefined,
): boolean =>
  needs.kind === 'unreachable' ||
  needs.kind === 'line' ||
  needs.kind === 'rooms' ||
  needs.kind === 'cannot' ||
  (needs.kind === 'refused' &&
    (needs.code === SIGN_IN_REFUSED ||
      needs.code === MODEL_NONE ||
      ADMIN.has(needs.code))) ||
  // F6b Task 14: a new detail asked for, with the Manifest team or UBC.
  (needs.kind === 'detail' && (asked?.kind === 'team' || asked?.kind === 'ubc'))

/**
 * WHAT A ROUND NEEDS OF THEM, ONE CARD (F3 Task 11): each `Needs` in the walk-through's words,
 * a problem's with its reference, and a stopped or interrupted round's own. A token needs
 * nothing of them: the page hands one over without a word (building.tsx).
 */
export function RoundNeeds({
  round,
  presses,
  stoppedBy = null,
  whose = null,
  asked,
  now,
  timeZone,
}: {
  round: RoundView | null
  presses: Presses
  /** F6b Task 14 (D14.2): where a new detail's ask has got to; undefined while it is read. */
  asked?: Asked | undefined
  /**
   * F6b Decision 6: who stopped it, when it says something its own person did not do: *"Stopped
   * by Alex."*, or its person taken off the app, said instead of the card.
   */
  stoppedBy?: { said: string; removed: boolean } | null
  /**
   * F6b D3: the conversation's person, when the reader is someone else. What it needs of its
   * person is theirs to read and answer (their allowance, their Carry on): a colleague reads whose
   * wait it is. A wait on someone else (Manifest, an administrator, the model) is said as it is.
   */
  whose?: string | null
  now: () => Date
  timeZone: string | undefined
}) {
  if (round === null) return null
  const theirs = (presses: Presses) =>
    whose === null ? null : (
      <NeedsCard tone="attention" said={words.together.waitsFor(whose)} reference={null}>
        {stopHere(presses)}
      </NeedsCard>
    )
  if (round.status === 'stopped')
    return stoppedBy?.removed === true ? (
      <NeedsCard tone="plain" said={stoppedBy.said} reference={null} />
    ) : (
      <NeedsCard
        tone="plain"
        first={stoppedBy?.said ?? null}
        said={words.building.needs.stopped}
        reference={null}
      >
        {carryOn(presses)}
      </NeedsCard>
    )
  if (round.status === 'interrupted')
    return (
      theirs(presses) ?? <Interrupted presses={presses} forgotten={round.forgotten} />
    )
  const needs = round.needs
  if (needs === null) return null
  // A token is handed over without a word by its person's page; another's waits on them (m90).
  if (needs.kind === 'token') return round.status === 'needs-you' ? theirs(presses) : null
  // A round needs them while it waits; once built, only what it could not add is said.
  if (
    round.status !== 'needs-you' &&
    !(round.status === 'done' && needs.kind === 'cannot')
  )
    return null
  if (whose !== null && !waitsOnOthers(needs, asked)) return theirs(presses)
  return needCard(needs, round.reference, presses, now, timeZone, asked)
}
