import type { Schemas } from '@manifest/contract'
import { Button, Card, Disclosure, StateChip } from '@manifest-app/ui'
import { useId, useState, type ReactNode } from 'react'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf } from '../../platform/refusal.js'
import { linkTo, navigate } from '../../router.js'
import { words } from '../../words.js'
import { PressNotice } from '../change/notice.js'
import { pressFailed, useFocusTo, type Notice } from '../change/press.js'
import { mintRequest } from '../making/token.js'
import { useLive } from './assessment.js'
import { attributeWords } from './attributes.js'
import { stillAhead, type Stale } from './stale.js'
import { asksNothingNew, inForce, type Step } from './steps.js'

const r = words.goingLive.registration
/** *[Start]*, its working words, the send and *"drafted again"* are the assessment's. */
const a = words.goingLive.assessment
const st = words.goingLive.stale
type IAM = Schemas['IamRegistration']
type Package = Schemas['RegistrationPackage']
type Attribute = Package['attributes'][number]

/**
 * A RECORD MOVED UNDER THE PAGE (Review Focus 1): sent from another tab, UBC's order not met, no
 * draft, an app that signs nobody in, or (FE-47) a change asking for what UBC registered. The page
 * reads again; **while its reading still stands as it was, why is said** (the review's I1: an
 * assessment approved with no number recorded, or a version that signs nobody in while trying-out
 * holds an older one, leaves it so), and once the reading moves, its own words say where it is.
 */
export const READ_AGAIN: Readonly<Record<string, string>> = {
  LAUNCH_RECORD_SUBMITTED: r.refused.moved,
  LAUNCH_TRANSITION_INVALID: r.refused.moved,
  LAUNCH_DRAFT_REQUIRED: r.refused.moved,
  LAUNCH_PIA_NOT_APPROVED: r.refused.piaNumber,
  LAUNCH_STAGING_NOT_REGISTERED: r.refused.tryingOutFirst,
  LAUNCH_CHANGE_EMPTY: r.refused.asksNothingNew,
  LAUNCH_NOT_CWL: r.refused.notCwl,
}

/**
 * F5b TASK 9 (the review's I1): refusals that say a change to the students' registration in force
 * asks UBC for nothing new: the newest version asks what UBC registered, or signs nobody in.
 */
const NOTHING_NEW: ReadonlySet<string> = new Set([
  'LAUNCH_CHANGE_EMPTY',
  'LAUNCH_NOT_CWL',
])

/** Where a step stands, as its record says it: what a refusal's words are held against. */
const standing = (step: Step, record: IAM | null) =>
  [step.kind, record?.state, record?.updatedAt, record?.package?.generatedAt].join('|')

/** An attribute in our words; one we have none for, in words of ours that name no name. */
const asked = (attribute: Attribute) => attributeWords(attribute.name) ?? r.something

/** The newer of two packages (the reading's, or one this card just drew); the reading's on a tie. */
function newest(theirs: Package | null, made: Package | null): Package | null {
  if (made === null) return theirs
  if (theirs === null) return made
  return Date.parse(made.generatedAt) > Date.parse(theirs.generatedAt) ? made : theirs
}

/**
 * THE REGISTRATIONS' CARD (F5b Task 7; the design's §2, steps 2 and 3), under the step's `ClockItem`:
 * - **nothing on file, UBC's questions, or run out**: *[Start]* drafts it in the person's session
 *   (no step-up); the students' address with nothing on trying-out says so instead (no *[Start]*);
 * - **a draft theirs to check and send**: what it asks UBC for, in our words (Decision 14), never
 *   the entity, an address, the certificate or the metadata; an attribute nothing reads needs them,
 *   with *[Take it out]* (Decision 13); a stale draft (Decision 12) is drafted again, never sent;
 * - **sent** (with the Manifest team, or UBC): what they sent, in our words, behind a closed
 *   disclosure.
 * Every press is theirs, fails through F6's `PressNotice`, and the page reads again after it.
 */
export function RegistrationCard({
  step,
  note = null,
  newestCommit = null,
  environment,
  platform,
  ours,
  project,
  stale,
  expire,
  onChanged,
}: {
  step: Step
  /** The step's note (m196): said while this card offers its press, never beside its way out. */
  note?: ReactNode
  /**
   * Minors m197: the newest version the page's reading read, for a change to the students'
   * registration in force: a refusal saying nothing new is asked holds only while it stands.
   */
  newestCommit?: string | null
  environment: 'staging' | 'production'
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  /** The page's reading of the record's draft (`staleOf`). */
  stale: Stale
  expire: () => void
  onChanged: () => void
}) {
  const record = step.record as IAM | null
  const live = useLive()
  const listId = useId()
  const unusedId = useId()
  // A draft this card drew ([Start], [Draft it again]): drawn at once, until the page's reading has it.
  const [made, setMade] = useState<IAM | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [sending, setSending] = useState(false)
  // MINORS m170: the attribute being taken out, so only its own press says so.
  const [taking, setTaking] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ said: string; notice: Notice }>()
  // Review Focus 1: drafted again elsewhere as they sent; said here, so it stays with the new draft.
  const [draftedAgain, setDraftedAgain] = useState(false)
  // The platform's own word that this draft predates the approval (`LAUNCH_DRAFT_STALE`).
  const [refusedStale, setRefusedStale] = useState<string | null>(null)
  // A refusal the page answers by reading again, and where the step stood when it was met.
  const [refused, setRefused] = useState<{
    said: string
    at: string
    code: string
    /** The newest version when it was refused (m197); null when unread. */
    newest: string | null
  } | null>(null)
  // MINORS m151: each press's place, for the focus after it.
  const focus = useFocusTo<string>()
  // Minors m197: a way out (nothing new to ask) holds only while the newest version is the one it
  // was refused on; a read that failed claims no move (m165's rule).
  const moved =
    refused !== null &&
    NOTHING_NEW.has(refused.code) &&
    refused.newest !== null &&
    newestCommit !== null &&
    refused.newest !== newestCommit
  const held =
    refused !== null && refused.at === standing(step, record) && !moved ? refused : null
  const why = held?.said ?? null
  const readAgain = (code: string | null) => {
    const said = code === null ? undefined : READ_AGAIN[code]
    if (code === null || said === undefined) return false
    setRefused({ said, at: standing(step, record), code, newest: newestCommit })
    onChanged()
    return true
  }

  const failed = (error: unknown, operation: string, said: string) => {
    const result = pressFailed(error, operation)
    if (result.expired) expire()
    else setNotice({ said, notice: result })
  }
  const codeOf = (error: unknown) => {
    const refusal = refusalOf(error)
    return refusal.kind === 'refused' ? refusal.code : null
  }

  const draft = async () => {
    setNotice(undefined)
    setRefused(null)
    setDrafting(true)
    try {
      const drafted = await platform.draftIamRegistration(
        project.id,
        environment,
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
      focus.to('draft')
      // (S1: M2) An app that signs nobody in, or sent from elsewhere: the reading says so.
      const code = codeOf(error)
      if (
        (code === 'LAUNCH_NOT_CWL' || code === 'LAUNCH_RECORD_SUBMITTED') &&
        readAgain(code)
      )
        return
      failed(error, 'draftIamRegistration', a.couldntStart)
    }
  }

  // What is theirs to check: the reading's draft, or the newer one this card just drew; never once
  // the reading has moved on (sent, or sent from elsewhere: the assessment's I1), nor once it has it
  // or anything since (UBC's questions, however long the tab stayed open: the whole-branch review's I2).
  // F5b Task 9 (the re-review): a change on the record asking UBC for nothing new is theirs to read
  // too, held against the newest version like any draft, and drawn again when it has moved on.
  const unsent = step.kind === 'needs-change' && step.action === null
  const theirs =
    step.action === 'check-and-send' || unsent ? (record?.package ?? null) : null
  const fresh =
    (step.action === null && !unsent) ||
    made?.package == null ||
    !stillAhead(made.package.generatedAt, record)
      ? null
      : made.package
  const pkg = newest(theirs, fresh)
  // A draft this card just drew is drawn from now's version: the page's reading of the old one is
  // not its, until the page reads again.
  const justMade =
    pkg !== null && pkg === fresh && pkg.generatedAt !== theirs?.generatedAt
  const staleNow: Stale =
    pkg !== null && refusedStale === pkg.generatedAt
      ? 'before-approval'
      : justMade && stale !== 'nothing-on-trying-out'
        ? null
        : stale
  // F5b TASK 9 (the review's I1): A CHANGE TO THE STUDENTS' REGISTRATION IN FORCE THAT ASKS UBC FOR
  // NOTHING NEW (drawn so, read so, or refused so while the reading stands) is never offered to send
  // or start again, which the platform would refuse each time: the newest version asks no more than
  // UBC registered, while the version on trying-out asks more, so the way out is trying-out. **Only
  // while the newest version is the one it was drawn from** (the re-review): moved on since, it is
  // *changed*, with [Draft it again].
  const nothingNew =
    environment === 'production' &&
    record !== null &&
    inForce(record) &&
    staleNow !== 'changed' &&
    ((pkg !== null && asksNothingNew(pkg, record)) ||
      (held !== null && NOTHING_NEW.has(held.code)))

  const send = async (sent: Package) => {
    setNotice(undefined)
    setRefused(null)
    setSending(true)
    try {
      await platform.sendIamRegistration(
        project.id,
        environment,
        { draftGeneratedAt: sent.generatedAt },
        crypto.randomUUID(),
      )
      if (!live.current) return
      setSending(false)
      setDraftedAgain(false)
      onChanged()
    } catch (error) {
      if (!live.current) return
      setSending(false)
      const code = codeOf(error)
      focus.to(code === 'LAUNCH_DRAFT_STALE' ? 'draft' : 'send')
      if (code === 'LAUNCH_DRAFT_CHANGED') {
        setDraftedAgain(true)
        return onChanged()
      }
      if (code === 'LAUNCH_DRAFT_STALE') {
        setRefusedStale(sent.generatedAt)
        return onChanged()
      }
      if (code !== 'LAUNCH_NOT_CWL' && readAgain(code)) return
      failed(error, 'sendIamRegistration', r.couldntSend)
    }
  }

  // [TAKE IT OUT] (Decision 13): the change under way for it, else a change of our words.
  const takeOut = async (attribute: Attribute) => {
    const said = r.takeOutWords(asked(attribute))
    const opened = (id: string) =>
      live.current &&
      navigate(
        `/apps/${encodeURIComponent(project.slug)}/conversations/${encodeURIComponent(id)}`,
      )
    setNotice(undefined)
    setTaking(attribute.name)
    let operation = 'changeForAttribute'
    try {
      const under = await ours.changeForAttribute(project.id, attribute.name)
      if (under !== null) return opened(under.id)
      operation = 'mintToken'
      const minted = await platform.mintToken(
        project.id,
        mintRequest(said, 'changing'),
        crypto.randomUUID(),
      )
      operation = 'startChange'
      const change = await ours.startChange(project.id, {
        words: said,
        token: minted.secret,
        tokenId: minted.token.id,
        attribute: { name: attribute.name },
      })
      opened(change.id)
    } catch (error) {
      if (!live.current) return
      setTaking(null)
      focus.to(`take:${attribute.name}`)
      failed(error, operation, r.couldntTakeOut)
    }
  }

  const sent =
    (step.kind === 'sent' || step.kind === 'submitted') && record?.package != null
      ? record.package
      : null
  const alert =
    notice === undefined ? null : (
      <div role="alert">
        <Card tone="attention">
          <PressNotice
            notice={notice.notice}
            name={project.name ?? project.slug}
            couldnt={notice.said}
            className="body-small"
          />
        </Card>
      </div>
    )
  const working = (label: string) => (
    <span role="status">
      <StateChip state="working" label={label} />
    </span>
  )
  // (The review's M3) A draft drawn from another version: what it says nothing reads is the old
  // version's, so it is not offered to take out; drafted before approval, the version is the same.
  const unused =
    staleNow === 'changed'
      ? []
      : (pkg?.attributes.filter((attribute) => attribute.unused) ?? [])
  const whyLine =
    why === null ? null : (
      <p className="body-small" role="status">
        {why}
      </p>
    )

  return (
    <>
      {nothingNew ? null : note}
      <div className="going-live__registration">
        {sent === null ? null : (
          <Disclosure summary={r.whatYouSent}>
            <ul className="body-small">
              {sent.attributes.map((attribute) => (
                <li key={attribute.name}>
                  {attributeWords(attribute.name) ?? attribute.purpose}
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
        {nothingNew ? (
          <>
            {alert}
            {whyLine}
            <p className="body-small">
              {r.nothingNew}{' '}
              <a
                {...linkTo(
                  `/apps/${encodeURIComponent(project.slug)}/preview?tab=trying-out`,
                )}
              >
                {words.goingLive.toTryingOut}
              </a>
            </p>
          </>
        ) : pkg !== null ? (
          <>
            {draftedAgain ? (
              <p className="body-small" role="status">
                {a.draftedAgain}
              </p>
            ) : null}
            <p
              className="body-small going-live__name"
              id={listId}
              ref={focus.at('drawn')}
              tabIndex={-1}
            >
              {r.whatItAsks}
            </p>
            <ul className="body-small going-live__asks" aria-labelledby={listId}>
              {pkg.attributes.map((attribute) => (
                <li key={attribute.name}>
                  {attributeWords(attribute.name) ?? attribute.purpose}
                </li>
              ))}
            </ul>
            {unused.map((attribute) => (
              <div key={attribute.name} className="going-live__unused">
                {/* The whole-branch review's M4: each [Take it out] described by its own sentence. */}
                <p className="body-small" id={`${unusedId}-${attribute.name}`}>
                  {(pkg.usedAtTruncated ? r.unusedPartly : r.unused)(asked(attribute))}
                </p>
                <div
                  className="going-live__row-action"
                  ref={focus.at(`take:${attribute.name}`)}
                >
                  {taking === attribute.name ? (
                    working(r.takingOut)
                  ) : (
                    <Button
                      kind="secondary"
                      size="sm"
                      describedBy={`${unusedId}-${attribute.name}`}
                      // The review's Minor 3: one change at a time, never a second while one opens.
                      disabled={taking !== null}
                      onClick={() => void takeOut(attribute)}
                    >
                      {r.takeOut}
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {alert}
            {whyLine}
            {staleNow === 'nothing-on-trying-out' ? (
              <p className="body-small">{st.nothingOnTryingOut}</p>
            ) : staleNow !== null ? (
              <>
                <p className="body-small">
                  {staleNow === 'changed' ? st.changed : st.beforeApproval}
                </p>
                <div className="going-live__row-action" ref={focus.at('draft')}>
                  {drafting ? (
                    working(a.drafting)
                  ) : (
                    <Button kind="primary" size="sm" onClick={() => void draft()}>
                      {st.draftAgain}
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className="going-live__row-action" ref={focus.at('send')}>
                {sending ? (
                  working(a.sending)
                ) : (
                  <Button kind="primary" size="sm" onClick={() => void send(pkg)}>
                    {a.send}
                  </Button>
                )}
              </div>
            )}
          </>
        ) : step.action === 'start' ? (
          stale === 'nothing-on-trying-out' ? (
            <p className="body-small">{st.nothingOnTryingOut}</p>
          ) : (
            <>
              {alert}
              {whyLine}
              <div className="going-live__row-action" ref={focus.at('draft')}>
                {drafting ? (
                  working(a.drafting)
                ) : (
                  <Button kind="primary" size="sm" onClick={() => void draft()}>
                    {a.start}
                  </Button>
                )}
              </div>
            </>
          )
        ) : null}
      </div>
    </>
  )
}
