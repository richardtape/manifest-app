import { createManifestClient, unwrap } from '@manifest/contract'
import { LOCK_FILE, PACKAGE_FILE } from './optional.js'
import { PLATFORM_TIMEOUT_MS, refusalFrom } from './refusal.js'
import { platformSource, type Sent } from './source.js'

export type { Sent } from './source.js'

/**
 * THE AUTHORING API, with the conversation's token (F2 Decision 9). The plan's first commit
 * is small and deliberate: `docs/plan.md`, and `docs/stories.md` when they agreed a list, in one
 * commit, so neither is ever in the app without the other. It proves F3's path on harmless files.
 */
export interface Authoring {
  tree(token: string, projectId: string): Promise<{ commitSha: string; paths: string[] }>
  /**
   * The commit, and every `createCommit` made on the way, in order. The first plan's message is
   * F2's; a change's names the change (F4 M7: "The change we agreed: Word count").
   */
  commitPlan(
    token: string,
    projectId: string,
    baseCommit: string,
    files: { path: string; content: string }[],
    message?: string,
  ): Promise<{ commitSha: string; sent: Sent[] }>
  /** F4 Task 7: docs/plan.md at `ref`, as text; null when it cannot be read there. */
  readPlan(token: string, projectId: string, ref: string): Promise<string | null>
  /** docs/stories.md at `ref`, as `readPlan` reads the plan: null for an app that has none. */
  readStories(token: string, projectId: string, ref: string): Promise<string | null>
  /** The app's package.json at `ref`, as `readPlan` reads the plan: which pieces it has. */
  readPackage(token: string, projectId: string, ref: string): Promise<string | null>
  /** The app's manifest.yaml at `ref`, as `readPlan` reads the plan: its AI, and how private its data is. */
  readManifest(token: string, projectId: string, ref: string): Promise<string | null>
}

export const PLAN_FILE = 'docs/plan.md'
export const STORIES_FILE = 'docs/stories.md'
const MANIFEST_FILE = 'manifest.yaml'
const MESSAGE = 'The plan we agreed'

export function platformAuthoring(origin: string): Authoring {
  const client = (token: string) =>
    createManifestClient({
      origin,
      token,
      fetch: (request) =>
        globalThis.fetch(request, { signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS) }),
    })

  async function tree(token: string, projectId: string) {
    try {
      const read = unwrap(
        await client(token).GET('/v1/projects/{projectId}/tree', {
          params: { path: { projectId } },
        }),
        'getTree',
      )
      return { commitSha: read.commitSha, paths: read.entries.map((entry) => entry.path) }
    } catch (error) {
      throw refusalFrom(error)
    }
  }

  const source = platformSource(origin)
  /** A dry run, then the commit (F3 Task 4's `source.commit`): one change a file. */
  const attempt = async (
    token: string,
    projectId: string,
    baseCommit: string,
    files: { path: string; content: string }[],
    message: string,
    sent: Sent[],
  ) => {
    const { commitSha } = await source.commit(
      token,
      projectId,
      {
        baseCommit,
        message,
        changes: files.map((file) => ({ op: 'write', ...file })),
      },
      sent,
    )
    return { commitSha }
  }

  const text = async (token: string, projectId: string, path: string, ref: string) => {
    const read = await source.file(token, projectId, path, ref)
    return 'content' in read ? read.content : null
  }

  return {
    tree,
    async commitPlan(token, projectId, baseCommit, files, message = MESSAGE) {
      const sent: Sent[] = []
      let conflict: Error
      try {
        return {
          ...(await attempt(token, projectId, baseCommit, files, message, sent)),
          sent,
        }
      } catch (error) {
        const refusal = refusalFrom(error)
        if (refusal.code !== 'SOURCE_CONFLICT') throw refusal
        conflict = refusal
      }
      // Someone moved main: read it again, and try once more from where it is now.
      const { commitSha } = await tree(token, projectId)
      try {
        // The package files were chosen for the app as it was: never written over somebody's own,
        // nor over one we cannot read, which may be.
        for (const path of [PACKAGE_FILE, LOCK_FILE]) {
          if (!files.some((file) => file.path === path)) continue
          const was = await text(token, projectId, path, baseCommit)
          if (was === null || was !== (await text(token, projectId, path, commitSha)))
            throw conflict
        }
        return {
          ...(await attempt(token, projectId, commitSha, files, message, sent)),
          sent,
        }
      } catch (error) {
        throw refusalFrom(error)
      }
    },
    readPlan: (token, projectId, ref) => text(token, projectId, PLAN_FILE, ref),
    readStories: (token, projectId, ref) => text(token, projectId, STORIES_FILE, ref),
    readPackage: (token, projectId, ref) => text(token, projectId, PACKAGE_FILE, ref),
    readManifest: (token, projectId, ref) => text(token, projectId, MANIFEST_FILE, ref),
  }
}
