import type {
  Allowance,
  Conversation,
  MockupsView,
  StepKey,
} from '@manifest-app/server/progress'
import { useEffect, useRef, useState } from 'react'
import { OurRefusal, reportProblem, type Ours } from '../../ours/api.js'
import type { Step } from '../../ours/conversation.js'
import type { Platform } from '../../platform/api.js'
import { words as all } from '../../words.js'
import type { Theirs } from '../change/together.js'
import { useRenewal } from '../making/renew.js'
import { planRefused, type Said } from '../plan/refused.js'
import { troubleOf } from './going-on.js'

/** What our server goes through with it, in order: it is read, and then, when it must be, the plan is written. */
const ITS_STEPS: StepKey[] = ['sorting', 'reading', 'writing']
export const isOfChange = ({ step }: Step) => ITS_STEPS.includes(step)

interface Wish {
  from: string
  words: string
}
/** `retry`: what failed, once more. Without it nothing did: another window was first. */
export type ChangeNotice = Omit<Said, 'button'> &
  Partial<Pick<Said, 'button'>> & { reference?: string; retry?: () => void }
export interface Refusal {
  code: string
  reference: string
  allowance?: Allowance
  smaller?: true
}

/**
 * SOMETHING TO CHANGE, FROM THE PRESS TO WHAT COMES OF IT. It is kept above both views, so that what they typed is there in
 * either.
 * - **What they typed is taken away only once something has come of it.** After a failure, or when nothing was to be done,
 *   it stays; and one that our server has still to see to is in the box when they come back.
 * - **Never a stuck working state**: at work is a step on our server, or a press not yet answered.
 */
export function useChanging({
  platform,
  ours,
  conversation,
  mockups,
  version,
  steps,
  theirs,
  expire,
  now,
  timeZone,
  name,
}: {
  platform: Platform
  ours: Ours
  conversation: Conversation
  mockups: MockupsView | null
  /** Of the plan on screen. */
  version: number
  steps: Step[]
  theirs: Theirs
  expire: () => void
  now: () => Date
  timeZone: string | undefined
  /** The app's. */
  name: string
}) {
  const last = mockups?.change ?? null
  const open = theirs === null && last !== null && last.done === null ? last : null
  const [typed, setTyped] = useState(open?.words ?? '')
  /** The one they mean, side by side; null until they have said, or opened one. */
  const [from, setFrom] = useState(open?.from ?? null)
  const [pressed, setPressed] = useState(false)
  const [notice, setNotice] = useState<ChangeNotice>()
  /** What was pressed here, until something has come of it. */
  const sent = useRef<Wish | null>(null)
  /** As it is when something is sent, which may be long after it was pressed. */
  const shown = useRef(version)
  shown.current = version
  const renewal = useRenewal({ platform, ours, conversation, steps })

  const at = steps.find((one) => isOfChange(one) && one.state === 'now')
  const waits = steps.find((one) => isOfChange(one) && one.state === 'waiting')
  const stepsKey = steps.map((one) => `${one.step}:${one.state}`).join()
  const lastKey = JSON.stringify(last)
  // From then on the steps say, or it is over.
  useEffect(() => setPressed(false), [stepsKey, lastKey])
  useEffect(() => {
    if (last === null || last.done === null) return
    sent.current = null
    if (last.done.did && typed.trim() === last.words) setTyped('')
  }, [lastKey])

  /** What is said of a refusal, and the same again by a press. */
  function refused(refusal: Refusal, wish: Wish | null) {
    const { code, reference, allowance, smaller } = refusal
    sent.current = null
    setPressed(false)
    setNotice({
      ...planRefused(code, allowance, now(), timeZone, smaller === true),
      reference,
      ...(wish === null ? {} : { retry: () => press(wish) }),
    })
  }

  function press(wish: Wish) {
    renewal.anew()
    void send(wish)
  }
  async function send(wish: Wish, isRenewing = false): Promise<void> {
    sent.current = wish
    setNotice(undefined)
    setPressed(true)
    try {
      if (isRenewing) await renewal.renew()
      await ours.changeMockup(conversation.id, { version: shown.current, ...wish })
    } catch (error) {
      if (error instanceof OurRefusal && renewal.may(error.code)) return send(wish, true)
      sent.current = null
      setPressed(false)
      const trouble = troubleOf(error)
      if (trouble === 'signed-out') return expire()
      const { code } = trouble
      // Another window's is being read, or they have gone on from here: the stream says so.
      if (code === 'CONVERSATION_BUSY' || code === 'CONVERSATION_STATE') return
      if (code === 'PLAN_CHANGED')
        return setNotice({ words: all.plan.changedElsewhere, tone: 'attention' })
      if (code === 'PROJECT_ARCHIVED')
        return setNotice({ words: all.refused.archived(name), tone: 'attention' })
      const reference = reportProblem({ ...trouble, operation: 'changeMockup' })
      refused({ code, reference }, wish)
    }
  }

  // As on the plan's page: a wait is our server's, in memory. Restarted, it waits no more, and a page that saw the wait
  // keeps the promise. A moment later, for one that waits still says so at once.
  const sawWait = useRef(false)
  useEffect(() => {
    if (waits !== undefined) sawWait.current = theirs === null
    else if (steps.length > 0 || open === null) sawWait.current = false
    if (waits !== undefined || !sawWait.current || open === null) return
    const { from, words } = open
    const timer = setTimeout(() => {
      sawWait.current = false
      press({ from, words })
    }, 2_000)
    return () => clearTimeout(timer)
  }, [stepsKey, lastKey])

  /** The step at work, or the first while a press is not answered. */
  const step: Step | null = at ?? (pressed ? { step: 'sorting', state: 'now' } : null)

  return {
    ...{ step, typed, setTyped, from, setFrom, notice, waits, press },
    isAtWork: step !== null,
    /** What came of the last, while what they wrote is still beside it or something was said of it. */
    done: step !== null || last === null ? null : last.done,
    isAsWritten: last !== null && typed.trim() === last.words,
    /** Whether a refusal on the stream is of a press made here. */
    isSent: () => sent.current !== null,
    /** A refusal on the stream: a token renewed once, without a word; anything else is said. */
    onStream(refusal: Refusal) {
      const wish = sent.current
      if (wish !== null && renewal.may(refusal.code)) return void send(wish, true)
      refused(refusal, wish ?? open)
    },
    clear: () => setNotice(undefined),
  }
}
export type Changing = ReturnType<typeof useChanging>
