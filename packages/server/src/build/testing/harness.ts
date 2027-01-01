import { roundOf } from '../../api/round-state.js'
import type { RoundView } from '../../api/progress.js'
import {
  TOKEN,
  ALICE,
  PROJECT,
  BASE,
  WORDS,
  PLAN,
  read,
  commit,
  done,
  until,
  type Script,
} from './fixtures.js'
import type { Options } from './options.js'
import { harness, type H } from './fake.js'

/**
 * F3 TASK 8: THE ROUND OF WORK. Moment 6's five steps, each ticking on its own platform signal;
 * three tries; the checkpoint and the session's clock; Stop; messages; questions; a restart
 * resumed. Every dependency is a recording fake, the platform's events are driven by hand, and
 * the lead is scripted.
 */

/** A conversation whose plan is agreed and committed: moment 5 is over. */
export function agreed(h: H) {
  h.store.rememberPerson(ALICE)
  const conversation = h.store.createConversation(ALICE.id, WORDS)
  h.store.addMessage(conversation.id, 'we', { kind: 'project', project: PROJECT })
  h.store.savePlan(conversation.id, PLAN)
  h.store.addMessage(conversation.id, 'person', {
    kind: 'agreed',
    version: 1,
    answers: { late: 'It closes at the deadline.' },
    commitSha: BASE,
    sent: [],
  })
  const made = h.store.setState(conversation.id, 'agreed', { projectId: PROJECT.id })
  h.hub.subscribe(made.id, (frame) => h.frames.push(frame))
  return made
}

export const viewOf = (h: H, id: string): RoundView | null => roundOf(h.store, id)
export const stepOf = (h: H, id: string, key: string) =>
  viewOf(h, id)?.steps.find((s) => s.key === key)
export const stateOf = (h: H, id: string) => h.store.getConversation(id, ALICE.id)?.state
export const said = (h: H, id: string) =>
  h.store.listMessages(id).map((m) => ({ from: m.from, ...(m.body as object) })) as {
    from: string
    kind: string
    [key: string]: unknown
  }[]
/** Every user message the lead was sent, one string per call. */
export const leadPrompts = (h: H) =>
  h.model.calls
    .filter((c) => c.agent === 'lead')
    .map((c) => c.messages.map((m) => m.content).join('\n'))

export async function startedRound(options: Options) {
  const h = harness(options)
  const conversation = agreed(h)
  await options.before?.(h.store, conversation.id)
  h.tokens.put(conversation.id, TOKEN)
  h.rounds.start(conversation, TOKEN)
  return { h, id: conversation.id, conversation }
}

export async function untilStatus(h: H, id: string, status: RoundView['status']) {
  await until(
    () => viewOf(h, id)?.status === status,
    () => ({ view: viewOf(h, id), did: h.did }),
  )
}

/** A whole round, straight through: read, commit, done; built, deployed healthy, answered. */
export const STRAIGHT: Script = { lead: [read('server.js'), commit(), done()] }

export {
  TOKEN,
  NEW_TOKEN,
  GATEWAY,
  ALICE,
  PROJECT,
  ENV,
  SANDBOX,
  BASE,
  WORDS,
  PLAN,
  PACKAGE,
  FILES,
  PAGE,
  LOG,
  EXPLAINED,
  write,
  read,
  commit,
  ACCOUNT,
  done,
  ask,
  held,
  until,
  type Script,
  scriptedModel,
} from './fixtures.js'
export { type Options } from './options.js'
export { harness, type H } from './fake.js'
