import type { Schemas } from '@manifest/contract'
import type { KeptTokens, Whose } from '@manifest-app/server/progress'
import { words } from '../../words.js'

/**
 * F6b TASK 11: *AGENTS*, PURE (design §4, D5). What a token may do, in words: the eleven a person
 * may mint (`mintToken` refuses the rest, `TOKEN_CAPABILITY_FORBIDDEN`), and an unknown one by its
 * name, never dropped. Which tokens are listed: the active alone, ours told from theirs by the ids
 * our server keeps, and each one's maker as the platform names it (`Token.mintedBy`, FE-49).
 */
export const CAPABILITY_WORDS: Record<string, string> = words.agents.capabilities

/** What a token may do, as `mintToken` takes it (F7 Task 4: the presets name theirs by it). */
export type Capability = Schemas['MintTokenRequest']['capabilities'][number]

/** The eleven a person may mint, in the platform's order: *Let an agent of your own in*'s boxes. */
export const MINTABLE: readonly Capability[] = [
  'project:read',
  'project:write',
  'source:write',
  'secret:write',
  'output:read',
  'agent:session',
  'build:create',
  'release:create',
  'release:deploy',
  'launch:draft',
  'approval:request',
]

/** Each in our words, in the order given; an unknown one by its name. */
export function capabilityWords(capabilities: string[]): string[] {
  return capabilities.map((capability) =>
    Object.hasOwn(CAPABILITY_WORDS, capability)
      ? CAPABILITY_WORDS[capability]!
      : capability,
  )
}

/** Not revoked, not expired, and not past its own expiry (the platform computes `expired` when read). */
export function activeOf(token: Schemas['Token'], now: Date): boolean {
  return (
    token.revokedAt === null &&
    !token.expired &&
    Date.parse(token.expiresAt) > now.getTime()
  )
}

export interface Row {
  token: Schemas['Token']
  /** One of ours (D5): what it is for, and a conversation's title and id. */
  ours: {
    what: 'conversation' | 'watch' | 'privacy'
    title: string | null
    conversationId: string | null
  } | null
  /**
   * Who made it, the only person who may revoke it: the platform's `Token.mintedBy` (FE-49, its
   * faculty-ready Task 13), named as `listMembers` names them, `null` when the list does not.
   */
  minter: { id: string; name: string | null }
}

/** The active tokens, in the platform's order (newest first), each told as ours or theirs. */
export function rowsOf(
  tokens: Schemas['Token'][],
  kept: KeptTokens,
  members: Pick<Schemas['Member'], 'userId' | 'displayName'>[],
  now: Date,
): Row[] {
  const ours = new Map(kept.ours.map((one) => [one.tokenId, one]))
  const names = new Map(members.map((member) => [member.userId, member.displayName]))
  return tokens
    .filter((token) => activeOf(token, now))
    .map((token) => {
      const one = ours.get(token.id)
      return {
        token,
        ours:
          one === undefined
            ? null
            : { what: one.purpose, title: one.title, conversationId: one.conversationId },
        minter: { id: token.mintedBy, name: names.get(token.mintedBy) ?? null },
      }
    })
}

/** A sentence's words around one place, so a name can sit in it in mono (`words.ts` keeps it whole). */
export function around(sentence: (said: string) => string): [string, string] {
  const [before = '', after = ''] = sentence('\u0000').split('\u0000')
  return [before, after]
}

/**
 * m129 (Rich's words, 2026-10-03): whose agent asks, by `Token.mintedBy` (FE-49) against the reader:
 * their own, or another's by the members' name for its maker (null: the list does not name them).
 */
export type { Whose }

const o = words.agents.question.object
/** Where a request's own words sit in a sentence, in mono (`words.ts` keeps the sentence whole). */
export const MONO = '\u0001'

/** What an object says (Task 15): the act, a value of the request's own in mono, and what we could not say. */
export interface Said {
  act: string
  mono: string | null
  line: string | null
}

/**
 * D15.2: a person by their name when they are a member; anyone else as the request named them, by
 * CWL login or email (in mono); a PUID or an id never (C3), and then we say we can't tell who.
 */
function personOf(person: Schemas['NamedPerson']): Omit<Said, 'act'> & { who: string } {
  if (person.member !== null)
    return { who: person.member.displayName, mono: null, line: null }
  if (person.value !== '' && person.namedBy === 'cwlLogin')
    return { who: o.byLogin(MONO), mono: person.value, line: null }
  if (person.value !== '' && person.namedBy === 'email')
    return { who: o.byEmail(MONO), mono: person.value, line: null }
  return { who: o.someone, mono: null, line: o.cantTell }
}

/**
 * F6b TASK 15 (FE-5 (a); D15.1–D15.4): what the question would act on, in words; null for a kind we
 * do not know (said by the platform's summary, never dropped). Pure, so an agent's page (F7 Task 2)
 * says a question as the card does.
 */
export function saidOf(
  object: Schemas['PendingObject'],
  app: string,
  when: string | null,
): Said | null {
  switch (object.kind) {
    case 'member': {
      // Minors m147: a role the contract adds later is said by the platform's summary, as an
      // unknown kind is, never as a helper.
      const role: string = object.role
      if (role !== 'owner' && role !== 'collaborator') return null
      const { who, ...rest } = personOf(object.person)
      return object.person.member !== null
        ? { act: o.member(who, object.role, app), ...rest }
        : { act: o.add(who, object.role, app), ...rest }
    }
    case 'member-removal': {
      const { who, ...rest } = personOf(object.person)
      return { act: o.remove(who, app), ...rest }
    }
    case 'deploy': {
      const kind = object.environment.kind
      if (!Object.hasOwn(o.deploy, kind)) return null
      const ours = object.release.commitSha !== null
      const version = ours && when !== null ? o.versionFrom(when) : o.aVersion
      const line = !ours ? o.notThisApp(app) : when === null ? o.unread : null
      return { act: o.deploy[kind]!(version), mono: null, line }
    }
    default:
      return null
  }
}

/** A question to put to the person, its agent's name (the list's), and whose agent it is. */
export interface Asking {
  action: Schemas['PendingAction']
  tokenName: string
  whose: Whose
  /**
   * F6b Task 15 (D15.3): when the release a deploy question names was made (`getRelease`, read in
   * the person's session with the questions): which version, by its day. Null for any other
   * question, and for one not read.
   */
  versionAt: string | null
}

/**
 * F6b TASK 15 (D15.3): the releases the questions still waiting name, each once, to read for their
 * day: a deploy's, of this app (a release with no commit here is not its own: none to read).
 */
export function releasesAsked(actions: Schemas['PendingAction'][]): string[] {
  return [
    ...new Set(
      actions.flatMap((action) =>
        action.state === 'pending' &&
        action.object?.kind === 'deploy' &&
        action.object.release.commitSha !== null
          ? [action.object.release.id]
          : [],
      ),
    ),
  ]
}

/**
 * F6b TASK 12: THE QUESTIONS ASKED, in the platform's order (newest first): still `pending`, not
 * past its own expiry, and **its agent still able to act** (Decision 16). Since the platform's
 * faculty-ready Task 13 (FE-52) a revoke, a removal or a switch-off ends the token's questions at
 * once (`expired`), and a question never outlives its token; the token's check stays, as a
 * question's own state does, for whatever is read between the two. `listPendingActions` takes no
 * `?state=` ((S1: M4)): filtered here.
 */
export function askingOf(
  actions: Schemas['PendingAction'][],
  tokens: Schemas['Token'][],
  members: Pick<Schemas['Member'], 'userId' | 'displayName'>[],
  readerId: string,
  now: Date,
  /** Task 15: each release's `createdAt` as read, by its id; null where its read failed. */
  released: ReadonlyMap<string, string | null> = new Map(),
): Asking[] {
  const active = new Map(
    tokens.filter((token) => activeOf(token, now)).map((token) => [token.id, token]),
  )
  const names = new Map(members.map((member) => [member.userId, member.displayName]))
  return actions.flatMap((action): Asking[] => {
    const token = active.get(action.tokenId)
    if (
      action.state !== 'pending' ||
      Date.parse(action.expiresAt) <= now.getTime() ||
      token === undefined
    )
      return []
    const whose: Whose =
      token.mintedBy === readerId ? 'yours' : { name: names.get(token.mintedBy) ?? null }
    const versionAt =
      action.object?.kind === 'deploy'
        ? (released.get(action.object.release.id) ?? null)
        : null
    return [{ action, tokenName: token.name, whose, versionAt }]
  })
}
