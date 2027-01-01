import type { Person } from '../identity.js'
import type { Conversation, ConversationState } from '../api/progress.js'
import type { AskedQuestion, Run, RunStatus } from './runs.js'
import type { KeepingStatements } from './keeping.js'
import type { AssessmentStatements } from './assessment.js'
import type { DrawingStatements } from './drawings.js'
import type { MintedStatements } from './minted.js'
import type { ModelOutageStatements } from './model-outage.js'

/** The page's contract owns these (Decision 4); the store keeps them. */
export type { Conversation, ConversationState } from '../api/progress.js'
export type { AskedQuestion, Run, RunDetail, RunStatus } from './runs.js'

export type Sender = 'person' | 'we'

/** Which model wrote a plan, when it was not our usual one (the slower model). */
export type PlanBy = 'smaller' | null

/** What a person was shown a support reference for (Decision 11). */
export interface Problem {
  reference: string
  code: string
  at: string
  where: 'server' | 'browser'
  /** The platform's operationId, or our route. */
  operation: string | null
  status: number | null
  /** A person who cannot sign in has problems too. */
  personId: string | null
  conversationId: string | null
  /** FE-30: null until the platform answers one. */
  platformRequestId: string | null
  /** Why a model's answer was refused, twice (`ModelError.reason`): our words alone. */
  reason: string | null
}

/**
 * THE ONLY READER OF THE DATABASE (Decision 2). Nothing in it is a credential (Decision 1), but
 * F6's sealed watch token (D2, `KeepingStatements`). A plan is `unknown` here: Task 9's schema
 * parses it on the way out.
 */
export interface Store
  extends
    KeepingStatements,
    MintedStatements,
    AssessmentStatements,
    ModelOutageStatements,
    DrawingStatements {
  /**
   * All that is kept in it is kept together, or none of it is: our server may be cut off at any moment. It waits for
   * nothing, and nothing in it begins another.
   */
  atOnce(work: () => void): void
  /**
   * Their name and address, never the decision (FE-39): that is read again with every request.
   * Their visits are kept (F6 Decision 7).
   */
  rememberPerson(person: Pick<Person, 'id' | 'displayName' | 'email'>): void
  createConversation(personId: string, description: string): Conversation
  /** Another person's conversation is `undefined`, exactly as one that does not exist. */
  getConversation(id: string, personId: string): Conversation | undefined
  /**
   * ANY PERSON'S CONVERSATION, for `api/sharing.ts` to judge (F6b D3): a route that reads one
   * answers it only to someone whose standing may read it, and every change asks it too
   * (`reachable(…, mayAct)`, or `mayStop` for Stop).
   */
  conversationById(id: string): Conversation | undefined
  /** Their name as we last heard it (`persons`), for the page to say who; else "Someone". */
  personName(personId: string): string
  /**
   * F4 Decision 5: a conversation moved to `waiting` takes `waitingSince` as its place in the
   * app's line, or keeps the one it has, or now; moved anywhere else, it leaves the line.
   */
  setState(
    id: string,
    state: ConversationState,
    patch?: Partial<Pick<Conversation, 'projectId' | 'title'>> & {
      waitingSince?: string
    },
  ): Conversation
  /** F4 Task 6: a change asked on an app, waiting until the line lets it start. */
  createChange(
    personId: string,
    projectId: string,
    title: string,
    description: string,
  ): Conversation
  /** The person's conversations on one app, newest first; with `null`, everyone's (F6b D3). */
  listConversationsOn(projectId: string, personId: string | null): Conversation[]
  /** Every person's conversations on one app: the line is the app's, not a person's. */
  conversationsOn(projectId: string): Conversation[]
  /** The app's line: its waiting conversations, oldest wait first. */
  waitingOn(projectId: string): Conversation[]
  /** The apps with a conversation waiting (a restart starts each one's next). */
  waitingProjects(): string[]
  /**
   * Minors m56: every conversation still `agreed`, the moment between a *Yes* and its round's start:
   * at a restart, one is left there only by a crash in that tick (or a row from before F3).
   */
  agreedConversations(): Conversation[]
  /** The person's conversation whose round deployed this instance, by its run's detail. */
  conversationForInstance(
    projectId: string,
    instanceId: string,
    personId: string,
  ): string | undefined
  /**
   * The person's fix conversation for this incident, the latest, unless it was set aside: so
   * [What went wrong] pressed again opens it (the whole-branch review's I2).
   */
  fixFor(projectId: string, incidentId: string, personId: string): string | undefined
  /**
   * The person's change answering this administrator's refusal, the latest, unless it was set
   * aside: so *[Talk it through]* pressed again opens it (F5 Task 8, the final review's I1).
   */
  changeForRefusal(
    projectId: string,
    approvalId: string,
    personId: string,
  ): string | undefined
  /**
   * The person's change taking this attribute out of the app's sign-in, the latest, unless it was
   * set aside: so *[Take it out]* pressed again opens it (F5b Task 7, Decision 13). **Never one
   * already built** (MINORS m169): a name repeats over time, so a finished change is not the one
   * the press means, and a new one starts.
   */
  changeForAttribute(
    projectId: string,
    name: string,
    personId: string,
  ): string | undefined
  /**
   * The person's fix for this dry run, the latest, unless it was set aside: so *[Fix it]* pressed
   * again opens it (F5 Task 7).
   */
  fixForDryRun(
    projectId: string,
    rehearsalId: string,
    personId: string,
  ): string | undefined
  /**
   * M280: the person's fix for this load rehearsal, the latest, unless it was set aside: so *[Fix it]* pressed again
   * opens it.
   */
  fixForLoadRehearsal(
    projectId: string,
    loadRehearsalId: string,
    personId: string,
  ): string | undefined
  /**
   * The person's fix for this outage, by the moment it began (as our watch wrote it), the latest,
   * unless it was set aside: so *[What happened?]* pressed again opens it (F6 Task 10, S4).
   */
  fixForOutage(projectId: string, from: string, personId: string): string | undefined
  /** F6 Decision 14: conversations on an app, any person's, untouched since `before`. */
  idleConversations(before: string): Conversation[]
  /** F6 Decision 15: anyone's fix for this incident, not set aside. */
  fixUnderWay(projectId: string, incidentId: string): boolean
  /** `body` is our structured JSON. */
  addMessage(conversationId: string, from: Sender, body: unknown): void
  listMessages(conversationId: string): { from: Sender; body: unknown; at: string }[]
  /** Answers the plan's version: 1, 2, 3… `by`: `smaller` when the fallback wrote it. */
  savePlan(conversationId: string, plan: unknown, by?: PlanBy): number
  latestPlan(
    conversationId: string,
  ): { version: number; plan: unknown; by: PlanBy } | undefined
  /**
   * THE PLAN AGREED ON AN APP (F5 Task 9): the version the person's latest *Yes* named, on any of
   * their conversations on it (a first build's, or a change's since). Theirs alone, or anybody's
   * where `personId` is null: for our server's own use, never to be shown. `before` (an
   * ISO moment, as `toISOString` writes one) keeps to the agreements made at or before it.
   */
  agreedPlanOn(
    projectId: string,
    personId: string | null,
    before?: string,
  ): unknown | undefined
  /** False, and nothing written, when the reference is already recorded. */
  recordProblem(problem: Problem): boolean
  /** F3 Decision 10: a round's run, saved after every move. A second save replaces the first. */
  saveRun(run: Run): void
  getRun(id: string): Run | undefined
  /** A conversation's runs, by round: the latest last. */
  listRuns(conversationId: string): Run[]
  latestRun(conversationId: string): Run | undefined
  /** Every run in one of these states (a restart marks them, Review Focus 3). */
  runsIn(statuses: RunStatus[]): Run[]
  /** Every run whose builder keeps a place for it, and when each was last saved. */
  runsWithPlace(): (Run & { place: string; updatedAt: string })[]
  /** This store's own id, made the first time it is asked for: a label on what its server keeps outside it. */
  ownId(): string
  /** Where its builder works: a save of the run never changes it. */
  keepPlace(id: string, place: string): void
  /** Its place has gone. */
  forgetPlace(id: string): void
  /** Another builder has the work from now on, and nothing of the first one's place. */
  giveToBuilder(id: string, builder: string): void
  /** F3 Decision 10: a question a round asked; its default is its answer until they give one. */
  addQuestion(question: Omit<AskedQuestion, 'answer' | 'answered'>): void
  /** Their answer. A secret's is null: it never reaches this store. */
  answerQuestion(id: string, answer: string | null): void
  getQuestion(id: string): AskedQuestion | undefined
  listQuestions(runId: string): AskedQuestion[]
  /**
   * F4 Task 10: each secret the person's conversations on the app asked for by name, with the
   * latest question we asked for it, sorted by name. Never an answer: a secret's is never here.
   */
  secretsAskedOn(projectId: string, personId: string): { name: string; ask: string }[]
  /** What happened in a run, never what was said. Anything shaped like a credential is refused. */
  recordTrace(runId: string, entry: unknown): void
  listTrace(runId: string): { at: string; entry: unknown }[]
  close(): void
}
