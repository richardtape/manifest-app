import type { Administrator, Conversation, Happening, Whose } from '../api/progress.js'
import type { EmailKind, KeptApp, KeptMember, Outgoing } from '../store/keeping.js'
import { actorOf, type WaitingQuestion } from './happenings.js'
import { mailWords as w } from './words.js'

/**
 * F6 TASK 5: WHO IS EMAILED WHAT (D3), pure. One email per happening and recipient, never a
 * digest: its key is `<projectId>:<what>`, so a replay, a reconnect or a restart names the same
 * email (`deliver` claims it once). Every owner, by the kept members, but never the person who did
 * it (Decision 13), nor the member it is about; and only an app that went live is told a change
 * didn't go live (Decision 15).
 */
type Context = {
  app: KeptApp
  members: KeptMember[]
  origin: string
  at: string
  id: string
  /** The adoption note's question 10: a platform administrator who is not a member did it. */
  administrator: Administrator | null
  /** F6b Task 14 (D14.5): who is told of their own work instead, by user id, so not told this too. */
  except?: ReadonlySet<string>
  /**
   * MINORS m174: UBC's answer is to a change asked of production's live registration (with the
   * Manifest team or UBC just before it: `changeAskedOf`), so it is said as the change's.
   */
  change?: boolean
}

/** An email's words, before it has a recipient: what it says, and the one page it links to. */
type Said = { kind: EmailKind; what: string; subject: string; body: string; page: string }

const nameOf = (members: KeptMember[], userId: string | null) =>
  userId === null
    ? null
    : (members.find((member) => member.userId === userId)?.displayName ?? null)

function said(
  happening: Happening,
  { app, members, at, id, administrator, change }: Context,
): Said | null {
  // The question 10 (Rich: the emails too): an administrator is named where a member would be.
  const whoOf = (by: string | null) =>
    administrator === null ? nameOf(members, by) : w.administrator(administrator.name)
  const reason = administrator?.reason ?? null
  const name = app.name
  const overview = ''
  const goingLive = '/going-live'
  // Decision 15, by the event's own time, as `linesOf` judges it (the tenth round's review, Minor 4):
  // what happened on the live address before it went live, a replay heard late, is not its students'.
  const live = app.launchedAt !== null && Date.parse(at) >= Date.parse(app.launchedAt)
  switch (happening.kind) {
    case 'change-failed':
      if (!live) return null
      return {
        kind: 'trouble',
        what: id,
        subject: w.changeFailed.subject(name),
        body: w.changeFailed.body(name, at),
        page: overview,
      }
    case 'unreachable':
      return {
        kind: 'trouble',
        what: `outage:${happening.from}`,
        subject: w.unreachable.subject(name),
        body:
          happening.stopped === true
            ? w.unreachable.stopped(name, happening.from)
            : w.unreachable.body(name, happening.from),
        page: overview,
      }
    case 'answering-again':
      return {
        kind: 'trouble',
        what: `answering:${happening.from}`,
        subject: w.answering.subject(name),
        body: w.answering.body(name, happening.from, happening.to),
        page: overview,
      }
    // W7 (Rich, manifest 8e04181): once per stop (the keeper decides it once), to every owner.
    case 'one-short':
      return {
        kind: 'trouble',
        what: `one-short:${happening.from}`,
        subject: w.oneShort.subject(name),
        body: w.oneShort.body(name, happening.from),
        page: overview,
      }
    // A2's (i) (Rich, 2026-10-13 ~18:14): the live address's AI, once it went live (Decision 15's
    // rule); a draft's or trying-out's is a line of what happened alone.
    case 'models-withdrawn': {
      if (happening.environment !== 'production' || !live) return null
      const said = happening.revoked ? w.withdrawn.revoked : w.withdrawn.narrowed
      return {
        kind: 'trouble',
        // The review's Minor 3: one event per instance, all at the platform's start: one email per
        // owner, the first heard, keyed by the hour.
        what: `models-withdrawn:${at.slice(0, 13)}`,
        subject: said.subject(name),
        body: said.body(name, at),
        page: overview,
      }
    }
    case 'signed-off':
      return { kind: 'over', what: id, ...words(w.signedOff, name), page: goingLive }
    case 'turned-down':
      return { kind: 'over', what: id, ...words(w.turnedDown, name), page: goingLive }
    case 'dry-run':
      return {
        kind: 'over',
        what: id,
        ...words(happening.passed ? w.dryRun.worked : w.dryRun.failed, name),
        page: goingLive,
      }
    case 'answered': {
      // m174: after the launch, a change's answer is the change's, and Going live says nothing of
      // it: the Overview, as the hand-back of a change is (the review's M8).
      if (
        happening.by === 'identity' &&
        happening.environment === 'production' &&
        change === true &&
        app.launchedAt !== null
      )
        return {
          kind: 'over',
          what: id,
          subject: w.identity.subject(name),
          body: w.identity.change(name, happening.state),
          page: overview,
        }
      const office = happening.by === 'identity' ? w.identity : w.privacy
      return {
        kind: 'over',
        what: id,
        subject: office.subject(name),
        body: office.body(name, happening.state),
        page: goingLive,
      }
    }
    case 'returned':
      // Rich, 2026-10-08 16:09: the team's hand-back, to every owner. A change to a live
      // registration (FE-47) leaves it as it was: nothing to send again, so to the Overview.
      return happening.change === true
        ? { kind: 'over', what: id, ...words(w.returned.change, name), page: overview }
        : {
            kind: 'over',
            what: id,
            subject: w.returned.subject(name, happening.to),
            body: w.returned.body(name, happening.to, happening.environment),
            page: goingLive,
          }
    case 'member-added': {
      const who = whoOf(happening.by)
      const whom = nameOf(members, happening.userId)
      const { role, previousRole } = happening
      return {
        kind: 'people',
        what: id,
        ...(previousRole === null
          ? {
              subject: w.added.subject(name, whom),
              body: w.added.body(name, who, whom, role, reason),
            }
          : {
              subject: w.roleChanged.subject(name, whom, role),
              body: w.roleChanged.body(name, who, whom, role, previousRole, reason),
            }),
        page: overview,
      }
    }
    case 'member-removed': {
      const who = whoOf(happening.by)
      const whom = nameOf(members, happening.userId)
      return {
        kind: 'people',
        what: id,
        subject: w.removed.subject(name, whom),
        body: w.removed.body(name, who, whom, reason),
        page: overview,
      }
    }
    default:
      return null
  }
}

const words = (
  one: { subject: (app: string) => string; body: (app: string) => string },
  app: string,
) => ({
  subject: one.subject(app),
  body: one.body(app),
})

/** Who is not told: the person who did it, and the member it is about. */
function untold(happening: Happening): Set<string> {
  const them = new Set<string>()
  const actor = actorOf(happening)
  if (actor !== null) them.add(actor)
  if (happening.kind === 'member-added' || happening.kind === 'member-removed')
    them.add(happening.userId)
  return them
}

const appPage = (origin: string, app: KeptApp, page: string) =>
  `${origin}/apps/${encodeURIComponent(app.slug)}${page}`

const textOf = (body: string, link: string, lastLine: string) =>
  `${body}\n\n${link}\n\n${lastLine}`

/** Who is emailed what for one happening (D3; Decisions 13 and 15). */
export function emailsFor(happening: Happening, context: Context): Outgoing[] {
  const one = said(happening, context)
  if (one === null) return []
  const { app, members, origin, except } = context
  const skip = untold(happening)
  const text = textOf(
    one.body,
    appPage(origin, app, one.page),
    w.lastLine.owner(app.name),
  )
  return members
    .filter(
      (member) =>
        member.role === 'owner' &&
        member.email !== '' &&
        !skip.has(member.userId) &&
        !(except?.has(member.userId) ?? false),
    )
    .map((member) => ({
      key: {
        kind: one.kind,
        happening: `${app.projectId}:${one.what}`,
        recipient: member.email,
      },
      subject: one.subject,
      text,
    }))
}

/**
 * F6b TASK 12 (Decision 14): THEIR AGENT'S QUESTION, once to each owner (who may answer it: FE-50),
 * as work waiting (D3's four kinds stand), keyed by the question. Never to a helper, and not to its
 * maker as such (a helper's agent asks the owners). Its name is ours when our page made it; whose it
 * is, to each owner, by its maker as the event names them (FE-53), else as our page kept it.
 */
export function questionEmails(
  question: Omit<WaitingQuestion, 'maker' | 'object'> & {
    /** MINORS m145: what it would act on, when the event says (FE-5 (a)). */
    object?: WaitingQuestion['object']
  },
  context: {
    app: KeptApp
    members: KeptMember[]
    origin: string
    tokenName: string | null
    /**
     * m129: who made it: the event's `tokenMintedBy` (FE-53), else who let it in on our page (our
     * `minted` row's person, for an event recorded before 1.8.0); null when neither says.
     */
    maker: string | null
  },
): Outgoing[] {
  const { app, members, origin, tokenName, maker } = context
  const makerName =
    maker === null
      ? null
      : (members.find((member) => member.userId === maker)?.displayName ?? null)
  return members
    .filter((member) => member.role === 'owner' && member.email !== '')
    .map((member) => {
      const whose: Whose = member.userId === maker ? 'yours' : { name: makerName }
      return {
        key: {
          kind: 'waiting',
          happening: `${app.projectId}:agent-asks:${question.pendingActionId}`,
          recipient: member.email,
        },
        subject: w.agentAsks.subject(app.name, whose),
        text: textOf(
          w.agentAsks.body(
            app.name,
            tokenName,
            whose,
            question.action,
            question.expiresAt,
            question.object ?? null,
          ),
          appPage(origin, app, '/agents'),
          w.lastLine.owner(app.name),
        ),
      }
    })
}

/**
 * F6b TASK 14 (D14.5): A LONG WAIT OVER (D3's kind), once to the person of each conversation whose
 * round stopped for a new detail, when UBC's answer on production's registration is recorded:
 * linked to that conversation, keyed by the event and the conversation.
 */
export function answeredEmails(context: {
  app: KeptApp
  origin: string
  id: string
  waiting: { conversation: Conversation; to: string }[]
}): Outgoing[] {
  const { app, origin, id, waiting } = context
  return waiting.map(({ conversation, to }) => ({
    key: {
      kind: 'over',
      happening: `${app.projectId}:${id}:${conversation.id}`,
      recipient: to,
    },
    subject: w.detailAnswered.subject(app.name),
    text: textOf(
      w.detailAnswered.body(app.name, conversation.title),
      appPage(origin, app, `/conversations/${encodeURIComponent(conversation.id)}`),
      w.lastLine.asked(app.name),
    ),
  }))
}

/**
 * MINORS m177 (FE-60, contract 1.9.0): ANOTHER DETAIL'S CHANGE ANSWERED OR HANDED BACK, once to the
 * person of each conversation whose round stopped for a detail that change did not ask for: they can
 * ask for theirs now (a draft was refused while it was out). Keyed by the event and the
 * conversation, as D14.5's answer is; linked to that conversation.
 */
export function freedEmails(context: {
  app: KeptApp
  origin: string
  id: string
  waiting: { conversation: Conversation; to: string }[]
  why: 'answered' | 'returned'
}): Outgoing[] {
  const { app, origin, id, waiting, why } = context
  return waiting.map(({ conversation, to }) => ({
    key: {
      kind: 'over',
      happening: `${app.projectId}:${id}:${conversation.id}`,
      recipient: to,
    },
    subject: w.detailFreed.subject(app.name),
    text: textOf(
      w.detailFreed[why](app.name, conversation.title),
      appPage(origin, app, `/conversations/${encodeURIComponent(conversation.id)}`),
      w.lastLine.asked(app.name),
    ),
  }))
}

/**
 * MINORS m176: A CHANGE HANDED BACK (FE-47's, to `active`), once to the person of each conversation
 * whose round stopped for a new detail, linked to that conversation, where [Ask UBC's identity team]
 * waits; keyed by the event and the conversation, as D14.5's answer is.
 */
export function handedBackEmails(context: {
  app: KeptApp
  origin: string
  id: string
  waiting: { conversation: Conversation; to: string }[]
}): Outgoing[] {
  const { app, origin, id, waiting } = context
  return waiting.map(({ conversation, to }) => ({
    key: {
      kind: 'over',
      happening: `${app.projectId}:${id}:${conversation.id}`,
      recipient: to,
    },
    subject: w.detailReturned.subject(app.name),
    text: textOf(
      w.detailReturned.body(app.name, conversation.title),
      appPage(origin, app, `/conversations/${encodeURIComponent(conversation.id)}`),
      w.lastLine.asked(app.name),
    ),
  }))
}

/** Decision 14: the person whose work it is, keyed as the keeper asks (by run, or by wait). */
export function waitingEmail(
  why: 'finished' | 'needs-you' | 'a-day',
  context: {
    app: KeptApp
    conversation: Conversation
    to: string
    origin: string
    key: string
  },
): Outgoing {
  const { app, conversation, to, origin, key } = context
  const name = app.name
  const [subject, body] =
    why === 'finished'
      ? [w.finished.subject(name), w.finished.body(name, conversation.title)]
      : why === 'needs-you'
        ? [w.needsYou.subject(name), w.needsYou.body(name, conversation.title)]
        : [
            w.aDay.subject(name),
            w.aDay.body(name, conversation.title, conversation.updatedAt),
          ]
  const link = appPage(
    origin,
    app,
    `/conversations/${encodeURIComponent(conversation.id)}`,
  )
  return {
    key: { kind: 'waiting', happening: key, recipient: to },
    subject,
    text: textOf(body, link, w.lastLine.asked(name)),
  }
}

/** MINORS m69, m76: why their work stopped, when it was not for them to answer. */
export type StoppedWhy = 'switched-off' | 'deleted' | 'taken-off'

/**
 * MINORS m69, m76 (Rich, 2026-10-03: *"A different email"*): to the person whose work it was, in
 * place of *"we need you"*: the app was switched off or deleted, or they were taken off it, said
 * plainly. Only a switched-off app's conversation is linked: a deleted app has no pages, and
 * someone taken off reads none.
 */
export function stoppedEmail(
  why: StoppedWhy,
  context: {
    app: KeptApp
    conversation: Conversation
    /** The app's first build (`PieceView.kind` `first`): *"Building …"*. */
    first: boolean
    to: string
    origin: string
    key: string
  },
): Outgoing {
  const { app, conversation, first, to, origin, key } = context
  const said = first ? w.stopped.first : w.stopped.change
  const body = said[why](app.name)
  const lastLine = w.lastLine.asked(app.name)
  const text =
    why === 'switched-off'
      ? textOf(
          body,
          appPage(origin, app, `/conversations/${encodeURIComponent(conversation.id)}`),
          lastLine,
        )
      : `${body}\n\n${lastLine}`
  return {
    key: { kind: 'waiting', happening: key, recipient: to },
    subject: said.subject(app.name),
    text,
  }
}
