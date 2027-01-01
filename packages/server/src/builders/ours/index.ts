import { ModelError } from '../../model/client.js'
import { packagesOf, withGuides } from '../../platform/optional.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { askAgent } from '../../runtime/agent.js'
import type { Builder, Desk, Instruction, Went, Working } from '../builder.js'
import type { Job } from '../job.js'
import { cwl } from './cwl.js'
import { lead } from './lead.js'
import { run, type Stop } from './loop.js'
import {
  forgetFiles,
  forgetPlan,
  isKnown,
  keepFiles,
  nothingYet,
  settle,
  wroteFiles,
  type Memory,
} from './memory.js'
import type { RoundContext } from './moves/context.js'
import { leadMoves } from './moves/index.js'
import { CAPABLE_VIEW_CAP, VIEW_CAP, type LeadView } from './view.js'

/** Decision 9: 40 moves a step. */
const MAX_MOVES = 40
/** Decision 7: the third same refusal in a row asks. */
const SAME_REFUSALS = 3

/** OURS: the lead, one move a turn, each a tool over the desk. */
export const ours: Builder = {
  name: 'ours',
  /** Rich's $2 a piece of work, on a clock of 240 minutes (Decision 9; M1 took both). */
  limits: { capUsd: 2, durationMinutes: 240 },
  wantsDetail: true,
  mayAddPackages: false,
  open(job, desk) {
    const memory = (desk.memory() as Memory | undefined) ?? nothingYet()
    desk.remember(memory)
    return working(job, desk, memory)
  },
}

function working(job: Job, desk: Desk, memory: Memory): Working {
  let plan = job.plan

  async function go({ report, failures }: Instruction): Promise<Went> {
    const model = desk.model
    /** What failed, until a commit lands. */
    let unfixed = report
    /** How many of their words the view being answered showed. */
    let shown =
      memory.unfinished.move === null ? desk.kept().heard : memory.unfinished.shown
    let said: { account: string; cannot: string | null } | undefined

    const context: RoundContext = {
      desk,
      wrote(changes) {
        unfixed = null
        wroteFiles(memory, changes)
      },
      keep: (files) => keepFiles(memory, files),
      known: (change) => isKnown(memory, change),
      askCwl: (brief) => askAgent(cwl, desk.model.client, brief),
      propose(proposal) {
        memory.proposal = proposal
        memory.settled = false
      },
      settle: (changes) => settle(memory, changes),
      done: (what) => void (said = what),
    }

    function view(last: LeadView['last']): LeadView {
      const words = desk.messages()
      const { committed, tries } = desk.standing()
      shown = words.length
      return {
        slug: job.app.slug,
        plan,
        stories: job.stories,
        description: job.kind === 'first' ? (job.words[0] ?? null) : null,
        pack: withGuides(job.guides.pack, job.guides.pieces, desk.packageJson()),
        packages: packagesOf(desk.packageJson()),
        paths: desk.paths(),
        files: memory.files,
        // The capable model sees more at once (Rich, sitting 6); any other keeps Decision 3's cap.
        cap: model.name === 'default-chat-large' ? CAPABLE_VIEW_CAP : VIEW_CAP,
        step: 'pages',
        tries,
        last,
        committed,
        unfixed,
        messages: words.slice(desk.kept().heard).map(({ text }) => text),
        failures,
        proposal: memory.proposal,
        settled: memory.settled,
        change: job.change,
        fix: job.fix,
        asked: desk.asked(),
      }
    }

    for (;;) {
      const { moves, last, sameRefusal } = desk.kept()
      let stop: Stop
      try {
        stop = await run({
          agent: lead,
          tools: leadMoves,
          context,
          view: (state) => view(state.last),
          state: { runId: desk.run, step: 'pages', moves, last, sameRefusal },
          model: model.client,
          maxMoves: MAX_MOVES,
          stopped: () => desk.stopped(),
          save: ({ moves, last, sameRefusal }) =>
            desk.keep({ moves, last, sameRefusal, heard: shown }, said),
          unfinished: memory.unfinished,
          trace: { record: (_run, entry) => desk.trace(entry) },
          stopWhen: (state) =>
            (state.sameRefusal?.count ?? 0) >= SAME_REFUSALS
              ? { kind: 'limit', limit: 'refusals' }
              : null,
        })
      } catch (error) {
        const code = error instanceof PlatformRefusal ? error.code : null
        // Only while the platform is away is the same move still the right one.
        if (code === 'PLATFORM_UNAVAILABLE') memory.unfinished.shown = shown
        else memory.unfinished.move = null
        if (code === 'SOURCE_CONFLICT') return { kind: 'conflict' }
        throw error
      }
      switch (stop.kind) {
        case 'done':
          return { kind: 'done', line: stop.line, ...said!, heard: shown }
        case 'paused':
          return { kind: 'waiting' }
        case 'stopped':
          return { kind: 'stopped' }
        case 'limit':
          return { kind: 'limit', reason: null }
        case 'refused': {
          // FE-34: a request the provider refused (422) would be refused again: the round's refusal.
          if (
            !(stop.error instanceof ModelError) ||
            stop.error.code !== 'MODEL_ANSWER_INVALID' ||
            stop.error.status === 422
          )
            return { kind: 'refused', error: stop.error }
          // Not one move of the five, twice: it costs a move, and it is told.
          const kept = desk.kept()
          const moves = kept.moves + 1
          desk.keep({
            ...kept,
            moves,
            last: {
              kind: 'answer',
              report:
                'Your answer was not one of the moves. Answer with exactly one move.',
            },
          })
          if (moves >= MAX_MOVES) return { kind: 'limit', reason: stop.error.reason }
        }
      }
    }
  }

  return {
    go,
    forget: () => forgetFiles(memory),
    agreed(text) {
      plan = text
      forgetPlan(memory)
    },
    close: async () => undefined,
  }
}
