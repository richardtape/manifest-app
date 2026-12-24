import type { RoundSaid } from '../../api/round-state.js'
import { manifestIn } from '../../builders/index.js'
import { EMBEDDING, LARGER } from '../../model/app-models.js'
import type { Rounding } from './context.js'
import { detail, type Live } from './live.js'

const SAID: RoundSaid['kind'] = 'own-ai'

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
 * WHETHER THIS ROUND, NOW BUILT, TELLS THEM OF THE LARGER MODEL (Rich, 2026-12-23): once an app, whoever asked for
 * the work, by the manifest.yaml of the commit that was built. The round's base may be a later one, after a
 * resume. What cannot be read is not said, and never holds up a round that is built.
 */
export async function tellsOfLarger(
  { deps, source, call }: Rounding,
  live: Live,
): Promise<boolean> {
  const { store, builds } = deps
  const { buildId } = detail(live)
  if (buildId === null) return false
  const told = store
    .conversationsOn(live.projectId)
    .some(({ id }) =>
      store.listMessages(id).some(({ body }) => (body as RoundSaid).kind === SAID),
    )
  if (told) return false
  try {
    const { commitSha } = await call(live, 'getBuild', buildId, () =>
      builds.get(live.token, buildId),
    )
    const file = await source.file(live.token, live.projectId, 'manifest.yaml', commitSha)
    return 'content' in file && mayAskForLarger(file.content)
  } catch {
    return false
  }
}
