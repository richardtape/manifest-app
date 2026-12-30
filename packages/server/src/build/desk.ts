import { randomUUID } from 'node:crypto'
import { heardIn } from '../api/round-state.js'
import { unionOf } from '../api/sensitive.js'
import type { Desk, Saved, Touched } from '../builders/builder.js'
import { CommitRefused, PlatformRefusal } from '../platform/refusal.js'
import type { Change, Committed, Sent, Source } from '../platform/source.js'
import type { Store } from '../store/db.js'
import { CREDENTIAL } from '../store/runs.js'
import { LOCK_FILE } from '../platform/optional.js'
import {
  filesRefused,
  nameRefused,
  parsed,
  pathRefused,
  requestRefused,
} from './checks/files.js'
import { keptRefused } from './checks/lockfile.js'
import {
  newStaff,
  ownersRefused,
  PUIDS_UNREADABLE,
  STAFF_FILE,
  staffEmails,
  staffPuids,
  staffRefused,
} from './checks/staff.js'
import { askRefused, saidRefused } from './checks/words.js'
import { deskRooms } from './desk-rooms.js'
import type { Rounding } from './round/context.js'
import { codeOf } from './round/endings.js'
import { detail, type Live } from './round/live.js'
import type { pieces } from './round/piece.js'
import type { modelSessions } from './session.js'

/** What a builder can put right itself, each in a few words; anything else is thrown. */
const ANSWERABLE: Record<string, string> = {
  SOURCE_SECRET_DETECTED: 'a value shaped like a secret is in a file or the message',
  SOURCE_PATH_CONFLICT:
    'a path is written twice, or where a directory or another file is',
  SOURCE_PATH_NOT_FOUND: 'a file it deletes is not there',
  SOURCE_PATH_ESCAPE: "a path leaves the app's files",
  SOURCE_NOTHING_TO_COMMIT: 'these changes leave every file as it was',
  REQUEST_INVALID: 'a path or a change is not allowed',
  REQUEST_BODY_TOO_LARGE: 'too much in one commit: split it',
}

const STOPPED = 'they stopped the work: start nothing more, and end it here'
const CLOSED = 'this part of the work has closed: nothing more of it is taken'

/** What a round lends its builder, whichever it is (`Desk`), and the source its commits go through. */
export function desks(
  r: Rounding,
  parts: {
    piece: Pick<ReturnType<typeof pieces>, 'theirWords'>
    sessions: Pick<ReturnType<typeof modelSessions>, 'modelAnswered'>
    waits: { hasRoom(live: Live): void }
  },
) {
  const { deps, source, gone, publish, save, record, traced, builderOf } = r
  const { store, members } = deps
  const { theirWords } = parts.piece

  /** The source a builder commits through: each createCommit traced by what it was made on. */
  function tracedSource(live: Live): Source {
    return {
      ...source,
      // Each file a read asks for, by its path and never its content (sitting 6: a lead that read in a
      // loop until the move limit, and the trace could not say what it read).
      async file(token, projectId, path, ref, encoding) {
        let code: string | null = null
        try {
          return await source.file(token, projectId, path, ref, encoding)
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

  /** A commit landed: the round learns what it changed, so `paths()` and `packageJson()` follow. */
  function wrote(
    live: Live,
    changes: Change[],
    told: string,
    shown: readonly Touched[] = changes,
  ) {
    const d = detail(live)
    for (const change of changes) {
      if (change.path === STAFF_FILE && live.staffFile !== null)
        live.staffFile = change.op === 'write' ? change.content : null
      if (change.op === 'delete') {
        live.paths = live.paths.filter((path) => path !== change.path)
        continue
      }
      if (!live.paths.includes(change.path)) live.paths = [...live.paths, change.path]
      if (change.path === 'package.json') live.packageJson = parsed(change.content)
    }
    d.landed = true
    d.unfixed = null
    d.head = live.base
    // Each commit's own account, then its files, in order (Rich: behind the
    // disclosure, next to the files).
    const account = told.trim()
    d.steps.pages = {
      note: null,
      changed: null,
      exact: [...(d.steps.pages?.exact ?? []), account, ...shown.map((c) => c.path)],
    }
    // W8: and for the builder, kept with the run (its last move is one move's alone).
    d.committed = [
      ...(d.committed ?? []),
      { sha: live.base, account, changes: shown.map(({ op, path }) => ({ op, path })) },
    ]
  }

  /** The desk of one leg: it reads the round as it is each time, never as it was. */
  function deskFor(live: Live): Desk {
    const d = detail(live)
    const from = tracedSource(live)
    const { token, projectId } = live
    const { mayAddPackages } = builderOf(live)
    /** This leg's own: the next one's desk is another, and this one stays shut. */
    const lent: NonNullable<Live['lent']> = { shut: null, opening: null }
    live.lent = lent
    const rooms = deskRooms(deps.rooms, live, lent, () => parts.waits.hasRoom(live))

    /** What a commit refused, or not known to have landed, comes to; anything else is thrown. */
    function notMade(
      error: unknown,
      changes: Change[],
      { account, lost }: Parameters<Desk['save']>[1],
    ): Saved {
      if (error instanceof CommitRefused)
        return {
          refused: [
            `The platform refused this commit, and nothing was written (${error.code}):`,
            ...error.details.map(
              (one) => `- ${one.path}: ${one.code}${one.hint ? `. ${one.hint}` : ''}`,
            ),
          ].join('\n'),
          code: error.code,
        }
      if (!(error instanceof PlatformRefusal)) throw error
      if (error.code === 'SOURCE_CONFLICT') return { moved: true }
      // m204: the head moved since the round last knew it, and every file is as this commit
      // writes it: a commit of ours landed with its answer lost (or someone made the same).
      if (
        error.code === 'SOURCE_NOTHING_TO_COMMIT' &&
        d.head !== undefined &&
        live.base !== d.head
      ) {
        wrote(live, changes, account, lost)
        return { already: true }
      }
      if (ANSWERABLE[error.code] === undefined) throw error
      return {
        refused: `The platform refused this commit, and nothing was written (${error.code}): ${ANSWERABLE[error.code]}.`,
        code: error.code,
      }
    }

    const readAt = (path: string, commit: string) =>
      from.file(token, projectId, path, commit)
    async function bytesAt(path: string, commit: string) {
      const file = await from.file(token, projectId, path, commit, 'base64')
      return 'content' in file ? { bytes: Buffer.from(file.content, 'base64') } : file
    }

    const desk: Desk = {
      run: live.run.id,
      base: () => live.base,
      paths: () => live.paths,
      packageJson: () => live.packageJson,
      read: (path) => readAt(path, live.base),
      bytes: (path) => bytesAt(path, live.base),

      check: (changes, { line, account }, own) =>
        filesRefused(changes, { paths: live.paths }, live.packageJson, mayAddPackages) ??
        nameRefused(changes, live.slug) ??
        own?.() ??
        saidRefused('line', line) ??
        saidRefused('account', account) ??
        desk.mayBeStaff(staffEmails(changes)) ??
        (staffPuids(changes) === null ? PUIDS_UNREADABLE : null),

      async save(changes, said) {
        const { message, line, account } = said
        // All that is read for this save, and what it is made on, is one commit's.
        const base = live.base
        if (lent.shut !== null) return { refused: CLOSED, code: 'CLOSED' }
        if (live.stopped) return { refused: STOPPED, code: 'STOPPED' }
        // The message counts in the request's size, and only here do we have it.
        const why =
          desk.check(changes, { line, account }) ?? requestRefused(changes, message)
        if (why !== null) return { refused: why, code: why }
        // It is shown as what changed: nothing a commit of a builder's could not have.
        const odd = said.lost?.map(({ path }) => pathRefused(path, mayAddPackages))
        const whyOdd = odd?.find((one) => one !== null)
        if (whyOdd != null) return { refused: whyOdd, code: whyOdd }
        // MOMENT 6'S LINE NOW (the whole-branch review's I1): the builder's own, for the commit
        // it is making, checked with it; done's replaces it.
        d.line = line
        save(live)
        // Here and not in `check`, which cannot wait for the platform's answer.
        const owners = await ownersRefused(changes, {
          packageJson: live.packageJson,
          staffFile: () => readAt(STAFF_FILE, base),
          instructor: () => desk.instructor(),
        })
        if (owners !== null) return { refused: owners, code: owners }
        // And what the app's lockfile has, which is the platform's to answer too.
        if (changes.some(({ path }) => path === LOCK_FILE)) {
          const kept = await keptRefused(changes, () => bytesAt(LOCK_FILE, base))
          if (kept !== null) return { refused: kept, code: kept }
          // Stopped while it was read. A commit of packages is not yet under way.
          if (live.stopped) return { refused: STOPPED, code: 'STOPPED' }
        }
        // The leg may have closed while we asked.
        if (lent.shut !== null) return { refused: CLOSED, code: 'CLOSED' }
        let made: Committed
        try {
          made = await from.commit(token, projectId, {
            baseCommit: base,
            message,
            changes,
          })
        } catch (error) {
          return notMade(error, changes, said)
        }
        live.base = made.commitSha
        wrote(live, changes, account)
        return { saved: made.commitSha, changed: made.changed, warnings: made.warnings }
      },

      say(line) {
        // Stopped: what they read is that it stopped, and nothing more is said. Closed: how it ended.
        if (live.stopped || lent.shut !== null) return null
        const why = saidRefused('line', line)
        if (why === null) {
          d.line = line
          save(live)
        }
        return why
      },
      ask(ask, fallback, secret) {
        const refused =
          lent.shut !== null
            ? CLOSED
            : live.stopped
              ? STOPPED
              : askRefused(ask, fallback, secret)
        if (refused !== null) return { refused }
        const goOnWith = secret === null ? fallback : null
        store.addQuestion({
          id: randomUUID(),
          runId: live.run.id,
          conversationId: live.conversation.id,
          ask,
          fallback: goOnWith,
          secret,
        })
        publish(live)
        return goOnWith === null ? 'wait' : { goOnWith }
      },
      messages: () =>
        heardIn(store, live.conversation.id, live.run.round).map(({ text }) => ({
          text,
        })),
      asked: () =>
        store.listQuestions(live.run.id).map((q) => ({
          ask: q.ask,
          wentWith:
            q.secret !== null
              ? q.answered
                ? 'set where the app reads it'
                : null
              : q.answer,
        })),

      mayBeStaff: (emails) =>
        staffRefused(newStaff(emails, live.staffFile), theirWords(live)),
      instructor: () => members.instructor(token, projectId, live.conversation.personId),

      standing: () => ({
        landed: d.landed,
        committed: d.committed ?? [],
        tries: {
          build: live.run.tries['build'] ?? 0,
          draft: live.run.tries['draft'] ?? 0,
          conflict: live.run.tries['conflict'] ?? 0,
        },
      }),
      kept: () => ({
        moves: live.run.moves,
        last: live.run.last,
        sameRefusal: live.run.sameRefusal,
        heard: d.heard,
      }),
      keep(kept, done) {
        if (lent.shut === 'closed') return
        live.run.moves = kept.moves
        live.run.last = kept.last
        live.run.sameRefusal = kept.sameRefusal
        d.heard = heardOf(store, live, kept.heard)
        // Nothing landed is nothing done, as the round takes `Went`'s; nor is it once stopped or closing.
        const over = live.stopped || lent.shut !== null
        if (done !== undefined && d.landed && !over) said(live, done)
        save(live)
      },
      memory: () => live.memory,
      remember(what) {
        if (lent.shut !== 'closed') live.memory = what
      },

      get model() {
        if (live.session === null) throw new Error('the model session has ended')
        const { key, baseUrl, model: client } = live.session
        return { name: live.run.model ?? '', key, baseUrl, client }
      },
      modelAnswered(answer) {
        if (lent.shut !== 'closed' && !gone(live))
          parts.sessions.modelAnswered(live, answer)
      },
      rooms: () => rooms,
      place: () => store.getRun(live.run.id)?.place ?? null,
      keepPlace(place) {
        if (CREDENTIAL.test(place))
          throw new Error('a place may never carry a credential')
        // Nothing the person sees: no frame is sent.
        if (lent.shut !== 'closed' && !gone(live)) store.keepPlace(live.run.id, place)
      },
      trace(entry) {
        if (lent.shut !== 'closed') traced(live, entry)
      },
      stopped: () => live.stopped,
    }
    return desk
  }

  return { tracedSource, deskFor }
}

/**
 * How many of their words a builder says it has read: never more than there are, or the next would
 * count as read before it came; and never fewer than it had read.
 */
export function heardOf(store: Store, live: Live, heard: number): number {
  const there = heardIn(store, live.conversation.id, live.run.round).length
  return Math.max(detail(live).heard, Math.min(heard, there))
}

/**
 * What a finished piece of writing says of itself: the one place its words reach the person by, so
 * they are checked here, whoever the builder is. A refused line leaves the last one shown; a refused
 * account gives way to the last landed commit's, which was checked, or to what was there; a refused
 * `cannot` is dropped. A thing we could not do stays said, once it is.
 */
export function said(
  live: Live,
  done: { line?: string; account: string; cannot: string | null },
) {
  const d = detail(live)
  const { line, account, cannot } = done
  if (line !== undefined && saidRefused('line', line) === null) d.line = line
  if (saidRefused('account', account) === null) d.account = account.trim()
  else d.account = d.committed?.at(-1)?.account ?? d.account
  if (cannot === null) return
  if (saidRefused('cannot', cannot) === null) d.cannot = cannot
  else console.warn('What a builder could not do was in words we do not show: left out.')
}
