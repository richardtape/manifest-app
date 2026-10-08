import type { Schemas } from '@manifest/contract'
import { Button, Card, FieldCount } from '@manifest-app/ui'
import { useEffect, useId, useRef, useState } from 'react'
import type { Platform } from '../../platform/api.js'
import { refusalOf } from '../../platform/refusal.js'
import { words } from '../../words.js'
import { PressNotice } from '../change/notice.js'
import { pressFailed, useFocusBack, type Notice } from '../change/press.js'
import { clockWords, dayWords } from '../keeping/lines.js'
import { countOf, LIMITS, tooLong } from '../limits.js'
import { whenOf } from '../going-live/live.js'
import { StepUpCard } from '../trying-out/parts.js'
import { around, type Whose } from './model.js'

/**
 * THE WHOLE-BRANCH REVIEW'S I2: the question a [Yes, once] left for its second sign-in, kept for the
 * way back (as People keeps its form, Decision 15). Its id alone; never a secret.
 */
export const askedKey = (slug: string) => `manifest-app.agents.${slug}`
/** The question kept for the way back, if any (read, never removed: the page removes it). */
export function askedOf(slug: string): string | null {
  try {
    return sessionStorage.getItem(askedKey(slug))
  } catch {
    return null
  }
}

const q = words.agents.question

/** The four a token is refused and asks a person about (D24), in words; any other is its summary. */
export const ACTION_WORDS: Record<string, (app: string) => string> = q.actions

/**
 * Who asked: an agent by the name it was given, in mono (its own words), and whose it is (m129, Rich's
 * words): *"Your agent"*, *"Sam Helper's agent"*, or one whose maker we cannot name; with no name,
 * *"An agent"*.
 */
function Who({ name, whose }: { name: string | null; whose: Whose }) {
  if (name === null) return <>{q.anAgent}</>
  const maker = whose === 'yours' ? undefined : whose.name
  const [before, after] = around(
    maker === undefined
      ? q.yourAgent
      : maker === null
        ? q.anAgentNamed
        : (said: string) => q.theirAgent(maker, said),
  )
  return (
    <>
      {before}
      <span className="mono">{name}</span>
      {after}
    </>
  )
}

const o = q.object
/** Where a request's own words sit in a sentence, in mono (`words.ts` keeps the sentence whole). */
const MONO = '\u0001'

/** What an object says (Task 15): the act, a value of the request's own in mono, and what we could not say. */
interface Said {
  act: string
  mono: string | null
  line: string | null
}

/**
 * D15.2: a person by their name when they are a member; anyone else as the request named them, by
 * CWL login or email (in mono); a PUID or an id never (C3), and then we say we can't tell who.
 */
function personOf(person: Schemas['NamedPerson']): Omit<Said, 'act'> & { who: string } {
  if (person.member !== null)
    return { who: person.member.displayName, mono: null, line: null }
  if (person.value !== '' && person.namedBy === 'cwlLogin')
    return { who: o.byLogin(MONO), mono: person.value, line: null }
  if (person.value !== '' && person.namedBy === 'email')
    return { who: o.byEmail(MONO), mono: person.value, line: null }
  return { who: o.someone, mono: null, line: o.cantTell }
}

/**
 * F6b TASK 15 (FE-5 (a); D15.1–D15.4): what the question would act on, in words; null for a kind we
 * do not know (said by the platform's summary, never dropped).
 */
function saidOf(
  object: Schemas['PendingObject'],
  app: string,
  when: string | null,
): Said | null {
  switch (object.kind) {
    case 'member': {
      const { who, ...rest } = personOf(object.person)
      return object.person.member !== null
        ? { act: o.member(who, object.role, app), ...rest }
        : { act: o.add(who, object.role, app), ...rest }
    }
    case 'member-removal': {
      const { who, ...rest } = personOf(object.person)
      return { act: o.remove(who, app), ...rest }
    }
    case 'deploy': {
      const kind = object.environment.kind
      if (!Object.hasOwn(o.deploy, kind)) return null
      const ours = object.release.commitSha !== null
      const version = ours && when !== null ? o.versionFrom(when) : o.aVersion
      const line = !ours ? o.notThisApp(app) : when === null ? o.unread : null
      return { act: o.deploy[kind]!(version), mono: null, line }
    }
    default:
      return null
  }
}

/** A sentence with a value of the request's own in mono, where `MONO` marks it. */
function Marked({ text, mono }: { text: string; mono: string | null }) {
  if (mono === null) return <>{text}</>
  const [before = '', after = ''] = text.split(MONO)
  return (
    <>
      {before}
      <span className="mono">{mono}</span>
      {after}
    </>
  )
}

/**
 * THEIR AGENT'S QUESTION (F6b Task 12; design §4, D4; Decisions 13, 16; (S1: M4)): a token refused
 * one of D24's four asks a person, and this card says what the platform lets it say, with FE-5's
 * honest line until it says who or which. **An owner answers** (FE-50: the code's rule, a helper
 * is `403` even for their own agent): **[Yes, once]** lets that one request through once, behind
 * the second sign-in (back at `?then=agents`, nothing pressed by itself); **[No]** sends their
 * words, or *"No reason given."* (the platform asks for one). Answered already, or past its day:
 * it has stopped waiting. Every answer is the person's own call; the page is told which.
 */
export function Question({
  platform,
  project,
  action,
  tokenName,
  whose,
  versionAt,
  role,
  now,
  timeZone,
  expire,
  onAnswered,
}: {
  platform: Platform
  project: Pick<Schemas['Project'], 'name' | 'slug'>
  action: Schemas['PendingAction']
  /** Its token's name (`listTokens`), or null when the page has none for it. */
  tokenName: string | null
  /** m129: whose agent it is (`askingOf`). */
  whose: Whose
  /** Task 15: when the release a deploy question names was made, as read; null when not read. */
  versionAt: string | null
  role: 'owner' | 'helper' | 'unknown'
  now: () => Date
  timeZone?: string | undefined
  expire: () => void
  /** Answered here (`yes`, `no`), or found no longer waiting (`gone`): the page reads again. */
  onAnswered: (answer: 'yes' | 'no' | 'gone') => void
}) {
  const [reason, setReason] = useState('')
  const [pressing, setPressing] = useState<'yes' | 'no' | null>(null)
  const [notice, setNotice] = useState<Notice>()
  const [stepUp, setStepUp] = useState(false)
  const { at: yesAt, back: focusYes } = useFocusBack<HTMLDivElement>()
  const { at: noAt, back: focusNo } = useFocusBack<HTMLDivElement>()
  const id = useId()
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])

  // Task 15 (D15.1): what it would act on, when the platform says (1.8.0); `undefined` for a
  // question asked before it (Task 12's words), null for a kind we do not know (its summary).
  const said =
    action.object == null
      ? undefined
      : saidOf(
          action.object,
          project.name,
          versionAt === null ? null : whenOf(versionAt, now(), timeZone),
        )
  const known = said === undefined && Object.hasOwn(ACTION_WORDS, action.action)
  // Its own words alone: an action named `constructor` borrows nothing (minors m118).
  const didnt =
    said === undefined && Object.hasOwn(q.didntSay, action.action)
      ? q.didntSay[action.action]
      : (said?.line ?? undefined)
  const expires = action.expiresAt
  const today = dayWords(now().toISOString(), timeZone) === dayWords(expires, timeZone)
  const count = countOf(reason, LIMITS.sentence)
  const busy = pressing !== null

  const answer = async (which: 'yes' | 'no') => {
    setPressing(which)
    setNotice(undefined)
    setStepUp(false)
    try {
      if (which === 'yes')
        await platform.confirmPendingAction(action.id, crypto.randomUUID())
      else
        await platform.rejectPendingAction(
          action.id,
          reason.trim() === '' ? q.noReason : reason.trim(),
          crypto.randomUUID(),
        )
    } catch (error) {
      if (!live.current) return
      setPressing(null)
      const refusal = refusalOf(error)
      const code = refusal.kind === 'refused' ? refusal.code : null
      if (code === 'STEP_UP_REQUIRED') {
        // Which question, for the way back (the whole-branch review's I2): the platform asks the
        // second sign-in before it says one is no longer waiting.
        try {
          sessionStorage.setItem(askedKey(project.slug), action.id)
        } catch {
          // Kept nowhere: its card says so itself, if it is still waiting.
        }
        return setStepUp(true)
      }
      if (code === 'PENDING_ACTION_RESOLVED') return onAnswered('gone')
      const failed = pressFailed(
        error,
        which === 'yes' ? 'confirmPendingAction' : 'rejectPendingAction',
      )
      if (failed.expired) return expire()
      setNotice(failed)
      if (which === 'yes') focusYes()
      else focusNo()
      return
    }
    if (!live.current) return
    setPressing(null)
    onAnswered(which)
  }

  return (
    <Card tone="attention" className="agents__question">
      <p className="body-lead">
        {said ? (
          <>
            {around((who) => q.asked(who, said.act))[0]}
            <Who name={tokenName} whose={whose} />
            <Marked text={around((who) => q.asked(who, said.act))[1]} mono={said.mono} />
          </>
        ) : known ? (
          <>
            {around((who) => q.asked(who, ACTION_WORDS[action.action]!(project.name)))[0]}
            <Who name={tokenName} whose={whose} />
            {around((who) => q.asked(who, ACTION_WORDS[action.action]!(project.name)))[1]}
          </>
        ) : (
          <>
            {around(q.askedThis)[0]}
            <Who name={tokenName} whose={whose} />
            {around(q.askedThis)[1]} <span className="mono">{action.summary}</span>
          </>
        )}
      </p>
      <p className="body">{didnt === undefined ? q.unsure : `${didnt} ${q.unsure}`}</p>
      <p className="body">{q.once}</p>
      <p className="body">
        {q.stops(
          clockWords(expires, timeZone),
          today ? null : dayWords(expires, timeZone),
        )}
      </p>
      {/* A helper is told who answers; a role not known, that we can't tell yet whether they can
          (m114): never "an owner answers" to one who may be, as the Overview's M6. Nothing to
          press either way; the platform still decides. */}
      {role === 'helper' ? <p className="body">{q.ownerAnswers}</p> : null}
      {role === 'unknown' ? <p className="body">{q.roleUnknown}</p> : null}
      {role === 'owner' ? (
        <>
          <div className="mf-field">
            <label className="mf-field__label" htmlFor={`${id}-why`}>
              {q.why}
            </label>
            <p className="mf-field__hint" id={`${id}-hint`}>
              {q.whyHint}
            </p>
            <textarea
              id={`${id}-why`}
              className="mf-field__input agents__why"
              value={reason}
              rows={2}
              onChange={(event) => setReason(event.target.value)}
              aria-describedby={
                count === undefined ? `${id}-hint` : `${id}-hint ${id}-count`
              }
            />
            {count === undefined ? null : <FieldCount id={`${id}-count`} {...count} />}
          </div>
          {notice === undefined ? null : (
            <div role="alert">
              <PressNotice notice={notice} name={project.name} couldnt={q.couldnt} />
            </div>
          )}
          {stepUp ? (
            <StepUpCard
              returnTo={`/apps/${encodeURIComponent(project.slug)}/agents?then=agents`}
            />
          ) : null}
          <div className="describe__actions">
            <div ref={yesAt}>
              <Button kind="primary" disabled={busy} onClick={() => void answer('yes')}>
                {pressing === 'yes' ? q.answering : q.yes}
              </Button>
            </div>
            <div ref={noAt}>
              <Button
                kind="secondary"
                disabled={busy || tooLong(reason, LIMITS.sentence)}
                onClick={() => void answer('no')}
              >
                {pressing === 'no' ? q.answering : q.no}
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </Card>
  )
}
