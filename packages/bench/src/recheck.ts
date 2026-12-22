/**
 * APPS MADE BEFORE, CHECKED AGAIN: each saved app's code is put up as a new app, used as its
 * request's people by the checks as they are now, and removed. No model makes anything, so it
 * costs nothing. Several runs' apps come out as one run. What builds and removes is passed in.
 */
import { randomBytes } from 'node:crypto'
import { DeployFailed } from './redeploy.ts'
import { canaries, checkApp, mainPages, reason, took } from './run.ts'
import type { CalibrateDeps, Calibrated, Deps } from './run.ts'
import type { AppResult, Request, RunFile } from './types.ts'

const ATTEMPTS = 3

export interface RecheckDeps
  extends
    Omit<CalibrateDeps, 'suite' | 'earlier' | 'save' | 'ready' | 'stamp'>,
    Pick<Deps, 'usable' | 'looks' | 'calibration' | 'write' | 'now'> {
  /** Refuses unless the platform may be used; answers what the checks are now. */
  ready(): Promise<Pick<RunFile['setup'], 'harness' | 'checker' | 'checksSha'>>
  /** The code `attempt` of an app was made with, or null when it was not kept. */
  code(runId: string, name: string): Record<string, string> | null
}

interface Item {
  app: AppResult
  files: Record<string, string> | null
}

/** Every app of the runs, in order, with its code; a second run's "1" becomes the next free number. */
export function gathered(runs: RunFile[], code: RecheckDeps['code']): Item[] {
  const taken = new Set<string>()
  return runs.flatMap((run) => {
    const attempts = new Map<string, number>()
    const numbers = new Map<string, number>()
    return run.apps.flatMap((app): Item[] => {
      const slot = `${app.request}-${app.run}`
      const attempt = (attempts.get(slot) ?? 0) + 1
      attempts.set(slot, attempt)
      const files =
        app.outcome === 'checked' ? code(run.runId, `${slot}-${attempt}`) : null
      if (app.outcome === 'checked' && !files) return []
      let number = numbers.get(slot)
      if (number === undefined) {
        number = app.run
        while (taken.has(`${app.request}-${number}`)) number++
        numbers.set(slot, number)
        taken.add(`${app.request}-${number}`)
      }
      return [{ app: { ...app, run: number }, files }]
    })
  })
}

export async function runRecheck(
  o: {
    runId: string
    runs: RunFile[]
    requests: Request['id'][]
    atOnce: number
    uncalibrated: boolean
  },
  deps: RecheckDeps,
): Promise<{ run: RunFile; code: number }> {
  const { stop } = deps
  const [first] = o.runs
  if (!first) throw new Error('name a results file')
  for (const one of o.runs)
    for (const key of ['model', 'packSha', 'blueprint'] as const)
      if (one.setup[key] !== first.setup[key])
        throw new Error(
          `${one.runId} and ${first.runId} cannot be one run: their ${key} differs`,
        )
  const startedAt = new Date(deps.now()).toISOString()
  const { calibrated }: Calibrated = await stop.race(() => deps.calibration(o.requests))
  if (calibrated !== 'met' && !o.uncalibrated)
    throw new Error(
      `the checker has not met the bar for these checks: calibrate it, or pass --uncalibrated`,
    )
  const now = await stop.race(() => deps.ready())
  for (const line of await stop.race(() => deps.sweep())) deps.log(line)

  const items = gathered(o.runs, deps.code).filter(({ app }) =>
    o.requests.includes(app.request),
  )
  const all = o.runs
    .flatMap((run) => run.apps)
    .filter((a) => o.requests.includes(a.request))
  if (all.length > items.length)
    deps.log(`${all.length - items.length} left out: their code was not kept`)
  const run: RunFile = {
    runId: o.runId,
    startedAt,
    planned: items.filter(({ app }) => app.outcome !== 'void').length,
    setup: {
      ...first.setup,
      ...now,
      label: `${first.setup.label}-rechecked`,
      checkerAnsweredBy: [],
      checkerRefusals: 0,
      calibrated,
      rechecked: o.runs.map((one) => one.runId),
    },
    apps: [],
  }
  const done: (AppResult | null)[] = items.map(({ app, files }) => (files ? null : app))
  const write = () => {
    run.apps = done.flatMap((app) => app ?? [])
    deps.write(run)
  }

  async function check(
    app: AppResult,
    files: Record<string, string>,
  ): Promise<AppResult> {
    const say = (line: string) => deps.log(`${app.request} run ${app.run}: ${line}`)
    const judge = deps.gateway()
    const result: AppResult = {
      ...app,
      outcome: 'void',
      why: null,
      checks: [],
      usable: null,
      looks: null,
      checkSeconds: 0,
      checkUsd: 0,
    }
    delete result.leftOut
    delete result.setUps
    // Not that it was made before: the checker reads the address.
    const slug = `${app.request}-${randomBytes(3).toString('hex')}`
    let projectId = ''
    const began = deps.now()
    try {
      const up = await stop.race(() =>
        deps.deploy(slug, files, (named, id) => {
          projectId = id
          deps.recordId(named, id)
        }),
      )
      const target = {
        request: deps.requests[app.request](canaries()),
        judge,
        address: up.address,
        projectId: up.projectId,
        name: `${app.request}-${app.run}-${slug.slice(-6)}`,
      }
      await checkApp(deps, target, async (context, { checks, leftOut, setUps }) => {
        Object.assign(result, { checks })
        if (leftOut.length) result.leftOut = leftOut
        if (setUps.length) result.setUps = setUps
        Object.assign(result, await stop.race(() => mainPages(deps, context, judge)))
        result.outcome = 'checked'
        const passed = checks.filter((one) => one.result === 'pass').length
        say(`checked, ${passed} of ${checks.length} passed`)
      })
    } catch (error) {
      result.why = reason(error)
      if (error instanceof DeployFailed) result.outcome = 'not-built'
      say(`${result.outcome} (${result.why})`)
    }
    result.checkSeconds = Math.round((deps.now() - began) / 1000)
    result.checkUsd = judge.spent()
    run.setup.checkerRefusals += judge.refused()
    run.setup.checkerAnsweredBy = [
      ...new Set([...run.setup.checkerAnsweredBy, ...judge.answeredBy()]),
    ]
    if (projectId)
      try {
        await deps.remove(projectId)
        deps.forget(slug)
      } catch (error) {
        say(`left ${slug} for the next run's sweep: ${reason(error)}`)
      }
    return result
  }

  let next = 0
  const worker = async () => {
    while (!stop.stopped() && next < items.length) {
      const at = next++
      const { app, files } = items[at]!
      if (!files) continue
      for (let n = 1; n <= ATTEMPTS && !stop.stopped(); n++) {
        const result = await check(app, files)
        if (result.outcome === 'void' && n < ATTEMPTS && !stop.stopped()) continue
        if (stop.stopped() && result.outcome === 'void') break
        done[at] = result
        write()
        break
      }
    }
  }
  const began = deps.now()
  await Promise.all(Array.from({ length: o.atOnce }, worker))
  run.ended = stop.stopped() ? 'stopped by hand' : 'finished'
  write()
  deps.log(`all of it took ${took(deps.now() - began)}`)
  return { run, code: stop.stopped() ? 130 : 0 }
}
