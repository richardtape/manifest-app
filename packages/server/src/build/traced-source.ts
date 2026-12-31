import { unionOf } from '../api/sensitive.js'
import type { Sent, Source } from '../platform/source.js'
import type { Rounding } from './round/context.js'
import { codeOf } from './round/endings.js'
import { detail, type Live } from './round/live.js'

/** A round's source, as its trace is to have it. */
export function tracedSources({ source, record }: Pick<Rounding, 'source' | 'record'>) {
  /** The source a builder commits through: each createCommit traced by what it was made on. */
  function tracedSource(live: Live): Source {
    return {
      ...source,
      // Each file a read asks for, by its path and never its content (sitting 6: a lead that read in a
      // loop until the move limit, and the trace could not say what it read).
      async file(token, projectId, path, ref, encoding) {
        let code: string | null = null
        try {
          return await source.file(token, projectId, path, ref, encoding)
        } catch (error) {
          code = codeOf(error)
          throw error
        } finally {
          record(live, 'getFile', path, code)
        }
      },
      async commit(token, projectId, body, sent = []) {
        const calls: Sent[] = []
        let code: string | null = null
        try {
          const made = await source.commit(token, projectId, body, calls)
          // F6b Decision 8: the round's union, said with the move's own save; and FE-54's word,
          // the newest commit's against the release last approved (m104).
          const d = detail(live)
          d.sensitive = unionOf(d.sensitive ?? [], made.sensitive)
          d.sinceApproved =
            made.sinceApproved === null ? null : unionOf([], made.sinceApproved)
          return made
        } catch (error) {
          code = codeOf(error)
          throw error
        } finally {
          live.isSaveLost = code === 'PLATFORM_UNAVAILABLE'
          live.savesLost = live.isSaveLost ? live.savesLost + 1 : 0
          calls.forEach((made, i) =>
            record(
              live,
              'createCommit',
              `${made.dryRun ? 'dry run on' : 'on'} ${made.baseCommit}`,
              i === calls.length - 1 ? code : null,
            ),
          )
          sent.push(...calls)
        }
      },
    }
  }

  return { tracedSource }
}
