import { agreedList, intakeOf, shownPlanOf } from '../api/intake-state.js'
import type { Authoring } from '../platform/authoring.js'
import { COMPONENTS_PACKAGE, packageFrom, versionOf } from '../platform/optional.js'
import type { Store } from '../store/db.js'
import { drawBrief } from './brief.js'

/** Whether there is enough to draw from: a list that they agreed, or a plan. */
export const canBegin = (store: Store, conversationId: string): boolean =>
  agreedList(intakeOf(store, conversationId)) !== null ||
  shownPlanOf(store, conversationId) !== null

/** The version of the plan as it is now; null while there is none. */
export const planVersionOf = (store: Store, conversationId: string): number | null =>
  shownPlanOf(store, conversationId)?.version ?? null

/** The brief, from the conversation as it is now, and the version of the plan that is in it. */
export function briefOf(store: Store, conversationId: string, description: string) {
  const intake = intakeOf(store, conversationId)
  const plan = shownPlanOf(store, conversationId)
  return {
    planVersion: plan?.version ?? null,
    brief: drawBrief({
      name: intake.project?.name ?? null,
      description,
      asked: intake.asked,
      // Nobody asks them yet.
      looks: null,
      list: agreedList(intake) ?? [],
      plan: plan?.plan ?? null,
    }),
  }
}

/**
 * For an app that names no version we can use. The prompts say that `/workspace/ui` is there, and pi, who builds the app,
 * may add the package to it: so a design may use them all the same, and it is not worth failing for.
 */
const USUAL = '0.5.6'
const EXACT = /^[\^~=v]?(\d{1,6}\.\d{1,6}\.\d{1,6})$/

/** The version of our components in the app's own package.json, as the platform holds it now. */
export async function componentsOf(
  authoring: Pick<Authoring, 'tree' | 'readPackage'>,
  token: string,
  projectId: string,
): Promise<string> {
  const { commitSha } = await authoring.tree(token, projectId)
  const text = await authoring.readPackage(token, projectId, commitSha)
  const said = versionOf(packageFrom(text), COMPONENTS_PACKAGE)
  const version = EXACT.exec(said ?? '')?.[1]
  if (version !== undefined) return version
  console.warn(`An app names no version of our components, so it is drawn with ${USUAL}.`)
  return USUAL
}
