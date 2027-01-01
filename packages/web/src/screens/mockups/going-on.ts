import type { Conversation, MockupsView } from '@manifest-app/server/progress'
import { useEffect, useRef, useState } from 'react'
import { OurRefusal, ourReported, reportProblem, type Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf, reported } from '../../platform/refusal.js'
import type { Theirs } from '../change/together.js'
import { wantsToken } from '../making/renew.js'
import { handOverToken } from '../making/token.js'

/** An asking that wants a token: when our server has none, one is made and handed over, and the same is asked again. Once. */
async function withToken(
  platform: Platform,
  ours: Ours,
  conversation: Pick<Conversation, 'id' | 'title' | 'projectId'>,
  call: () => Promise<void>,
): Promise<void> {
  try {
    await call()
  } catch (error) {
    const { projectId } = conversation
    if (!(error instanceof OurRefusal) || !wantsToken(error.code) || projectId === null)
      throw error
    await handOverToken(platform, ours, conversation, projectId)
    await call()
  }
}

/** What stopped a press, as it is reported; `signed-out` is the shell's to say. */
export function troubleOf(error: unknown): ReturnType<typeof reported> | 'signed-out' {
  if (error instanceof OurRefusal)
    return error.status === 401 ? 'signed-out' : ourReported(error)
  const refusal = refusalOf(error)
  return refusal.kind === 'signed-out' ? 'signed-out' : reported(refusal)
}

/** The work went on meanwhile, by another window: the stream says where to. */
const NO_PROBLEM = new Set(['CONVERSATION_STATE', 'CONVERSATION_BUSY', 'NOT_FOUND'])
/** How often a page asks by itself with nothing drawn in between, and how long it waits before each but the first. */
const MOST = 3
const AGAIN_MS = 2_000
/** A copy of our server's (progress.ts), which this page imports for its types only: held equal by going-on.test.ts. */
export const BEFORE_THE_BUILD = ['making', 'planning', 'plan-ready', 'choosing']

export interface GoingOn {
  /** We could not go on by ourselves: the reference of why. */
  gaveUp: string | null
  isAsking: boolean
  /** Try again: theirs to press. */
  again(): void
}

/**
 * A DRAWING THAT A RESTART OF OUR SERVER CUT OFF GOES ON AS THEIR PAGE IS OPEN, WITHOUT A PRESS: our server may have no
 * token then, and only their page can make one. For its own person alone. Two windows may both ask: our server takes the
 * first, and the second finds it under way.
 *
 * Never in a loop: a token is made once for each asking, one that fails is the last until they press, and with nothing
 * drawn in between there are three.
 */
export function useGoingOn({
  platform,
  ours,
  conversation,
  mockups,
  theirs,
  expire,
}: {
  platform: Platform
  ours: Ours
  conversation: Conversation | undefined
  mockups: MockupsView | null
  theirs: Theirs
  expire: () => void
}): GoingOn {
  const [gaveUp, setGaveUp] = useState<string | null>(null)
  const [isAsking, setIsAsking] = useState(false)
  const asking = useRef(false)
  const asked = useRef(0)
  const isOurs =
    theirs === null &&
    conversation !== undefined &&
    BEFORE_THE_BUILD.includes(conversation.state)
  const waits = isOurs && mockups?.status === 'interrupted'
  const ready = mockups?.designs.length ?? 0

  async function ask() {
    if (conversation === undefined || asking.current) return
    asking.current = true
    asked.current += 1
    setIsAsking(true)
    setGaveUp(null)
    try {
      await withToken(platform, ours, conversation, () =>
        ours.resumeMockups(conversation.id),
      )
    } catch (error) {
      const trouble = troubleOf(error)
      if (trouble === 'signed-out') expire()
      else if (!NO_PROBLEM.has(trouble.code))
        setGaveUp(reportProblem({ ...trouble, operation: 'resumeMockups' }))
    } finally {
      asking.current = false
      setIsAsking(false)
    }
  }

  useEffect(() => {
    asked.current = 0
  }, [ready, conversation?.id])
  useEffect(() => {
    // It goes on: what was said of it is over.
    if (!waits) return setGaveUp(null)
    if (isAsking || gaveUp !== null) return
    if (asked.current === 0) return void ask()
    const timer = setTimeout(() => {
      if (asked.current < MOST) void ask()
      else
        setGaveUp(
          reportProblem({ code: 'DRAWING_INTERRUPTED', operation: 'resumeMockups' }),
        )
    }, AGAIN_MS)
    return () => clearTimeout(timer)
  }, [waits, isAsking, gaveUp, ready, conversation?.id])

  return {
    gaveUp,
    isAsking,
    again() {
      asked.current = 0
      void ask()
    },
  }
}
