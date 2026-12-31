import { publishRefusal, publishState } from '../../api/events.js'
import type { BuildStep } from '../../api/progress.js'
import { NO_DETAIL, type RoundSaid } from '../../api/round-state.js'
import { builderOfPerson } from '../../builders/choice.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Conversation, Run } from '../../store/db.js'
import { desks } from '../desk.js'
import { failures } from '../failures.js'
import type { RoundDeps, Rounds } from '../rounds.js'
import { placesOver } from '../places.js'
import { modelSessions } from '../session.js'
import { answersStep } from '../steps/answers.js'
import { buildStep } from '../steps/build.js'
import { draftStep } from '../steps/draft.js'
import { holdsStep } from '../steps/holds.js'
import { writingStep } from '../steps/writing.js'
import { rounding } from './context.js'
import { legEnding } from './ending.js'
import {
  codeOf,
  isSessionRefused,
  STOPPED,
  type Ending,
  type Outcome,
} from './endings.js'
import { jobs } from './job.js'
import { detail, isOutage, liveOf, newRun, type Live } from './live.js'
import { pieces } from './piece.js'
import { restarts } from './restart.js'
import { roomWaits } from './room-waits.js'
import { signals } from './signals.js'
import { starting } from './start.js'

export function createRounds(deps: RoundDeps): Rounds & {
  /** Minors m58, for a test: how many conversations' rounds this server holds in memory. */
  held(): number
} {
  const { store, hub, work } = deps
  const r = rounding(deps)
  const { lives, publish } = r
  const heardBy = signals(r)
  const { wake, closeWatch } = heardBy
  const modelled = modelSessions(r)
  const { working, atWork, renew, takeToken, anew, end: endSession } = modelled
  const rooms = roomWaits(r, { signals: heardBy, sessions: modelled })
  const piece = pieces(r)
  const started = starting(r, {
    signals: heardBy,
    sessions: modelled,
    piece,
    rooms,
  })
  const { prepare } = started
  const failing = failures(r, { signals: heardBy })
  const { writing, close } = writingStep(r, {
    desks: desks(r, { piece, sessions: modelled, waits: rooms }),
    jobs: jobs(r, { piece }),
    starting: started,
    failures: failing,
  })
  const { holds } = holdsStep(r, { failures: failing })
  const { build } = buildStep(r, { signals: heardBy, failures: failing })
  const drafting = draftStep(r, { signals: heardBy, failures: failing })
  const { draft } = drafting
  const { placeOver, setAside } = placesOver(r)
  const { answers } = answersStep(r, { failures: failing, draft: drafting })
  const { fromError, noLater, end } = legEnding(r, {
    signals: heardBy,
    sessions: modelled,
    rooms,
    begin,
  })

  const STEP: Record<BuildStep, (live: Live) => Promise<Outcome>> = {
    pages: writing,
    holds,
    build,
    draft,
    answers,
  }

  async function steps(live: Live): Promise<Ending> {
    const early = await prepare(live)
    if (early !== null) return early
    // Every step but the pages goes on with no model: the wait was for the session's start.
    if (live.run.step !== 'pages') working(live)
    // Nor is a model needed to see that the platform is back.
    else if (isOutage(live)) atWork(live)
    try {
      for (;;) {
        if (live.stopped) return STOPPED
        const outcome = await STEP[live.run.step as BuildStep](live)
        if (outcome.kind !== 'next') return outcome
      }
    } finally {
      await close(live)
    }
  }

  /** To its end, whatever is thrown. `first`: what comes before its first step, and may end it. */
  async function ended(live: Live, first?: Promise<Ending | null>): Promise<Ending> {
    try {
      return (await first) ?? (await steps(live))
    } catch (error) {
      return fromError(live, error)
    }
  }

  /** A run as it is made: the one moment the setting is read for it. */
  const madeRun = (conversation: Conversation, status: Run['status']) =>
    newRun(
      store,
      conversation,
      status,
      builderOfPerson(store, conversation.personId, deps.choice),
    )

  /** One leg of a round, as one piece of work: from a start, a Carry on, or an answer. */
  function begin(live: Live, trying = false) {
    noLater(live)
    live.running = true
    live.askedAt = deps.now().getTime()
    live.answered = false
    live.isSaveLost = false
    live.trying = trying
    const { away } = detail(live)
    live.unanswered = trying && away != null && away.what === undefined
    // A try of our own changes nothing they read until what it waits for has come (`working`, `hasRoom`).
    if (trying) live.pressed = false
    else {
      live.logged.clear()
      live.run.status = 'working'
      store.saveRun(live.run)
      publishState(hub, store, store.setState(live.conversation.id, 'building'))
    }
    work.run(live.conversation, null, async () => {
      let said: 'as-it-was' | undefined
      try {
        let ending = await ended(live)
        // RICH, 2026-09-29 (at his click): the platform withdrew the session because the app's
        // data rose a level (to high or very-high). When a new session still lists the model we
        // were using, we carry on by ourselves and say so; only a model that is gone stops and asks
        // (once a leg).
        if (
          ending.kind === 'needs' &&
          ending.needs.kind === 'withdrawn' &&
          !live.stopped
        ) {
          live.renewing = live.run.model
          const over = endSession(live).then(() => null)
          ending = await ended(live, over).finally(() => (live.renewing = null))
        }
        // A room takes a session only as the platform has it: another, once, for what is left of this one's cap.
        if (isSessionRefused(ending) && !live.stopped && !live.renewed) {
          const early = renew(live).then((why) => {
            // Only now: when it goes on, since its spend could not be read, the next try asks again.
            live.renewed = why === null
            return why
          })
          ending = await ended(live, early)
        }
        said = await end(live, ending)
        placeOver(live)
      } finally {
        live.running = false
        live.trying = false
      }
      // Their answer came while this leg was ending. The next has a claim of its own, which the end
      // of this one never frees (`createWork`).
      if (live.answered) resumeIfAnswered(live)
      return said
    })
  }

  function resumeIfAnswered(live: Live) {
    if (live.running || live.run.status !== 'paused' || live.stopped) return
    const waiting = store
      .listQuestions(live.run.id)
      .some((q) => !q.answered && (q.fallback === null || q.secret !== null))
    if (!waiting) begin(live)
  }

  return {
    held: () => lives.size,
    start(conversation, token) {
      const run = madeRun(conversation, 'working')
      store.saveRun(run)
      const live = liveOf(run, conversation, token)
      lives.set(conversation.id, live)
      begin(live)
    },

    carryOn(conversation, token, way) {
      const saved = store.latestRun(conversation.id)
      if (saved === undefined) return
      let live = lives.get(conversation.id)
      if (live === undefined || live.run.id !== saved.id) {
        live = liveOf(saved, conversation, token)
        lives.set(conversation.id, live)
      }
      if (live.running) return
      const d = detail(live)
      // Whether the card that they pressed named the money. Stopped there, or interrupted, the page does not.
      const wasAsked = live.run.status === 'needs-you' && d.needs?.kind === 'checkpoint'
      closeWatch(live)
      takeToken(live, token)
      live.stopped = false
      live.refused = false
      live.renewed = false
      live.savesLost = 0
      live.pressed = true
      live.roomless = 0
      rooms.over(live, 'other')
      switch (d.needs?.kind) {
        case 'tries': {
          const step = d.needs.step
          live.run.tries[step] = 0
          if (way === 'different')
            d.failures = d.tried.filter((t) => t.what === step).map((t) => t.text)
          live.run.step = 'pages'
          live.run.moves = 0
          live.run.sameRefusal = null
          live.run.last = null
          d.landed = false
          // W8: its last move is none, so what failed last is said beside what it committed.
          d.unfixed = d.tried.filter((t) => t.what === step).at(-1)?.text ?? null
          d.buildId = null
          d.releaseId = null
          d.instanceId = null
          d.answering = null
          break
        }
        case 'conflict':
          live.run.tries['conflict'] = 0
          live.run.sameRefusal = null
          break
        case 'moves':
          live.run.moves = 0
          live.run.sameRefusal = null
          break
        case 'checkpoint':
        case 'withdrawn':
          // Its cap is used, or the platform ended it: the next is started because they said so.
          void endSession(live)
          if (wasAsked) anew(live)
          break
      }
      d.needs = null
      d.reference = null
      d.away = null
      begin(live)
    },

    message(conversation, words) {
      const run = store.latestRun(conversation.id)
      if (run === undefined) return
      store.addMessage(conversation.id, 'person', {
        kind: 'message',
        round: run.round,
        text: words,
      } satisfies RoundSaid)
      publishState(
        hub,
        store,
        store.getConversation(conversation.id, conversation.personId) ?? conversation,
      )
    },

    answer(conversation, questionId, words) {
      const question = store.getQuestion(questionId)
      if (question === undefined || question.conversationId !== conversation.id)
        return 'unknown'
      const run = store.getRun(question.runId)
      if (run === undefined) return 'unknown'
      const live = lives.get(conversation.id)
      const now = () =>
        store.getConversation(conversation.id, conversation.personId) ?? conversation
      const heardAnswer = (text: string | null) => {
        store.addMessage(conversation.id, 'person', {
          kind: 'answer',
          round: run.round,
          questionId,
          text,
        } satisfies RoundSaid)
        publishState(hub, store, now())
        if (live === undefined || live.run.id !== run.id) return
        if (live.running) live.answered = true
        else resumeIfAnswered(live)
      }
      if (question.secret === null) {
        store.answerQuestion(questionId, words)
        heardAnswer(words)
        return 'taken'
      }
      // A SECRET: to the sandbox, and nowhere else (Decision 10). Never a row, never a frame.
      if (words.length < 6 || Buffer.byteLength(words, 'utf8') > 16 * 1024)
        return 'invalid'
      // The store's token alone (m14): it holds the newest handed over, and a refused one is
      // dropped from it, while the round's own may be that refused one until Carry on.
      const token = deps.tokens.get(conversation.id)
      if (token === undefined) return 'token'
      const name = question.secret
      void (async () => {
        try {
          await deps.secrets.setInSandbox(
            token,
            conversation.projectId ?? '',
            name,
            words,
          )
          deps.trace.record(run.id, {
            kind: 'platform',
            operation: 'setAppSecret',
            code: null,
            named: 'sandbox',
          })
        } catch (error) {
          publishRefusal(hub, store, {
            conversation: now(),
            code: codeOf(error),
            operation: 'setAppSecret',
            requestId: error instanceof PlatformRefusal ? error.requestId : null,
          })
          return
        }
        store.answerQuestion(questionId, null)
        heardAnswer(null)
      })()
      return 'taken'
    },

    stop(conversation, stopped) {
      const live = lives.get(conversation.id)
      if (live?.running) {
        // AT ONCE (Review Focus 4): the person sees it stopped, and its session spends no
        // more. Whatever is in flight finishes, and is never acted on: the runner and every
        // step check Stop after each answer and each platform call.
        if (live.stopped) return
        live.stopped = true
        live.run.status = 'stopped'
        detail(live).stopped = stopped ?? null
        rooms.over(live, 'stopped')
        store.saveRun(live.run)
        publish(live)
        void endSession(live)
        wake(live)
        return
      }
      const run = live?.run ?? store.latestRun(conversation.id)
      if (run === undefined || run.status === 'stopped' || run.status === 'done') return
      if (live !== undefined) {
        noLater(live)
        live.stopped = true
        rooms.over(live, 'stopped')
        void endSession(live)
        // m58: a round stopped from needing them is forgotten here too; Carry on reads afresh.
        lives.delete(conversation.id)
      }
      run.status = 'stopped'
      run.detail = {
        ...(run.detail ?? structuredClone(NO_DETAIL)),
        stopped: stopped ?? null,
      }
      store.saveRun(run)
      publishState(hub, store, store.setState(conversation.id, 'building'))
    },

    setAside,

    ...restarts(r, { madeRun }),
  }
}
