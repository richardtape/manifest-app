import { planMarkdown } from '../../agents/plan.js'
import type { Incident } from '../../platform/instances.js'
import type { Conversation } from '../../store/db.js'
import {
  TOKEN,
  NEW_TOKEN,
  ALICE,
  PROJECT,
  BASE,
  PLAN,
  until,
  type Options,
  harness,
  type H,
  agreed,
  leadPrompts,
} from './harness.js'

/** docs/plan.md as F2 committed it: what round 1 reads from the tree. */
export const TREE_PLAN = planMarkdown(PROJECT.name, PLAN, {
  late: 'It closes at the deadline.',
})
export const WORD_COUNT = 'Also show a word count on each response.'
export const STAGING: Incident = {
  id: 'incident-9',
  instanceId: 'instance-staging-2',
  releaseId: 'release-1',
  exitReason: 'the process exited with code 1',
  failedCheck: 'readiness: GET /healthz, no answer after 87 attempts',
  logTail: "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/count.js'",
  diffSinceHealthy: '+ import ./count.js',
  prompt: 'The app could not start on staging: a module it imports is missing.',
}

/** A change on the app, agreed and committed: its round is next. m167: from *[Take it out]*, its attribute. */
export function agreedChange(h: H, attribute?: string, person = ALICE) {
  h.store.rememberPerson(person)
  const change = h.store.createChange(person.id, PROJECT.id, 'Word count', WORD_COUNT)
  h.store.addMessage(change.id, 'we', { kind: 'project', project: PROJECT })
  h.store.addMessage(change.id, 'person', {
    kind: 'asked',
    change: 1,
    words: WORD_COUNT,
    fix: null,
    ...(attribute === undefined ? {} : { attribute: { name: attribute } }),
  })
  h.store.savePlan(change.id, {
    ...PLAN,
    youSee: `${PLAN.youSee} Each response shows its word count.`,
    onlyYouKnow: [],
    changed: ['youSee'],
  })
  h.store.addMessage(change.id, 'person', {
    kind: 'agreed',
    version: 1,
    answers: {},
    commitSha: BASE,
    sent: [],
  })
  const made = h.store.setState(change.id, 'agreed')
  h.hub.subscribe(made.id, (frame) => h.frames.push(frame))
  return made
}

/** A fix of ours, carrying staging's incident: no plan to agree. */
export function fixing(h: H) {
  h.store.rememberPerson(ALICE)
  const fix = h.store.createChange(
    ALICE.id,
    PROJECT.id,
    "It didn't start on the trying-out address",
    "It didn't start on the trying-out address",
  )
  h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
  h.store.addMessage(fix.id, 'we', {
    kind: 'asked',
    change: 1,
    words: "It didn't start on the trying-out address",
    fix: { incidentId: STAGING.id },
  })
  return fix
}

/** The live address's incident: a first launch that did not start (F5 Decision 13). */
export const LIVE: Incident = {
  ...STAGING,
  id: 'incident-live',
  exitReason: 'the live start exited with code 1',
  logTail: 'Error: MONGODB_URI is required (on the live address)',
  prompt: 'The application failed to start in its production environment.',
}

/** A fix of ours for a start on the live address, as the page asks it. */
export function fixingLive(h: H) {
  h.store.rememberPerson(ALICE)
  const fix = h.store.createChange(
    ALICE.id,
    PROJECT.id,
    "It didn't start on the live address",
    "It didn't start on the live address",
  )
  h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
  h.store.addMessage(fix.id, 'we', {
    kind: 'asked',
    change: 1,
    words: "It didn't start on the live address",
    fix: { incidentId: LIVE.id, environment: 'production' },
  })
  return fix
}

/** A dry run that signed nobody in (F5 Decision 8, M4's shape), as the page hands it over. */
export const DRY_RUN = {
  rehearsalId: '55555555-5555-4555-8555-555555555555',
  signInStatus: null,
  attributesReleased: ['mail'],
  attributesAsked: ['ubcEduCwlPuid', 'mail'],
}

/** A fix of ours for a dry run on the live setup that signed nobody in. */
export function fixingDryRun(h: H) {
  h.store.rememberPerson(ALICE)
  const words = "The dry run didn't sign anyone in"
  const fix = h.store.createChange(ALICE.id, PROJECT.id, words, words)
  h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
  h.store.addMessage(fix.id, 'we', {
    kind: 'asked',
    change: 1,
    words,
    fix: { dryRun: DRY_RUN },
  })
  return fix
}

/** F6 Decision 9: a fix of ours for the live address that stopped answering. */
export const OUTAGE = { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' }
export function fixingOutage(h: H) {
  h.store.rememberPerson(ALICE)
  const words = "Your students couldn't reach it"
  const fix = h.store.createChange(ALICE.id, PROJECT.id, words, words)
  h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
  h.store.addMessage(fix.id, 'we', {
    kind: 'asked',
    change: 1,
    words,
    fix: { outage: OUTAGE },
  })
  return fix
}

/** M280: a fix of ours for a test with everyone at once that didn't keep up, as the page hands it over. */
export const LOAD = {
  loadRehearsalId: '66666666-6666-4666-8666-666666666666',
  reason: '66.6% of requests were answered (12990 of 19500); the mark is 99%',
}
export function fixingLoad(h: H) {
  h.store.rememberPerson(ALICE)
  const words = 'The test with everyone at once didn’t keep up'
  const fix = h.store.createChange(ALICE.id, PROJECT.id, words, words)
  h.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
  h.store.addMessage(fix.id, 'we', {
    kind: 'asked',
    change: 1,
    words,
    fix: { loadRehearsal: LOAD },
  })
  return fix
}

export function started(options: Options, make: (h: H) => Conversation = agreed) {
  const h = harness(options)
  const conversation = make(h)
  h.tokens.put(conversation.id, TOKEN)
  h.rounds.start(conversation, TOKEN)
  return { h, id: conversation.id, conversation }
}

/** A round saved before it is carried on: 12 moves, its last report, and two of the same refusal. */
export function savedBefore(options: Options, reason: string) {
  const h = harness(options)
  const conversation = agreed(h)
  h.rounds.withoutToken(conversation)
  const run = h.store.latestRun(conversation.id)!
  h.store.saveRun({
    ...run,
    moves: 12,
    last: { kind: 'read', report: 'Read server.js.' },
    sameRefusal: { reason, count: 2 },
    detail: { ...run.detail!, heard: 1 },
  })
  h.tokens.put(conversation.id, NEW_TOKEN)
  h.rounds.carryOn(h.store.getConversation(conversation.id, ALICE.id)!, NEW_TOKEN)
  return { h, id: conversation.id }
}

export const firstPrompt = async (h: H) => {
  await until(
    () => leadPrompts(h).length > 0,
    () => h.did,
  )
  return leadPrompts(h)[0]!
}

export const THEIRS =
  'What they first wrote, in their words. Where the plan differs, the plan wins, and what the plan leaves out was left out on purpose:'
