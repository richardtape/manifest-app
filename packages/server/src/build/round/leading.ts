import { randomUUID } from 'node:crypto'
import { cwl } from '../../agents/cwl.js'
import { CAPABLE_VIEW_CAP, VIEW_CAP, type LeadView } from '../../agents/lead.js'
import { pieceOf } from '../../api/piece-state.js'
import { heardIn } from '../../api/round-state.js'
import { unionOf } from '../../api/sensitive.js'
import { packagesOf, withGuides } from '../../platform/optional.js'
import type { Change, Sent, Source } from '../../platform/source.js'
import { askAgent } from '../../runtime/agent.js'
import type { ToolDef } from '../../runtime/tool.js'
import type { Run } from '../../store/db.js'
import { guards } from '../guards.js'
import { leadMoves, STAFF_FILE, type RoundContext } from '../moves.js'
import type { Rounding } from './context.js'
import { codeOf } from './endings.js'
import { detail, type Live } from './live.js'
import type { pieces } from './piece.js'
import { parsed } from './start.js'

const NOTHING_COMMITTED =
  'Nothing is committed yet in this round: write the pages as commits first, then answer done.'
/** W8 (the review's I1): sent back by a failure, with commits before it. */
const NOTHING_SINCE =
  'Nothing is committed since it failed: fix it with a commit, then answer done.'

/** What the lead works with: its moves, what they act on, and what it is shown. */
export function leading(r: Rounding, parts: { piece: ReturnType<typeof pieces> }) {
  const { deps, source, current, publish, save, record } = r
  const { store } = deps
  const { theirWords } = parts.piece

  /** The source the lead commits through: each createCommit traced by what it was made on. */
  function tracedSource(live: Live): Source {
    return {
      ...source,
      // Each file a read asks for, by its path and never its content (sitting 6: a lead that read in a
      // loop until the move limit, and the trace could not say what it read).
      async file(token, projectId, path, ref) {
        let code: string | null = null
        try {
          return await source.file(token, projectId, path, ref)
        } catch (error) {
          code = codeOf(error)
          throw error
        } finally {
          record(live, 'getFile', path, code)
        }
      },
      async commit(token, projectId, body, sent = []) {
        const calls: Sent[] = []
        let code: string | null = null
        try {
          const made = await source.commit(token, projectId, body, calls)
          // F6b Decision 8: the round's union, said with the move's own save; and FE-54's word,
          // the newest commit's against the release last approved (m104).
          const d = detail(live)
          d.sensitive = unionOf(d.sensitive ?? [], made.sensitive)
          d.sinceApproved =
            made.sinceApproved === null ? null : unionOf([], made.sinceApproved)
          return made
        } catch (error) {
          code = codeOf(error)
          throw error
        } finally {
          calls.forEach((made, i) =>
            record(
              live,
              'createCommit',
              `${made.dryRun ? 'dry run on' : 'on'} ${made.baseCommit}`,
              i === calls.length - 1 ? code : null,
            ),
          )
          sent.push(...calls)
        }
      },
    }
  }

  function roundContext(live: Live): RoundContext {
    const d = detail(live)
    const wrote = (changes: Change[]) => {
      settle(live, changes)
      for (const change of changes) {
        live.files = live.files.filter((file) => file.path !== change.path)
        if (change.path === STAFF_FILE && live.staffFile !== null)
          live.staffFile = change.op === 'write' ? change.content : null
        if (change.op === 'delete') {
          live.paths = live.paths.filter((path) => path !== change.path)
          continue
        }
        if (!live.paths.includes(change.path)) live.paths = [...live.paths, change.path]
        if (change.path === 'package.json') live.packageJson = parsed(change.content)
      }
      // W8: what it wrote stays in its view, as it is now, newest first: dropped, the lead read
      // it again to see it, and with no memory of the commit made it again (office-hour-slots).
      const written = changes.flatMap((change) =>
        change.op === 'write' ? [{ path: change.path, content: change.content }] : [],
      )
      live.files = [...written, ...live.files]
      for (const change of changes) live.known.add(change.path)
      d.landed = true
      d.unfixed = null
      d.head = live.base
      live.landed = changes
    }
    return {
      token: live.token,
      projectId: live.projectId,
      personId: live.conversation.personId,
      source: tracedSource(live),
      members: deps.members,
      guards: guards(),
      base: { get: () => live.base, set: (sha) => void (live.base = sha) },
      paths: () => live.paths,
      packageJson: () => live.packageJson,
      staffFile: () => live.staffFile,
      slug: () => live.slug,
      wrote,
      keep(files) {
        const paths = new Set(files.map((file) => file.path))
        live.files = [...files, ...live.files.filter((file) => !paths.has(file.path))]
        for (const path of paths) live.known.add(path)
      },
      known(change) {
        if (live.known.has(change.path)) return true
        // The specialist read the file for its proposal: committed exactly as proposed, it is known.
        return (live.proposal?.changes ?? []).some(
          (proposed) =>
            proposed.path === change.path &&
            proposed.op === change.op &&
            (proposed.op === 'delete' ||
              (change.op === 'write' && proposed.content === change.content)),
        )
      },
      question(ask, fallback, secret) {
        const id = randomUUID()
        store.addQuestion({
          id,
          runId: live.run.id,
          conversationId: live.conversation.id,
          ask,
          fallback: secret === null ? fallback : null,
          secret,
        })
        publish(live)
        return { id, answeredWith: secret === null ? fallback : null }
      },
      askCwl: (brief) => askAgent(cwl, live.session!.model, brief),
      propose(proposal) {
        live.proposal = proposal
        live.settled = false
      },
      unchanged(changes) {
        // m204: the head moved since the round last knew it, and every file is as this commit
        // writes it: a commit of the lead's landed with its answer lost (or someone made the same).
        if (d.head !== undefined && live.base !== d.head) {
          wrote(changes)
          return true
        }
        settle(live, changes)
        return false
      },
      theirWords: () => theirWords(live),
      cannot(what) {
        d.cannot = what
      },
      account(sentence) {
        d.account = sentence
      },
    }
  }

  /** The proposal's paths a commit wrote, or found already so, leave it; none left is settled. */
  function settle(live: Live, changes: Change[]) {
    if (live.proposal === null) return
    const done = new Set(changes.map((change) => change.path))
    const left = live.proposal.changes.filter((change) => !done.has(change.path))
    live.proposal = left.length === 0 ? null : { ...live.proposal, changes: left }
    if (live.proposal === null) live.settled = true
  }

  /**
   * THE LEAD'S MOVES, AS THIS ROUND HOLDS THEM: `done` is sent back until a commit has landed
   * (Decision 5), and each landed commit's account goes with its files into the exact changes.
   * What changed is `done`'s one account (Rich).
   */
  function movesFor(live: Live): ToolDef<RoundContext, never>[] {
    const d = detail(live)
    return leadMoves.map((tool) => {
      if (tool.kind === 'done')
        return {
          ...tool,
          guard: (input: never, context: RoundContext) =>
            d.landed
              ? (tool.guard?.(input, context) ?? null)
              : (d.committed?.length ?? 0) > 0
                ? NOTHING_SINCE
                : NOTHING_COMMITTED,
        }
      if (tool.kind === 'commit')
        return {
          ...tool,
          async run(input: never, context: RoundContext) {
            // MOMENT 6'S LINE NOW (the whole-branch review's I1): the lead's own, for the commit
            // it is making, guarded with it; done's replaces it.
            d.line = (input as { line: string }).line
            save(live)
            live.landed = null
            const result = await tool.run(input, context)
            const changes = live.landed as Change[] | null
            if (changes !== null) {
              // Each commit's own account, then its files, in order (Rich: behind the
              // disclosure, next to the files).
              const account = (input as { account: string }).account.trim()
              d.steps.pages = {
                note: null,
                changed: null,
                exact: [
                  ...(d.steps.pages?.exact ?? []),
                  account,
                  ...changes.map((c) => c.path),
                ],
              }
              // W8: and for the lead, kept with the run (its last move is one move's alone).
              d.committed = [
                ...(d.committed ?? []),
                {
                  sha: live.base,
                  account,
                  changes: changes.map(({ op, path }) => ({ op, path })),
                },
              ]
            }
            return result
          },
        }
      return tool
    })
  }

  function view(live: Live, state: { last: Run['last'] }): LeadView {
    const d = detail(live)
    const words = heardIn(store, live.conversation.id, live.run.round)
    live.shown = words.length
    return {
      slug: live.slug,
      plan: live.plan,
      stories: live.stories,
      description:
        pieceOf(store, live.conversation.id).kind === 'first'
          ? current(live).description
          : null,
      pack: withGuides(live.pack ?? '', live.pieces, live.packageJson),
      packages: packagesOf(live.packageJson),
      paths: live.paths,
      files: live.files,
      // The capable model sees more at once (Rich, sitting 6); any other keeps Decision 3's cap.
      cap: live.run.model === 'default-chat-large' ? CAPABLE_VIEW_CAP : VIEW_CAP,
      step: 'pages',
      tries: {
        build: live.run.tries['build'] ?? 0,
        draft: live.run.tries['draft'] ?? 0,
        conflict: live.run.tries['conflict'] ?? 0,
      },
      last: state.last,
      committed: d.committed ?? [],
      unfixed: d.unfixed ?? null,
      messages: words.slice(d.heard).map((word) => word.text),
      failures: d.failures,
      proposal: live.proposal,
      settled: live.settled,
      change: live.change,
      fix: live.fix,
      asked: store.listQuestions(live.run.id).map((q) => ({
        ask: q.ask,
        wentWith:
          q.secret !== null
            ? q.answered
              ? 'set where the app reads it'
              : null
            : q.answer,
      })),
    }
  }

  return { tracedSource, roundContext, movesFor, view }
}
