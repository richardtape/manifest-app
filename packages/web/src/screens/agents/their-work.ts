import type { Schemas } from '@manifest/contract'
import type { AgentAct, TheirAgent } from '@manifest-app/server/progress'
import { words } from '../../words.js'
import { versionWords } from '../your-apps/model.js'
import { MONO, saidOf, type Whose } from './model.js'

/**
 * F7 TASK 2 (design §5b–§5d): THEIR AGENT'S WORK, IN OUR WORDS, pure. Our server folds what each agent
 * of theirs did (`GET …/their-agents`, Task 1); the page says whose it is, by the platform's
 * `Token.mintedBy` against the reader (m129's words), and each act as the design says it. **Never its
 * own words**: an act carries none, and nothing here reads past the fields it names.
 */
const w = words.agents.work
const q = words.agents.question

/**
 * Whose agent it is, to the reader: their own by `Token.mintedBy`; anyone else's by its maker's name as
 * its newest event gave it (`actor.name`, the person who minted it), whether or not the list as read
 * still has the token; null when no event named them.
 */
export function whoseAgent(
  agent: Pick<TheirAgent, 'tokenId' | 'maker'>,
  tokens: Schemas['Token'][],
  meId: string,
): Whose {
  const token = tokens.find((one) => one.id === agent.tokenId)
  if (token?.mintedBy === meId) return 'yours'
  return { name: agent.maker === '' ? null : agent.maker }
}

/**
 * Its name: the one its events gave it, else the list's (an act told only by a detail's id names
 * none); empty when neither does.
 */
export function nameOf(agent: TheirAgent, token: Schemas['Token'] | undefined): string {
  return agent.name !== '' ? agent.name : (token?.name ?? '')
}

/** *"Your agent 'Claude Code'"*, *"Sam Helper's agent 'Claude Code'"*, *"An agent 'Claude Code'"* (m129). */
export function agentTitle(whose: Whose, name: string): string {
  if (name === '') return q.anAgent
  if (whose === 'yours') return q.yourAgent(name)
  return whose.name === null ? q.anAgentNamed(name) : q.theirAgent(whose.name, name)
}

/** Its row in *Conversations*, after its maker's name: *"Their agent 'Claude Code'"* (design §5c). */
export function rowTitle(whose: Whose, name: string): string {
  if (name === '') return q.anAgent
  if (whose === 'yours') return q.yourAgent(name)
  return whose.name === null ? q.anAgentNamed(name) : w.theirAgent(name)
}

/** Its page's heading: *"What your agent 'Claude Code' has done"* (design §5d). */
export function doneTitle(whose: Whose, name: string): string {
  if (name === '') return w.done(w.anAgent)
  if (whose === 'yours') return w.done(w.yourAgent(name))
  return w.done(
    whose.name === null ? w.anAgentNamed(name) : q.theirAgent(whose.name, name),
  )
}

type Detail = Record<string, unknown>
const isDetail = (value: unknown): value is Detail =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The platform's object for a question (FE-5 (a)), as our server passed it on: read as the card reads
 * it when it has the shape the contract gives it, else none (a newer kind, or a malformed one).
 */
function objectOf(value: unknown): Schemas['PendingObject'] | null {
  if (!isDetail(value)) return null
  if (value.kind === 'member' || value.kind === 'member-removal') {
    const person = value.person
    if (
      !isDetail(person) ||
      typeof person.value !== 'string' ||
      typeof person.namedBy !== 'string'
    )
      return null
    const member = person.member
    if (member !== null && !(isDetail(member) && typeof member.displayName === 'string'))
      return null
    if (
      value.kind === 'member' &&
      value.role !== 'owner' &&
      value.role !== 'collaborator'
    )
      return null
    return value as Schemas['PendingObject']
  }
  if (value.kind === 'deploy') {
    const { release, environment } = value
    if (
      !isDetail(release) ||
      typeof release.id !== 'string' ||
      !(release.commitSha === null || typeof release.commitSha === 'string') ||
      !isDetail(environment) ||
      typeof environment.kind !== 'string'
    )
      return null
    return value as Schemas['PendingObject']
  }
  return null
}

/** *"3 October, 2:10pm"*, the day and time a version is named by; null when it cannot be read. */
function whenWords(at: string, timeZone?: string): string | null {
  const version = versionWords(at, timeZone)
  const from = `${words.facts.versionFrom} `
  return version.startsWith(from) ? version.slice(from.length) : null
}

/**
 * An act's sentence, and a value of the request's own (a CWL login or an email, as the question named
 * someone) to sit in it in mono where `MONO` marks it, as the card has it (D15.2, m213); null when it
 * names none.
 */
export interface ActSaid {
  text: string
  mono: string | null
}

/** What a question asked to do, as the card says it; its action's words where its object says none. */
function askedWords(
  act: Extract<AgentAct, { kind: 'asked' }>,
  app: string,
  versions: ReadonlyMap<string, string | null>,
  timeZone?: string,
): ActSaid {
  const object = objectOf(act.object)
  if (object !== null) {
    const at = object.kind === 'deploy' ? (versions.get(object.release.id) ?? null) : null
    const said = saidOf(object, app, at === null ? null : whenWords(at, timeZone))
    if (said !== null) return { text: w.acts.asked(said.act), mono: said.mono }
  }
  return {
    text: Object.hasOwn(q.actions, act.action)
      ? w.acts.asked(q.actions[act.action]!(app))
      : w.acts.askedSomething,
    mono: null,
  }
}

/**
 * ONE ACT IN OUR WORDS (design §5b): a version by its release's day where `versions` read it, else
 * *"a version"*; a question's answer after it, by whoever answered. A login or an email the question
 * named is marked for mono (m213); `actWords` says it inline.
 */
export function actSaid(
  act: AgentAct,
  app: string,
  versions: ReadonlyMap<string, string | null>,
  timeZone?: string,
): ActSaid {
  if (act.kind !== 'asked')
    return { text: actWords(act, app, versions, timeZone), mono: null }
  const asked = askedWords(act, app, versions, timeZone)
  if (act.answer === null) return asked
  const a = w.acts
  const by = act.answer.by ?? a.someone
  const answer =
    act.answer.said === 'yes'
      ? a.saidYes(by)
      : act.answer.said === 'no'
        ? a.saidNo(by)
        : a.stopped
  return { text: `${asked.text} ${answer}`, mono: asked.mono }
}

/** One act in our words, a login or an email inline (`actSaid` marks it for mono). */
export function actWords(
  act: AgentAct,
  app: string,
  versions: ReadonlyMap<string, string | null>,
  timeZone?: string,
): string {
  const a = w.acts
  const version = (releaseId: string) => {
    const at = versions.get(releaseId) ?? null
    const said = at === null ? '' : versionWords(at, timeZone)
    return said === '' ? a.aVersion : said
  }
  switch (act.kind) {
    case 'changed':
      return a.changed
    case 'building':
      return a.building
    case 'built':
      return a.built
    case 'build-failed':
      return a.buildFailed
    case 'deployed':
      return a.deployed[act.place](version(act.releaseId))
    case 'deploy-failed':
      return a.deployFailed[act.place](version(act.releaseId))
    case 'secret-set':
      return a.secretSet[act.place]
    case 'secret-cleared':
      return a.secretCleared[act.place]
    case 'secret-refused':
      return a.secretRefused
    case 'ai-started':
      return a.aiStarted
    case 'asked': {
      const { text, mono } = actSaid(act, app, versions, timeZone)
      return mono === null ? text : text.replace(MONO, mono)
    }
  }
}

/**
 * Each version to read for its day (`getRelease`, in the person's session), once: every deploy's, and a
 * deploy question's when the release is this app's (the card's rule).
 */
export function releasesOf(agents: TheirAgent[]): string[] {
  const ids = agents.flatMap((agent) =>
    agent.acts.flatMap((act) => {
      if (act.kind === 'deployed' || act.kind === 'deploy-failed') return [act.releaseId]
      if (act.kind !== 'asked') return []
      const object = objectOf(act.object)
      return object?.kind === 'deploy' && object.release.commitSha !== null
        ? [object.release.id]
        : []
    }),
  )
  return [...new Set(ids)]
}

/** The calendar day a moment falls on in their zone, as a count of days. */
function dayNumber(at: Date, timeZone?: string): number {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', {
    ...(timeZone === undefined ? {} : { timeZone }),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(at)
    .split('-')
    .map(Number)
  return Date.UTC(y!, m! - 1, d!) / 86_400_000
}

/**
 * A day's heading on an agent's page, in their own zone (design §5d): *Today*, *Yesterday*, else
 * *"Thursday 8 October"*, with its year when it is not this year's.
 */
export function dayHeading(at: string, now: Date, timeZone?: string): string {
  const when = new Date(at)
  const days = dayNumber(now, timeZone) - dayNumber(when, timeZone)
  if (days === 0) return w.today
  if (days === 1) return w.yesterday
  const parts = new Intl.DateTimeFormat('en-US', {
    ...(timeZone === undefined ? {} : { timeZone }),
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatToParts(when)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  const day = `${part('weekday')} ${part('day')} ${part('month')}`
  const thisYear = new Intl.DateTimeFormat('en-US', {
    ...(timeZone === undefined ? {} : { timeZone }),
    year: 'numeric',
  }).format(now)
  return part('year') === thisYear ? day : `${day} ${part('year')}`
}
