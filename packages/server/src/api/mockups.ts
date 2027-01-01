import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Config } from '../config.js'
import type { Drawings } from '../draw/drawings.js'
import type { ConversationTokens } from '../platform/project.js'
import type { ConversationState, Store } from '../store/db.js'
import { agreementOf, choiceOf, toMockups } from './agreement.js'
import type { Hub } from './events.js'
import { guard } from './guard.js'
import { planOf, type Said } from './intake-state.js'
import type { Planning } from './plan.js'
import { mayAct, mayRead, reachable } from './sharing.js'
import { sortedAlready, wishIn } from './wishes.js'
import type { Work } from './work.js'

/**
 * THE MOCK-UPS, FROM THE PAGE: on to them, one of them chosen, past them, on with them, something to change in them, and a
 * page of one. What they are, and how far, is in the state frame (`mockups-state.ts`).
 * - **Yes to the plan commits nothing**: their answers are kept, and nothing is saved in the app until they choose.
 * - **Nothing here waits for a drawing.** One goes on beside the plan, and claims no conversation.
 * - **Every change is its own person's**; whoever may read the conversation may look.
 */
const refuse = (reply: FastifyReply, status: number, code: string) =>
  reply.code(status).send({ error: { code } })

/** Where there are mock-ups to go on with: until they have chosen. */
const BEFORE_THE_BUILD = new Set<ConversationState>([
  ...(['making', 'planning', 'plan-ready', 'choosing'] as const),
])
/** What waits for somebody to bring a token, or to ask again. In any other a drawing is under way, or done. */
const MAY_GO_ON = new Set(['interrupted', 'failed', 'stopped'])

export function registerMockups(
  app: FastifyInstance,
  {
    config,
    store,
    hub,
    work,
    tokens,
    drawings,
    planning,
  }: {
    config: Config
    store: Store
    hub: Pick<Hub, 'working'>
    work: Work
    tokens: ConversationTokens
    drawings: Pick<Drawings, 'draws' | 'resume'>
    planning: Pick<Planning, 'agreeing' | 'changing' | 'isWaiting'>
  },
): void {
  const check = guard(config)
  type Of = { Params: { id: string } }
  const invalid = (code: string) => ({
    errorHandler: (_error: unknown, _request: unknown, reply: FastifyReply) =>
      refuse(reply, 400, code),
  })

  /** Yes, show me the mock-ups. */
  app.post<Of>(
    '/api/conversations/:id/mockups/show',
    invalid('MOCKUPS_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      // From here on nothing is waited for: of two windows, the second finds it there.
      const conversation = work.mine(request, reply, who, ['plan-ready'])
      if (conversation === undefined) return reply
      if (!drawings.draws(conversation)) return refuse(reply, 409, 'CONVERSATION_STATE')
      const latest = planOf(store, conversation.id)
      if (latest === null) return refuse(reply, 409, 'PLAN_MISSING')
      const agreement = agreementOf(request.body, latest)
      if (agreement === undefined) return refuse(reply, 400, 'MOCKUPS_INVALID')
      if (agreement === 'changed') return refuse(reply, 409, 'PLAN_CHANGED')
      store.addMessage(conversation.id, 'person', toMockups(latest, agreement.answers))
      work.moveTo(conversation, 'choosing')
      return reply.code(204).send()
    },
  )

  /**
   * Choose this one: yes to the plan as it stands, and to that design, together; and the build begins. Refused as busy
   * while a change of theirs is read, or the plan written. One that waits for our models holds nobody: its wait is over as
   * they choose, and its words go to the build.
   */
  app.post<Of>(
    '/api/conversations/:id/mockups/choose',
    invalid('CHOICE_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      // From here on nothing is waited for: of two windows, the second finds the first at work.
      const conversation = work.mine(
        request,
        reply,
        who,
        ['choosing'],
        planning.isWaiting,
      )
      if (conversation === undefined) return reply
      if (!drawings.draws(conversation)) return refuse(reply, 409, 'CONVERSATION_STATE')
      const choice = choiceOf(request.body)
      if (choice === undefined) return refuse(reply, 400, 'CHOICE_INVALID')
      return planning.agreeing(conversation, choice.agreement, reply, choice.design)
    },
  )

  /** Build it without them: today's yes, from the plan's page or from theirs. */
  app.post<Of>(
    '/api/conversations/:id/mockups/skip',
    invalid('AGREE_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const conversation = work.mine(
        request,
        reply,
        who,
        ['plan-ready', 'choosing'],
        planning.isWaiting,
      )
      if (conversation === undefined) return reply
      // Not by `draws`: for those of a server in the other mode this is the only way on.
      if (store.drawing(conversation.id) === undefined)
        return refuse(reply, 409, 'CONVERSATION_STATE')
      return planning.agreeing(conversation, request.body, reply)
    },
  )

  /**
   * Anything missing, or not quite right: their words, and the mock-up they mean. Taken at once; what comes of them is in
   * the state frame (`MockupsView.change`), and a third that wants a drawing is told there that there is none to be had.
   */
  app.post<Of>(
    '/api/conversations/:id/mockups/change',
    invalid('CHANGE_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      // From here on nothing is waited for: of two presses, the second finds the first at work.
      const conversation = work.mine(request, reply, who, ['choosing'])
      if (conversation === undefined) return reply
      const { id } = conversation
      if (!drawings.draws(conversation)) return refuse(reply, 409, 'CONVERSATION_STATE')
      const latest = planOf(store, id)
      if (latest === null) return refuse(reply, 409, 'PLAN_MISSING')
      const wish = wishIn(request.body)
      if (wish === undefined) return refuse(reply, 400, 'CHANGE_INVALID')
      const { version, from, words } = wish
      if (version !== latest.version) return refuse(reply, 409, 'PLAN_CHANGED')
      if (!store.mockups(id).some((one) => one.id === from))
        return refuse(reply, 409, 'MOCKUP_UNKNOWN')
      const token = tokens.get(id)
      if (token === undefined) return refuse(reply, 409, 'TOKEN_MISSING')
      const drawing = store.drawing(id)!
      const sorted = sortedAlready(store, drawing, { from, words })
      const known = Object.keys(drawing.lost)
      store.addMessage(id, 'person', { kind: 'wish', words, from, known } satisfies Said)
      if (sorted !== null)
        store.addMessage(id, 'we', { kind: 'wish-sorted', sorted } satisfies Said)
      planning.changing(conversation, token)
      return reply.code(202).send()
    },
  )

  /** On with a drawing that waits for a token, or Try again. Also when it is asked for twice, or by two windows. */
  app.post<Of>(
    '/api/conversations/:id/mockups/resume',
    invalid('MOCKUPS_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const conversation = reachable(store, request.params.id, who.person.id, mayAct)
      if (conversation === undefined) return refuse(reply, 404, 'NOT_FOUND')
      const { id, state } = conversation
      const drawing = store.drawing(id)
      if (
        drawing === undefined ||
        !drawings.draws(conversation) ||
        !BEFORE_THE_BUILD.has(state)
      )
        return refuse(reply, 409, 'CONVERSATION_STATE')
      // The plan being written, or corrected, is no matter: the plan being saved, for the build, is.
      if (hub.working(id).some((one) => one.kind === 'step' && one.step === 'agreeing'))
        return refuse(reply, 409, 'CONVERSATION_BUSY')
      if (MAY_GO_ON.has(drawing.status)) {
        const token = tokens.get(id)
        if (token === undefined) return refuse(reply, 409, 'TOKEN_MISSING')
        drawings.resume(conversation, token)
      }
      return reply.code(202).send()
    },
  )

  /**
   * One page, at one size, as `cleanPage` left it. Within JSON, so that no browser opens it as a page of ours, whoever
   * follows the address; and kept by nobody, since a drawing that begins again has other pages under the same names.
   */
  app.get<{ Params: { id: string; design: string; page: string; size: string } }>(
    '/api/conversations/:id/mockups/:design/:page/:size',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const { id, design, page, size } = request.params
      const conversation = reachable(store, id, who.person.id, mayRead)
      const html =
        conversation !== undefined && drawings.draws(conversation)
          ? store.mockupPage(id, design, page, size)
          : undefined
      if (html === undefined) return refuse(reply, 404, 'NOT_FOUND')
      return reply
        .header('cache-control', 'private, no-store')
        .header('x-content-type-options', 'nosniff')
        .send({ html })
    },
  )
}
