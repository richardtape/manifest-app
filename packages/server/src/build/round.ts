import { randomUUID } from 'node:crypto'
import { cwl } from '../agents/cwl.js'
import { explaining } from '../agents/explaining.js'
import { CAPABLE_VIEW_CAP, lead, VIEW_CAP, type LeadView } from '../agents/lead.js'
import { dayOf } from '../agents/change.js'
import { partAsked } from '../agents/parts.js'
import { planMarkdown, readPlanMarkdown, tooLong } from '../agents/plan.js'
import { publishRefusal, publishState } from '../api/events.js'
import { intakeOf } from '../api/intake-state.js'
import { pieceOf } from '../api/piece-state.js'
import { unionOf } from '../api/sensitive.js'
import type { BuildStep, ConversationState } from '../api/progress.js'
import { heardIn, NO_DETAIL, type RoundSaid } from '../api/round-state.js'
import { Refused } from '../api/work.js'
import { AWAY_MS, waitFor as againIn } from '../model/again.js'
import { ModelError } from '../model/client.js'
import { PLAN_FILE } from '../platform/authoring.js'
import { packagesOf, withGuides } from '../platform/optional.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Change, Sent, Source } from '../platform/source.js'
import { askAgent } from '../runtime/agent.js'
import { run as runMoves, type Stop } from '../runtime/run.js'
import type { ToolDef } from '../runtime/tool.js'
import type { Run } from '../store/db.js'
import { guards } from './guards.js'
import { importsHold } from './imports.js'
import { leadMoves, STAFF_FILE, type RoundContext } from './moves.js'
import type { RoundDeps, Rounds } from './rounds.js'
import { detail, liveOf, newRun, type Live } from './round/live.js'
import {
  codeOf,
  needs,
  NEXT,
  STOPPED,
  type Ending,
  type NeedsThem,
  type Outcome,
} from './round/endings.js'
import { rounding } from './round/context.js'
import { pieces } from './round/piece.js'
import { signals } from './round/signals.js'
import { parsed, starting } from './round/start.js'
import { modelSessions, SESSION } from './session.js'

/** Decision 9: 40 moves a step. */
const MAX_MOVES = 40
/** Decision 7: the third failure of a kind asks. */
const TRIES = 3
/** F6b Decision 9: `build.failed`'s `machineDetail.code` for a detail UBC has not registered (S1: M1). */
const NOT_REGISTERED = 'SPEC_ATTRIBUTE_NOT_REGISTERED'
/** Decision 8: a failed build's telling lines are about 50 from the end (M4). */
const LOG_TAIL = 200
const OUTPUT_LINES = 50

const NOTHING_COMMITTED =
  'Nothing is committed yet in this round: write the pages as commits first, then answer done.'
/** W8 (the review's I1): sent back by a failure, with commits before it. */
const NOTHING_SINCE =
  'Nothing is committed since it failed: fix it with a commit, then answer done.'
const CONFLICT =
  'Someone else changed the app while we worked, and nothing of that commit was written. The files are as they are now: read what you need, and commit again on them.'
const STEP_WORDS = { build: 'Building it', draft: 'Putting it on the draft address' }
/** The agreement, as the app holds it (D6). */

export function createRounds(deps: RoundDeps): Rounds & {
  /** Minors m58, for a test: how many conversations' rounds this server holds in memory. */
  held(): number
} {
  const { store, hub, work, sessions, builds, releases, instances } = deps
  const r = rounding(deps)
  const { source, waits, lives, current, gone, publish, save, say } = r
  const { tracing, record, call, reference } = r
  const heardBy = signals(r)
  const { waitFor, wake, closeWatch, streamReady, reread, servingNow } = heardBy
  const modelled = modelSessions(r)
  const { refreshCost, working, end: endSession } = modelled
  const piece = pieces(r)
  const { theirWords } = piece
  const { prepare, readTree } = starting(r, {
    signals: heardBy,
    sessions: modelled,
    piece,
  })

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

  /**
   * THE LEAD'S MOVES, AS THIS ROUND HOLDS THEM: `done` is sent back until a commit has landed
   * (Decision 5), and each landed commit's account goes with its files into the exact changes.
   * What changed is `done`'s one account (Rich).
   */
  /** The proposal's paths a commit wrote, or found already so, leave it; none left is settled. */
  function settle(live: Live, changes: Change[]) {
    if (live.proposal === null) return
    const done = new Set(changes.map((change) => change.path))
    const left = live.proposal.changes.filter((change) => !done.has(change.path))
    live.proposal = left.length === 0 ? null : { ...live.proposal, changes: left }
    if (live.proposal === null) live.settled = true
  }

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

  /** WRITING THE PAGES: the lead's moves, until done after a landed commit. */
  async function pages(live: Live): Promise<Outcome> {
    const d = detail(live)
    const tools = movesFor(live)
    for (;;) {
      let stop: Stop
      try {
        stop = await runMoves({
          agent: lead,
          tools,
          context: roundContext(live),
          view: (state) => view(live, state),
          state: {
            runId: live.run.id,
            step: 'pages',
            moves: live.run.moves,
            last: live.run.last,
            sameRefusal: live.run.sameRefusal,
          },
          model: live.session!.model,
          maxMoves: MAX_MOVES,
          stopped: () => live.stopped,
          save(state) {
            live.run.moves = state.moves
            live.run.last = state.last
            live.run.sameRefusal = state.sameRefusal
            d.heard = live.shown
            save(live)
          },
          trace: tracing(live),
          stopWhen: (state) =>
            (state.sameRefusal?.count ?? 0) >= TRIES
              ? { kind: 'limit', limit: 'refusals' }
              : null,
        })
      } catch (error) {
        if (!(error instanceof PlatformRefusal) || error.code !== 'SOURCE_CONFLICT')
          throw error
        // Decision 7: someone else committed. Read the tree again, and the lead commits on it.
        live.run.tries['conflict'] = (live.run.tries['conflict'] ?? 0) + 1
        if (live.run.tries['conflict'] >= TRIES)
          return needs({ kind: 'conflict' }, 'SOURCE_CONFLICT')
        await readTree(live)
        live.run.last = { kind: 'commit', report: CONFLICT }
        live.run.sameRefusal = null
        save(live)
        continue
      }
      switch (stop.kind) {
        case 'done':
          d.line = stop.line
          d.failures = []
          await noteTheirWords(live)
          return next(live, 'holds')
        case 'paused':
          return { kind: 'paused' }
        case 'stopped':
          return STOPPED
        case 'limit':
          return needs({ kind: 'moves' }, 'ROUND_MOVES')
        case 'refused':
          // FE-34: a request the provider refused (422) would be refused again: the round's refusal.
          if (
            stop.error instanceof ModelError &&
            stop.error.code === 'MODEL_ANSWER_INVALID' &&
            stop.error.status !== 422
          ) {
            // Not one move of the five, twice: it costs a move, and it is told.
            live.run.moves += 1
            live.run.last = {
              kind: 'answer',
              report:
                'Your answer was not one of the moves. Answer with exactly one move.',
            }
            save(live)
            if (live.run.moves >= MAX_MOVES)
              return needs({ kind: 'moves' }, 'ROUND_MOVES', null, stop.error.reason)
            continue
          }
          throw stop.error
      }
    }
  }

  /**
   * F4 DECISION 10: THEIR WORDS WHILE IT WORKED JOIN THE AGREEMENT. After the lead's done, each
   * message of theirs it read this round, and not yet noted, is added to docs/plan.md's Changes in
   * their own words, in one commit of ours (its dry run first) with no model, before the build: so
   * the file stays the agreement, and the build holds it. A file that no longer reads back as ours
   * is left as it is, and their words are not marked noted (minors m28): the round's next `done`,
   * if it has one, tries again. (A later round counts its own words alone: the review of m28.)
   */
  async function noteTheirWords(live: Live) {
    const d = detail(live)
    const read = heardIn(store, live.conversation.id, live.run.round)
      .slice(0, d.heard)
      .filter((word) => word.kind === 'message')
    const noted = d.noted ?? 0
    const fresh = read.slice(noted).map((word) => word.text)
    if (fresh.length === 0) return
    const project = intakeOf(store, live.conversation.id).project
    for (let attempt = 1; ; attempt++) {
      const file = await source.file(live.token, live.projectId, PLAN_FILE, live.base)
      const plan = 'content' in file ? readPlanMarkdown(file.content) : null
      if (plan === null) return
      const at = dayOf(deps.now())
      const markdown = planMarkdown(
        project?.name ?? plan.title,
        plan.plan,
        plan.answers,
        [...plan.changes, ...fresh.map((words) => ({ at, words }))],
      )
      // The most a plan may be (Rich, 2026-12-22): left as it is, never cut. The lead has read them.
      const long = tooLong(markdown, live.stories ?? '')
      if (long !== null) {
        console.warn(`Their words were not added to a plan: ${long}`)
        return
      }
      try {
        const made = await tracedSource(live).commit(live.token, live.projectId, {
          baseCommit: live.base,
          message: 'What they asked for while we worked',
          changes: [{ op: 'write', path: PLAN_FILE, content: markdown }],
        })
        live.base = made.commitSha
        // m204: our own commit moves the head the round knows.
        detail(live).head = made.commitSha
        live.plan = markdown
        live.known.delete(PLAN_FILE)
        // W8 (the review's Minor 2): nor shown as it was.
        live.files = live.files.filter(
          (file) => (partAsked(file.path)?.path ?? file.path) !== PLAN_FILE,
        )
        break
      } catch (error) {
        // Someone moved main: read it again, and add their words once more on it.
        if (
          !(error instanceof PlatformRefusal) ||
          error.code !== 'SOURCE_CONFLICT' ||
          attempt > 1
        )
          throw error
        await readTree(live)
      }
    }
    d.noted = read.length
    save(live)
  }

  function next(live: Live, step: BuildStep): Outcome {
    live.run.step = step
    save(live)
    return NEXT
  }

  /**
   * Back to the pages: a failure to fix (`fix`), or their words to act on. A new try, or their
   * words, starts the step's 40 moves again; a bounce off our own check (`keepMoves`) does not,
   * so a lead that keeps failing it is bounded (Review Focus 2).
   */
  function backToPages(
    live: Live,
    last: Run['last'],
    fix: boolean,
    keepMoves = false,
  ): Outcome {
    const d = detail(live)
    live.run.step = 'pages'
    if (!keepMoves) live.run.moves = 0
    live.run.sameRefusal = null
    live.run.last = last
    if (fix) {
      d.landed = false
      // W8: what failed stays in the lead's view until a commit lands, past this one move.
      d.unfixed = last?.report ?? null
    }
    // m54: their words, after it answered: what answered is kept for a done with nothing new.
    d.answering =
      !fix && d.buildId !== null && d.releaseId !== null && d.instanceId !== null
        ? {
            base: live.base,
            buildId: d.buildId,
            releaseId: d.releaseId,
            instanceId: d.instanceId,
          }
        : null
    d.buildId = null
    d.releaseId = null
    d.instanceId = null
    save(live)
    return NEXT
  }

  /** CHECKING IT HOLDS TOGETHER: every import the server code makes exists (Decision 6). */
  async function holds(live: Live): Promise<Outcome> {
    const d = detail(live)
    const code = live.paths.filter(
      (path) =>
        /\.(m|c)?js$/.test(path) &&
        !path.startsWith('public/') &&
        !path.startsWith('node_modules/'),
    )
    const files: { path: string; content: string }[] = []
    for (const path of code) {
      const file = await source.file(live.token, live.projectId, path, live.base)
      if ('content' in file) files.push({ path, content: file.content })
    }
    if (live.stopped) return STOPPED
    const missing = importsHold(files, live.paths, live.packageJson)
    d.steps.holds = {
      note: null,
      changed: null,
      exact: missing.map((m) => `${m.path}: ${m.missing}`),
    }
    if (missing.length === 0) {
      d.buildId = null
      return next(live, 'build')
    }
    const report = [
      'Before we build, everything the server code loads must exist. These do not:',
      ...missing.map((m) => `- ${m.path} loads ${m.missing}`),
      "A relative import names its file exactly, with its extension; a package must be one package.json's dependencies already has.",
    ].join('\n')
    return backToPages(live, { kind: 'holds', report }, true, true)
  }

  /** What went wrong, in one sentence, from the platform's own words (Decision 8). */
  async function explain(live: Live, what: 'build' | 'draft', words: string[]) {
    try {
      return await askAgent(explaining, live.session!.model, { what, words })
    } catch (error) {
      if (error instanceof ModelError) return null
      throw error
    }
  }

  /** A failed build or draft: explained, counted, and either tried again or asked about. */
  async function failed(
    live: Live,
    what: 'build' | 'draft',
    words: string[],
    forLead: string[],
  ): Promise<Outcome> {
    const d = detail(live)
    live.run.tries[what] = (live.run.tries[what] ?? 0) + 1
    const explained = await explain(live, what, words)
    d.steps[what] = { note: explained?.note ?? null, changed: null, exact: words }
    if (explained !== null)
      say(live, 'we', {
        kind: 'explained',
        round: live.run.round,
        step: what,
        ...explained,
      })
    const told = explained === null ? '' : ` We told them: ${explained.sentence}`
    d.tried = [
      ...d.tried,
      {
        what,
        text: `${STEP_WORDS[what]} failed.${told} The platform said: ${words.slice(-5).join(' / ')}`,
      },
    ]
    save(live)
    if (live.stopped) return STOPPED
    if ((live.run.tries[what] ?? 0) >= TRIES)
      return needs(
        { kind: 'tries', step: what, servingBefore: await servingNow(live) },
        what === 'build' ? 'BUILD_FAILED' : 'DRAFT_FAILED',
      )
    const report = [
      `${STEP_WORDS[what]} failed. Fix it with a commit, then answer done.`,
      ...(explained === null ? [] : [`What we told the person: ${explained.sentence}`]),
      ...forLead,
      "The platform's own words:",
      ...words,
    ].join('\n')
    return backToPages(live, { kind: what, report }, true)
  }

  /**
   * F6b DECISION 9: WHAT THE BUILT MANIFEST ASKS THAT PRODUCTION HAS NOT REGISTERED, from the
   * platform's parse of it (`getSpec`) and the registration (`getLaunchRecords`), never from the
   * failure's free-text reason. `[]` when the manifest read is not the one built (the build's own
   * commit, never the round's base, which a resume reads from the tree: the review's M3), or a read
   * fails: the page says a new detail generically.
   */
  async function missingDetails(live: Live, buildId: string): Promise<string[]> {
    try {
      const [built, asked, registered] = await Promise.all([
        call(live, 'getBuild', buildId, () => builds.get(live.token, buildId)),
        call(live, 'getSpec', null, () => deps.details.asked(live.token, live.projectId)),
        call(live, 'getLaunchRecords', 'production', () =>
          deps.details.registered(live.token, live.projectId),
        ),
      ])
      if (asked.commitSha !== built.commitSha || registered === null) return []
      return asked.attributes.filter((attribute) => !registered.includes(attribute))
    } catch {
      return []
    }
  }

  /** BUILDING IT: build.succeeded for the build startBuild answered, by its id (Decision 5). */
  async function build(live: Live): Promise<Outcome> {
    const d = detail(live)
    // m54: nothing committed since it last answered: check it answers again, never build it twice.
    const answering = d.answering
    if (d.buildId === null && answering != null && answering.base === live.base) {
      d.answering = null
      // The review's Minor 4: only while that instance still serves the draft (their agent may
      // have put another there); else built afresh, never a failed try of ours.
      const listed = await call(live, 'listInstances', 'sandbox', () =>
        instances.list(live.token, live.sandbox!.environmentId),
      )
      if (live.stopped) return STOPPED
      const still = listed.find((one) => one.id === answering.instanceId)
      if (still?.serving === true && still.state === 'healthy') {
        d.buildId = answering.buildId
        d.releaseId = answering.releaseId
        d.instanceId = answering.instanceId
        return next(live, 'answers')
      }
    }
    if (d.buildId === null) {
      const ready = await streamReady(live)
      if (ready === 'refused') return needs({ kind: 'token' })
      if (ready === 'silent')
        return needs({ kind: 'unreachable', what: 'platform' }, 'PLATFORM_UNAVAILABLE')
      const base = live.base
      const started = await call(live, 'startBuild', base, () =>
        builds.start(live.token, live.projectId, base),
      )
      d.buildId = started.id
      save(live)
    } else {
      // Resumed: read the build it started, and never build that commit twice (Review Focus 3).
      await reread(live)
    }
    if (live.stopped) return STOPPED
    const buildId = d.buildId
    const outcome = await waitFor(live, () => live.builds.get(buildId), waits.buildMs)
    if (outcome === 'stopped') return STOPPED
    if (outcome === 'refused') return needs({ kind: 'token' })
    if (outcome === 'late')
      return needs({ kind: 'unreachable', what: 'platform' }, 'ROUND_BUILD_WAIT')
    if (outcome.ok) {
      d.steps.build = { note: null, changed: null, exact: null }
      d.releaseId = null
      d.instanceId = null
      return next(live, 'draft')
    }
    // F6b Decision 9: a detail UBC has not registered fails every build: stop, and never retry.
    // The failed build is forgotten (the review's M2): carried on, or carried on after a Stop, the
    // round builds anew (UBC may have agreed meanwhile), never reads this one again as a try.
    // A failure only read, never heard (no code: the review's M1), is the new detail too when the
    // built manifest asks one production has not registered: the platform fails every such build.
    const details =
      outcome.code === NOT_REGISTERED || outcome.code === null
        ? await missingDetails(live, buildId)
        : []
    if (outcome.code === NOT_REGISTERED || details.length > 0) {
      d.buildId = null
      // An earlier try's note is not this stop's (minors m100): the card says what this is.
      d.steps.build = { note: null, changed: null, exact: null }
      return needs({ kind: 'detail', details })
    }
    const log = await call(live, 'getBuildLog', buildId, () =>
      builds.log(live.token, buildId, LOG_TAIL),
    )
    const read = await call(live, 'getBuild', buildId, () =>
      builds.get(live.token, buildId),
    )
    const words = [
      ...log,
      ...(read.error === null ? [] : [read.error]),
      ...(outcome.reason === null ? [] : [outcome.reason]),
    ]
    return failed(live, 'build', words, [])
  }

  /** PUTTING IT ON THE DRAFT ADDRESS: the sandbox's instance, healthy (Decision 5). */
  async function draft(live: Live): Promise<Outcome> {
    const d = detail(live)
    const sandbox = live.sandbox!
    const buildId = d.buildId!
    // A leg that finds its release made, but no instance, follows a deploy cut before it answered.
    const resumed = d.releaseId !== null
    if (d.releaseId === null) {
      const summary = (d.account ?? d.line ?? 'The pages we wrote').slice(0, 500)
      const release = await call(live, 'createRelease', buildId, () =>
        releases.create(live.token, live.projectId, buildId, summary),
      )
      d.releaseId = release.id
      save(live)
      if (live.stopped) return STOPPED
    }
    const releaseId = d.releaseId
    if (d.instanceId === null && resumed) {
      // Minors m55: our deadline, or a restart, cut the deploy, and the platform may have made its
      // instance: one read adopts it, rather than a second instance of the same release.
      const listed = await call(live, 'listInstances', 'sandbox', () =>
        instances.list(live.token, sandbox.environmentId),
      )
      const made = listed.find(
        (one) =>
          one.releaseId === releaseId &&
          one.state !== 'gone' &&
          one.state !== 'destroying',
      )
      if (made !== undefined) {
        d.instanceId = made.id
        if (made.state === 'healthy' || made.state === 'failed')
          live.instances.set(made.id, made.state === 'healthy')
        save(live)
      }
      if (live.stopped) return STOPPED
    }
    if (d.instanceId === null) {
      const instance = await call(live, 'deploy', 'sandbox', () =>
        releases.deploy(live.token, live.projectId, releaseId),
      )
      d.instanceId = instance.id
      if (instance.state === 'healthy' || instance.state === 'failed')
        live.instances.set(instance.id, instance.state === 'healthy')
      save(live)
      // Review Focus 4: a Stop pressed while the deploy was in flight wins when it answers.
      if (live.stopped) return STOPPED
    } else await reread(live)
    const instanceId = d.instanceId
    const outcome = await waitFor(
      live,
      () => live.instances.get(instanceId),
      waits.draftMs,
    )
    if (outcome === 'stopped') return STOPPED
    if (outcome === 'refused') return needs({ kind: 'token' })
    if (outcome === 'late')
      return needs({ kind: 'unreachable', what: 'platform' }, 'ROUND_DRAFT_WAIT')
    if (outcome) {
      d.draft = { address: sandbox.url, serving: true, lastAttempt: 'healthy' }
      d.steps.draft = { note: null, changed: null, exact: null }
      return next(live, 'answers')
    }
    return draftFailed(live)
  }

  async function draftFailed(live: Live): Promise<Outcome> {
    const d = detail(live)
    const sandbox = live.sandbox!
    const incidents = await call(live, 'listIncidents', 'sandbox', () =>
      instances.incidents(live.token, sandbox.environmentId),
    )
    const incident = incidents.find((i) => i.instanceId === d.instanceId)
    const words =
      incident === undefined
        ? ['The app was put on the draft address, and did not start serving.']
        : [incident.exitReason, incident.failedCheck, incident.logTail]
    d.draft = {
      address: sandbox.url,
      serving: await servingNow(live),
      lastAttempt: 'failed',
    }
    const forLead =
      incident === undefined
        ? []
        : [
            `What the platform wrote for an agent to work from: ${incident.prompt}`,
            `What changed since it last started: ${incident.diffSinceHealthy}`,
          ]
    return failed(live, 'draft', words, forLead)
  }

  /** CHECKING IT ANSWERS: the sandbox's instance serving, and what it printed read (FE-24). */
  async function answers(live: Live): Promise<Outcome> {
    const d = detail(live)
    const sandbox = live.sandbox!
    const instanceId = d.instanceId!
    const listed = await call(live, 'listInstances', 'sandbox', () =>
      instances.list(live.token, sandbox.environmentId),
    )
    if (live.stopped) return STOPPED
    const mine = listed.find((instance) => instance.id === instanceId)
    if (mine === undefined || !mine.serving || mine.state !== 'healthy')
      return draftFailed(live)
    const output = await call(live, 'getInstanceOutput', instanceId, () =>
      instances.output(live.token, live.projectId, instanceId, OUTPUT_LINES),
    )
    if (live.stopped) return STOPPED
    if ('unavailable' in output) return draftFailed(live)
    d.steps.answers = { note: null, changed: null, exact: output.lines }
    d.draft = { address: sandbox.url, serving: true, lastAttempt: 'healthy' }
    // Their words while it built: acted on now, in the same session.
    if (heardIn(store, live.conversation.id, live.run.round).length > d.heard)
      return backToPages(live, live.run.last, false)
    // FE-37: "It started and answered" only if signing in to it starts too. A refusal is the
    // platform's to put right (the IdP refused the app's request), never the lead's.
    const signIn = await deps.signIn.starts(sandbox.url)
    record(
      live,
      'signIn',
      'sandbox',
      signIn === 'ok'
        ? null
        : signIn === 'refused'
          ? 'SIGN_IN_REFUSED'
          : 'SIGN_IN_UNKNOWN',
    )
    if (live.stopped) return STOPPED
    if (signIn === 'refused')
      return needs({ kind: 'refused', code: 'SIGN_IN_REFUSED' }, 'SIGN_IN_REFUSED')
    return { kind: 'done' }
  }

  const STEP: Record<BuildStep, (live: Live) => Promise<Outcome>> = {
    pages,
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
    for (;;) {
      if (live.stopped) return STOPPED
      const outcome = await STEP[live.run.step as BuildStep](live)
      if (outcome.kind !== 'next') return outcome
    }
  }

  /**
   * Why the platform ended this leg's session, if it did: `models_withdrawn` (FE-36: its key is refused
   * for every model), or `member_removed` (the platform's sitting 5: their person was removed from the
   * app, and their tokens on it revoked with it).
   */
  async function endedBecause(live: Live): Promise<string | null> {
    const id = live.session?.id ?? live.run.sessionIds.at(-1)
    if (id === undefined) return null
    const listed = await sessions.list(live.token, live.projectId).catch(() => [])
    return listed.find((s) => s.id === id)?.endReason ?? null
  }

  /**
   * Whether our model was narrowed away from this leg's live session (the platform's sitting 5,
   * `d061ad7`): the key lives on and refuses it alone, with the gateway's `403`. That is a
   * withdrawal as FE-36's was, never an administrator's wait.
   */
  async function narrowedAway(live: Live): Promise<boolean> {
    const id = live.session?.id ?? live.run.sessionIds.at(-1)
    const model = live.run.model
    if (id === undefined || model === null) return false
    const listed = await sessions.list(live.token, live.projectId).catch(() => [])
    const mine = listed.find((s) => s.id === id)
    return mine !== undefined && !mine.models.includes(model)
  }

  /** What a refusal nobody in the round answered means for the person. */
  async function fromError(live: Live, error: unknown): Promise<Ending> {
    // m144: a write refused for want of its conversation is no problem of anyone's.
    if (gone(live)) return STOPPED
    if (error instanceof ModelError) {
      const why = error.code === 'MODEL_KEY_REFUSED' ? await endedBecause(live) : null
      if (why === 'models_withdrawn')
        // FE-36: the platform ended it (the app's data rose to a level its model may not serve).
        // Rich: stop and ask first; Carry on starts a new session, on what the app now allows.
        return needs({ kind: 'withdrawn' })
      // The platform's sitting 5: their person was removed from the app, and the token went with it.
      if (why === 'member_removed') return needs({ kind: 'token' })
      // The platform's sitting 5: it narrows the key instead, and our model alone is refused. The
      // same withdrawal, renewed once like it (a new session that still lists it carries on).
      if (error.code === 'MODEL_NOT_AVAILABLE' && (await narrowedAway(live)))
        return needs({ kind: 'withdrawn' })
      // m126: a start the platform refused for the month states its limit, read fresh: the month,
      // never the checkpoint a cached budget read would make of it. Its reset, or the read's when
      // it names none (a spent month says when it comes back).
      if (error.code === 'MODEL_BUDGET_EXHAUSTED' && error.limit !== null)
        return needs(
          {
            kind: 'month',
            resetsAt:
              error.limit.resetsAt ??
              (await sessions.budget(live.token).catch(() => undefined))?.resetsAt ??
              null,
          },
          'MODEL_BUDGET_EXHAUSTED',
          error.requestId,
        )
      if (error.code === 'MODEL_BUDGET_EXHAUSTED' || error.code === 'MODEL_KEY_REFUSED') {
        // The gateway's 429 is the session's cap or the month alike; an expired key is the
        // session's clock. The budget says which (Decision 9).
        const budget = await sessions.budget(live.token).catch(() => undefined)
        if (
          budget?.remainingUsd !== null &&
          budget !== undefined &&
          budget.remainingUsd <= 0
        )
          return needs(
            { kind: 'month', resetsAt: budget.resetsAt },
            'MODEL_BUDGET_EXHAUSTED',
            error.requestId,
          )
        return needs({
          kind: 'checkpoint',
          capUsd: SESSION.capUsd,
          monthLeftUsd: budget?.remainingUsd ?? null,
        })
      }
      if (error.code === 'MODEL_UNREACHABLE')
        return needs(
          { kind: 'unreachable', what: 'model' },
          error.code,
          error.requestId,
          null,
          error.fallback !== null,
        )
      // Carry on re-asks, as from unreachable: a stall is never asked again by itself.
      const smaller = error.fallback === true
      if (error.code === 'MODEL_STALLED')
        return needs({ kind: 'stalled', why: 'quiet', smaller }, error.code)
      if (error.code === 'MODEL_TOO_LONG')
        return needs({ kind: 'stalled', why: 'ceiling', smaller }, error.code)
      return needs(
        { kind: 'refused', code: error.code },
        error.code,
        error.requestId,
        error.reason,
      )
    }
    if (error instanceof PlatformRefusal) {
      if (error.status === 401) return needs({ kind: 'token' })
      if (error.code === 'PLATFORM_UNAVAILABLE')
        return needs(
          { kind: 'unreachable', what: 'platform' },
          error.code,
          error.requestId,
        )
      return needs({ kind: 'refused', code: error.code }, error.code, error.requestId)
    }
    if (error instanceof Refused)
      return needs({ kind: 'refused', code: error.code }, error.code)
    console.error(error)
    return needs({ kind: 'refused', code: 'INTERNAL' }, 'INTERNAL')
  }

  /**
   * NEITHER MODEL CAN BE REACHED, SO WE PAUSE AND TRY AGAIN OURSELVES (Rich, 2026-12-21). At a try of
   * ours that no model has answered, the platform away, or a model that takes the request and says
   * nothing, is the same wait: it is not over. An answer that began and broke off is no wait: a model
   * was reached, and each try would pay for it again.
   */
  const isAway = (live: Live, { needs: what, brokeOff }: NeedsThem) =>
    !brokeOff &&
    ((what.kind === 'unreachable' && (what.what === 'model' || live.trying)) ||
      (what.kind === 'stalled' && live.trying))

  /** The wait, kept with the round: true while we go on trying. One problem, however many tries. */
  function away(live: Live, final: NeedsThem): boolean {
    const d = detail(live)
    const now = deps.now()
    const wait = d.away ?? { since: now.toISOString(), tries: 0 }
    const resumes = now.getTime() - Date.parse(wait.since) < (waits.awayMs ?? AWAY_MS)
    d.needs = {
      kind: 'unreachable',
      what: 'model',
      ...(resumes ? { resumes } : {}),
    }
    if (d.reference === null && final.code !== null)
      d.reference = reference(live, final.code, final.requestId, final.reason)
    d.away = resumes ? { ...wait, tries: wait.tries + 1 } : null
    return resumes
  }

  /**
   * THE NEXT TRY: the round itself, from the move it met, as Carry on would, with nothing pressed. It
   * holds its app all the while, as any round that waits does, so nothing in the line is jumped.
   */
  function tryLater(live: Live) {
    const tries = detail(live).away?.tries ?? 1
    live.again = setTimeout(
      () => {
        live.again = null
        try {
          const id = live.conversation.id
          if (lives.get(id) !== live || live.running || live.stopped || gone(live)) return
          if (hub.busy(id)) return tryLater(live)
          begin(live, true)
        } catch (error) {
          // Never lost without a word: they were told we would carry on.
          console.error(error)
        }
      },
      againIn(tries, waits.againMs),
    )
    live.again.unref()
  }

  const noLater = (live: Live) => {
    if (live.again !== null) clearTimeout(live.again)
    live.again = null
  }

  /** How a leg ends: saved, said, and the conversation moved, all at once. */
  async function end(live: Live, ending: Ending) {
    const d = detail(live)
    closeWatch(live)
    if (gone(live)) {
      // m144: its session ended (Stop's, already), and nothing saved, said or moved.
      await endSession(live)
      live.running = false
      lives.delete(live.conversation.id)
      return
    }
    // Stop wins over anything but a round already built (Review Focus 4).
    const final = live.stopped && ending.kind !== 'done' ? STOPPED : ending
    if (final.kind === 'done' || final.kind === 'stopped') await endSession(live)
    let state: ConversationState = 'building'
    switch (final.kind) {
      case 'done':
        live.run.status = 'done'
        if (d.cannot !== null) {
          d.needs = { kind: 'cannot', what: d.cannot }
          d.reference = reference(live, 'DEPENDENCY_NOT_INSTALLABLE')
        }
        say(live, 'we', {
          kind: 'built',
          round: live.run.round,
          line: d.line,
          cannot: d.cannot,
        })
        state = 'built'
        break
      case 'paused':
        live.run.status = 'paused'
        state = 'paused'
        break
      case 'stopped':
        live.run.status = 'stopped'
        break
      case 'needs':
        live.run.status = 'needs-you'
        if (isAway(live, final)) {
          if (away(live, final)) tryLater(live)
          break
        }
        d.away = null
        d.needs = final.needs
        d.reference =
          final.code === null
            ? null
            : reference(live, final.code, final.requestId, final.reason)
        if (final.needs.kind === 'token') deps.tokens.drop(live.conversation.id)
        break
    }
    store.saveRun(live.run)
    live.running = false
    publishState(hub, store, store.setState(live.conversation.id, state))
    // Minors m58: a round built or stopped is forgotten here (what it read, its files): a Carry on
    // or the next round reads afresh from what was saved.
    if (
      (final.kind === 'done' || final.kind === 'stopped') &&
      lives.get(live.conversation.id) === live
    )
      lives.delete(live.conversation.id)
    // m18: built, the cost is read once more: the last answers can fall inside the 5 s between
    // reads, and nothing reads it after the round. After `done` is said, so it never waits on it
    // (the review).
    if (final.kind === 'done') void refreshCost(live, true)
  }

  /** One leg of a round, as one piece of work: from a start, a Carry on, or an answer. */
  function begin(live: Live, trying = false) {
    noLater(live)
    live.running = true
    live.trying = trying
    // A try of our own changes nothing they read until a model answers it (`working`).
    if (!trying) {
      live.run.status = 'working'
      store.saveRun(live.run)
      publishState(hub, store, store.setState(live.conversation.id, 'building'))
    }
    work.run(live.conversation, null, async () => {
      try {
        let ending: Ending
        try {
          ending = await steps(live)
        } catch (error) {
          ending = await fromError(live, error)
        }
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
          await endSession(live)
          try {
            ending = await steps(live)
          } catch (error) {
            ending = await fromError(live, error)
          } finally {
            live.renewing = null
          }
        }
        await end(live, ending)
      } finally {
        live.running = false
        live.trying = false
      }
      return undefined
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
      const run = newRun(store, conversation, 'working')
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
      closeWatch(live)
      live.token = token
      live.stopped = false
      live.refused = false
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
          // Its $2 is used, or the platform ended it: the next is started because they said so.
          void endSession(live)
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
        if (live !== undefined && live.run.id === run.id) resumeIfAnswered(live)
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

    interruptedOnBoot() {
      for (const run of store.runsIn(['working', 'paused'])) {
        // A restart under its work: a problem of ours, said with a reference (m12).
        const detail = run.detail === null ? null : { ...run.detail, forgotten: false }
        store.saveRun({ ...run, status: 'interrupted', detail })
        store.setState(run.conversationId, 'building')
      }
      // Waiting for our models, and we were to carry on by ourselves: we hold no token now, so nothing is
      // promised. As a refused token's: a page that watched it hands one over and carries on, with no
      // press (building.tsx); one opened later offers Carry on, with nothing of ours to report.
      for (const run of store.runsIn(['needs-you'])) {
        const kept = run.detail
        if (kept?.needs?.kind !== 'unreachable' || kept.needs.resumes !== true) continue
        store.saveRun({
          ...run,
          detail: { ...kept, needs: { kind: 'token' }, reference: null, away: null },
        })
      }
      // Minors m56: one still `agreed` never reached its round (a crash between the Yes and its
      // start), so it held its app with no way out: interrupted, as one that reached the front of
      // the line with no token (no work was under way), so Carry on starts it.
      for (const conversation of store.agreedConversations()) {
        const run = newRun(store, conversation, 'interrupted')
        store.saveRun({
          ...run,
          detail: { ...(run.detail ?? structuredClone(NO_DETAIL)), forgotten: true },
        })
        store.setState(conversation.id, 'building')
      }
    },

    withoutToken(conversation) {
      const saved = store.latestRun(conversation.id)
      const run =
        saved?.status === 'stopped' ? saved : newRun(store, conversation, 'interrupted')
      // No work was under way (m12): nothing of ours to report.
      const detail = { ...(run.detail ?? structuredClone(NO_DETAIL)), forgotten: true }
      store.saveRun({ ...run, status: 'interrupted', detail })
      publishState(hub, store, store.setState(conversation.id, 'building'))
    },
  }
}
