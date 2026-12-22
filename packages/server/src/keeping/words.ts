import type { Whose } from '../api/progress.js'
import type { Asks, Who } from './happenings.js'

/**
 * EVERY SENTENCE OF EVERY EMAIL (F6 D3), in one file, as `packages/web/src/words.ts` holds the
 * page's. Plain text, two to four sentences, *we* everywhere, and no machinery (C3: the emails'
 * test reads the page's own list). The subjects are the ones Rich was shown with the plan.
 *
 * Times are Vancouver's, as the platform counts its waits: an email is read away from the page,
 * and the person's own time zone is the page's to know.
 */

const VANCOUVER = 'America/Vancouver'

/** "10:03am", Vancouver's clock. */
export function clockOf(at: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: VANCOUVER,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(new Date(at))
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  return `${part('hour')}:${part('minute')}${part('dayPeriod').toLowerCase()}`
}

/** "30 September", Vancouver's day. */
export function dayOf(at: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: VANCOUVER,
    day: 'numeric',
    month: 'long',
  }).format(new Date(at))
}

const counted = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`

/** "4 minutes", "1 hour and 1 minute": how long, from one moment to another, never under a minute. */
export function howLong(from: string, to: string): string {
  const minutes = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60_000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return counted(minutes, 'minute')
  return rest === 0
    ? counted(hours, 'hour')
    : `${counted(hours, 'hour')} and ${counted(rest, 'minute')}`
}

const roleWords = { owner: 'an owner', collaborator: 'a helper' } as const

/** m129: whose agent, to one owner: their own, another's by the kept members' name, or unnamed. */
const agentNamed = (whose: Whose, name: string) =>
  whose === 'yours'
    ? `Your agent '${name}'`
    : whose.name === null
      ? `An agent '${name}'`
      : `${whose.name}'s agent '${name}'`

/**
 * Ours (FE-53, m129's words without a name): an agent our page did not let in, so we know no name for
 * it, whose all the same where the event names its maker.
 */
const agentUnnamed = (whose: Whose) =>
  whose === 'yours'
    ? 'Your agent'
    : whose.name === null
      ? 'An agent'
      : `${whose.name}'s agent`

/** The question 10: an administrator's reason, as they typed it, after what they did (the page's words). */
const said = (reason: string | null) => (reason === null ? '' : `, and said: ‘${reason}’`)

/** The four a token is refused and asks a person about (D24), with the app in each; ours. */
const ACTIONS: Record<string, (app: string) => string> = {
  'members:manage': (app) => `change who's on ${app}`,
  'release:promote': (app) => `let your students have a new version of ${app}`,
  'secret:read': (app) => `read one of the secrets ${app} keeps`,
  'quota:set': (app) => `change how much ${app} may use`,
}

/** An action in words; one the platform adds later, generically (never its name: C3). */
export function actionWords(action: string, app: string): string {
  return Object.hasOwn(ACTIONS, action)
    ? ACTIONS[action]!(app)
    : `do something on ${app} that an owner must allow`
}

/** MINORS m145: whom, as the card says it (D15.2); a PUID or an id never (C3). */
const whomWords = (who: Who) =>
  who === null
    ? 'someone'
    : 'name' in who
      ? who.name
      : 'login' in who
        ? `someone with the CWL login ${who.login}`
        : `someone with the email ${who.email}`

const roleOn = (role: 'owner' | 'collaborator', app: string) =>
  role === 'owner' ? `an owner of ${app}` : `a helper on ${app}`

/** Where a version goes, as the page names each address. */
const DEPLOY: Record<'sandbox' | 'staging' | 'production', (version: string) => string> =
  {
    production: (version) => `let your students have ${version}`,
    staging: (version) => `put ${version} on your trying-out address`,
    sandbox: (version) => `put ${version} on your draft address`,
  }

/**
 * MINORS m145, ours, for Rich: what their agent asked to do, as the card on *Agents* says it (FE-5
 * (a)): the act, and the card's honest line where it has one. A version is never dated here: the
 * watch reads no release (F6's Global Constraints), so *which* stays on the card.
 */
export function asksWords(asks: Asks, app: string): { act: string; line: string | null } {
  switch (asks.kind) {
    case 'member':
      return {
        act: asks.member
          ? `make ${whomWords(asks.who)} ${roleOn(asks.role, app)}`
          : `add ${whomWords(asks.who)} to ${app} as ${asks.role === 'owner' ? 'an owner' : 'a helper'}`,
        line: asks.who === null ? "We can't tell who that is." : null,
      }
    case 'member-removal':
      return {
        act: `take ${whomWords(asks.who)} off ${app}`,
        line: asks.who === null ? "We can't tell who that is." : null,
      }
    case 'deploy':
      return {
        // The review's Minor 6: never *new*: a version of this app may be an older one, put back.
        act: DEPLOY[asks.environment](asks.ours ? `a version of ${app}` : 'a version'),
        line: asks.ours ? null : `It isn't a version of ${app}.`,
      }
  }
}

export const mailWords = {
  /** To the Manifest team (Rich, 2026-12-21, word for word); `since` as the approved words write it, the clock alone. */
  smallerModel: {
    subject: 'Manifest is running on its smaller model',
    body: (since: string) =>
      `Since ${clockOf(since)}, calls to our usual model have been answered by the smaller one. People can still make apps, more slowly and less well. \`make doctor\` says why. We'll write again tomorrow if it is still so.`,
  },
  lastLine: {
    owner: (app: string) => `You're getting this because you own ${app} on Manifest.`,
    asked: (app: string) => `You're getting this because you asked us to work on ${app}.`,
  },
  someone: 'Someone',
  /**
   * The adoption note's question 10 (Rich, 2026-10-03, through `manifest-94`: *"the emails too"*): a
   * platform administrator who is not a member, named where a member would be; the page's words.
   */
  administrator: (name: string) => `${name}, a Manifest administrator,`,
  changeFailed: {
    subject: (app: string) => `${app}: a change didn't go live`,
    body: (app: string, at: string) =>
      `A change to ${app} didn't go live, at ${clockOf(at)} on ${dayOf(at)}. Nobody has lost anything: your students still have the version from before. You can give it to your agent from its page:`,
  },
  unreachable: {
    subject: (app: string) => `${app}: your students can't reach it`,
    body: (app: string, from: string) =>
      `Your students can't reach ${app}, since ${clockOf(from)} on ${dayOf(from)}. We can see that, not why. Starting it again usually fixes it, and you can do that from its page:`,
    /**
     * Contract 1.9.0 (`manifest-coord3`'s decision under Rich's delegation, manifest 3a94028): the
     * platform tried to start it again and stopped (three times this hour, or refused), so never
     * "usually fixes it": what happened to their agent first, then Start it again. Ours, for Rich (W4).
     */
    stopped: (app: string, from: string) =>
      `Your students can't reach ${app}, since ${clockOf(from)} on ${dayOf(from)}. It kept stopping, so we stopped starting it again: something in it needs changing first. From its page you can give what happened to your agent, then start it again once it's changed:`,
  },
  answering: {
    subject: (app: string) => `${app} is answering again`,
    body: (app: string, from: string, to: string) =>
      `${app} is answering again, since ${clockOf(to)} on ${dayOf(to)}. It was down for ${howLong(from, to)}. What happened is on its page:`,
  },
  /**
   * W7 (Rich, manifest 8e04181: "Re: 3: yes"; ours, for him to read after): the platform stopped
   * replacing a live member while the rest still serve. Copies, never machinery (C3); no press is
   * offered (no band need: it is not an outage). Any person's deploy to the live address starts its
   * whole set again: *the next time a version reaches your students*.
   */
  oneShort: {
    subject: (app: string) => `${app}: running one copy short`,
    body: (app: string, from: string) =>
      `Your students can still reach ${app}, but since ${clockOf(from)} on ${dayOf(from)} it has been running one copy short: one of its copies kept stopping, so we stopped starting it again. It gets every copy back the next time a version reaches your students. What happened is on its page:`,
  },
  /**
   * A2's (i) (Rich, 2026-10-13 ~18:14: yes; ours, for him to read after): the platform withdrew a
   * model the live app's own AI uses, at its start, because it is now allowed only with less
   * sensitive information than the app holds. Narrowed: the rest of its AI works; revoked: none of it.
   * The models are never named, and the cause is said as the person knows it (their information).
   */
  withdrawn: {
    narrowed: {
      subject: (app: string) => `${app}: a model it uses is no longer allowed`,
      body: (app: string, at: string) =>
        `Since ${clockOf(at)} on ${dayOf(at)}, a model ${app} uses for your students is no longer allowed with the information it holds. Anything in it that uses that model is refused; the rest still works. You can ask us to change it to a model that's allowed, from its page:`,
    },
    revoked: {
      subject: (app: string) => `${app}: its AI stopped working for your students`,
      body: (app: string, at: string) =>
        `Since ${clockOf(at)} on ${dayOf(at)}, the models ${app} uses for your students are no longer allowed with the information it holds, so its AI has stopped working. The rest of it still works. You can ask us to change it to models that are allowed, from its page:`,
    },
  },
  signedOff: {
    subject: (app: string) => `${app}: signed off`,
    body: (app: string) =>
      `A Manifest administrator signed ${app} off. What comes next is on Going live:`,
  },
  turnedDown: {
    subject: (app: string) => `${app}: not signed off`,
    body: (app: string) =>
      `A Manifest administrator didn't sign ${app} off. Going live says why, and what you can do next:`,
  },
  dryRun: {
    worked: {
      subject: (app: string) => `${app}: the dry run worked`,
      body: (app: string) =>
        `The dry run of ${app} signed someone in, as your students will be. What comes next is on Going live:`,
    },
    failed: {
      subject: (app: string) => `${app}: the dry run didn't sign anyone in`,
      body: (app: string) =>
        `The dry run of ${app} didn't sign anyone in. Going live says what we saw, and what to fix:`,
    },
  },
  identity: {
    subject: (app: string) => `${app}: UBC's identity team answered`,
    body: (app: string, state: string) =>
      `${
        state === 'active'
          ? `UBC's identity team registered ${app}.`
          : state === 'change_requested'
            ? `UBC's identity team asked for a change to the request for ${app}.`
            : `UBC's identity team answered about ${app}.`
      } Going live has the rest:`,
    /**
     * MINORS m174, ours, for Rich: after the launch, UBC's answer to a change of what the app asks
     * about the people who sign in; the event names no detail, so it says *answered*, never *agreed*.
     */
    change: (app: string, state: string) =>
      `UBC's identity team ${state === 'change_requested' ? 'asked about' : 'answered'} the request to change what ${app} asks about the people who sign in. What happened is on its page:`,
  },
  /**
   * Rich, 2026-10-08 16:09 (A5's question (b)): the Manifest team handed a record back, unsent.
   * Ours, for Rich (his gist: "your … came back from the Manifest team").
   */
  returned: {
    subject: (app: string, to: 'identity' | 'privacy') =>
      to === 'privacy'
        ? `${app}: your privacy assessment came back from the Manifest team`
        : `${app}: your request to UBC's identity team came back from the Manifest team`,
    body: (
      app: string,
      to: 'identity' | 'privacy',
      /** MINORS m171, ours, for Rich: which registration, as Going live's steps name them. */
      environment?: 'staging' | 'production',
    ) =>
      to === 'identity' && environment !== undefined
        ? `The Manifest team handed back the request to register ${
            environment === 'staging'
              ? 'your trying-out address'
              : "your students' address"
          } for ${app} with UBC's identity team, unsent. They'll be in touch about why. Check it, then send it again, on Going live:`
        : `The Manifest team handed ${
            to === 'privacy'
              ? `the privacy assessment for ${app}`
              : `the request to register ${app} with UBC's identity team`
          } back, unsent. They'll be in touch about why. Check it, then send it again, on Going live:`,
    /**
     * The review's M8: FE-47's change, handed back: the live registration stands. F6b Task 14's
     * D14.6: a *request*, never a *change* (moment 8's act); A6's words otherwise, for Rich.
     */
    change: {
      subject: (app: string) =>
        `${app}: your request to UBC's identity team came back from the Manifest team`,
      body: (app: string) =>
        `The Manifest team handed back the request for UBC's identity team, unsent: what UBC registered for ${app} still stands. They'll be in touch about why:`,
    },
  },
  privacy: {
    subject: (app: string) => `${app}: UBC's Privacy Office answered`,
    body: (app: string, state: string) =>
      `${
        state === 'approved'
          ? `UBC's Privacy Office approved the privacy assessment for ${app}.`
          : `UBC's Privacy Office answered about the privacy assessment for ${app}.`
      } Going live has the rest:`,
  },
  added: {
    subject: (app: string, whom: string | null) =>
      `${app}: ${whom ?? 'someone'} was added`,
    body: (
      app: string,
      who: string | null,
      whom: string | null,
      role: 'owner' | 'collaborator',
      reason: string | null = null,
    ) =>
      // Neither named (Rich, C): what happened, never "Someone added someone".
      `${
        who === null && whom === null
          ? `Someone was added to ${app}`
          : `${who ?? 'Someone'} added ${whom ?? 'someone'} to ${app}`
      }, as ${roleWords[role]}${said(reason)}. Who's on it is on its page:`,
  },
  roleChanged: {
    subject: (app: string, whom: string | null, role: 'owner' | 'collaborator') =>
      `${app}: ${whom ?? 'someone'} is now ${roleWords[role]}`,
    body: (
      app: string,
      who: string | null,
      whom: string | null,
      role: 'owner' | 'collaborator',
      before: 'owner' | 'collaborator',
      reason: string | null = null,
    ) =>
      `${
        who === null && whom === null
          ? `Someone is now ${roleWords[role]} of ${app}`
          : `${who ?? 'Someone'} made ${whom ?? 'someone'} ${roleWords[role]} of ${app}`
      }${said(reason)}. They were ${roleWords[before]}. Who's on it is on its page:`,
  },
  removed: {
    subject: (app: string, whom: string | null) =>
      `${app}: ${whom ?? 'someone'} was taken off it`,
    body: (
      app: string,
      who: string | null,
      whom: string | null,
      reason: string | null = null,
    ) =>
      `${
        who === null && whom === null
          ? `Someone was taken off ${app}`
          : `${who ?? 'Someone'} took ${whom ?? 'someone'} off ${app}`
      }${said(reason)}. Who's on it is on its page:`,
  },
  finished: {
    subject: (app: string) => `${app}: we've finished`,
    body: (app: string, title: string) =>
      `We've finished "${title}" on ${app}. You can try it on your draft address, from the conversation:`,
  },
  needsYou: {
    subject: (app: string) => `${app}: we need you`,
    body: (app: string, title: string) =>
      `We stopped working on "${title}" for ${app}, because we need you. What we're asking is in the conversation:`,
  },
  /**
   * MINORS m69, m76 (Rich, 2026-10-03, ~14:51 PDT; a first build's words ~14:52): why their work
   * stopped, said plainly in place of *"we need you"*: the app switched off or deleted, or they were
   * taken off it. A first build says *"Building …"*; a change, and our fix, *"Your change to …"*.
   */
  stopped: {
    change: {
      subject: (app: string) => `${app}: your change stopped`,
      'switched-off': (app: string) =>
        `Your change to ${app} stopped because the app was switched off. You can read where we got to in the conversation:`,
      deleted: (app: string) =>
        `Your change to ${app} stopped because the app was deleted.`,
      'taken-off': (app: string) =>
        `Your change to ${app} stopped because you were taken off the app. Its owners can add you again.`,
    },
    first: {
      subject: (app: string) => `${app}: building it stopped`,
      'switched-off': (app: string) =>
        `Building ${app} stopped because the app was switched off. You can read where we got to in the conversation:`,
      deleted: (app: string) => `Building ${app} stopped because the app was deleted.`,
      'taken-off': (app: string) =>
        `Building ${app} stopped because you were taken off the app. Its owners can add you again.`,
    },
  },
  /**
   * F6b TASK 12 (Decision 14; the plan's *Words proposed*): their agent's question, to each owner.
   * The action is said with the app in it (never "<app>'s"), so the body does not name it twice.
   */
  /**
   * m129 (Rich's words, 2026-10-03): whose agent, to each owner: *"your agent"* for their own,
   * *"<Name>'s agent"* for another's, *"an agent"* when we cannot name its maker (the page's words).
   */
  agentAsks: {
    subject: (app: string, whose: Whose) =>
      `${app}: ${whose === 'yours' ? 'your agent' : whose.name === null ? 'an agent' : `${whose.name}'s agent`} is asking something`,
    body: (
      app: string,
      tokenName: string | null,
      whose: Whose,
      action: string,
      expiresAt: string,
      asks: Asks | null = null,
    ) => {
      const said = asks === null ? null : asksWords(asks, app)
      const act = said === null ? actionWords(action, app) : said.act
      const line = said?.line == null ? '' : ` ${said.line}`
      return `${tokenName === null ? agentUnnamed(whose) : agentNamed(whose, tokenName)} asked to ${act}.${line} It stops waiting at ${clockOf(expiresAt)} on ${dayOf(expiresAt)}. Answer it on its page:`
    },
  },
  /**
   * F6b TASK 14 (D14.5): A LONG WAIT OVER, to the person whose work stopped for a new detail, when
   * UBC's answer is recorded. F6's subject; the body ours, for Rich. The event names no attribute,
   * so it says *answered*, never *agreed*: the conversation's card says which.
   */
  detailAnswered: {
    subject: (app: string) => `${app}: UBC's identity team answered`,
    body: (app: string, title: string) =>
      `UBC's identity team answered about the new detail "${title}" needs for ${app}. The conversation says whether we can carry on:`,
  },
  /**
   * MINORS m176, ours, for Rich: a change handed back, to the person whose work stopped for its new
   * detail, beside D14.5's answer; the subject the owners' hand-back's.
   */
  detailReturned: {
    subject: (app: string) =>
      `${app}: your request to UBC's identity team came back from the Manifest team`,
    body: (app: string, title: string) =>
      `The Manifest team handed back the request about the new detail "${title}" needs for ${app}, unsent. They'll be in touch about why. You can ask again from the conversation:`,
  },
  /**
   * MINORS m177 (FE-60, contract 1.9.0), ours, for Rich: another detail's change, answered by UBC or
   * handed back by the Manifest team, to the person whose work stopped for a detail it did not ask
   * for: theirs can be asked for now.
   */
  detailFreed: {
    subject: (app: string) => `${app}: you can ask for the new detail now`,
    answered: (app: string, title: string) =>
      `UBC's identity team answered another request for ${app}, not the one for the new detail "${title}" needs. You can ask for it now, from the conversation:`,
    returned: (app: string, title: string) =>
      `The Manifest team handed back another request for ${app}, not the one for the new detail "${title}" needs. You can ask for it now, from the conversation:`,
  },
  aDay: {
    subject: (app: string) => `${app}: still waiting for you`,
    body: (app: string, title: string, since: string) =>
      `We've been waiting for you on "${title}" for ${app} since ${dayOf(since)}. We carry on as soon as you answer, in the conversation:`,
  },
}
