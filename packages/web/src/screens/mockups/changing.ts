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
/** `button`: to ask again, for what is in the box by then. Without it nothing failed: another window was first. */
export type ChangeNotice = Omit<Said, 'button'> &
  Partial<Pick<Said, 'button'>> & { reference?: string }
export interface Refusal {
  code: string
  reference: string
  allowance?: Allowance
}

/** What only time or somebody else can end is said as on the plan's page; of anything else, that it could not be done. */
const WAITS_FOR = ['MODEL_NOT_AVAILABLE', 'MODEL_GATEWAY_REFUSED', 'PLAN_MODEL_NONE']
const changeRefused = (
  { code, allowance }: Refusal,
  now: Date,
  timeZone: string | undefined,
): Said =>
  WAITS_FOR.includes(code) ||
  (code === 'MODEL_BUDGET_EXHAUSTED' && allowance !== undefined)
    ? planRefused(code, allowance, now, timeZone)
    : { words: all.mockups.change.failed, tone: 'attention', button: 'tryAgain' }

/**
 * SOMETHING TO CHANGE, FROM THE PRESS TO WHAT COMES OF IT. It is kept above both views, so that what they typed is there in
 * either.
 * - **What they typed is taken away only once something has come of it.** After a failure, or when nothing was to be done,
 *   it stays; and one that our server has still to see to is in the box when they come back. When the redraw it led to
 *   comes to nothing it is put back, unless they have typed something else.
 * - **Our server stopped in the middle of it**: nobody is at it, and it says so; nothing is sent again but by their press.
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
  const undrawn = mockups?.undrawn ?? null
  const open = theirs === null && last !== null && last.done === null ? last : null
  const [typed, setTyped] = useState(open?.words ?? undrawn?.words ?? '')
  /** The one they mean, side by side; null until they have said, or opened one. */
  const [from, setFrom] = useState(open?.from ?? undrawn?.from ?? null)
  const [pressed, setPressed] = useState(false)
  const [notice, setNotice] = useState<ChangeNotice>()
  /** What we say is that another window's is under way: until it is over. */
  const [isElsewhere, setIsElsewhere] = useState(false)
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
  /** What was said of the last, at a press: from then on it is over, until our server tells of the next. */
  const [passed, setPassed] = useState(false)
  useEffect(() => setPassed(false), [lastKey])
  // It is seen to, or waits for our models: theirs may be sent, or the wait says why not. A failure is said in its place.
  useEffect(() => {
    if (!isElsewhere || at !== undefined || (!last?.done && waits === undefined)) return
    setIsElsewhere(false)
    setNotice(undefined)
  }, [stepsKey, lastKey])
  /** The redraw that came to nothing last, and the words that were put back for it. */
  const putBack = useRef<{ id: string; words: string } | null>(null)
  useEffect(() => {
    if (last?.done) sent.current = null
    let next = typed
    const isBack = last?.words === undrawn?.words
    if (last?.done?.did && typed.trim() === last.words && !isBack) next = ''
    // Nothing of theirs in the box: it is empty, or as we left it when the one before came to nothing.
    const isOurs = next.trim() === '' || next === putBack.current?.words
    if (undrawn !== null && undrawn.id !== putBack.current?.id && isOurs) {
      next = undrawn.words
      setFrom(undrawn.from)
    }
    if (undrawn !== null && next === undrawn.words) putBack.current = undrawn
    if (next !== typed) setTyped(next)
  }, [lastKey, undrawn?.id])

  /** It came to nothing. What it was is in the box, so that nothing is sent again out of sight. */
  function back(wish: Wish | null) {
    sent.current = null
    setPressed(false)
    if (wish === null || typed.trim() !== '') return
    setTyped(wish.words)
    setFrom(wish.from)
  }
  /** What is said of a refusal. */
  function refused(refusal: Refusal, wish: Wish | null) {
    back(wish)
    setIsElsewhere(false)
    const { reference } = refusal
    setNotice({ ...changeRefused(refusal, now(), timeZone), reference })
  }

  function press(wish: Wish) {
    renewal.anew()
    void send(wish)
  }
  async function send(wish: Wish, isRenewing = false): Promise<void> {
    sent.current = wish
    setNotice(undefined)
    setIsElsewhere(false)
    setPressed(true)
    setPassed(true)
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
      // They have gone on from here: the stream says so.
      if (code === 'CONVERSATION_STATE') return
      // Or they have just pressed [Choose this one] there: then the stream says that, and this goes (`clear`).
      if (code === 'CONVERSATION_BUSY') {
        setIsElsewhere(true)
        return setNotice({ words: all.mockups.change.elsewhere, tone: 'attention' })
      }
      if (code === 'PLAN_CHANGED')
        return setNotice({
          words: all.mockups.change.changedElsewhere,
          tone: 'attention',
        })
      if (code === 'PROJECT_ARCHIVED')
        return setNotice({ words: all.refused.archived(name), tone: 'attention' })
      const reference = reportProblem({ ...trouble, operation: 'changeMockup' })
      refused({ code, reference }, wish)
    }
  }

  // NOBODY IS AT IT, AND IT IS NOT SEEN TO: our server began again in the middle. So it does no more, and says so here; but a
  // wait for our models is a promise of ours, and a page that saw one keeps it, as on the plan's page. A moment later: one
  // that is at it still says so at once.
  const sawWait = useRef(false)
  useEffect(() => {
    if (waits !== undefined) sawWait.current = theirs === null
    else if (steps.length > 0 || open === null) sawWait.current = false
    if (open === null || steps.length > 0 || pressed) return
    const { from, words } = open
    const timer = setTimeout(() => {
      if (sawWait.current) {
        sawWait.current = false
        return press({ from, words })
      }
      back(open)
      // One that failed has been said already, by what was the matter.
      if (notice !== undefined && !isElsewhere) return
      setIsElsewhere(false)
      setNotice({
        ...{ words: all.mockups.change.failed, tone: 'attention' },
        button: 'tryAgain',
      })
    }, 2_000)
    return () => clearTimeout(timer)
  }, [stepsKey, lastKey, pressed])

  /** The step at work, or the first while a press is not answered. */
  const step: Step | null = at ?? (pressed ? { step: 'sorting', state: 'now' } : null)

  return {
    ...{ step, typed, setTyped, from, setFrom, notice, waits, press },
    isAtWork: step !== null,
    /** What came of the last, and what in it we cannot do: that is known once it is sorted, which is its first step. */
    done: step !== null || passed ? null : (last?.done ?? null),
    cannot: step?.step === 'sorting' || passed ? [] : (last?.cannot ?? []),
    undrawn: step === null && undrawn !== null,
    isAsWritten: last !== null && typed.trim() === last.words,
    /** Whether a refusal on the stream is of a press made here. */
    isSent: () => sent.current !== null,
    /** A refusal on the stream: a token renewed once, without a word; anything else is said. */
    onStream(refusal: Refusal) {
      const wish = sent.current
      if (wish !== null && renewal.may(refusal.code)) return void send(wish, true)
      refused(refusal, wish ?? open)
    },
    /** Something else was pressed: a refusal from now on is of that, also where one of ours was never answered. */
    clear() {
      sent.current = null
      setNotice(undefined)
    },
  }
}
export type Changing = ReturnType<typeof useChanging>
