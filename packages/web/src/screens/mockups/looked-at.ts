import { useEffect, useRef, useState } from 'react'
import type { Size } from './pages.js'

/** What is looked at: a design, one of its pages (its front page, when it has not that one), and a size. */
export interface LookedAt {
  design: string
  page: string | undefined
  size: Size
  /** The id of what the focus goes back to: what they pressed, or the one they went on to. */
  from: string
  /** We opened it for them: [Choose for me]. */
  isPick?: boolean | undefined
}

/** What this step of the browser's history has open, in this conversation. Whatever else stands there is not ours. */
function inHistory(conversationId: string): LookedAt | null {
  const its = (window.history.state as { mockup?: unknown } | null)?.mockup
  if (typeof its !== 'object' || its === null) return null
  const { conversation, design, page, size, from, isPick } = its as Record<
    string,
    unknown
  >
  if (conversation !== conversationId || typeof design !== 'string') return null
  if (size !== 'laptop' && size !== 'phone') return null
  return {
    ...{ design, size, page: typeof page === 'string' ? page : undefined },
    from: typeof from === 'string' ? from : '',
    isPick: isPick === true,
  }
}

/**
 * WHICH MOCK-UP IS OPEN, AS A STEP OF THE BROWSER'S OWN HISTORY, so that its Back leads to the three and not out of them.
 * The address stays as it is: the step is known by its state alone (`useRoute` reads only the address). One step, however
 * much is looked at, and a reload finds it again.
 */
export function useLookedAt(conversationId: string) {
  const [at, setAt] = useState(() => inHistory(conversationId))
  /** Back was asked for, and the browser takes it a moment later: a second asking would lead out of the page. */
  const isLeaving = useRef(false)
  const isHere = useRef(false)

  function back() {
    if (isLeaving.current || inHistory(conversationId) === null) return
    isLeaving.current = true
    window.history.back()
  }
  useEffect(() => {
    isHere.current = true
    const onPop = () => {
      isLeaving.current = false
      setAt(inHistory(conversationId))
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      isHere.current = false
      // The build began as they looked: our step would be a Back that leads nowhere. A moment later, for React's strict
      // mode takes a screen away and puts it straight back.
      setTimeout(() => {
        if (!isHere.current) back()
      })
    }
  }, [conversationId])

  return {
    at,
    back,
    open(next: LookedAt) {
      window.history.pushState({ mockup: { conversation: conversationId, ...next } }, '')
      setAt(next)
    },
    /** Another page, size or design: the same step. */
    look(next: LookedAt) {
      if (isLeaving.current) return
      setAt(next)
      try {
        window.history.replaceState(
          { mockup: { conversation: conversationId, ...next } },
          '',
        )
      } catch {
        // Safari refuses more than 100 in 30 seconds, as from an arrow key held down. The step is then a little behind.
      }
    },
  }
}
