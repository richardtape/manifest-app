import type { MockupsView } from './mockups-view.js'

/**
 * OUR OWN CONTRACT WITH THE PAGE (F2 Decision 4), exported as
 * `@manifest-app/server/progress`. The web app imports it with `import type` only, so this
 * file imports nothing but types: the page's program never pulls in the server's source.
 */

/** Where a conversation is, from the person's words to the agreed plan (moments 3–5). */
/**
 * HOW MUCH WE READ AT ONCE, in characters: our server refuses more, and the page says so
 * before it is sent (F2's deferred Minor, Rich: say the limits). The page imports this file
 * for its types only, so it keeps its own copy, which a test of its own holds equal to this.
 */
export const LIMITS = {
  /** Their words, moment 3. */
  description: 40_000,
  /** An answer to a question, a correction, an answer to what only they know. */
  sentence: 500,
  /** *That's not it*: what we got wrong, in their own words. */
  wrong: 2000,
  /**
   * The whole list, and so any line of it: half of what a plan and its list may be together
   * (`PLAN_MOST`), so there is always room for the plan. No line has a limit of its own (Rich,
   * 2026-12-22).
   */
  list: 64_000,
} as const

/**
 * MINORS m190: THE REFUSALS A ROUND STOPS ON THAT WAIT ON SOMEONE OTHER THAN ITS PERSON — a Manifest
 * administrator (a model the gateway refused, or one not available to the app), or Manifest (FE-37's
 * sign-in the IdP refused; m140's no model we build with). Our server's chip, band and emails and the
 * page's card read the same; the page keeps its own copy, held equal by a test of its own.
 */
export const WAITS_ON_OTHERS = {
  admin: ['MODEL_NOT_AVAILABLE', 'MODEL_GATEWAY_REFUSED'],
  platform: ['SIGN_IN_REFUSED', 'BUILD_MODEL_NONE'],
} as const

export type { MockupPage, MockupsView, MockupView } from './mockups-view.js'

/**
 * WHERE AN APP MAY HAVE ITS MOCK-UPS DRAWN: from the tie until they have chosen. Our server reads it here; the page keeps
 * its own copy, held equal by a test of its own.
 */
export const BEFORE_THE_BUILD = [
  ...(['making', 'planning', 'plan-ready', 'choosing'] as const),
] satisfies ConversationState[]

export type ConversationState =
  | 'describing'
  | 'questions'
  /** What people will be able to do, a line each, to agree or put right before it has a name. */
  | 'stories'
  | 'naming'
  | 'making'
  | 'planning'
  | 'plan-ready'
  /** They said yes to the plan, and have gone on to the mock-ups: nothing is committed until they choose. */
  | 'choosing'
  | 'agreed'
  /** F3 Decision 12: a round of work is under way, or its questions wait; then it is built. */
  | 'building'
  | 'built'
  | 'paused'
  | 'failed'
  /** F4 Decision 5: waiting its turn on the app, which another conversation holds. */
  | 'waiting'
  /** A change they chose not to make (Not now, Leave the line): nothing was changed. */
  | 'set-aside'

export interface Conversation {
  id: string
  personId: string
  /** Null until moment 4 makes the project. */
  projectId: string | null
  /** "First build" for the first; F3 titles later ones. */
  title: string
  state: ConversationState
  /** The person's own words, verbatim. */
  description: string
  createdAt: string
  updatedAt: string
}

/** The five states (`20-states.md`), as the design system's `StateChip` names them. */
export type Chip = 'working' | 'waiting' | 'attention' | 'steady' | 'notyet'

/** F4 Decision 6: the piece of work a conversation is on, folded from what was asked. */
export interface PieceView {
  /** The first build; a change they asked for; a fix of ours, when trying-out did not start. */
  kind: 'first' | 'change' | 'fix'
  /** 0 for the first; each change asked in the conversation counts on from 1. */
  change: number
  /** Their words for it, in order; ours for a fix. */
  asked: string[]
  /**
   * F6b: set aside by a Stop: who (by id and name) and why, its own person's included (the page
   * says so only when it was someone else, or a removal). Null otherwise.
   */
  stopped: { by: { id: string; name: string }; why: 'stopped' | 'removed' } | null
}

/** F4 Decision 5: where a waiting conversation is in its app's line. */
export interface LineView {
  /** 1 is next. */
  place: number
  /**
   * The conversation holding the app: null only between one ending and the next starting. `by`
   * is its person (F6b D3, m77: the id beside the name): *"Sam is working on it"*, or yours.
   */
  holder: {
    id: string
    title: string
    waitingForYou: boolean
    /**
     * MINORS m173: its round stopped for a new detail whose change is with the Manifest team or UBC
     * (D14.3): their wait, never its person's. Absent otherwise.
     */
    waitingOn?: 'team' | 'ubc'
    by: { id: string; name: string }
  } | null
}

/** One row of an app's conversations (F4 Task 6): where each piece of work left it. */
export interface AppConversation {
  id: string
  title: string
  state: ConversationState
  chip: Chip
  updatedAt: string
  /** Its place, when it waits. */
  line: LineView | null
  /**
   * Who started it (F6b D3): every member reads every conversation on the app. Whether it is the
   * reader's, the page works out from `me.id`.
   */
  by: { id: string; name: string }
  /**
   * F6b Task 14 (D14.3): a round stopped for a new detail whose change is with the Manifest team
   * (`team`) or UBC's identity team (`ubc`), so its chip is `waiting`; minors m190: a round stopped on
   * a refusal that is Manifest's (`platform`, or `model`: unreachable) or an administrator's (`admin`), or
   * waiting for a room of Manifest's (`platform`);
   * null otherwise.
   */
  waitsOn: 'team' | 'ubc' | 'platform' | 'model' | 'admin' | null
}

/** One follow-up question (moment 3): `choices` when the answers are few, else null. */
export interface Question {
  id: string
  ask: string
  choices: string[] | null
  /** What we go with if they leave it blank, a short clause. Absent on a question stored before it. */
  usual?: string
}

/** What the understanding agent made of the person's words (moment 3). */
export interface Understood {
  questions: Question[]
  /** One sentence, to them: "A page where your students…". */
  restatement: string
  audience: {
    scale: 'solo' | 'class' | 'large_course' | 'public'
    burst: 'steady' | 'synchronised'
    /** The words of theirs it guessed from: "About 200 students". */
    from: string
  }
  /** "send marks to Canvas": said, never refused. */
  cannot: string[]
}

/** One thing people will be able to do, as the instructor checks it. */
export interface Story {
  /** `S3`: ours, and never another line's of the same list. */
  id: string
  /** The heading it is under: their students, them, or when things don't go to plan. */
  about: 'students' | 'you' | 'edges'
  text: string
  /** Their words it comes from; null: our guess. A line they wrote is its own. */
  from: string | null
  /** Their earlier words it departs from. */
  instead: string | null
}

/** What the person does to the list before they agree to it. */
export interface StoryEdits {
  changed: Record<string, string>
  removed: string[]
  added: { about: Story['about']; text: string }[]
}

/** Moments 3 and 4 so far, as the page shows them. */
export interface Intake {
  /** The round of the latest understanding; null before the first. */
  round: number | null
  understood: Understood | null
  /** Each question asked, and the person's answer, across the rounds. */
  answers: Record<string, string>
  /** The questions skipped: they become "Things we assumed" (moment 5). */
  skipped: string[]
  /** Every question put to them, in order. `answer` null: left to us, and we go with `usual`. */
  asked: { ask: string; answer: string | null; usual: string; choices?: string[] }[]
  /** What people will be able to do: null before it is written, and for work begun before it was. */
  stories: {
    version: number
    list: Story[]
    /** The lines we changed or added to fit an edit of theirs, by id. */
    changed: string[]
    /** The words of the lines we took out to fit one. */
    removed: string[]
    /** What they asked for that we cannot do, said above the list. */
    cannot: string[]
    /** Their own lines that asked for it, taken out: shown beside it, in their words. */
    couldNot: string[]
    agreed: boolean
    /** Written again after *That's not it*. */
    again: boolean
    /** What they last sent about this list, while it is not yet answered: a failure loses nothing typed. */
    sent: { words: string | null; edits: StoryEdits } | null
  } | null
  names: { name: string; slug: string }[] | null
  /** Rounds of names asked for: at most two (Review Focus 3). */
  namesAsked: number
  blueprint: { blueprint: string; starter: string | null; why: string } | null
  /** What *Make it* made (F2 Task 8), as the platform answered it: null until then. */
  project: { id: string; name: string; slug: string; blueprint: string } | null
  /**
   * Their own words on how it looks: what they typed where the app is named, or, until they have, what we found in what
   * they wrote. Null for none, and for a box they emptied.
   */
  looks: string | null
  /** Whether we ask them: whoever will have mock-ups. */
  asksLooks: boolean
}

/** One of the plan's five rows (moment 5). */
export type PlanRow = 'studentsSee' | 'youSee' | 'itKeeps' | 'whoGetsIn' | 'ai'

/** The plan, as the page shows it (moment 5; F2 Task 9). */
export interface PlanView {
  studentsSee: string
  youSee: string
  itKeeps: string
  whoGetsIn: string
  ai: string
  /** "Things we assumed": three at most. */
  assumed: string[]
  /** "Two things only you know": each answered where it is asked. */
  onlyYouKnow: { id: string; ask: string }[]
  /** The whole plan, for whoever builds it, in plain Markdown; none on a plan kept from before. */
  detail?: string | undefined
  /** The rows a correction changed, which the page marks. */
  changed: PlanRow[]
  /** What we agreed the app does, a line each, as this plan leaves it; none when it has no list. */
  stories?: Story[] | null | undefined
  /** The lines this correction, or this change, alters: by id, and the words of those it takes out. */
  storyMarks?: { changed: string[]; removed: string[] } | undefined
  /** A change's, when there is nothing to do: why. The page then offers no Yes. */
  nothing?: string | undefined
  /** Our server's own: which docs/stories.md a change was planned from. */
  storiesFrom?: string | undefined
}

/** Whose allowance is used up, and when it resets (Rich): null before a first session. */
export interface Allowance {
  monthlyUsd: number
  resetsAt: string | null
}

/** What each step is; the page words it (words.ts holds every sentence). */
/** F3 Decision 5: moment 6's five steps, each ticking on its own signal. */
export type BuildStep = 'pages' | 'holds' | 'build' | 'draft' | 'answers'

/**
 * WHAT A ROUND NEEDS OF THE PERSON (F3 Task 8), one card each (Task 11). A problem's card
 * carries `RoundView.reference`.
 */
export type Needs =
  /** Three failures of one kind: "…still has the last version that worked", or "…is still empty". */
  | { kind: 'tries'; step: 'build' | 'draft'; servingBefore: boolean }
  /** Someone else changed the app three times while we worked. */
  | { kind: 'conflict' }
  /** What the piece of work may cost, `capUsd`, is used: Carry on starts another session, if they say so. */
  | { kind: 'checkpoint'; capUsd: number; monthLeftUsd: number | null }
  /**
   * FE-36: the platform ended the session because the app's data rose to a level its model may
   * not serve (`models_withdrawn`). Rich, 2026-09-29: stop and ask first; Carry on starts a new session.
   */
  | { kind: 'withdrawn' }
  /** The month's allowance is spent. */
  | { kind: 'month'; resetsAt: string | null }
  /** 40 moves in one step, or the same refusal three times in a row (Review Focus 2). */
  | { kind: 'moves' }
  /**
   * `resumes`: we try again by ourselves, until a model of ours answers (Rich, 2026-12-21) or the platform does (Rich,
   * 2026-12-30): nobody is needed. Absent once we have tried for a day, or when the platform is there and a build or the
   * draft does not end: Carry on is theirs.
   */
  | { kind: 'unreachable'; what: 'platform' | 'model'; resumes?: true }
  /**
   * No room for our agent yet (Rich, 2026-12-30): in line for one, `place` from 1; or none to be had just now. We ask
   * again by ourselves until there is one: nobody is needed, and it is no problem. Neither a room nor the place is ever
   * shown (C3).
   */
  | { kind: 'line'; place: number }
  | { kind: 'rooms' }
  /**
   * F5 Decision 14: the model's answer stopped coming (`quiet`: no first word, or too long
   * between words) or went on past the ceiling. Never retried by itself: Carry on re-asks.
   * `smaller`: the fallback was giving it, as its own headers said (the slower model).
   */
  | { kind: 'stalled'; why: 'quiet' | 'ceiling'; smaller: boolean }
  /** FE-32: what they asked for that needs a piece we cannot install, in the lead's plain words. */
  | { kind: 'cannot'; what: string }
  /** The token was refused: the page mints another, without a word. */
  | { kind: 'token' }
  /** A refusal the round cannot answer itself: F2's words for its code. */
  | { kind: 'refused'; code: string }
  /**
   * F6b Decision 9: a build refused `SPEC_ATTRIBUTE_NOT_REGISTERED`: the details the built manifest
   * asks that production has not registered (`[]` when we could not read which). No retry can pass:
   * UBC's identity team must agree first. Until FE-47, the page offers [Leave it out] alone.
   */
  | { kind: 'detail'; details: string[] }

/** Where a round is (F3 Task 8): the whole of it, in every state frame. */
export interface RoundView {
  round: number
  status: 'working' | 'paused' | 'needs-you' | 'stopped' | 'interrupted' | 'done'
  /** The lead's line now, in its words. */
  line: string | null
  /** A message of theirs waits for the lead: the page says "Got it, after this step." */
  messageWaiting: boolean
  steps: {
    key: BuildStep
    state: 'next' | 'now' | 'done' | 'halted'
    /** The failures so far: 1 is "(second try)". */
    tries: number
    note: string | null
    changed: string | null
    /** The files changed, or the platform's own words: "The exact words, for whoever you ask for help". */
    exact: string[] | null
  }[]
  needs: Needs | null
  /** The support reference of the problem `needs` shows (Global Constraints). */
  reference: string | null
  questions: {
    id: string
    ask: string
    default: string | null
    /** Never a secret's: it goes to the sandbox and is dropped. */
    answer: string | null
    answered: boolean
    secret: boolean
  }[]
  draft: {
    address: string
    serving: boolean
    lastAttempt: 'healthy' | 'failed' | null
  } | null
  cost: {
    conversationUsd: number | null
    monthLeftUsd: number | null
    resetsAt: string | null
  }
  /**
   * F6b Decision 6: who stopped a stopped round (m77: the id beside the name), and why: a Stop, by
   * its own person or an owner of the app; or its person taken off the app (`removed`, `by` being
   * them). The page says *"Stopped by Alex."* only when `by` is not the conversation's own person.
   * Null unless it is stopped with a record (a round from before F6b has none).
   */
  stopped: { by: { id: string; name: string }; why: 'stopped' | 'removed' } | null
  /**
   * F6b Decision 8 and FE-54 (m104): the sensitive fields this conversation's newest commit since
   * launch changes against the release last approved for production, as the platform's gate compares
   * them; where the platform did not say, the union over its rounds since launch (over-said). In the
   * platform's order. `[]` when none (yet); **null when this round began before the app launched, or
   * we cannot tell** (the platform's null with nothing to name: A4's review, I1): the page then says
   * nothing of the kind of change (F6b's review, I1).
   */
  sensitive: string[] | null
  /**
   * Minors m12: interrupted only because a restart forgot its token while it waited its turn in
   * the app's line: no work was under way, so the page reports nothing and shows no reference.
   * False for a restart under its work, and whenever it is not interrupted.
   */
  forgotten: boolean
}

/**
 * WHAT A ROUND SAID IN THE CONVERSATION (F3 Task 11), as the page draws it, oldest first, each
 * with its time: theirs (`message`, `answer`) and ours. Folded from the store with every state
 * frame, as the round is.
 */
export type Said =
  | { kind: 'message'; round: number; text: string; at: string }
  /** Their answer, with the question it answers; a secret's `text` is always null. */
  | { kind: 'answer'; round: number; ask: string; text: string | null; at: string }
  /** The explaining agent's one sentence (Decision 8). */
  | {
      kind: 'explained'
      round: number
      step: 'build' | 'draft'
      sentence: string
      at: string
    }
  /** Decision 4: we are working with a smaller model; once a round. */
  | { kind: 'fallback'; round: number; at: string }
  /** An app at high or above offered only the on-campus model: we build with it; once in the conversation. */
  | { kind: 'campus'; round: number; at: string }
  /** FE-36: the app's data rose a level, and we carried on in a new session (Rich). */
  | { kind: 'carried'; round: number; at: string }
  /** A round, folded into one line (Decision 16): what changed, in the lead's own accounts. */
  | {
      kind: 'built'
      round: number
      changed: string | null
      cannot: string | null
      at: string
    }
  /** The app uses AI, and has a larger model to ask for; once an app. */
  | { kind: 'own-ai'; round: number; at: string }

export type StepKey =
  | 'understanding'
  /** "Writing down what we understood": the list, and what an edit to it changes. */
  | 'stories'
  | 'naming'
  | 'blueprint'
  /** Moment 5: "Reading how apps like this are built", then "Writing the plan". */
  | 'reading'
  | 'writing'
  /** The plan agreed, and committed as docs/plan.md. */
  | 'agreeing'
  /** What they ask to change at the mock-ups, read before anything is done about it. */
  | 'sorting'
  /** F3: the round's steps travel whole in `RoundView`, never as step frames. */
  | BuildStep

/** One frame of `GET /api/conversations/:id/events`, as `data: <json>`. */
export type Progress =
  /** The whole state: first on every connection, and again on every change. */
  | {
      kind: 'state'
      /** `byName`: its person's name (F6b D3), for whoever watches it. */
      conversation: Conversation & { byName: string }
      intake: Intake
      /** The latest plan and its version: null until one is written (Task 9). */
      /** `smaller`: the fallback wrote it, our usual model unreachable (the slower model). */
      plan: { version: number; plan: PlanView; smaller: boolean } | null
      /** The latest round of work (F3): null until the plan is agreed. */
      round: RoundView | null
      /** What every round said, oldest first (F3 Task 11): empty until one speaks. */
      thread: Said[]
      /** The piece of work it is on (F4): null in the intake, before its project. */
      piece: PieceView | null
      /** Its place in the app's line (F4): null unless it waits. */
      line: LineView | null
      /** Its mock-ups, drawn beside the plan of a first app: null for whoever has none. */
      mockups: MockupsView | null
    }
  /** A step, by its key, ticking on real completion. */
  | {
      kind: 'step'
      step: StepKey
      /**
       * `waiting` (Rich, 2026-12-21): the plan's step, neither model reached. We try again by ourselves:
       * nobody is needed. Forgotten by a restart, as a step at work is.
       */
      state: 'now' | 'done' | 'halted' | 'waiting'
      /** A waiting step's problem, for the person to quote (Decision 11). */
      reference?: string
      /** The plan's `writing`, while the fallback writes it: said again, `now`, as we hear it. */
      smaller?: true
    }
  /**
   * Our code, and the support reference the person may quote (Decision 11); a spent
   * allowance says whose it is and when it resets (Rich). `smaller`: the fallback was answering when
   * its answer was cut short.
   */
  | {
      kind: 'refusal'
      code: string
      reference: string
      allowance?: Allowance
      smaller?: true
    }

/**
 * A DRY RUN THAT SIGNED NOBODY IN (F5 Decision 8, M4's shape), as the page read it off
 * `runRehearsal`'s answer: the rehearsal, what the app answered at its sign-in address (null when
 * no sign-in completed), and the details the registration asked for and the sign-in carried. The
 * page's, so context for the lead and never trusted for anything else; never the platform's
 * `reason`, which is refused.
 */
export interface DryRunEvidence {
  rehearsalId: string
  signInStatus: number | null
  attributesReleased: string[]
  attributesAsked: string[]
}

/**
 * M280: a test with everyone at once that didn't keep up, as the page reads it off `getLoadRehearsal`: the run, and the
 * platform's reason, given to the agent (Rich's words) and never shown to the person.
 */
export interface LoadRehearsalEvidence {
  loadRehearsalId: string
  reason: string
}

/**
 * F6 DECISION 1: WHAT HAPPENED, read from what the platform sent (`keeping/happenings.ts`), and
 * our own watch's outages. Words are made at reading: the page words a happening (`words.ts`), and
 * our server words an email (`keeping/words.ts`). `by` is who acted, where the event says (Decision
 * 13); a member's `userId` is the member.
 */
export type Happening =
  | { kind: 'went-live'; instanceId: string }
  | { kind: 'reached-students'; instanceId: string; releaseId: string }
  | { kind: 'change-failed'; incidentId: string; releaseId: string }
  | { kind: 'signed-off'; releaseId: string }
  | { kind: 'turned-down'; releaseId: string }
  | { kind: 'dry-run'; passed: boolean }
  /** M280: a test with everyone at once kept up, or didn't. A line alone: no email. */
  | { kind: 'load-rehearsal'; passed: boolean }
  /** F5b sitting 3 (FE-46): the owner sent it to the Manifest team. */
  | { kind: 'sent'; to: 'identity' | 'privacy' }
  /** The Manifest team sent it on to UBC (an administrator recorded it). */
  | { kind: 'submitted'; to: 'identity' | 'privacy' }
  /** The Manifest team handed it back to its owner, unsubmitted. */
  /**
   * `change`: FE-47's change to a live registration, handed back to `active` (the review's M8).
   * `environment` (m171): which registration, where the event names it.
   */
  | {
      kind: 'returned'
      to: 'identity' | 'privacy'
      change?: true
      environment?: 'staging' | 'production'
    }
  /** `environment` (m174): which registration UBC's identity team answered about. */
  | {
      kind: 'answered'
      by: 'identity' | 'privacy'
      state: string
      environment?: 'staging' | 'production'
    }
  | {
      kind: 'member-added'
      userId: string
      role: 'owner' | 'collaborator'
      previousRole: 'owner' | 'collaborator' | null
      by: string | null
    }
  | { kind: 'member-removed'; userId: string; by: string | null }
  | { kind: 'switched-off'; by: string | null }
  | { kind: 'switched-on'; by: string | null }
  | { kind: 'renamed'; from: string; to: string; by: string | null }
  /** `stopped` (contract 1.9.0, manifest 3a94028): the platform has stopped replacing it. */
  | { kind: 'unreachable'; from: string; stopped?: true }
  | { kind: 'answering-again'; from: string; to: string }
  /**
   * W7 (Rich, manifest 8e04181): the platform stopped replacing a live member while the rest still
   * served (our watch answered at the first look after it): since `from`, its member's exit, one copy
   * short until a version next reaches the students. Never an outage, so never a need.
   */
  | { kind: 'one-short'; from: string }
  /**
   * A2's (i) (Rich, 2026-10-13 ~18:14: yes): the platform withdrew a model the app's own AI uses, at
   * its start (`ai.models_withdrawn`): narrowed to the rest, or `revoked` when none it uses is left.
   */
  | {
      kind: 'models-withdrawn'
      environment: 'sandbox' | 'staging' | 'production'
      revoked: boolean
    }
  /**
   * The adoption note's question 10: a platform administrator who is not a member worked on the app
   * in a way no other line says (a secret set, its code changed, an agent let in…). `linesOf`'s
   * alone, one per act, its line's `administrator` saying who and why; no event reads as it.
   */
  | { kind: 'worked-on' }

/**
 * The adoption note's question 10 (Rich, 2026-10-03: yes): a platform administrator who is not a
 * member, acting with an owner's capability (`EventFrame.actor.asAdministrator`), named as the
 * platform names them, and the reason they gave, as they typed it.
 */
export type Administrator = { name: string; reason: string }

/**
 * A line: a happening, when, who did it (`by`) and, for a member's line, whom it was about
 * (`userId`), each by name from the kept members, else null (*"someone"*); and, when a platform
 * administrator who is not a member did it, who and why (`administrator`, else null), which the
 * page says in place of `who`.
 */
export type Line = {
  id: string
  at: string
  happening: Happening
  who: string | null
  whom: string | null
  administrator: Administrator | null
}

/** F6 Task 7: an app, as a need or a line names it. */
export type AppRef = { projectId: string; name: string; slug: string }

/**
 * F6 TASK 7: WHAT NEEDS THEM (design §2: the band), read when the page loads. A question waiting
 * in one of their conversations; the live address down (`owner`: they may start it again); answering
 * again, for a day after; a change that didn't go live with no fix under way.
 */
export type Need =
  | {
      kind: 'question'
      app: AppRef
      conversationId: string
      title: string
      since: string
    }
  /**
   * Contract 1.9.0 (FE-4's overlap): `replacing`, the platform is starting it again itself (a live
   * member stopped, `replacingOf`): nobody is offered *Start it again* meanwhile.
   */
  | {
      kind: 'down'
      app: AppRef
      from: string
      owner: boolean
      replacing: boolean
      /**
       * Contract 1.9.0 (manifest 3a94028): the platform has stopped replacing it, and the Incident that
       * says so, for its agent: [Give this to your agent], then [Start it again] once it is changed.
       */
      stopped: { incidentId: string } | null
    }
  | { kind: 'answering-again'; app: AppRef; from: string; to: string }
  | { kind: 'change-failed'; app: AppRef; incidentId: string; at: string; owner: boolean }
  /**
   * F6b Task 12 (Decision 14): an agent's question, still waiting. Every member's need; `owner`, who
   * may answer it (FE-50: the code's rule, S1: M4). Its `expiresAt` is when it was heard plus a day.
   */
  | {
      kind: 'agent-asks'
      app: AppRef
      pendingActionId: string
      tokenId: string
      action: string
      at: string
      expiresAt: string
      owner: boolean
      /** m132: whose agent asks, to this reader (Rich's words for m129). */
      whose: Whose
    }

/**
 * m129 and m132 (Rich's words, 2026-10-03): whose agent asks, to the one reading: their own, or
 * another's by the members' name for its maker (null: we cannot name them).
 */
export type Whose = 'yours' | { name: string | null }

/** *Since you were last here*: a line, and the app it is about. */
export type SinceLine = Line & { app: AppRef }

/**
 * F6b D5: WHICH TOKENS ON AN APP ARE OURS (`GET /api/apps/:projectId/minted`), for *Agents* to join
 * with the platform's `listTokens`. Ids alone, never a secret. `ours`: our watch (F6), each
 * conversation's (its title) and *Suggesting privacy answers*'; `agents`: each agent of their own
 * made on our page, by id alone. **Who made a token is the platform's `Token.mintedBy`** (FE-49, its
 * faculty-ready Task 13), never ours: the maker we kept went with it (a member's word, minors m122).
 */
export interface KeptTokens {
  ours: {
    tokenId: string
    purpose: 'conversation' | 'watch' | 'privacy'
    conversationId: string | null
    title: string | null
  }[]
  agents: { tokenId: string }[]
}

/** F7 TASK 1 (design §5b): where a version goes, in our words: sandbox, staging, production. */
export type Place = 'draft' | 'trying-out' | 'students'
/** F7 TASK 1 (design §5b): one act of an agent of theirs, from history; the page words it. */
export type AgentAct =
  | { kind: 'changed'; at: string }
  /** Started, no end yet. */
  | { kind: 'building'; at: string; buildId: string }
  | { kind: 'built'; at: string; buildId: string }
  | { kind: 'build-failed'; at: string; buildId: string }
  /**
   * D7.3: one act per version, place and run, at the run's first instance; a run that failed, then
   * answered, at the instance that answered (m205). A gap in our watch ends every run (m206).
   */
  | { kind: 'deployed'; at: string; releaseId: string; place: Place }
  | { kind: 'deploy-failed'; at: string; releaseId: string; place: Place }
  | { kind: 'secret-set' | 'secret-cleared'; at: string; place: Place }
  | {
      kind: 'asked'
      at: string
      pendingActionId: string
      action: string
      /**
       * The platform's object (FE-5 (a)), only what the card reads (m208: never a PUID or an id the
       * request named someone by); null for an older question, or a kind we do not know.
       */
      object: unknown
      /**
       * As the event said it (FE-53); for a question from before it, a day from when it was heard, as
       * the band's (m209); null only when neither can be read.
       */
      expiresAt: string | null
      answer: { said: 'yes' | 'no' | 'stopped'; by: string | null; at: string } | null
    }
  | { kind: 'secret-refused'; at: string }
  | { kind: 'ai-started'; at: string }

/**
 * F7 TASK 1 (design §5a): AN AGENT OF THEIRS THAT HAS ACTED ON THE APP
 * (`GET /api/apps/:projectId/their-agents`): any token in the app's history our server does not keep
 * as ours (D7.2). Everything we have seen it do, and no more: a gap in our watch is a gap.
 */
export interface TheirAgent {
  tokenId: string
  /** The token's name, as its newest event gave it (`actor.token.name`); empty if none did. */
  name: string
  /** Its maker's name, as its newest event gave it (`actor.name`). Whose it is, the page tells by `Token.mintedBy`. */
  maker: string
  lastAt: string
  /** A build it started has no end in history. */
  building: boolean
  /** One of its questions is still waiting: no answer, not past its end. */
  asking: boolean
  /** Newest first. */
  acts: AgentAct[]
}

/**
 * F5b TASK 5: THE PRIVACY ASSESSMENT'S DRAFT, AS THE PAGE HANDS IT TO US (Decision 7): our server may
 * never read a launch record, so the page sends what our agent needs of the draft it read, held to
 * this shape and bounded (`api/assessment.ts`). Context for the agent, never trusted for anything
 * else. A gap's `key` is its id (FE-46: `collected.app-data`; a draft from before ids, `flows.0`).
 */
export interface DraftView {
  generatedAt: string
  /** MINORS m158: the commit it was drawn from, so our agent reads the app as it was assessed. */
  fromCommit?: string | undefined
  sections: {
    id: string
    title: string
    facts: string[]
    gaps: { key: string; ask: string }[]
  }[]
}

/**
 * ONE GAP OF A DRAFT, AS WE KEEP IT (store version 9): our agent's suggestion, and the person's
 * answer once they have typed (an empty string when they cleared it). What counts is what the
 * platform keeps when they send it (FE-46's `gapAnswers`).
 */
export interface AnswerRow {
  /** The gap's id. */
  key: string
  /** Its section's id. */
  section: string
  /** The gap's words as drafted. */
  ask: string
  suggested: string | null
  answer: string | null
  /** Our person id of who typed it last. */
  editedBy: string | null
  updatedAt: string
}

/** `GET /api/apps/:projectId/assessment?draft=`: what is kept, whether our agent is at it, and whether it answered. */
export interface AssessmentView {
  suggesting: boolean
  suggested: boolean
  answers: AnswerRow[]
}
