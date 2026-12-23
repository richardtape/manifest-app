import type { failures } from '../failures.js'
import { importsHold } from '../imports.js'
import type { Rounding } from '../round/context.js'
import { STOPPED, type Outcome } from '../round/endings.js'
import { detail, type Live } from '../round/live.js'

/** The second step. */
export function holdsStep(r: Rounding, parts: { failures: ReturnType<typeof failures> }) {
  const { source } = r
  const { next, backToWriting } = parts.failures

  /** CHECKING IT HOLDS TOGETHER: every import the server code makes exists (Decision 6). */
  async function holds(live: Live): Promise<Outcome> {
    const d = detail(live)
    const code = live.paths.filter(
      (path) =>
        /\.(m|c)?js$/.test(path) &&
        !path.startsWith('public/') &&
        !path.startsWith('node_modules/'),
    )
    const files: { path: string; content: string }[] = []
    for (const path of code) {
      const file = await source.file(live.token, live.projectId, path, live.base)
      if ('content' in file) files.push({ path, content: file.content })
    }
    if (live.stopped) return STOPPED
    const missing = importsHold(files, live.paths, live.packageJson)
    d.steps.holds = {
      note: null,
      changed: null,
      exact: missing.map((m) => `${m.path}: ${m.missing}`),
    }
    if (missing.length === 0) {
      d.buildId = null
      return next(live, 'build')
    }
    const report = [
      'Before we build, everything the server code loads must exist. These do not:',
      ...missing.map((m) => `- ${m.path} loads ${m.missing}`),
      "A relative import names its file exactly, with its extension; a package must be one package.json's dependencies already has.",
    ].join('\n')
    return backToWriting(live, { kind: 'holds', report }, true, true)
  }

  return { holds }
}
