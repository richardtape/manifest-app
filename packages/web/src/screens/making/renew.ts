import { useEffect, useRef } from 'react'
import { OurRefusal, type Ours } from '../../ours/api.js'
import type { Step } from '../../ours/conversation.js'
import type { Platform } from '../../platform/api.js'
import { handOverToken } from './token.js'

/** Our server has no token, or the platform refused it: a new one, once, without a word. */
const RENEW = new Set(['TOKEN_MISSING', 'TOKEN_REFUSED'])
export const wantsToken = (code: string) => RENEW.has(code)

export interface Renewal {
  /** A new token answers this refusal, and none was made for it yet. */
  may(code: string): boolean
  /** Makes one and hands it over, or throws what it met. Whoever calls asks the same again. */
  renew(): Promise<void>
  /** What comes next is another try, with a token of its own. */
  anew(): void
}

/**
 * A TOKEN RENEWED ONCE PER FAILURE, never once per page (F2's final review): a step newly done is progress, so one may be
 * made again for a later failure; a step done long ago is not. For a refusal of a press and for one on the stream alike.
 */
export function useRenewal({
  platform,
  ours,
  conversation: { id, title, projectId },
  purpose = 'building',
  steps,
}: {
  platform: Platform
  ours: Ours
  conversation: { id: string; title: string; projectId: string | null }
  purpose?: 'building' | 'changing'
  steps: Step[]
}): Renewal {
  const renewed = useRef(false)
  const doneBefore = useRef(new Set<string>())
  const stepsKey = steps.map((s) => `${s.step}:${s.state}`).join()
  useEffect(() => {
    const done = new Set(steps.filter((s) => s.state === 'done').map((s) => s.step))
    if ([...done].some((key) => !doneBefore.current.has(key))) renewed.current = false
    doneBefore.current = done
  }, [stepsKey])

  return {
    may: (code) => wantsToken(code) && !renewed.current,
    async renew() {
      renewed.current = true
      if (projectId === null) throw new OurRefusal('PROJECT_MISSING', null)
      await handOverToken(platform, ours, { id, title }, projectId, purpose)
    },
    anew: () => void (renewed.current = false),
  }
}
