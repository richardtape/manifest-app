import type { Schemas } from '@manifest/contract'
import { Button, Card, Disclosure, StateChip } from '@manifest-app/ui'
import { useId, useState } from 'react'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf } from '../../platform/refusal.js'
import { navigate } from '../../router.js'
import { words } from '../../words.js'
import { PressNotice } from '../change/notice.js'
import { pressFailed, type Notice } from '../change/press.js'
import { mintRequest } from '../making/token.js'
import { useLive } from './assessment.js'
import { attributeWords } from './attributes.js'
import type { Stale } from './stale.js'
import type { Step } from './steps.js'

const r = words.goingLive.registration
/** *[Start]*, its working words, the send and *"drafted again"* are the assessment's. */
const a = words.goingLive.assessment
const st = words.goingLive.stale
type IAM = Schemas['IamRegistration']
type Package = Schemas['RegistrationPackage']
type Attribute = Package['attributes'][number]

/**
 * A RECORD MOVED UNDER THE PAGE (Review Focus 1): sent from another tab, UBC's order not met, no
 * draft, or (FE-47) a change asking for what UBC registered. Never said here: the page reads again,
 * and its reading says where the step stands.
 */
const READ_AGAIN = new Set([
  'LAUNCH_RECORD_SUBMITTED',
  'LAUNCH_TRANSITION_INVALID',
  'LAUNCH_PIA_NOT_APPROVED',
  'LAUNCH_STAGING_NOT_REGISTERED',
  'LAUNCH_DRAFT_REQUIRED',
  'LAUNCH_CHANGE_EMPTY',
])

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
  environment,
  platform,
  ours,
  project,
  stale,
  expire,
  onChanged,
}: {
  step: Step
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
  // A draft this card drew ([Start], [Draft it again]): drawn at once, until the page's reading has it.
  const [made, setMade] = useState<IAM | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [sending, setSending] = useState(false)
  const [taking, setTaking] = useState(false)
  const [notice, setNotice] = useState<{ said: string; notice: Notice }>()
  // Review Focus 1: drafted again elsewhere as they sent; said here, so it stays with the new draft.
  const [draftedAgain, setDraftedAgain] = useState(false)
  // The platform's own word that this draft predates the approval (`LAUNCH_DRAFT_STALE`).
  const [refusedStale, setRefusedStale] = useState<string | null>(null)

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
      onChanged()
    } catch (error) {
      if (!live.current) return
      setDrafting(false)
      // (S1: M2) An app that signs nobody in, or sent from elsewhere: the reading says so.
      const code = codeOf(error)
      if (code === 'LAUNCH_NOT_CWL' || code === 'LAUNCH_RECORD_SUBMITTED')
        return onChanged()
      failed(error, 'draftIamRegistration', a.couldntStart)
    }
  }

  // What is theirs to check: the reading's draft, or the newer one this card just drew; never once
  // the reading has moved on (sent, or sent from elsewhere: the assessment's I1).
  const theirs = step.action === 'check-and-send' ? (record?.package ?? null) : null
  const fresh = step.action === null ? null : (made?.package ?? null)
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

  const send = async (sent: Package) => {
    setNotice(undefined)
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
      if (code === 'LAUNCH_DRAFT_CHANGED') {
        setDraftedAgain(true)
        return onChanged()
      }
      if (code === 'LAUNCH_DRAFT_STALE') {
        setRefusedStale(sent.generatedAt)
        return onChanged()
      }
      if (code !== null && READ_AGAIN.has(code)) return onChanged()
      failed(error, 'sendIamRegistration', r.couldntSend)
    }
  }

  // [TAKE IT OUT] (Decision 13): the change under way for it, else a change of our words.
  const takeOut = async (attribute: Attribute) => {
    const said = r.takeOutWords(asked(attribute))
    const opened = (id: string) =>
      navigate(
        `/apps/${encodeURIComponent(project.slug)}/conversations/${encodeURIComponent(id)}`,
      )
    setNotice(undefined)
    setTaking(true)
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
      setTaking(false)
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
  const unused = pkg?.attributes.filter((attribute) => attribute.unused) ?? []

  return (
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
      {pkg !== null ? (
        <>
          {draftedAgain ? (
            <p className="body-small" role="status">
              {a.draftedAgain}
            </p>
          ) : null}
          <p className="body-small going-live__name" id={listId}>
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
              <p className="body-small">{r.unused(asked(attribute))}</p>
              <div className="going-live__row-action">
                {taking ? (
                  working(r.takingOut)
                ) : (
                  <Button
                    kind="secondary"
                    size="sm"
                    onClick={() => void takeOut(attribute)}
                  >
                    {r.takeOut}
                  </Button>
                )}
              </div>
            </div>
          ))}
          {alert}
          {staleNow === 'nothing-on-trying-out' ? (
            <p className="body-small">{st.nothingOnTryingOut}</p>
          ) : staleNow !== null ? (
            <>
              <p className="body-small">
                {staleNow === 'changed' ? st.changed : st.beforeApproval}
              </p>
              <div className="going-live__row-action">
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
            <div className="going-live__row-action">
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
            <div className="going-live__row-action">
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
  )
}
