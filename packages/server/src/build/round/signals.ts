import { PLATFORM_TIMEOUT_MS } from '../../platform/refusal.js'
import type { Rounding } from './context.js'
import { detail, type Live } from './live.js'

/** `build.failed`'s code, and how a failed build's own error begins, when the platform stopped in the middle of it. */
export const INTERRUPTED = 'BUILD_INTERRUPTED'

/** What a round hears from the platform, and its waits for it. */
export function signals(r: Rounding) {
  const { deps, waits, call } = r
  const { builds, instances } = deps

  const wake = (live: Live) => {
    for (const waker of [...live.wakers]) waker()
  }

  /**
   * Until the round's signal, a Stop, or the token refused; and, given a ceiling, the build or
   * the instance read again on a timer, and `late` once the ceiling passes (`WAITS`).
   */
  function waitFor<T>(live: Live, check: () => T | undefined, ceilingMs?: number) {
    return new Promise<T | 'stopped' | 'refused' | 'late'>((resolve) => {
      let late = false
      let poll: ReturnType<typeof setInterval> | undefined
      let ceiling: ReturnType<typeof setTimeout> | undefined
      const waker = () => {
        const value = live.stopped
          ? 'stopped'
          : live.refused
            ? 'refused'
            : (check() ?? (late ? 'late' : undefined))
        if (value === undefined) return
        live.wakers.delete(waker)
        clearInterval(poll)
        clearTimeout(ceiling)
        resolve(value)
      }
      live.wakers.add(waker)
      if (ceilingMs !== undefined) {
        poll = setInterval(() => void reread(live).catch(() => undefined), waits.pollMs)
        ceiling = setTimeout(() => {
          late = true
          waker()
        }, ceilingMs)
      }
      waker()
    })
  }

  /** Decision 15: the project's stream, on our server, while a round works. */
  function openWatch(live: Live) {
    if (live.watch !== null) return
    live.refused = false
    live.watch = deps.stream.watch(live.token, live.projectId, {
      event(event) {
        const said = (event.detail ?? {}) as Record<string, unknown>
        if (
          (event.type === 'build.succeeded' || event.type === 'build.failed') &&
          typeof said['buildId'] === 'string'
        )
          live.builds.set(said['buildId'], {
            ok: event.type === 'build.succeeded',
            reason: typeof said['reason'] === 'string' ? said['reason'] : null,
            code: typeof said['code'] === 'string' ? said['code'] : null,
          })
        if (
          (event.type === 'instance.healthy' || event.type === 'instance.failed') &&
          typeof said['instanceId'] === 'string'
        )
          live.instances.set(said['instanceId'], event.type === 'instance.healthy')
        wake(live)
      },
      // FE-7: the replay is only 50. Read again what it may have missed.
      reconnected: () => void reread(live).catch(() => undefined),
      refused() {
        live.refused = true
        wake(live)
      },
    })
  }

  function closeWatch(live: Live) {
    live.watch?.close()
    live.watch = null
  }

  /** The stream's first replay, before a build is paid for: its events come after. */
  async function streamReady(live: Live): Promise<'ok' | 'refused' | 'silent'> {
    const watch = live.watch
    if (watch === null) return 'silent'
    let timer: ReturnType<typeof setTimeout> | undefined
    const silent = new Promise<'silent'>((resolve) => {
      timer = setTimeout(() => resolve('silent'), PLATFORM_TIMEOUT_MS)
    })
    try {
      return await Promise.race([
        watch.ready.then(
          () => 'ok' as const,
          () => 'refused' as const,
        ),
        silent,
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  /** Review Focus 3 and 5: the build and the instance, as the platform says they are now. */
  async function reread(live: Live) {
    const d = detail(live)
    const buildId = d.buildId
    if (live.run.step === 'build' && buildId !== null) {
      const build = await call(live, 'getBuild', buildId, () =>
        builds.get(live.token, buildId),
      )
      // Never over the stream's own answer, which alone carries a code (the review's M1).
      if (
        (build.status === 'succeeded' || build.status === 'failed') &&
        !live.builds.has(buildId)
      )
        live.builds.set(buildId, {
          ok: build.status === 'succeeded',
          reason: null,
          code: build.error?.startsWith(`${INTERRUPTED}:`) === true ? INTERRUPTED : null,
        })
    }
    const instanceId = d.instanceId
    if (live.run.step === 'draft' && instanceId !== null && live.sandbox !== null) {
      const environmentId = live.sandbox.environmentId
      const listed = await call(live, 'listInstances', 'sandbox', () =>
        instances.list(live.token, environmentId),
      )
      const mine = listed.find((instance) => instance.id === instanceId)
      if (mine?.state === 'healthy' || mine?.state === 'failed')
        live.instances.set(instanceId, mine.state === 'healthy')
    }
    wake(live)
  }

  async function servingNow(live: Live): Promise<boolean> {
    if (live.sandbox === null) return false
    const environmentId = live.sandbox.environmentId
    const listed = await call(live, 'listInstances', 'sandbox', () =>
      instances.list(live.token, environmentId),
    )
    return listed.some((instance) => instance.serving)
  }

  return { waitFor, wake, openWatch, closeWatch, streamReady, reread, servingNow }
}
