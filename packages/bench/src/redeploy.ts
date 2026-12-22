/**
 * WHEN AN APP IS GONE: after a new version it never started again. That is a verdict on the
 * app, so this file is one of those `checksSha` covers.
 */
import { field } from '../../../scripts/walk/making.ts'
import { AppGone } from './scenario.ts'

export interface Waits {
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}
export type RedeployOptions = Waits & { fetch?: typeof fetch }

/** The release itself did not come up: the app's, where the platform's refusals are ours. */
export class DeployFailed extends Error {}

/** A deploy that fails answers 200, with the instance saying so. */
export const startFailed = (instance: unknown): boolean =>
  field(instance, 'state') === 'failed'

/**
 * `deploy`, then waited for until `url` answers. A release that does not come up is tried
 * once more, as a loaded machine could cause one; twice is `AppGone`. Anything else thrown
 * is ours.
 */
export async function untilBack(
  url: string,
  deploy: () => Promise<void>,
  o: RedeployOptions = {},
): Promise<void> {
  const {
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
    fetch: send = fetch,
  } = o
  async function answered() {
    const deadline = now() + 90_000
    for (;;) {
      try {
        const answer = await send(url, {
          redirect: 'manual',
          signal: AbortSignal.timeout(10_000),
        })
        // A redirect to sign-in is the app answering; a 502 is the edge without it.
        if (answer.status < 500) return
      } catch {
        // Not there yet.
      }
      if (now() > deadline) throw new DeployFailed(`${url} did not answer in 90 s`)
      await sleep(1_000)
    }
  }
  for (let attempt = 1; ; attempt++) {
    try {
      await deploy()
      return await answered()
    } catch (error) {
      if (!(error instanceof DeployFailed)) throw error
      if (attempt === 2) throw new AppGone(error.message)
    }
  }
}
