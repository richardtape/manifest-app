import type { Schemas } from '@manifest/contract'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'

/**
 * THE CONVERSATION'S TOKEN (walk-through moment 4; sitting 1's M1): everything building
 * needs, and nothing a delegated token may never hold. Seven days, named after the
 * conversation, so `AgentSession.via` names the thread.
 */
export const CAPABILITIES: Schemas['MintTokenRequest']['capabilities'] = [
  'project:read',
  'source:write',
  'secret:write',
  'build:create',
  'release:create',
  'release:deploy',
  'output:read',
  'agent:session',
  'agent:room',
]

/**
 * F5b TASK 6: PRIVACY ANSWERS' TOKEN (S1: M8, measured as written: with exactly these two,
 * `startAgentSession`, `getTree`, `getFile` and `getKnowledgePack` each answered on 7100): it reads
 * the app and starts one agent session, which the person pays for; a day.
 */
export const SUGGESTING: Schemas['MintTokenRequest'] = {
  name: 'Privacy answers',
  capabilities: ['project:read', 'agent:session'],
  expiresInDays: 1,
}

/**
 * THE TOKEN'S NAME: the conversation it is for. A change's names what they asked (F4 Task 9:
 * "Changing — <their words>"), cut to the platform's 64.
 */
export function mintRequest(
  title: string,
  purpose: 'building' | 'changing' = 'building',
): Schemas['MintTokenRequest'] {
  return {
    name: `${purpose === 'changing' ? 'Changing' : 'Building'} — ${title}`.slice(0, 64),
    capabilities: CAPABILITIES,
    expiresInDays: 7,
  }
}

/**
 * A NEW TOKEN, MINTED AND HANDED OVER: after a restart our server has none (Decision 1), or
 * the platform refused the one it had. Its own Idempotency-Key: a repeat is
 * TOKEN_ALREADY_MINTED, and the secret is never answered again. Throws what it met.
 */
export async function handOverToken(
  platform: Platform,
  ours: Ours,
  conversation: { id: string; title: string },
  projectId: string,
  purpose: 'building' | 'changing' = 'building',
): Promise<void> {
  const minted = await platform.mintToken(
    projectId,
    mintRequest(conversation.title, purpose),
    crypto.randomUUID(),
  )
  await ours.handProject(conversation.id, {
    projectId,
    token: minted.secret,
    tokenId: minted.token.id,
  })
}
