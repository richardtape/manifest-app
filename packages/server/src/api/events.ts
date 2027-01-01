import type { ServerResponse } from 'node:http'
import type { FastifyInstance } from 'fastify'
import type { Config } from '../config.js'
import type { Conversation, Store } from '../store/db.js'
import { guard } from './guard.js'
import { intakeOf, shownPlanOf } from './intake-state.js'
import { lineOf, type Doing } from './line-state.js'
import { pieceOf } from './piece-state.js'
import type { MockupsView } from './mockups-view.js'
import { problem } from './problems.js'
import type { Allowance, Progress } from './progress.js'
import { roundOf, threadOf } from './round-state.js'
import { mayRead, reachable } from './sharing.js'

/**
 * ONE PROGRESS STREAM PER CONVERSATION (F2 Decision 4): Server-Sent Events, the whole state
 * first, then each change. Nothing buffers it, through our assembly or the edge (F2 M5).
 */

/** Who is listening to which conversation. One per server: never a module global. */
export interface Hub {
  publish(conversationId: string, frame: Progress): void
  /** `personId`: whose page it is (F6b D3: every member may hold one); a test's listener is nobody's. */
  subscribe(
    conversationId: string,
    listener: (frame: Progress) => void,
    personId?: string,
  ): () => void
  /**
   * The steps at work now, or waiting to be, each as its last frame (Review Focus 5): a connection made after a
   * step began hears it, so a reconnect mid-step shows it working. After a restart there are
   * none, and the page offers Carry on.
   */
  working(conversationId: string): Progress[]
  /**
   * WORK IN FLIGHT, by conversation (work.ts claims it): one piece at a time, and a stopped
   * round still finishing what it had in flight holds its app until it ends (F4 M7-1). Each
   * claim is released by its own holder alone.
   */
  claim(conversationId: string): symbol
  /** True when this claim was the conversation's, and is now released. */
  unclaim(conversationId: string, claim: symbol): boolean
  busy(conversationId: string): boolean
  /**
   * What it is doing, for a chip and the line: work in flight, or `waiting`, a plan whose models
   * cannot be reached, which carries on by itself: nobody's to press.
   */
  doing(conversationId: string): boolean | 'waiting'
  /**
   * F6 Decision 14: a page of THIS PERSON holds this conversation's stream. Since F6b (D3) a
   * colleague's page may hold it too, and that is not its person watching (the review's I1).
   */
  watched(conversationId: string, personId: string): boolean
  /** Whether we ask them how it looks (`Intake.asksLooks`), by what `asksLooksBy` was given; nobody, until it is. */
  asksLooks(conversation: Conversation): boolean
  /** The app's own, once: `Drawings.draws`, which is made after the hub. */
  asksLooksBy(asks: (conversation: Conversation) => boolean): void
  /** Its mock-ups, as the page is sent them, by what `mockupsBy` was given; none, until it is. */
  mockups(conversation: Conversation): MockupsView | null
  mockupsBy(of: (conversation: Conversation) => MockupsView | null): void
}

export function createHub(): Hub {
  const listeners = new Map<string, Set<(frame: Progress) => void>>()
  /** Whose page each listener is, by conversation. */
  const readers = new Map<(frame: Progress) => void, string | undefined>()
  const working = new Map<string, Map<string, Progress>>()
  const claims = new Map<string, symbol>()
  let asks: (conversation: Conversation) => boolean = () => false
  let mockupsOf: (conversation: Conversation) => MockupsView | null = () => null
  return {
    asksLooks: (conversation) => asks(conversation),
    asksLooksBy: (by) => void (asks = by),
    mockups: (conversation) => mockupsOf(conversation),
    mockupsBy: (of) => void (mockupsOf = of),
    claim(conversationId) {
      const claim = Symbol(conversationId)
      claims.set(conversationId, claim)
      return claim
    },
    unclaim(conversationId, claim) {
      if (claims.get(conversationId) !== claim) return false
      claims.delete(conversationId)
      return true
    },
    busy: (conversationId) => claims.has(conversationId),
    doing: (conversationId) =>
      [...(working.get(conversationId)?.values() ?? [])].some(
        (frame) => frame.kind === 'step' && frame.state === 'waiting',
      )
        ? 'waiting'
        : claims.has(conversationId),
    watched: (conversationId, personId) =>
      [...(listeners.get(conversationId) ?? [])].some(
        (listener) => readers.get(listener) === personId,
      ),
    publish(conversationId, frame) {
      if (frame.kind === 'step') {
        const now = working.get(conversationId) ?? new Map<string, Progress>()
        if (frame.state === 'now' || frame.state === 'waiting') now.set(frame.step, frame)
        else now.delete(frame.step)
        if (now.size === 0) working.delete(conversationId)
        else working.set(conversationId, now)
      }
      // A plan's wait ends with its planning (Stop set it aside), or with the mock-ups it is corrected from: no step says so.
      if (
        frame.kind === 'state' &&
        frame.conversation.state !== 'planning' &&
        frame.conversation.state !== 'choosing'
      ) {
        const now = working.get(conversationId)
        for (const [step, one] of now ?? [])
          if (one.kind === 'step' && one.state === 'waiting') now?.delete(step)
        if (now?.size === 0) working.delete(conversationId)
      }
      for (const listener of [...(listeners.get(conversationId) ?? [])]) listener(frame)
    },
    working: (conversationId) => [...(working.get(conversationId)?.values() ?? [])],
    subscribe(conversationId, listener, personId) {
      const set = listeners.get(conversationId) ?? new Set()
      listeners.set(conversationId, set.add(listener))
      readers.set(listener, personId)
      return () => {
        set.delete(listener)
        readers.delete(listener)
        if (set.size === 0) listeners.delete(conversationId)
      }
    },
  }
}

/**
 * The whole state: the conversation, its intake so far, its latest plan, its latest round, what
 * the rounds said, its piece of work, its place in the app's line (F4), and its mock-ups.
 */
export function stateFrame(
  store: Store,
  conversation: Conversation,
  busy: Doing,
  asksLooks = false,
  mockups: MockupsView | null = null,
): Progress {
  const piece = pieceOf(store, conversation.id)
  return {
    kind: 'state',
    conversation: { ...conversation, byName: store.personName(conversation.personId) },
    intake: { ...intakeOf(store, conversation.id), asksLooks },
    plan: shownPlanOf(store, conversation.id),
    round: roundOf(store, conversation.id),
    thread: threadOf(store, conversation.id),
    piece:
      conversation.projectId === null
        ? null
        : {
            kind: piece.kind,
            change: piece.change,
            asked: piece.asked,
            stopped:
              piece.stopped === null
                ? null
                : {
                    by: {
                      id: piece.stopped.by,
                      name: store.personName(piece.stopped.by),
                    },
                    why: piece.stopped.why,
                  },
          },
    line: lineOf(store, conversation, busy),
    mockups,
  }
}

/** The same, by what this hub knows. */
const frameOf = (
  hub: Pick<Hub, 'doing' | 'asksLooks' | 'mockups'>,
  store: Store,
  conversation: Conversation,
) =>
  stateFrame(
    store,
    conversation,
    hub.doing,
    hub.asksLooks(conversation),
    hub.mockups(conversation),
  )

/**
 * EVERY CHANGE OF STATE IS PUBLISHED WHOLE, and with it each waiting conversation of the same
 * app: their frames say who holds it, and whether it waits for them (F4 Decision 5).
 */
export function publishState(hub: Hub, store: Store, conversation: Conversation): void {
  hub.publish(conversation.id, frameOf(hub, store, conversation))
  publishLine(hub, store, conversation.projectId, conversation.id)
}

/** Each waiting conversation of an app, told its place and its holder afresh. */
export function publishLine(
  hub: Pick<Hub, 'publish' | 'doing' | 'asksLooks' | 'mockups'>,
  store: Store,
  projectId: string | null,
  except?: string,
): void {
  if (projectId === null) return
  for (const waiting of store.waitingOn(projectId))
    if (waiting.id !== except) hub.publish(waiting.id, frameOf(hub, store, waiting))
}

/**
 * A REFUSAL, WITH ITS SUPPORT REFERENCE (Decision 11). The row is written before the frame
 * is sent, so a person who quotes the reference the moment they see it can be found. The
 * platform's own request id (FE-30), when there is one, is kept in the row and its line, and
 * never sent to the page (C3); nor is `reason`, why a model's answer was refused.
 */
export function publishRefusal(
  hub: Hub,
  store: Store,
  {
    conversation,
    code,
    operation,
    allowance,
    requestId = null,
    reason = null,
    smaller = false,
  }: {
    conversation: Conversation
    code: string
    operation: string
    allowance?: Allowance | undefined
    requestId?: string | null
    reason?: string | null
    smaller?: boolean
  },
  write?: (line: string) => void,
): string {
  const reference = problem(
    store,
    {
      code,
      operation,
      status: null,
      personId: conversation.personId,
      conversationId: conversation.id,
      platformRequestId: requestId,
      reason,
    },
    write,
  )
  hub.publish(conversation.id, {
    kind: 'refusal',
    code,
    reference,
    ...(allowance === undefined ? {} : { allowance }),
    ...(smaller ? { smaller } : {}),
  })
  return reference
}

const NOT_FOUND = { error: { code: 'NOT_FOUND' } }
const data = (frame: Progress) => `data: ${JSON.stringify(frame)}\n\n`

/**
 * `GET /api/conversations/:id/events`.
 * - **Never ended while the server runs** (F2 M5): an ended stream makes the browser come
 *   back every 3 seconds. A comment line on the heartbeat keeps an idle one from looking
 *   dead to anything between us and the page.
 * - **Ended when the server closes**, which Fastify's close would otherwise wait on for
 *   ever. Through the edge the browser then meets a `502` and gives up for good, which is
 *   why the page reopens a closed stream itself (Task 3, amended by sitting 1).
 * - No `id:` lines: the first frame is the whole state, so `Last-Event-ID` has nothing to add.
 */
export function registerEvents(
  app: FastifyInstance,
  {
    config,
    store,
    hub,
    heartbeatMs,
  }: { config: Config; store: Store; hub: Hub; heartbeatMs: number },
): void {
  const check = guard(config)
  const open = new Set<ServerResponse>()
  app.addHook('preClose', async () => {
    for (const response of open) response.end()
  })

  app.get<{ Params: { id: string } }>(
    '/api/conversations/:id/events',
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      // F6b D3: every member of its app watches it; one frame serves them all.
      const conversation = reachable(store, request.params.id, who.person.id, mayRead)
      if (conversation === undefined) return reply.code(404).send(NOT_FOUND)

      reply.hijack()
      const response = reply.raw
      response.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
      })
      // THE STATE FIRST, then each change: nothing can be published between the two lines,
      // which run without a pause between them.
      response.write(data(frameOf(hub, store, conversation)))
      for (const frame of hub.working(conversation.id)) response.write(data(frame))
      const unsubscribe = hub.subscribe(
        conversation.id,
        (frame) => {
          // F6b DECISION 5: someone taken off the app hears no more of it, on a stream they had
          // open too: it ends at the next frame, as the platform ends theirs (the review's I3).
          if (reachable(store, conversation.id, who.person.id, mayRead) === undefined)
            return void response.end()
          response.write(data(frame))
        },
        who.person.id,
      )
      const heartbeat = setInterval(() => response.write(': keep-alive\n\n'), heartbeatMs)
      open.add(response)
      // The connection going. (The request's `close` fires at the same moment, measured on
      // Node 24.12, when a client aborts a stream.)
      response.on('close', () => {
        unsubscribe()
        clearInterval(heartbeat)
        open.delete(response)
      })
    },
  )
}
