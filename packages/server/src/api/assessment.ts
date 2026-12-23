import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod/v4'
import { PLAN_MOST } from '../agents/plan.js'
import { ANSWER, suggestAnswers, type PrivacyInput } from '../agents/privacy.js'
import type { Config } from '../config.js'
import type { Keeper } from '../keeping/keeper.js'
import { CAPABLE_MODEL, ModelError, modelFor, type Model } from '../model/client.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Authoring } from '../platform/authoring.js'
import type { Made, Projects } from '../platform/project.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Source } from '../platform/source.js'
import type { Store } from '../store/db.js'
import { guard } from './guard.js'
import { tokenIdOf } from './minted.js'
import { problem } from './problems.js'
import type { AssessmentView, DraftView } from './progress.js'
import { secretNames } from './token-names.js'

/**
 * F5b TASK 5: PRIVACY ANSWERS' ROUTES (Decisions 7, 8 and 10). Every launch action is the person's,
 * in the browser: the page drafts the assessment, and later sends it, in their session. **Our server
 * never reads a launch record** (`launch-actions.test.ts`), so the page hands us the draft it read,
 * held to `DraftView` and bounded, and a token it minted for our agent (`project:read`,
 * `agent:session`). We check the token is this project's before anything is kept or started; keep
 * the draft's gaps; and suggest on the person's agent session, as the plan step does (A1's choice
 * of model; the session ended whatever happened). The token is held for the request alone, its id
 * kept as ours (F6b D5). The answers are read and edited by the app's kept members alone (F6),
 * anyone else `404`; the suggestion route needs none: its token proves the person may read the app.
 */
const refuse = (
  reply: FastifyReply,
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
) => reply.code(status).send({ error: { code, ...extra } })

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** The platform's `generatedAt`: a moment in UTC, a date `Date.parse` reads. */
const MOMENT = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/)
  .refine((at) => !Number.isNaN(Date.parse(at)))
/** A gap's id (FE-46: `<question>.<what it asks>`; before ids, `<question>.<n>`), at most the platform's 80. */
const KEY = z
  .string()
  .max(80)
  .regex(/^[a-z]+\.[a-z0-9-]+$/)

/**
 * THE DRAFT, AS THE PAGE HANDS IT (Decision 7): held to its shape and bounded (the plan's numbers;
 * S1: M4 measured six sections, nine gaps and 25 facts on a real app), its gaps' ids each once.
 */
const DRAFT = z
  .object({
    generatedAt: MOMENT,
    /** MINORS m158: the commit it was drawn from; a page from before it hands none. */
    // The review's Minor 8: one that is not a commit's id is read as none, never the request refused.
    fromCommit: z
      .string()
      .optional()
      .transform((at) =>
        at !== undefined && /^[0-9a-f]{40}$/.test(at) ? at : undefined,
      ),
    sections: z
      .array(
        z
          .object({
            id: z
              .string()
              .max(40)
              .regex(/^[a-z-]+$/),
            title: z.string().min(1).max(200),
            // MINORS m159: never the request refused for one fact too many or too long: the
            // first 40 of a section, each at most 500 characters, the longer dropped.
            facts: z
              .array(z.string())
              .transform((facts) =>
                facts.filter((fact) => fact.length <= 500).slice(0, 40),
              ),
            gaps: z
              .array(z.object({ key: KEY, ask: z.string().min(1).max(1_000) }).strict())
              .max(8),
          })
          .strict(),
      )
      .max(6),
  })
  .strict()
  .refine((draft) => {
    const keys = draft.sections.flatMap((section) => section.gaps.map((gap) => gap.key))
    return new Set(keys).size === keys.length
  })

const SUGGEST = z
  .object({
    token: z.string().min(1).max(400),
    tokenId: z.unknown().optional(),
    draft: DRAFT,
  })
  .strict()

const ANSWERING = z.object({ draft: MOMENT, key: KEY, answer: z.string() }).strict()

/** S1: M5's cap on what our agent reads of the app: 20 files, 64 KiB, none read past it. */
const MOST_FILES = 20
const MOST_BYTES = 64 * 1024
/**
 * The whole-branch review's M1 (Review Focus 5): the plan is bounded. Rich, 2026-12-22: a plan has no
 * working limit, so the capable model reads it whole, up to the most one may be; a smaller one, whose
 * context is small, 32 KiB. **What is left out is said**, so nothing is answered as if it were not there.
 */
const MOST_PLAN = 32 * 1024
const planFor = (plan: string, model: string) => {
  const most = model === CAPABLE_MODEL ? PLAN_MOST : MOST_PLAN
  return plan.length <= most
    ? plan
    : `${plan.slice(0, most)}\n\n(The rest of the plan is not shown to you, for want of room: answer null wherever it could change the answer.)`
}
/**
 * A lockfile or Markdown is never read (Markdown's plan is read as the plan); **nor a committed
 * `.env`, nor anything named like a key or a credential** (MINORS m161: a secret an app's own
 * repository holds never reaches a model call).
 */
const NOT_READ = new RegExp(
  [
    '(^|/)(package-lock\\.json|npm-shrinkwrap\\.json|pnpm-lock\\.yaml|yarn\\.lock)$',
    '\\.(md|markdown)$',
    // m161, and the review's Minor 7: every .env*, a key, and what is named like a credential.
    '(^|/)\\.env[^/]*$',
    '(^|/)\\.(npmrc|netrc|pgpass)$',
    '(^|/)id_(rsa|dsa|ecdsa|ed25519)(\\.pub)?$',
    '\\.(pem|key|p12|pfx|keystore|jks)$',
    '(^|/)(credentials?|secrets?)(\\.[^/]*)?$',
    '(^|/)service-account[^/]*$',
  ].join('|'),
  'i',
)
/** The blueprint's skeleton files, read last: the app's own code says more. */
const SKELETON = [
  'auth/ubcshib.js',
  'auth/attributes.js',
  'auth/session.js',
  'ai/llm.js',
  'ai/end-user.js',
]

/** The paths read, in order, within the cap: manifest.yaml first, the skeleton's last. */
export function pathsToRead(
  paths: { path: string; size: number; binary: boolean }[],
): string[] {
  const readable = paths.filter((one) => !one.binary && !NOT_READ.test(one.path))
  const rank = (path: string) =>
    path === 'manifest.yaml' ? 0 : SKELETON.includes(path) ? 2 : 1
  const ordered = readable
    .map((one, i) => ({ ...one, i }))
    .sort((a, b) => rank(a.path) - rank(b.path) || a.i - b.i)
  const chosen: string[] = []
  let bytes = 0
  for (const one of ordered) {
    if (chosen.length === MOST_FILES) break
    if (bytes + one.size > MOST_BYTES) continue
    chosen.push(one.path)
    bytes += one.size
  }
  return chosen
}

/** A body Fastify could not read is the request's fault; anything thrown after is ours, said as such. */
const failed = (error: { statusCode?: number }, reply: FastifyReply) => {
  if (error.statusCode !== undefined && error.statusCode < 500)
    return refuse(reply, 400, 'REQUEST_INVALID')
  console.error(error)
  return refuse(reply, 500, 'INTERNAL')
}

const NOT_THE_TOKENS = new Set([401, 403, 404])
const trimmed = (url: string) => url.replace(/\/+$/, '')

/** A refusal of ours, with what it needs said: a code, and the allowance for a spent month. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(code)
  }
}

export function registerAssessment(
  app: FastifyInstance,
  {
    config,
    store,
    projects,
    sessions,
    authoring,
    source,
    planModel,
    keeper,
  }: {
    config: Config
    store: Store
    /** MINORS m152: a stranger's members read again with its own token (m82's). */
    keeper: Pick<Keeper, 'readMembers'>
    projects: Projects
    sessions: AgentSessions
    authoring: Authoring
    source: Source
    /** The model by name, on an agent session's key and our own gateway (`app.ts`'s, per mode). */
    planModel: (key: string, model: string) => Model
  },
): void {
  const check = guard(config)
  const kept = (projectId: string, personId: string) =>
    store.members(projectId).some((member) => member.userId === personId)
  /** The drafts our agent is suggesting for now, one at a time each: `<projectId>\n<generatedAt>`. */
  const suggesting = new Set<string>()
  const at = (projectId: string, generatedAt: string) => `${projectId}\n${generatedAt}`

  /**
   * What our agent is given, read with its token at the commit the draft was drawn from (MINORS
   * m158: never a newer version than the one assessed), else the app's newest.
   */
  async function inputOf(
    token: string,
    made: Made,
    draft: DraftView,
    model: string,
  ): Promise<PrivacyInput> {
    // The review's Minor 8: a commit the platform no longer finds is read as the newest, as before.
    const tree = await source
      .tree(token, made.id, draft.fromCommit)
      .catch((error: unknown) => {
        if (
          draft.fromCommit !== undefined &&
          error instanceof PlatformRefusal &&
          (error.code === 'SOURCE_COMMIT_NOT_FOUND' ||
            error.code === 'SOURCE_REF_NOT_FOUND')
        )
          return source.tree(token, made.id)
        throw error
      })
    const plan = await authoring.readPlan(token, made.id, tree.commitSha)
    const data: PrivacyInput['data'] = []
    for (const path of pathsToRead(tree.paths)) {
      const file = await source.file(token, made.id, path, tree.commitSha)
      if ('content' in file) data.push({ path, content: file.content })
    }
    const { text: knowledge } = await projects.knowledgePack(token, made.blueprint)
    let n = 0
    return {
      gaps: draft.sections.flatMap((section) =>
        section.gaps.map((gap) => ({ n: n++, section: section.title, ask: gap.ask })),
      ),
      facts: draft.sections.flatMap((section) =>
        section.facts.map((said) => ({ section: section.title, said })),
      ),
      plan: planFor(plan ?? '', model),
      data,
      knowledge,
    }
  }

  /** On the person's agent session (Decision 8): a spent month first, the session ended whatever happened. */
  async function suggestOn(token: string, made: Made, draft: DraftView) {
    const budget = await sessions.budget(token)
    if (budget.remainingUsd !== null && budget.remainingUsd <= 0)
      throw new Refusal(409, 'MODEL_BUDGET_EXHAUSTED', {
        allowance: { monthlyUsd: budget.monthlyUsd, resetsAt: budget.resetsAt },
      })
    const session = await sessions.start(token, made.id, 'Privacy answers')
    try {
      if (trimmed(session.baseUrl) !== trimmed(config.modelGateway))
        throw new Refusal(502, 'MODEL_GATEWAY_REFUSED')
      const model = session.models.includes(config.planModel)
        ? config.planModel
        : modelFor(session.models)
      // The review of m154: our own, as the plan's PLAN_MODEL_NONE and the round's BUILD_MODEL_NONE:
      // the platform's or the gateway's MODEL_NOT_AVAILABLE, passed on, is another thing.
      if (model === undefined) throw new Refusal(409, 'SUGGEST_MODEL_NONE')
      const input = await inputOf(token, made, draft, model)
      const said = await suggestAnswers(planModel(session.key, model), input)
      const keys = draft.sections.flatMap((section) => section.gaps.map((gap) => gap.key))
      store.keepSuggestions(
        made.id,
        draft.generatedAt,
        keys.map((key, i) => ({ key, suggested: said[i] ?? null })),
      )
    } finally {
      await sessions.end(token, session.sessionId).catch(() => undefined)
    }
  }

  app.post<{ Params: { projectId: string } }>(
    '/api/apps/:projectId/assessment/suggestions',
    { errorHandler: (error, _request, reply) => failed(error, reply) },
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId } = request.params
      if (!ID.test(projectId)) return refuse(reply, 404, 'NOT_FOUND')
      const body = SUGGEST.safeParse(request.body)
      if (!body.success) return refuse(reply, 400, 'REQUEST_INVALID')
      const { token, draft } = body.data
      // F6b D5: the token's id, beside it; the one its secret names (m83).
      const tokenId = tokenIdOf(body.data.tokenId)
      if (tokenId === undefined || (tokenId !== null && !secretNames(token, tokenId)))
        return refuse(reply, 400, 'REQUEST_INVALID')

      let made: Made
      try {
        made = await projects.read(token, projectId)
      } catch (error) {
        const refusal =
          error instanceof PlatformRefusal ? error : new PlatformRefusal('INTERNAL', null)
        const id =
          refusal.requestId === null ? {} : { platformRequestId: refusal.requestId }
        if (refusal.status !== null && NOT_THE_TOKENS.has(refusal.status))
          return refuse(reply, 400, 'TOKEN_NOT_FOR_PROJECT', id)
        return refuse(reply, 502, 'PLATFORM_UNAVAILABLE', id)
      }
      if (made.id !== projectId) return refuse(reply, 400, 'TOKEN_NOT_FOR_PROJECT')
      // MINORS m152 (m82's kind, Rich's "Re-read on a stranger"): someone our kept members do not
      // name (just added, or before the keeper read them) has shown, by this token's read of the
      // project, that they are on it; the members are read again with it, so what is kept for the
      // draft is theirs to read and save. A read that fails keeps the members we had.
      if (!kept(projectId, who.person.id)) {
        try {
          await keeper.readMembers(projectId, token)
        } catch {
          // Never logged: nothing of the read may carry the token.
        }
      }

      const running = at(projectId, draft.generatedAt)
      if (suggesting.has(running)) return refuse(reply, 409, 'SUGGESTING')
      // The gaps kept first, so the fields save whatever our agent does; a draft our agent has
      // answered for is answered as kept, and never paid for twice.
      store.holdDraft(
        projectId,
        draft.generatedAt,
        draft.sections.flatMap((section) =>
          section.gaps.map((gap) => ({
            key: gap.key,
            section: section.id,
            ask: gap.ask,
          })),
        ),
      )
      if (tokenId !== null) {
        store.rememberPerson(who.person)
        store.keepMinted({
          tokenId,
          projectId,
          personId: who.person.id,
          purpose: 'privacy',
          conversationId: null,
          name: null,
          expiresAt: null,
          mintedAt: new Date().toISOString(),
        })
      }
      if (!store.suggestedFor(projectId, draft.generatedAt)) {
        suggesting.add(running)
        try {
          await suggestOn(token, made, draft)
        } catch (error) {
          if (error instanceof Refusal)
            return refuse(reply, error.status, error.code, error.extra)
          if (error instanceof ModelError) {
            if (error.code === 'MODEL_BUDGET_EXHAUSTED')
              return refuse(reply, 409, error.code, {
                ...(error.limit === null
                  ? {}
                  : {
                      allowance: {
                        monthlyUsd: error.limit.amountUsd ?? null,
                        resetsAt: error.limit.resetsAt ?? null,
                      },
                    }),
                ...(error.requestId === null
                  ? {}
                  : { platformRequestId: error.requestId }),
              })
            // The reference is the page's own (its report's), so ours is a row beside it, found by
            // the person and the moment: the page is told the code alone.
            if (error.reason !== null)
              problem(store, {
                code: error.code,
                operation: 'privacy answers',
                status: null,
                personId: who.person.id,
                conversationId: null,
                platformRequestId: null,
                reason: error.reason,
              })
            return refuse(reply, 502, error.code, {
              ...(error.requestId === null ? {} : { platformRequestId: error.requestId }),
            })
          }
          if (error instanceof PlatformRefusal) {
            const id =
              error.requestId === null ? {} : { platformRequestId: error.requestId }
            if (error.status === 401) return refuse(reply, 400, 'TOKEN_REFUSED', id)
            return refuse(reply, 502, 'PLATFORM_UNAVAILABLE', id)
          }
          throw error
        } finally {
          suggesting.delete(running)
        }
      }
      return { answers: store.answersFor(projectId, draft.generatedAt) }
    },
  )

  app.get<{ Params: { projectId: string }; Querystring: { draft?: string } }>(
    '/api/apps/:projectId/assessment',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId } = request.params
      if (!kept(projectId, who.person.id)) return refuse(reply, 404, 'NOT_FOUND')
      const draft = MOMENT.safeParse(request.query.draft)
      if (!draft.success) return refuse(reply, 400, 'REQUEST_INVALID')
      const answer: AssessmentView = {
        suggesting: suggesting.has(at(projectId, draft.data)),
        suggested: store.suggestedFor(projectId, draft.data),
        answers: store.answersFor(projectId, draft.data),
      }
      return answer
    },
  )

  app.put<{ Params: { projectId: string } }>(
    '/api/apps/:projectId/assessment/answers',
    { errorHandler: (error, _request, reply) => failed(error, reply) },
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { projectId } = request.params
      if (!kept(projectId, who.person.id)) return refuse(reply, 404, 'NOT_FOUND')
      const body = ANSWERING.safeParse(request.body)
      if (!body.success) return refuse(reply, 400, 'REQUEST_INVALID')
      const { draft, key, answer } = body.data
      // Never cut (ORIENTATION §7): the page holds the send and says the bound.
      if (answer.length > ANSWER) return refuse(reply, 400, 'ANSWER_INVALID')
      store.rememberPerson(who.person)
      if (!store.editAnswer(projectId, draft, key, answer, who.person.id))
        return refuse(reply, 404, 'NOT_FOUND')
      return reply.code(204).send()
    },
  )
}
