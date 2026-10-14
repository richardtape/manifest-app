import type { Schemas } from '@manifest/contract'
import type { AnswerRow, DraftView } from '@manifest-app/server/progress'
import { Button, Card, Disclosure, FieldCount, StateChip } from '@manifest-app/ui'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { OurRefusal, type Ours, type Spent } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf } from '../../platform/refusal.js'
import { words } from '../../words.js'
import { PressNotice } from '../change/notice.js'
import { pressFailed, useFocusTo, type Notice } from '../change/press.js'
import { monthResetsAt, whenWords } from '../describe/model.js'
import { countOf, tooLong } from '../limits.js'
import { SUGGESTING } from '../making/token.js'
import { SupportReference } from '../reference.js'
import { stillAhead, type Stale } from './stale.js'
import type { Step } from './steps.js'

const w = words.goingLive.assessment
const st = words.goingLive.stale
/** The whole-branch review's I3: sent from elsewhere meanwhile, as the registration card says it. */
const MOVED = words.goingLive.registration.refused.moved

/** Where the step stands, as its record says it: what a refusal's words are held against. */
const standing = (step: Step, record: PA | null) =>
  [step.kind, record?.state, record?.updatedAt, record?.draft?.generatedAt].join('|')
type PA = Schemas['PrivacyAssessment']
type Draft = Schemas['PrivacyAssessmentDraft']

/** The platform's bound on an answer (FE-46 as it landed: 2,000). */
export const ANSWER_LIMIT = 2_000
/** How long after the last keystroke an answer is saved (Decision 11). */
const SAVE_AFTER_MS = 1_000
/** How often what is kept is read again while our agent is at it. */
const POLL_MS = 2_000

/** Every gap the platform names (FE-46 Task 4: stable ids), each asked in our words. */
export const GAP_IDS = Object.keys(w.gaps) as readonly (keyof typeof w.gaps)[]

/** A gap in our words, by its id; null for one we do not know (a draft from before ids, a new gap). */
export function gapWords(id: string): string | null {
  return Object.hasOwn(w.gaps, id) ? w.gaps[id as keyof typeof w.gaps] : null
}

/** A gap as the person reads it: ours by its id, else the platform's own sentence (FE-9's one exception). */
const askOf = (gap: { id: string; text: string }) => gapWords(gap.id) ?? gap.text

/**
 * WHAT OUR AGENT IS HANDED OF THE DRAFT (Decision 7), pure: each section's id and title, its facts'
 * sentences, and its gaps by id. Never a fact's `label` or `source`: what Manifest read is the
 * agent's to know, where it read it is not.
 */
export function draftViewOf(draft: Draft): DraftView {
  return {
    generatedAt: draft.generatedAt,
    // MINORS m158: the commit it was drawn from, so our agent reads the app as it was assessed.
    fromCommit: draft.fromCommit,
    sections: draft.sections.map((section) => ({
      id: section.id,
      title: section.title,
      facts: section.facts.map((fact) => fact.value),
      gaps: section.gaps.map((gap) => ({ key: gap.id, ask: gap.text })),
    })),
  }
}

/** No setState after the card has gone (F6 sitting 6's review). */
export function useLive() {
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  return live
}

/**
 * THE ASSESSMENT'S CARD (F5b Task 6; the design's §2, step 1), under step 1's `ClockItem`:
 * - **nothing on file, or sent back by the Privacy Office**: *[Start]* drafts it in the person's
 *   session (no step-up), then what follows is the draft's;
 * - **a draft theirs to check and send** (drafted, handed back, or drafted again): what Manifest
 *   filled in, behind a closed disclosure, and a field for each gap our agent suggests; (Task 7) a
 *   draft drawn from a version no longer on trying-out is drafted again, never sent;
 * - **sent** (with the Manifest team, or UBC): what they sent, read back from the record (FE-46),
 *   behind a closed disclosure.
 * Every press is theirs, fails through F6's `PressNotice`, and the page reads again after it.
 */
export function AssessmentCard({
  step,
  platform,
  ours,
  project,
  stale,
  expire,
  onChanged,
}: {
  step: Step
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  /** F5b Task 7: the page's reading of the record's draft (`staleOf`): `changed` is drafted again. */
  stale: Stale
  expire: () => void
  onChanged: () => void
}) {
  const record = step.record as PA | null
  const live = useLive()
  // A draft this card's [Start] made: drawn at once, until the page's reading has it.
  const [made, setMade] = useState<PA | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  // Review Focus 1 (the review's I2): drafted again elsewhere as they sent. Said here, so the words
  // stay with the new draft the page reads, whose fields are drawn afresh.
  const [draftedAgain, setDraftedAgain] = useState(false)
  // The whole-branch review's I3 (Review Focus 1): a press the page answers by reading again, and
  // where the step stood when it was met; said while the reading stands as it was.
  const [refused, setRefused] = useState<string | null>(null)
  const why = refused !== null && refused === standing(step, record) ? MOVED : null
  // MINORS m151: [Start]'s place, and the first sentence of the draft it drew.
  const focus = useFocusTo<'start' | 'drawn'>()

  const start = async () => {
    setNotice(undefined)
    setRefused(null)
    setDrafting(true)
    try {
      const drafted = await platform.draftPrivacyAssessment(
        project.id,
        crypto.randomUUID(),
      )
      if (!live.current) return
      setDrafting(false)
      setDraftedAgain(false)
      setMade(drafted)
      focus.to('drawn')
      onChanged()
    } catch (error) {
      if (!live.current) return
      setDrafting(false)
      focus.to('start')
      // Sent from another tab meanwhile: the reading says where it is; never a fault.
      const refusal = refusalOf(error)
      if (refusal.kind === 'refused' && refusal.code === 'LAUNCH_RECORD_SUBMITTED') {
        setRefused(standing(step, record))
        return onChanged()
      }
      const failed = pressFailed(error, 'draftPrivacyAssessment')
      if (failed.expired) expire()
      else setNotice(failed)
    }
  }

  // The fields: a draft theirs to check and send, or the newer one [Start] (or [Draft it again]) just
  // made while the page reads again; never once the reading has moved on (sent, or sent from
  // elsewhere: the review's I1), nor once it has it or anything since (sent back, however long the
  // tab stayed open: the whole-branch review's I2).
  const theirs = step.action === 'check-and-send' ? record : null
  const fresh =
    step.action === null ||
    made?.draft == null ||
    !stillAhead(made.draft.generatedAt, record)
      ? null
      : made
  const toAnswer =
    fresh?.draft == null
      ? theirs
      : theirs?.draft == null ||
          Date.parse(fresh.draft.generatedAt) > Date.parse(theirs.draft.generatedAt)
        ? fresh
        : theirs
  // (Task 7) Drawn from a version no longer on trying-out: drafted again, never sent. A draft this
  // card just made is now's, whatever the page last read of the old one.
  const changed = stale === 'changed' && toAnswer !== null && toAnswer === theirs
  const sent =
    (step.kind === 'sent' || step.kind === 'submitted') && record?.gapAnswers != null
      ? record
      : null
  return (
    <div className="going-live__assessment">
      {sent === null ? null : <WhatYouSent record={sent} />}
      {draftedAgain && toAnswer?.draft != null ? (
        <p className="body-small" role="status">
          {w.draftedAgain}
        </p>
      ) : null}
      {changed ? (
        <>
          <p className="body-small">{st.changed}</p>
          {why === null ? null : (
            <p className="body-small" role="status">
              {why}
            </p>
          )}
          {notice === undefined ? null : (
            <div role="alert">
              <Card tone="attention">
                <PressNotice
                  notice={notice}
                  name={project.name ?? project.slug}
                  couldnt={w.couldntStart}
                  className="body-small"
                />
              </Card>
            </div>
          )}
          <div className="going-live__row-action" ref={focus.at('start')}>
            {drafting ? (
              <span role="status">
                <StateChip state="working" label={w.drafting} />
              </span>
            ) : (
              <Button kind="primary" size="sm" onClick={() => void start()}>
                {st.draftAgain}
              </Button>
            )}
          </div>
        </>
      ) : toAnswer?.draft != null ? (
        <Answering
          key={toAnswer.draft.generatedAt}
          draft={toAnswer.draft}
          platform={platform}
          ours={ours}
          project={project}
          expire={expire}
          firstAt={focus.at('drawn')}
          onSent={() => {
            setDraftedAgain(false)
            onChanged()
          }}
          onDraftedAgain={() => {
            setDraftedAgain(true)
            onChanged()
          }}
          onRead={onChanged}
        />
      ) : step.action === 'start' ? (
        <>
          {why === null ? null : (
            <p className="body-small" role="status">
              {why}
            </p>
          )}
          {notice === undefined ? null : (
            <div role="alert">
              <Card tone="attention">
                <PressNotice
                  notice={notice}
                  name={project.name ?? project.slug}
                  couldnt={w.couldntStart}
                  className="body-small"
                />
              </Card>
            </div>
          )}
          <div className="going-live__row-action" ref={focus.at('start')}>
            {drafting ? (
              <span role="status">
                <StateChip state="working" label={w.drafting} />
              </span>
            ) : (
              <Button kind="primary" size="sm" onClick={() => void start()}>
                {w.start}
              </Button>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}

/**
 * Our agent, for this draft: reading what is kept, at work, answered, or failed (with its
 * reference); or (m154) unable to, until the month resets, or until Manifest offers a model we
 * write with: neither is a fault, nor theirs.
 */
type Agent =
  | { state: 'reading' }
  | { state: 'suggesting' }
  | { state: 'done' }
  | { state: 'failed'; reference: string | null }
  | { state: 'month'; spent: Spent }
  | { state: 'none' }

/**
 * A DRAFT, CHECKED AND SENT. What is kept for it is read once (never paid for twice); a draft our
 * agent never saw is suggested for once; while it is at it, read again every 2 s. Each field holds
 * what they typed, else what they kept, else the suggestion; it is saved a second after the last
 * keystroke and as they leave it, never past the platform's bound, which holds the send and keeps
 * their words (ORIENTATION §7: never `maxLength`). The send carries the draft read and exactly the
 * answers on screen, every gap answered (FE-46 (ii)), with one `Idempotency-Key` per press.
 */
function Answering({
  draft,
  platform,
  ours,
  project,
  expire,
  firstAt,
  onSent,
  onDraftedAgain,
  onRead,
}: {
  draft: Draft
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  expire: () => void
  /** MINORS m151: its first sentence, where the focus goes when [Start] drew it. */
  firstAt: (element: HTMLElement | null) => void
  /** Sent: the page reads again. */
  onSent: () => void
  /** Refused `LAUNCH_DRAFT_CHANGED`: said by the card, and the page reads again. */
  onDraftedAgain: () => void
  /** Sent from elsewhere: the page reads again, and its reading says so. */
  onRead: () => void
}) {
  const id = useId()
  const live = useLive()
  const { generatedAt } = draft
  const gaps = draft.sections.flatMap((section) => section.gaps)
  const [kept, setKept] = useState<AnswerRow[]>([])
  const [agent, setAgent] = useState<Agent>({ state: 'reading' })
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  // Our agent asked for this draft from this card: never twice.
  const asked = useRef(false)
  // That request still on its way (A8's 7100 walk): a read meanwhile (StrictMode's second, on the
  // laptop's development build) finds nothing held yet, and our agent is at work, not failed.
  const inFlight = useRef(false)
  const poll = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Answers typed and not yet saved, and the timer that will save each.
  const unsaved = useRef(new Map<string, string>())
  const saving = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  // The latest answer handed to a save, by gap: a refused save is kept again only if it still is.
  const handed = useRef(new Map<string, string>())
  // MINORS m151: the send's place, and [Try again]'s.
  const { at: focusAt, to: focusTo } = useFocusTo<'send' | 'try'>()

  const failedAt = useCallback(
    (error: unknown, operation: string) => {
      const failed = pressFailed(error, operation)
      if (failed.expired) return expire()
      setAgent({ state: 'failed', reference: failed.archived ? null : failed.reference })
    },
    [expire],
  )

  const save = useCallback(
    (key: string) => {
      clearTimeout(saving.current.get(key))
      saving.current.delete(key)
      const answer = unsaved.current.get(key)
      if (answer === undefined) return
      unsaved.current.delete(key)
      handed.current.set(key, answer)
      ours
        .saveAnswer(project.id, { draft: generatedAt, key, answer })
        .catch((error: unknown) => {
          // Nothing is lost: the field keeps it, and the send carries what is on screen.
          const refusal = refusalOf(error)
          if (refusal.kind === 'signed-out') return expire()
          // MINORS m153: and it is kept to save again (as they leave the field, at the next read),
          // unless newer words of theirs already wait to be saved.
          // The review's Minor 4: nor over newer words already handed to a save of their own.
          if (!unsaved.current.has(key) && handed.current.get(key) === answer)
            unsaved.current.set(key, answer)
          console.warn(`We could not keep an answer as it was typed: ${String(error)}`)
        })
    },
    [ours, project.id, generatedAt, expire],
  )
  /** MINORS m153: what is kept was read (the route holds the draft): try again what a save missed. */
  const saveMissed = useCallback(() => {
    for (const key of [...unsaved.current.keys()]) if (!saving.current.has(key)) save(key)
  }, [save])

  // `pressed`: [Try again], whose failure gives it the focus back; our agent's own first ask takes none.
  const suggest = useCallback(
    async (pressed = false) => {
      asked.current = true
      inFlight.current = true
      setAgent({ state: 'suggesting' })
      let operation = 'mintToken'
      let minted: string | null = null
      // Our server answered (its rows, or a refusal of its own): the request, and its token, are over.
      let answered = false
      try {
        const token = await platform.mintToken(
          project.id,
          SUGGESTING,
          crypto.randomUUID(),
        )
        minted = token.token.id
        operation = 'suggestPrivacyAnswers'
        const rows = await ours.suggest(project.id, {
          token: token.secret,
          tokenId: token.token.id,
          draft: draftViewOf(draft),
        })
        answered = true
        if (!live.current) return
        setKept(rows)
        setAgent({ state: 'done' })
        saveMissed()
      } catch (error) {
        // The review's I2: never one cut before our server answered (our deadline, the edge's
        // empty 5xx): it may still be at work on that token, which is left to its day.
        answered = error instanceof OurRefusal && error.code !== 'UNREACHABLE'
        if (!live.current) return
        // At it from another tab, or another person: read again until it has answered.
        if (error instanceof OurRefusal && error.code === 'SUGGESTING') {
          poll.current = setTimeout(() => void look(), POLL_MS)
          return
        }
        // MINORS m154: whose month, and when it comes back; or no model we write with. Said, never
        // reported, and no Try again: neither can work until it changes. The review: only the month
        // our server names (a refusal naming none may be a session's cap), and only our own "none".
        if (
          error instanceof OurRefusal &&
          error.code === 'MODEL_BUDGET_EXHAUSTED' &&
          error.allowance !== null
        )
          return setAgent({ state: 'month', spent: error.allowance })
        if (error instanceof OurRefusal && error.code === 'SUGGEST_MODEL_NONE')
          return setAgent({ state: 'none' })
        failedAt(error, operation)
        if (pressed) focusTo('try')
      } finally {
        inFlight.current = false
        // MINORS m157: the token is its request's alone (our server ends the session before it
        // answers), so it is revoked once our server has answered, whatever it said: never left on
        // *Agents* for a day, nor minted for a 409 and never used.
        if (minted !== null && answered)
          void platform.revokeToken(minted, crypto.randomUUID()).catch(() => undefined)
      }
      // `look` is the read below, which calls this one: it is found when the 409 is met, never earlier.
    },
    [platform, ours, project.id, draft, failedAt, focusTo, saveMissed],
  )

  const look = useCallback(async () => {
    try {
      const view = await ours.assessment(project.id, generatedAt)
      if (!live.current) return
      setKept(view.answers)
      saveMissed()
      if (view.suggesting) {
        setAgent({ state: 'suggesting' })
        poll.current = setTimeout(() => void look(), POLL_MS)
      } else if (view.suggested) setAgent({ state: 'done' })
      else if (view.answers.length === 0 && !asked.current) void suggest()
      // Its own request answers for itself (done, or its failure said with a reference).
      else if (inFlight.current) setAgent({ state: 'suggesting' })
      else setAgent({ state: 'failed', reference: null })
    } catch (error) {
      if (!live.current) return
      // MINORS m152: someone our server does not keep as a member yet (just added): our agent is
      // asked, and its request, whose token proves they are on the app, reads them in.
      if (error instanceof OurRefusal && error.status === 404 && !asked.current)
        return void suggest()
      // Its own request answers for itself (the review's I1: StrictMode's second read, refused as
      // the first was, while that request is on its way).
      if (inFlight.current) return
      failedAt(error, 'readPrivacyAnswers')
    }
  }, [ours, project.id, generatedAt, suggest, failedAt, saveMissed])

  useEffect(() => {
    void look()
    const timers = saving.current
    const left = unsaved.current
    return () => {
      clearTimeout(poll.current)
      // Leaving the page loses nothing typed: what waits to be saved is saved now.
      for (const timer of timers.values()) clearTimeout(timer)
      for (const [key, answer] of left)
        void ours
          .saveAnswer(project.id, { draft: generatedAt, key, answer })
          .catch(() => undefined)
    }
    // Read once, for this draft (the card is keyed on it).
  }, [])

  const type = (key: string, answer: string) => {
    setTyped((now) => ({ ...now, [key]: answer }))
    clearTimeout(saving.current.get(key))
    saving.current.delete(key)
    // Past the platform's bound it is never saved (our server refuses it): kept on screen alone.
    if (tooLong(answer, ANSWER_LIMIT)) {
      unsaved.current.delete(key)
      return
    }
    unsaved.current.set(key, answer)
    saving.current.set(
      key,
      setTimeout(() => save(key), SAVE_AFTER_MS),
    )
  }

  const rowOf = (key: string) => kept.find((row) => row.key === key)
  const valueOf = (key: string) => {
    const row = rowOf(key)
    return typed[key] ?? row?.answer ?? row?.suggested ?? ''
  }
  const fromSuggestion = (key: string) => {
    const row = rowOf(key)
    return typed[key] === undefined && row?.answer == null && row?.suggested != null
  }
  const blank = gaps.some((gap) => valueOf(gap.id).trim() === '')
  // MINORS m155: said once our agent's suggestions are in (or will not come), never while every
  // field is empty because it is still at work; and each field still empty is marked, and named.
  const unanswered =
    blank &&
    (agent.state === 'done' ||
      agent.state === 'failed' ||
      agent.state === 'month' ||
      agent.state === 'none')
  const every = `${id}-every`
  const over = gaps.some((gap) => tooLong(valueOf(gap.id), ANSWER_LIMIT))

  const send = async () => {
    if (blank || over) return
    setNotice(undefined)
    setSending(true)
    try {
      await platform.sendPrivacyAssessment(
        project.id,
        {
          draftGeneratedAt: generatedAt,
          answers: gaps.map((gap) => ({ gapId: gap.id, answer: valueOf(gap.id).trim() })),
        },
        crypto.randomUUID(),
      )
      if (!live.current) return
      setSending(false)
      onSent()
    } catch (error) {
      if (!live.current) return
      setSending(false)
      focusTo('send')
      const refusal = refusalOf(error)
      const code = refusal.kind === 'refused' ? refusal.code : null
      // Review Focus 1: someone moved it while the page was open.
      if (code === 'LAUNCH_DRAFT_CHANGED') return onDraftedAgain()
      if (code === 'LAUNCH_RECORD_SUBMITTED' || code === 'LAUNCH_TRANSITION_INVALID')
        return onRead()
      const failed = pressFailed(error, 'sendPrivacyAssessment')
      if (failed.expired) expire()
      else setNotice(failed)
    }
  }

  return (
    <div className="going-live__answering">
      <p className="body-small" ref={firstAt} tabIndex={-1}>
        {w.filledIn}
      </p>
      <Disclosure summary={w.whatFilledIn}>
        {draft.sections.map((section) => (
          <div key={section.id} className="going-live__filled">
            <p className="body-small going-live__name">{section.title}</p>
            {section.facts.length === 0 ? null : (
              <ul className="body-small">
                {section.facts.map((fact, i) => (
                  <li key={i}>{fact.value}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </Disclosure>
      {gaps.length === 0 ? null : <p className="body-small">{w.onlyYou}</p>}
      {agent.state === 'suggesting' ? (
        <p role="status">
          <StateChip state="working" label={w.suggesting} />
        </p>
      ) : agent.state === 'month' ? (
        <p role="status" className="body-small">
          {w.monthSpent(
            agent.spent.monthlyUsd === null
              ? null
              : `$${agent.spent.monthlyUsd.toFixed(2)}`,
            whenWords(
              agent.spent.resetsAt === null
                ? monthResetsAt(new Date())
                : new Date(agent.spent.resetsAt),
              undefined,
            ),
          )}
        </p>
      ) : agent.state === 'none' ? (
        <p role="status" className="body-small">
          {w.noModel}
        </p>
      ) : agent.state === 'failed' ? (
        <div role="status" className="going-live__suggest-failed">
          <p className="body-small">{w.couldntSuggest}</p>
          {agent.reference === null ? null : (
            <SupportReference reference={agent.reference} />
          )}
          <div className="going-live__row-action" ref={focusAt('try')}>
            <Button kind="secondary" size="sm" onClick={() => void suggest(true)}>
              {w.tryAgain}
            </Button>
          </div>
        </div>
      ) : null}
      {draft.sections.map((section) =>
        section.gaps.length === 0 ? null : (
          <section key={section.id} className="going-live__gaps">
            <h3 className="body-small going-live__name">{section.title}</h3>
            {section.gaps.map((gap) => {
              const field = `${id}-${gap.id}`
              const value = valueOf(gap.id)
              const count = countOf(value, ANSWER_LIMIT)
              const hint = fromSuggestion(gap.id)
                ? w.suggested
                : agent.state === 'done' &&
                    rowOf(gap.id)?.suggested == null &&
                    value === ''
                  ? w.noSuggestion
                  : null
              const empty = unanswered && value.trim() === ''
              const described = [
                ...(hint === null ? [] : [`${field}-hint`]),
                ...(count === undefined ? [] : [`${field}-count`]),
                ...(empty ? [every] : []),
              ].join(' ')
              return (
                <div key={gap.id} className="mf-field">
                  <label className="mf-field__label" htmlFor={field}>
                    {askOf(gap)}
                  </label>
                  {hint === null ? null : (
                    <p className="mf-field__hint" id={`${field}-hint`}>
                      {hint}
                    </p>
                  )}
                  <textarea
                    id={field}
                    className="mf-field__input going-live__answer"
                    value={value}
                    rows={3}
                    onChange={(event) => type(gap.id, event.target.value)}
                    onBlur={() => save(gap.id)}
                    {...(empty ? { 'aria-invalid': true } : {})}
                    {...(described === '' ? {} : { 'aria-describedby': described })}
                  />
                  {count === undefined ? null : (
                    <FieldCount id={`${field}-count`} {...count} />
                  )}
                </div>
              )
            })}
          </section>
        ),
      )}
      {notice === undefined ? null : (
        <div role="alert">
          <Card tone="attention">
            <PressNotice
              notice={notice}
              name={project.name ?? project.slug}
              couldnt={w.couldntSend}
              className="body-small"
            />
          </Card>
        </div>
      )}
      {unanswered ? (
        <p className="body-small" id={every}>
          {w.everyQuestion}
        </p>
      ) : null}
      <div className="going-live__row-action" ref={focusAt('send')}>
        {sending ? (
          <span role="status">
            <StateChip state="working" label={w.sending} />
          </span>
        ) : (
          <Button
            kind="primary"
            size="sm"
            disabled={blank || over}
            onClick={() => void send()}
          >
            {w.send}
          </Button>
        )}
      </div>
    </div>
  )
}

/** WHAT THEY SENT (FE-46 keeps it on the record): each answer under its question, behind a closed disclosure. */
function WhatYouSent({ record }: { record: PA }) {
  const gaps = record.draft?.sections.flatMap((section) => section.gaps) ?? []
  return (
    <Disclosure summary={w.whatYouSent}>
      <dl className="body-small going-live__sent">
        {(record.gapAnswers ?? []).map(({ gapId, answer }) => (
          <div key={gapId}>
            <dt className="going-live__name">
              {gapWords(gapId) ?? gaps.find((gap) => gap.id === gapId)?.text ?? ''}
            </dt>
            <dd>{answer}</dd>
          </div>
        ))}
      </dl>
    </Disclosure>
  )
}
