import type { Schemas } from '@manifest/contract'
import type {
  AnswerRow,
  AppConversation,
  AssessmentView,
  Conversation,
  DraftView,
  DryRunEvidence,
  LoadRehearsalEvidence,
  KeptTokens,
  Line,
  Need,
  SinceLine,
  StoryEdits,
  TheirAgent,
} from '@manifest-app/server/progress'
import { noticeRefusal } from '../not-open.js'
import { refusalOf, type Refusal } from '../platform/refusal.js'

/**
 * OUR OWN API (`/api/*`), FROM THE PAGE: this file is its one caller, as src/platform/ is
 * the platform's (boundary.test.ts holds both). Our server answers for the person by their
 * cookie (FE-2), so a call here sends nothing but the cookie the browser already sends.
 */

/** What the hook needs of an `EventSource`, so a test can hand it a fake. */
export interface StreamSource {
  readonly readyState: number
  onmessage: ((event: MessageEvent<string>) => void) | null
  onerror: ((event: Event) => void) | null
  close(): void
}

/** A conversation's progress stream (F2 Decision 4). */
export function conversationEvents(id: string): StreamSource {
  return new EventSource(`/api/conversations/${encodeURIComponent(id)}/events`)
}

/** `XXXX-XXXX`: opaque, so it shows no machinery (C3). The server's are made the same way. */
export function newReference(): string {
  const hex = [...crypto.getRandomValues(new Uint8Array(4))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  return `${hex.slice(0, 4)}-${hex.slice(4)}`
}

/**
 * A PROBLEM THE PERSON IS SHOWN, REPORTED (Decision 11, Rich). The reference is made here
 * and answered at once, for the notice to show; the report goes without being waited on,
 * and `keepalive` lets it outlive the page. Nothing here can throw into a screen, and a
 * report that fails is lost: the notice is the same either way. Only a code, an operation, a
 * status and the platform's request id (FE-30) are sent, never a platform message, which can
 * carry machinery.
 */
export function reportProblem(problem: {
  code: string
  operation?: string
  status?: number
  /** Made beforehand, so a notice can show it on its first render. The server ignores a repeat. */
  reference?: string
  /** FE-30: the platform's id for the request it refused, kept beside our reference. */
  requestId?: string
}): string {
  const reference = problem.reference ?? newReference()
  const body = JSON.stringify({
    reference,
    code: problem.code,
    operation: problem.operation ?? null,
    status: problem.status ?? null,
    ...(problem.requestId === undefined ? {} : { requestId: problem.requestId }),
    at: new Date().toISOString(),
  })
  try {
    fetch('/api/problems', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body,
    }).catch(() => undefined)
  } catch {
    // No fetch at all: the report is lost, and the reference is still shown.
  }
  return reference
}

/** MINORS m154: a spent month, as our server says it (either may be unknown). */
export type Spent = { monthlyUsd: number | null; resetsAt: string | null }

/** Our server's `error.allowance`, as it sends it; anything else is none. */
function spentOf(value: unknown): Spent | null {
  if (typeof value !== 'object' || value === null) return null
  const { monthlyUsd, resetsAt } = value as Record<string, unknown>
  return (monthlyUsd === null || typeof monthlyUsd === 'number') &&
    (resetsAt === null || typeof resetsAt === 'string')
    ? { monthlyUsd, resetsAt }
    : null
}

/**
 * What our API refused: its code and status. Nothing answering at all is `UNREACHABLE`. A
 * refusal of ours that relays the platform's carries the platform's request id (FE-30, m124).
 */
export class OurRefusal extends Error {
  constructor(
    readonly code: string,
    readonly status: number | null,
    readonly requestId: string | null = null,
    /** MINORS m154: a spent month's, whose allowance and when it resets, as our server says. */
    readonly allowance: Spent | null = null,
  ) {
    super(status === null ? code : `${code} (${status})`)
    this.name = 'OurRefusal'
  }
}

/**
 * A READ OUR SERVER REFUSED, SAID AS THE PLATFORM'S ARE (`refusalOf`); its 401 is the shell's. Shared
 * by every screen that reads both (minors m216: *Agents* and an agent's page), never one screen's.
 */
export function refusalFrom(error: unknown): Refusal {
  if (!(error instanceof OurRefusal)) return refusalOf(error)
  if (error.status === 401) return { kind: 'signed-out' }
  return error.status === null
    ? { kind: 'unreachable' }
    : { kind: 'refused', code: error.code, status: error.status }
}

/**
 * OUR REFUSAL, AS ITS REPORT CARRIES IT (Decision 11): its code, its status, and the platform's
 * request id when ours relayed the platform's (m124). Nothing answering is `UNREACHABLE`.
 */
export function ourReported(error: OurRefusal): {
  code: string
  status?: number
  requestId?: string
} {
  return {
    code: error.code,
    ...(error.status === null ? {} : { status: error.status }),
    ...(error.requestId === null ? {} : { requestId: error.requestId }),
  }
}

/** A call to our API that has not answered by now is unreachable, as the platform's are (F1). */
const TIMEOUT_MS = 15_000
/**
 * F5b Task 6: Privacy answers' request lasts its model call (our server's asking deadlines: a
 * three-minute ceiling), so it waits longer than any other call of ours.
 */
const SUGGEST_TIMEOUT_MS = 4 * 60_000

async function call(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  timeoutMs: number = TIMEOUT_MS,
): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw new OurRefusal('UNREACHABLE', null)
  }
  const text = await response.text().catch(() => '')
  let json: unknown
  try {
    json = text === '' ? undefined : JSON.parse(text)
  } catch {
    json = undefined
  }
  if (!response.ok) {
    const code = (json as { error?: { code?: unknown } } | undefined)?.error?.code
    // Our server down behind the edge: its empty 502 (F1 M7).
    if (code === undefined && [502, 503, 504].includes(response.status))
      throw new OurRefusal('UNREACHABLE', response.status)
    noticeRefusal(code)
    const error = (
      json as { error?: { platformRequestId?: unknown; allowance?: unknown } } | undefined
    )?.error
    const relayed = error?.platformRequestId
    throw new OurRefusal(
      typeof code === 'string' ? code : 'UNEXPECTED',
      response.status,
      typeof relayed === 'string' ? relayed : null,
      spentOf(error?.allowance),
    )
  }
  return json
}

const at = (id: string, route = '') =>
  `/api/conversations/${encodeURIComponent(id)}${route}`

export type IntakeBody =
  | Record<string, never>
  /** `round`: the one on screen, so a late press never answers the next round's questions. */
  | { round: number; answers: Record<string, string> }
  /** *That's enough*, with what they had typed. */
  | { round: number; enough: true; answers: Record<string, string> }
  | { skip: true }

/** The conversation and its intake (moments 3 and 4): each answers when our server has taken it. */
export interface Ours {
  startConversation(description: string): Promise<Conversation>
  readConversation(id: string): Promise<Conversation>
  /** What the platform answered `startIntakeSession`: the key, for our server to hold in memory. */
  handIntakeKey(
    id: string,
    key: { key: string; baseUrl: string; model: string; expiresAt: string },
  ): Promise<void>
  intake(id: string, body: IntakeBody): Promise<void>
  /** Yes to the list on screen, by its version, with their edits (none is a plain yes). */
  stories(id: string, body: { version: number } & StoryEdits): Promise<void>
  /** *That's not it*: what we got wrong, in their words, and their edits so far. */
  storiesWrong(
    id: string,
    body: { version: number; words: string } & StoryEdits,
  ): Promise<void>
  names(id: string, taken: string[]): Promise<void>
  blueprint(id: string, blueprints: Schemas['BlueprintList']): Promise<void>
  /** What they have in mind for how it looks, as they typed it; blank is nothing. */
  looks(id: string, words: string): Promise<void>
  /**
   * MAKE IT'S HANDOVER (Task 8): the project made and the conversation's token minted, both
   * in the person's session, for our server to check and hold in memory; the token's id beside
   * it, kept so *Agents* knows it is ours (F6b D5).
   */
  handProject(
    id: string,
    made: { projectId: string; token: string; tokenId: string },
  ): Promise<void>
  /** MOMENT 5 (Task 9): write the plan, after Make it, or Carry on. */
  plan(id: string): Promise<void>
  /** Not quite: one sentence of theirs. */
  correct(id: string, correction: string): Promise<void>
  /** Yes, build that: with their answers to what only they know. */
  /** Yes to the plan on screen: its version, so a window behind never agrees to another. */
  agree(
    id: string,
    agreement: { version: number; answers: Record<string, string> },
  ): Promise<void>
  /** Yes to the plan, and on to the mock-ups: nothing is saved in the app yet, and our server keeps the answers. */
  showMockups(
    id: string,
    agreement: { version: number; answers: Record<string, string> },
  ): Promise<void>
  /** Yes to the plan on screen and to this mock-up together: the plan is saved, and the build begins. */
  chooseMockup(
    id: string,
    choice: { version: number; design: string; answers: Record<string, string> },
  ): Promise<void>
  /** Build it without them: `agree`, from the plan's page or from theirs, once the drawing has been stopped. */
  skipMockups(
    id: string,
    agreement: { version: number; answers: Record<string, string> },
  ): Promise<void>
  /** On with a drawing that was cut off, or that failed. TOKEN_MISSING when a restart forgot the token. */
  resumeMockups(id: string): Promise<void>
  /** Something to change, in their words, in one of the mock-ups: read with the plan on screen, as `agree` is. */
  changeMockup(
    id: string,
    wish: { version: number; from: string; words: string },
  ): Promise<void>
  /** One page of a mock-up, whole: a stranger's HTML, to be shown in a sealed frame and nowhere else. */
  mockupPage(
    id: string,
    of: { design: string; page: string; size: 'laptop' | 'phone' },
  ): Promise<string>
  /**
   * MOMENT 6 (F3 Task 11): Carry on and Try again are `{}`; Try a different way is
   * `{ way: 'different' }`. Our server refuses TOKEN_MISSING when a restart forgot the token.
   */
  build(id: string, way?: 'different'): Promise<void>
  /** Their words while it works: the lead reads them at its next step. */
  message(id: string, words: string): Promise<void>
  /** An answer, kept as they typed it: a secret's goes to their app alone. */
  answer(id: string, questionId: string, words: string): Promise<void>
  /** Stop: whatever the draft address has, it keeps. A change waiting or planned is set aside (F4). */
  stop(id: string): Promise<void>
  /**
   * F4 TASK 6: A CHANGE ON AN APP, in one request: their words (or a fix of ours) and the token the
   * browser has just minted for it, with its id (F6b D5). Our server checks the token before it
   * keeps anything.
   */
  startChange(
    projectId: string,
    body: (
      | { words: string }
      /** F5 Task 8: *[Talk it through]*, answering an administrator's refusal. */
      | { words: string; refusal: { approvalId: string } }
      /** F5b Task 7: *[Take it out]*, our words, and the attribute it stops asking UBC for. */
      | { words: string; attribute: { name: string } }
      /** A fix of ours: absent `environment` is trying-out's (F4); the live address's says so. */
      | { fix: { incidentId: string; environment?: 'production' } }
      /** F5 Task 7: a dry run that signed nobody in, and what it saw. */
      | { fix: { dryRun: DryRunEvidence } }
      /** F6 Decision 9: the live address stopped answering, between these two moments. */
      | { fix: { outage: { from: string; to: string } } }
      /** M280: a test with everyone at once that didn't keep up: its run, and the platform's reason. */
      | { fix: { loadRehearsal: LoadRehearsalEvidence } }
    ) & { token: string; tokenId: string },
  ): Promise<Conversation>
  /** The person's conversations on the app, newest first, each where it left off. */
  conversationsOn(projectId: string): Promise<AppConversation[]>
  /** The conversation whose round deployed this instance; none of ours did, null. */
  conversationFor(projectId: string, instanceId: string): Promise<{ id: string } | null>
  /**
   * F4 TASK 10: the secrets we asked for by name on the app, each with the question we asked, so
   * trying-out can name one it lacks (Decision 15). A read: nothing is sent, and never a value.
   */
  askedSecrets(projectId: string): Promise<{ name: string; ask: string }[]>
  /**
   * The fix we are already making for this incident, unless it was set aside; none, null. So
   * [What went wrong] pressed again opens it, and never starts a second (the review's I2).
   */
  fixFor(projectId: string, incidentId: string): Promise<{ id: string } | null>
  /**
   * The change we are already making for this administrator's refusal, unless it was set aside;
   * none, null. So *[Talk it through]* pressed again opens it (F5 Task 8, the final review's I1).
   */
  changeForRefusal(projectId: string, approvalId: string): Promise<{ id: string } | null>
  /**
   * The change we are already making to stop asking UBC for this attribute, unless it was set
   * aside; none, null. So *[Take it out]* pressed again opens it (F5b Task 7, Decision 13).
   */
  changeForAttribute(projectId: string, name: string): Promise<{ id: string } | null>
  /**
   * The fix we are already making for this dry run, unless it was set aside; none, null. So
   * *[Fix it]* pressed again opens it (F5 Task 7).
   */
  fixForDryRun(projectId: string, rehearsalId: string): Promise<{ id: string } | null>
  /**
   * M280: the fix we are already making for this load rehearsal, unless it was set aside; none, null. So *[Fix it]*
   * pressed again opens it.
   */
  fixForLoadRehearsal(
    projectId: string,
    loadRehearsalId: string,
  ): Promise<{ id: string } | null>
  /**
   * F6 TASK 10: the fix we are already making for this outage, named by the moment it began as our
   * watch wrote it, unless it was set aside; none, null. So *[What happened?]* pressed again opens
   * it (S4).
   */
  fixForOutage(projectId: string, from: string): Promise<{ id: string } | null>
  /**
   * F5 TASK 9, THE HAND-OVER: *What students see* and *Who gets in* from the plan the person last
   * agreed on the app **by `before`, when the version live was made** (the final review's I2: a
   * change agreed since is on the draft, not live), as written, for the message and the honest
   * line, and whether students sign in, when that plan says. None agreed by then (an app made
   * elsewhere), null.
   */
  agreedRows(
    projectId: string,
    before: string,
  ): Promise<{
    studentsSee: string
    whoGetsIn: string
    studentsSignIn?: boolean
  } | null>
  events(id: string): StreamSource
  /**
   * F6 TASK 8, THE KEEPING WATCH (design §1): whether our server watches the app with a token
   * that works, until when, which, and whether this person minted it (only its minter may revoke).
   * Anyone outside the app's kept members is refused `404`.
   */
  keeping(projectId: string): Promise<{
    watching: boolean
    until: string | null
    tokenId: string | null
    mine: boolean
  }>
  /**
   * The token the page has just minted, handed over (S2): `new` when our server keeps it (`201`),
   * `current` when the app already has a good one (`200`), and the page then revokes its own.
   */
  handWatch(
    projectId: string,
    handed: { token: string; tokenId: string; expiresAt: string },
  ): Promise<{ kept: 'new' | 'current' }>
  /**
   * F6b D5: WHICH TOKENS ON THE APP ARE OURS, and who made an agent's (*Agents* joins it with the
   * platform's `listTokens`). Anyone outside the app's kept members is refused `404`.
   */
  minted(projectId: string): Promise<KeptTokens>
  /**
   * F7 TASK 1 (design §5a): WHAT EACH AGENT OF THEIRS DID, from our history: every token there our
   * server does not keep as ours, newest first. Anyone outside the app's kept members is `404`.
   */
  theirAgents(projectId: string): Promise<TheirAgent[]>
  /**
   * THE WHOLE-BRANCH REVIEW'S I1: they took themselves off the app (People, after the platform's
   * removeMember): our server keeps them no more, and ends their work here. Only their own.
   */
  leave(projectId: string): Promise<void>
  /** An agent of their own, just minted on *Agents*: its id, name and expiry, never its secret. */
  keepAgent(
    projectId: string,
    made: { tokenId: string; name: string; expiresAt: string },
  ): Promise<void>
  /** F6 Task 9's band: what needs the person, across their apps or on one. Each load is a visit. */
  needs(projectId?: string): Promise<Need[]>
  /** *Since you were last here*: when, and at most five lines, newest first. */
  since(projectId?: string): Promise<{ lastHere: string | null; lines: SinceLine[] }>
  /** An app's history: from the first event held, each gap, every line. A member's alone. */
  history(projectId: string): Promise<{
    from: string | null
    gaps: { from: string; to: string }[]
    lines: Line[]
  }>
  /** Decision 11: a draft its owner deleted, forgotten by our server (after `deleteProject`). */
  forget(projectId: string): Promise<void>
  /**
   * F5b TASK 6: PRIVACY ANSWERS. The draft the page read and the token it minted for our agent (its
   * id beside it, F6b D5): our agent's suggestions, kept for the draft. A draft it has answered for
   * is answered as kept, never paid for twice; `409 SUGGESTING` while it is at it from elsewhere.
   */
  suggest(
    projectId: string,
    body: { token: string; tokenId: string | null; draft: DraftView },
  ): Promise<AnswerRow[]>
  /** What is kept for a draft (by its `generatedAt`), whether our agent is at it, and whether it answered. A member's alone. */
  assessment(projectId: string, generatedAt: string): Promise<AssessmentView>
  /** An answer as they typed it, for a gap of the draft (Decision 11). A member's alone. */
  saveAnswer(
    projectId: string,
    body: { draft: string; key: string; answer: string },
  ): Promise<void>
}

/** A success without its list is not an answer: never drawn as one (as `agreedRows`). */
function listed<T>(answer: unknown, key: string): T {
  const list = (answer as Record<string, unknown> | undefined)?.[key]
  if (!Array.isArray(list)) throw new OurRefusal('UNEXPECTED', 200)
  return answer as T
}

const app = (projectId: string, route = '') =>
  `/api/apps/${encodeURIComponent(projectId)}${route}`
const forOne = (path: string, projectId?: string) =>
  projectId === undefined ? path : `${path}?projectId=${encodeURIComponent(projectId)}`

export function createOurs(): Ours {
  return {
    startConversation: async (description) =>
      (await call('POST', '/api/conversations', { description })) as Conversation,
    readConversation: async (id) => (await call('GET', at(id))) as Conversation,
    handIntakeKey: async (id, key) => {
      await call('POST', at(id, '/intake-key'), {
        key: key.key,
        baseUrl: key.baseUrl,
        model: key.model,
        expiresAt: key.expiresAt,
      })
    },
    intake: async (id, body) => {
      await call('POST', at(id, '/intake'), body)
    },
    stories: async (id, body) => {
      await call('POST', at(id, '/stories'), body)
    },
    storiesWrong: async (id, body) => {
      await call('POST', at(id, '/stories/wrong'), body)
    },
    names: async (id, taken) => {
      await call('POST', at(id, '/names'), { taken })
    },
    blueprint: async (id, blueprints) => {
      await call('POST', at(id, '/blueprint'), { blueprints })
    },
    looks: async (id, words) => {
      await call('POST', at(id, '/looks'), { words })
    },
    plan: async (id) => {
      await call('POST', at(id, '/plan'), {})
    },
    correct: async (id, correction) => {
      await call('POST', at(id, '/plan/correction'), { correction })
    },
    agree: async (id, agreement) => {
      await call('POST', at(id, '/plan/agree'), agreement)
    },
    showMockups: async (id, agreement) => {
      await call('POST', at(id, '/mockups/show'), agreement)
    },
    chooseMockup: async (id, choice) => {
      await call('POST', at(id, '/mockups/choose'), choice)
    },
    skipMockups: async (id, agreement) => {
      await call('POST', at(id, '/mockups/skip'), agreement)
    },
    resumeMockups: async (id) => {
      await call('POST', at(id, '/mockups/resume'), {})
    },
    changeMockup: async (id, wish) => {
      await call('POST', at(id, '/mockups/change'), wish)
    },
    mockupPage: async (id, { design, page, size }) => {
      const path = [design, page, size].map(encodeURIComponent).join('/')
      const answer = (await call('GET', at(id, `/mockups/${path}`))) as
        { html?: unknown } | undefined
      if (typeof answer?.html !== 'string') throw new OurRefusal('UNEXPECTED', 200)
      return answer.html
    },
    handProject: async (id, made) => {
      await call('POST', at(id, '/project'), {
        projectId: made.projectId,
        token: made.token,
        tokenId: made.tokenId,
      })
    },
    build: async (id, way) => {
      await call('POST', at(id, '/build'), way === undefined ? {} : { way })
    },
    message: async (id, words) => {
      await call('POST', at(id, '/messages'), { words })
    },
    answer: async (id, questionId, words) => {
      await call('POST', at(id, '/answers'), { questionId, words })
    },
    stop: async (id) => {
      await call('POST', at(id, '/stop'), {})
    },
    startChange: async (projectId, body) =>
      (await call(
        'POST',
        `/api/apps/${encodeURIComponent(projectId)}/conversations`,
        body,
      )) as Conversation,
    conversationsOn: async (projectId) =>
      ((await call('GET', `/api/apps/${encodeURIComponent(projectId)}/conversations`)) ??
        []) as AppConversation[],
    conversationFor: async (projectId, instanceId) => {
      try {
        const found = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/instances/${encodeURIComponent(instanceId)}/conversation`,
        )) as { id?: unknown } | undefined
        return typeof found?.id === 'string' ? { id: found.id } : null
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    askedSecrets: async (projectId) =>
      (
        (await call('GET', `/api/apps/${encodeURIComponent(projectId)}/secrets`)) as {
          secrets: { name: string; ask: string }[]
        }
      ).secrets,
    fixFor: async (projectId, incidentId) => {
      try {
        const found = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/incidents/${encodeURIComponent(incidentId)}/conversation`,
        )) as { id?: unknown } | undefined
        return typeof found?.id === 'string' ? { id: found.id } : null
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    changeForRefusal: async (projectId, approvalId) => {
      try {
        const found = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/refusals/${encodeURIComponent(approvalId)}/conversation`,
        )) as { id?: unknown } | undefined
        return typeof found?.id === 'string' ? { id: found.id } : null
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    changeForAttribute: async (projectId, name) => {
      try {
        const found = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/attributes/${encodeURIComponent(name)}/conversation`,
        )) as { id?: unknown } | undefined
        return typeof found?.id === 'string' ? { id: found.id } : null
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    fixForDryRun: async (projectId, rehearsalId) => {
      try {
        const found = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/rehearsals/${encodeURIComponent(rehearsalId)}/conversation`,
        )) as { id?: unknown } | undefined
        return typeof found?.id === 'string' ? { id: found.id } : null
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    fixForLoadRehearsal: async (projectId, loadRehearsalId) => {
      try {
        const found = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/load-rehearsals/${encodeURIComponent(loadRehearsalId)}/conversation`,
        )) as { id?: unknown } | undefined
        return typeof found?.id === 'string' ? { id: found.id } : null
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    fixForOutage: async (projectId, from) => {
      try {
        const found = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/outages/${encodeURIComponent(from)}/conversation`,
        )) as { id?: unknown } | undefined
        return typeof found?.id === 'string' ? { id: found.id } : null
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    agreedRows: async (projectId, before) => {
      try {
        const rows = (await call(
          'GET',
          `/api/apps/${encodeURIComponent(projectId)}/plan?before=${encodeURIComponent(before)}`,
        )) as
          | { studentsSee?: unknown; whoGetsIn?: unknown; studentsSignIn?: unknown }
          | undefined
        const { studentsSee, whoGetsIn, studentsSignIn } = rows ?? {}
        // A success without the two rows is not a plan: never drawn as one.
        if (typeof studentsSee !== 'string' || typeof whoGetsIn !== 'string')
          throw new OurRefusal('UNEXPECTED', 200)
        return {
          studentsSee,
          whoGetsIn,
          ...(typeof studentsSignIn === 'boolean' ? { studentsSignIn } : {}),
        }
      } catch (error) {
        if (error instanceof OurRefusal && error.status === 404) return null
        throw error
      }
    },
    events: conversationEvents,
    keeping: async (projectId) =>
      (await call('GET', app(projectId, '/keeping'))) as Awaited<
        ReturnType<Ours['keeping']>
      >,
    handWatch: async (projectId, handed) => {
      const answer = (await call('POST', app(projectId, '/keeping'), {
        token: handed.token,
        tokenId: handed.tokenId,
        expiresAt: handed.expiresAt,
      })) as { kept?: unknown } | undefined
      // `201 { watching, until }` is kept; `200 { kept: 'current', until }` is not (S2).
      return { kept: answer?.kept === 'current' ? 'current' : 'new' }
    },
    minted: async (projectId) =>
      (await call('GET', app(projectId, '/minted'))) as KeptTokens,
    theirAgents: async (projectId) =>
      ((await call('GET', app(projectId, '/their-agents'))) ?? []) as TheirAgent[],
    leave: async (projectId) => {
      await call('POST', app(projectId, '/leave'))
    },
    keepAgent: async (projectId, made) => {
      await call('POST', app(projectId, '/agents'), {
        tokenId: made.tokenId,
        name: made.name,
        expiresAt: made.expiresAt,
      })
    },
    needs: async (projectId) =>
      listed<{ needs: Need[] }>(
        await call('GET', forOne('/api/needs', projectId)),
        'needs',
      ).needs,
    since: async (projectId) =>
      listed<Awaited<ReturnType<Ours['since']>>>(
        await call('GET', forOne('/api/since', projectId)),
        'lines',
      ),
    history: async (projectId) =>
      listed<Awaited<ReturnType<Ours['history']>>>(
        await call('GET', app(projectId, '/history')),
        'lines',
      ),
    forget: async (projectId) => {
      await call('DELETE', app(projectId))
    },
    suggest: async (projectId, body) =>
      listed<{ answers: AnswerRow[] }>(
        await call(
          'POST',
          app(projectId, '/assessment/suggestions'),
          {
            token: body.token,
            ...(body.tokenId === null ? {} : { tokenId: body.tokenId }),
            draft: body.draft,
          },
          SUGGEST_TIMEOUT_MS,
        ),
        'answers',
      ).answers,
    assessment: async (projectId, generatedAt) =>
      listed<AssessmentView>(
        await call(
          'GET',
          app(projectId, `/assessment?draft=${encodeURIComponent(generatedAt)}`),
        ),
        'answers',
      ),
    saveAnswer: async (projectId, body) => {
      await call('PUT', app(projectId, '/assessment/answers'), {
        draft: body.draft,
        key: body.key,
        answer: body.answer,
      })
    },
  }
}
