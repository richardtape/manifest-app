import type { RoundSaid } from '../../api/round-state.js'
import { manifestIn } from '../../builders/manifest.js'
import { EMBEDDING, LARGER } from '../../model/app-models.js'
import type { Rounding } from './context.js'
import { detail, type Live } from './live.js'

const SAID = 'own-ai' satisfies RoundSaid['kind']

/**
 * Whether an app with this manifest.yaml has a larger model to ask for: it asks a chat model, its data is not at
 * very-high, and it does not have the larger one already. One we cannot read has none.
 */
function mayAskForLarger(text: string): boolean {
  const read = manifestIn(text)
  if (read === null || read.level === 'very-high') return false
  const chat = read.models.filter((name) => name !== EMBEDDING)
  return chat.length > 0 && !chat.includes(LARGER)
}

/**
 * A ROUND IS BUILT, AND HAS ENDED: TELL THEM OF THE LARGER MODEL (Rich, 2026-12-23). Once an app, whoever asked for
 * the work: an app that had AI before we told anybody is told at its next piece of work, since it is as true there.
 * It goes by the manifest.yaml of the commit that was built; the round's base may be a later one, after a resume.
 * Nobody waits for it. What fails is logged, and the app's next round looks again.
 */
export async function tellOfLarger(r: Rounding, live: Live): Promise<void> {
  const { store, builds } = r.deps
  const { buildId } = detail(live)
  const told = () =>
    store
      .conversationsOn(live.projectId)
      .some(({ id }) =>
        store.listMessages(id).some(({ body }) => (body as RoundSaid).kind === SAID),
      )
  try {
    if (buildId === null || told()) return
    // Not traced: the run is over, and may be forgotten before these answer.
    const { commitSha } = await builds.get(live.token, buildId)
    const file = await r.source.file(
      live.token,
      live.projectId,
      'manifest.yaml',
      commitSha,
    )
    if (!('content' in file) || !mayAskForLarger(file.content)) return
    // Its app may be deleted by now, or another round of it have told them.
    if (r.gone(live) || told()) return
    r.say(live, 'we', { kind: SAID, round: live.run.round })
    r.publish(live)
  } catch (error) {
    console.error(`nobody was told of the larger model: ${String(error)}`)
  }
}
