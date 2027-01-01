import type { Schemas } from '@manifest/contract'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { chooseBlueprint } from '../agents/blueprint.js'
import { MOST } from '../agents/asking.js'
import { suggestNames } from '../agents/naming.js'
import {
  ABOUT,
  applyChanges,
  applyEdits,
  listTooLong,
  reviseStories,
  writeStories,
  type Edits,
  type Story,
} from '../agents/stories.js'
import { understand, type Understood } from '../agents/understanding.js'
import type { Config } from '../config.js'
import type { Drawings } from '../draw/drawings.js'
import type { Model } from '../model/client.js'
import type { Conversation, ConversationState, Store } from '../store/db.js'
import { intakeKeyFrom, type IntakeKeys } from '../platform/intake.js'
import { guard } from './guard.js'
import { LIMITS, type StepKey } from './progress.js'
import {
  agreedList,
  intakeOf,
  listTalkOf,
  type IntakeSaid,
  type Said,
} from './intake-state.js'
import { mayAct, reachable } from './sharing.js'
import type { Work } from './work.js'

/**
 * MOMENTS 3 AND 4 ON OUR SERVER (F2 Task 5): the three intake agents, wired to a
 * conversation. Each route answers `202` and works in the background, and what it did
 * reaches the page on the conversation's stream (Decision 4): a step, then the whole state,
 * or a refusal with its support reference (Decision 11). One piece of work per conversation
 * at a time, and each route only in its state.
 * **What decides whether to ask again is our code** (asking better questions): never past
 * `MOST.rounds` or `MOST.questions`, never once they have had enough, and one round after each
 * *That's not it*. Then the list, which they agree to or put right before anything has a name.
 * **What a job found is saved only when the whole job is done**, so a failure part way leaves what
 * they were answering on screen, and the same press works again.
 */

const refuse = (reply: FastifyReply, status: number, code: string) =>
  reply.code(status).send({ error: { code } })

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** What the app is, for its name and its starting point: the lines they agreed to, one a line. */
const aboutIt = (conversation: Conversation, intake: IntakeSaid) =>
  agreedList(intake)
    ?.map(({ text }) => text)
    .join('\n') ??
  intake.understood?.restatement ??
  conversation.description

const TAKEN = /^[a-z0-9][a-z0-9-]{0,62}$/

type IntakeBody =
  | { kind: 'read' }
  | { kind: 'skip' }
  /** `enough`: *That's enough*, with what they had typed. */
  | { kind: 'answers'; round: number; answers: Record<string, string>; enough: boolean }

function intakeBodyOf(body: unknown): IntakeBody | undefined {
  if (body === undefined || body === null) return { kind: 'read' }
  if (!isObject(body)) return undefined
  const keys = Object.keys(body)
  if (keys.length === 0) return { kind: 'read' }
  if (keys.length === 1 && body['skip'] === true) return { kind: 'skip' }
  const enough = body['enough'] === true
  const round = body['round']
  if (keys.length !== (enough ? 3 : 2) || !isObject(body['answers'])) return undefined
  if (typeof round !== 'number' || !Number.isInteger(round)) return undefined
  const answers: Record<string, string> = {}
  for (const [id, answer] of Object.entries(body['answers'])) {
    if (typeof answer !== 'string' || answer.length > LIMITS.sentence) return undefined
    answers[id] = answer
  }
  return { kind: 'answers', round, answers, enough }
}

/** A line has no limit of its own, nor how many (Rich, 2026-12-22): the list as a whole has (`fits`). */
const isLine = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== ''

/** `{ version, changed, removed, added }`, and `words` with *That's not it*; or undefined. */
function editsOf(
  body: unknown,
  withWords: boolean,
): { version: number; words: string; edits: Edits } | undefined {
  if (!isObject(body) || Object.keys(body).length !== (withWords ? 5 : 4))
    return undefined
  const { version, changed, removed, added, words = '' } = body
  if (typeof version !== 'number' || !Number.isInteger(version)) return undefined
  if (typeof words !== 'string' || words.length > LIMITS.wrong) return undefined
  if (withWords && words.trim() === '') return undefined
  if (!isObject(changed) || !Object.values(changed).every(isLine)) return undefined
  if (!Array.isArray(removed) || !removed.every((id) => typeof id === 'string'))
    return undefined
  if (!Array.isArray(added)) return undefined
  const lines: Edits['added'] = []
  for (const line of added) {
    if (!isObject(line) || Object.keys(line).length !== 2 || !isLine(line['text']))
      return undefined
    const about = ABOUT.find((one) => one === line['about'])
    if (about === undefined) return undefined
    lines.push({ about, text: line['text'] })
  }
  return {
    version,
    words: words.trim(),
    edits: { changed: changed as Record<string, string>, removed, added: lines },
  }
}

/** Every line an edit names is in the list, changed or taken out, never both; and it is not too long. */
function fits(list: Story[], edits: Edits): boolean {
  if (listTooLong(applyEdits(list, edits).stories) !== null) return false
  const { changed, removed } = edits
  const ids = [...Object.keys(changed), ...removed]
  return (
    new Set(ids).size === ids.length &&
    ids.every((id) => list.some((story) => story.id === id))
  )
}

/** `{ words }`, what the box holds, and nothing else. Nothing in it is an answer: null. */
function looksOf(body: unknown): { words: string | null } | undefined {
  if (!isObject(body) || Object.keys(body).length !== 1) return undefined
  const { words } = body
  if (typeof words !== 'string' || words.length > LIMITS.sentence) return undefined
  return { words: words.trim() || null }
}

/** The blueprints the browser read, as much of each as the choice needs, or undefined. */
function blueprintsOf(body: unknown): Schemas['BlueprintList'] | undefined {
  if (!isObject(body) || Object.keys(body).length !== 1) return undefined
  const list = body['blueprints']
  if (!Array.isArray(list) || list.length === 0 || list.length > 20) return undefined
  const fine = list.every(
    (b) =>
      isObject(b) &&
      typeof b['ref'] === 'string' &&
      b['ref'] !== '' &&
      Array.isArray(b['starters']) &&
      b['starters'].every((s) => isObject(s) && typeof s['name'] === 'string'),
  )
  return fine ? (list as Schemas['BlueprintList']) : undefined
}

export function registerIntake(
  app: FastifyInstance,
  {
    config,
    store,
    work,
    intakeModel,
    intakeKeys,
    drawings,
  }: {
    config: Config
    store: Store
    work: Work
    intakeModel: (conversation: Conversation) => Model
    intakeKeys: IntakeKeys
    drawings: Pick<Drawings, 'draws'>
  },
): void {
  const check = guard(config)
  const { mine, moveTo } = work
  const run = (
    conversation: Conversation,
    key: 'understanding' | 'stories' | 'naming' | 'blueprint',
    job: (next: (key: StepKey) => void) => Promise<ConversationState | undefined>,
  ) => work.run(conversation, key, job)

  const say = (conversation: Conversation, from: 'person' | 'we', said: Said) =>
    store.addMessage(conversation.id, from, said)

  /** THE LIST, WRITTEN from all they have said; `found`, a reading not saved yet, is saved with it. */
  async function writeList(conversation: Conversation, found: Understood | null) {
    const intake = intakeOf(store, conversation.id)
    const cannot = (found ?? intake.understood)?.cannot ?? []
    const stories = await writeStories(intakeModel(conversation), {
      description: conversation.description,
      asked: intake.asked,
      cannot,
      ...listTalkOf(store, conversation.id),
    })
    if (found !== null) sayUnderstood(conversation, intake, found)
    say(conversation, 'we', {
      kind: 'stories',
      version: (intake.stories?.version ?? 0) + 1,
      stories,
      changed: [],
      removed: [],
      cannot,
      couldNot: [],
    })
    return 'stories' as const
  }

  const sayUnderstood = (
    conversation: Conversation,
    intake: IntakeSaid,
    understood: Understood,
  ) =>
    say(conversation, 'we', {
      kind: 'understood',
      round: (intake.round ?? 0) + 1,
      understood,
    })

  /** ANOTHER READING of all they have said: its questions, or, with nothing left open, the list. */
  const readAgain = (conversation: Conversation) =>
    run(conversation, 'understanding', async (next) => {
      const intake = intakeOf(store, conversation.id)
      const talk = listTalkOf(store, conversation.id)
      const understood = await understand(intakeModel(conversation), {
        description: conversation.description,
        asked: intake.asked,
        restatement: intake.understood?.restatement ?? null,
        wrong: talk.wrong,
        list: talk.list,
        asksLooks: drawings.draws(conversation),
        looks: intake.looks,
      })
      if (understood.questions.length > 0) {
        sayUnderstood(conversation, intake, understood)
        return 'questions'
      }
      next('stories')
      return writeList(conversation, understood)
    })

  const invalid = (code: string) => ({
    errorHandler: (_error: unknown, _request: unknown, reply: FastifyReply) =>
      refuse(reply, 400, code),
  })

  /**
   * THE HANDOVER (F2 Task 6): the intake key the browser was answered, kept in memory only
   * (Decision 1), and only with our own gateway's base URL. While the intake lasts.
   */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/intake-key',
    invalid('INTAKE_KEY_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const conversation = mine(request, reply, who, [
        'describing',
        'questions',
        'stories',
        'naming',
      ])
      if (conversation === undefined) return reply
      const key = intakeKeyFrom(request.body, config)
      if ('refused' in key) return refuse(reply, 400, key.refused)
      intakeKeys.put(conversation.id, key)
      return reply.code(204).send()
    },
  )

  /** The first reading; a round's answers; or *Name it yourself*, straight to its name with no list. */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/intake',
    invalid('INTAKE_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const body = intakeBodyOf(request.body)
      if (body === undefined) return refuse(reply, 400, 'INTAKE_INVALID')
      const allowed: ConversationState[] =
        body.kind === 'read'
          ? ['describing']
          : body.kind === 'answers'
            ? ['questions']
            : ['describing', 'questions', 'stories']
      const conversation = mine(request, reply, who, allowed)
      if (conversation === undefined) return reply

      const intake = intakeOf(store, conversation.id)
      const open =
        conversation.state === 'questions' ? (intake.understood?.questions ?? []) : []
      // A question's id is its round's alone: a late press must never answer the next round's.
      if (body.kind === 'answers' && body.round !== intake.round)
        return refuse(reply, 409, 'QUESTIONS_CHANGED')
      if (
        body.kind === 'answers' &&
        !Object.keys(body.answers).every((id) => open.some((q) => q.id === id))
      )
        return refuse(reply, 400, 'INTAKE_INVALID')
      reply.code(202).send()

      if (body.kind === 'read') {
        readAgain(conversation)
        return reply
      }

      const asked = open.map(({ id, ask, usual, choices }) => {
        // A skip answers nothing, so it takes nothing back: a reading may have failed since they answered.
        const answer =
          body.kind === 'answers'
            ? body.answers[id]?.trim()
            : intake.asked.find((one) => one.ask === ask)?.answer
        return {
          ask,
          answer: answer ? answer : null,
          usual: usual ?? '',
          // Its own words may point at the others, so a choice of ours goes on with all of them.
          ...(answer && choices?.includes(answer) ? { choices } : {}),
        }
      })
      const answered = asked.flatMap(({ ask, answer }) =>
        answer === null ? [] : [[ask, answer] as const],
      )
      const round = intake.round ?? 1
      say(
        conversation,
        'person',
        open.length === 0
          ? { kind: 'skip' }
          : {
              kind: 'answers',
              round,
              answers: Object.fromEntries(answered),
              skipped: asked.flatMap(({ ask, answer }) => (answer === null ? [ask] : [])),
              asked,
            },
      )
      if (body.kind === 'skip') {
        moveTo(conversation, 'naming')
        return reply
      }

      const enough =
        body.enough ||
        answered.length === 0 ||
        round >= MOST.rounds ||
        intakeOf(store, conversation.id).asked.length >= MOST.questions ||
        // After *That's not it*, one round at most.
        intake.stories !== null
      if (enough) run(conversation, 'stories', () => writeList(conversation, null))
      else readAgain(conversation)
      return reply
    },
  )

  /** Yes to the list, with their edits; what one changes in the other lines is shown before the name. */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/stories',
    invalid('STORIES_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const body = editsOf(request.body, false)
      if (body === undefined) return refuse(reply, 400, 'STORIES_INVALID')
      const conversation = mine(request, reply, who, ['stories'])
      if (conversation === undefined) return reply
      const stories = intakeOf(store, conversation.id).stories
      if (stories?.version !== body.version) return refuse(reply, 409, 'STORIES_CHANGED')
      const { version, edits } = body
      const edited = applyEdits(stories.list, edits)
      if (!fits(stories.list, edits) || edited.stories.length === 0)
        return refuse(reply, 400, 'STORIES_INVALID')
      reply.code(202).send()

      if (JSON.stringify(edited.stories) === JSON.stringify(stories.list)) {
        say(conversation, 'person', {
          kind: 'stories-answer',
          version,
          edits: { changed: {}, removed: [], added: [] },
        })
        moveTo(conversation, 'naming')
        return reply
      }
      say(conversation, 'person', { kind: 'stories-answer', version, edits })
      run(conversation, 'stories', async () => {
        const { changes, cannot } = await reviseStories(intakeModel(conversation), {
          description: conversation.description,
          ...edited,
        })
        const after = applyChanges(edited.stories, changes)
        const beyond = (id: string) => cannot.some((one) => one.id === id)
        const alone =
          after.changed.length === 0 && after.removed.length === 0 && cannot.length === 0
        say(conversation, 'we', {
          kind: 'stories',
          version: version + 1,
          stories: after.stories.filter(({ id }) => !beyond(id)),
          changed: after.changed,
          removed: after.removed,
          cannot: [...new Set([...stories.cannot, ...cannot.map(({ what }) => what)])],
          couldNot: after.stories.filter(({ id }) => beyond(id)).map(({ text }) => text),
          ...(alone ? { agreed: true } : {}),
        })
        return alone ? 'naming' : undefined
      })
      return reply
    },
  )

  /** *That's not it*: what we got wrong, in their words. A round of questions if it opens one, then the list. */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/stories/wrong',
    invalid('STORIES_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const body = editsOf(request.body, true)
      if (body === undefined) return refuse(reply, 400, 'STORIES_INVALID')
      const conversation = mine(request, reply, who, ['stories'])
      if (conversation === undefined) return reply
      const stories = intakeOf(store, conversation.id).stories
      if (stories?.version !== body.version) return refuse(reply, 409, 'STORIES_CHANGED')
      if (!fits(stories.list, body.edits)) return refuse(reply, 400, 'STORIES_INVALID')
      reply.code(202).send()
      say(conversation, 'person', { kind: 'stories-wrong', ...body })
      readAgain(conversation)
      return reply
    },
  )

  /** Names, with the addresses the browser found taken; at most two rounds (Review Focus 3). */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/names',
    invalid('NAMES_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const body = request.body
      if (
        !isObject(body) ||
        Object.keys(body).length !== 1 ||
        !Array.isArray(body['taken']) ||
        body['taken'].length > 30 ||
        !body['taken'].every((slug) => typeof slug === 'string' && TAKEN.test(slug))
      )
        return refuse(reply, 400, 'NAMES_INVALID')
      const taken = body['taken'] as string[]
      const conversation = mine(request, reply, who, ['naming'])
      if (conversation === undefined) return reply
      const intake = intakeOf(store, conversation.id)
      if (intake.namesAsked >= 2) return refuse(reply, 409, 'NAMES_EXHAUSTED')
      reply.code(202).send()

      run(conversation, 'naming', async () => {
        const about = aboutIt(conversation, intake)
        const { names } = await suggestNames(intakeModel(conversation), about, taken)
        say(conversation, 'we', { kind: 'names', names, taken })
        return undefined
      })
      return reply
    },
  )

  /**
   * What they have in mind for how it looks, as they press Make it. It wins over what we found. Taken while a name or a
   * starting point is being chosen too: it is one message, which touches nothing of that, and a refusal would lose it.
   */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/looks',
    invalid('LOOKS_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const said = looksOf(request.body)
      if (said === undefined) return refuse(reply, 400, 'LOOKS_INVALID')
      const conversation = reachable(store, request.params.id, who.person.id, mayAct)
      if (conversation === undefined) return refuse(reply, 404, 'NOT_FOUND')
      // Somebody who will have no mock-ups is not asked, so has nothing to answer.
      if (conversation.state !== 'naming' || !drawings.draws(conversation))
        return refuse(reply, 409, 'CONVERSATION_STATE')
      say(conversation, 'person', { kind: 'looks', ...said })
      return reply.code(204).send()
    },
  )

  /** The blueprint and any starter, from the list the browser read (D3). */
  app.post<{ Params: { id: string } }>(
    '/api/conversations/:id/blueprint',
    invalid('BLUEPRINTS_INVALID'),
    async (request, reply) => {
      const who = await check(request, reply)
      if (who === undefined) return reply
      const blueprints = blueprintsOf(request.body)
      if (blueprints === undefined) return refuse(reply, 400, 'BLUEPRINTS_INVALID')
      const conversation = mine(request, reply, who, ['naming'])
      if (conversation === undefined) return reply
      const intake = intakeOf(store, conversation.id)
      reply.code(202).send()

      run(conversation, 'blueprint', async () => {
        const about = aboutIt(conversation, intake)
        const chosen = await chooseBlueprint(intakeModel(conversation), about, blueprints)
        say(conversation, 'we', { kind: 'blueprint', chosen })
        return undefined
      })
      return reply
    },
  )
}
