import { HEADINGS, type Plan } from '../../agents/plan.js'
import { intakeOf, listTalkOf } from '../../api/intake-state.js'
import { pieceOf } from '../../api/piece-state.js'
import { exitIncidentIn } from '../../keeping/happenings.js'
import type { Rounding } from './context.js'
import type { Live } from './live.js'

/**
 * F4: the agreed change: their words, and the plan's parts that changed, as they now read; m167:
 * from *[Take it out]*, the attribute it stops asking UBC for, by its name (else null). `lines`:
 * the lines of docs/stories.md it altered, as they now read, and those it took out.
 */
export interface Changed {
  asked: string[]
  parts: string[]
  lines: string[]
  attribute: string | null
}

/**
 * F4: a fix of ours, when the app did not start on the trying-out address, or (F5 Decision 13)
 * on the live address: what the platform recorded there, or none, and why (`high`: the record of
 * an app whose data is `high` or `very-high` is the person's alone).
 */
export interface Fix {
  environment: 'staging' | 'production'
  incident: {
    exitReason: string
    failedCheck: string
    logTail: string
    prompt: string
    diffSinceHealthy: string
  } | null
  unread: 'high' | 'missing' | null
  /**
   * F5 Task 7: a dry run on the live setup that signed nobody in, as the page read it: what the
   * app answered at its sign-in address (null when no sign-in completed), and the details asked
   * for and carried. No incident: it left none. Null for an incident's fix.
   */
  dryRun: {
    signInStatus: number | null
    attributesReleased: string[]
    attributesAsked: string[]
  } | null
  /**
   * F6 Decision 9: the live address stopped answering between these two moments, by our own
   * watch. No incident: the platform did not see it (FE-4). Null for any other fix.
   */
  outage: { from: string; to: string } | null
  /**
   * M280: a test with everyone at once on the trying-out address that didn't keep up: the platform's reason, in its
   * words. No incident: it left none. Null for any other fix.
   */
  loadRehearsal: { reason: string } | null
}

/** What a round is for, and what they said of it. */
export function pieces(r: Rounding) {
  const { deps, current, call } = r
  const { store, instances } = deps

  /**
   * F4 DECISION 9: WHAT THIS ROUND IS FOR, IN THE LEAD'S VIEW: the agreed change (their words, and
   * the plan's parts it changed, as they now read), or the fix (the incident where it happened,
   * trying-out's or the live address's, as our token may read it). An incident refused to our token (an app whose data is high or very-high) is said as that, and never
   * read another way: the person's own reading of it never reaches us (S1).
   */
  async function pieceFor(live: Live, plan: Plan | undefined) {
    const piece = pieceOf(store, live.conversation.id)
    if (piece.kind === 'change')
      live.change = {
        asked: piece.asked,
        parts: [
          ...(plan?.changed ?? []).map((row) => `${HEADINGS[row]}: ${plan![row]}`),
          ...(plan?.detailChanged === true
            ? ['In detail: read it in docs/plan.md, under that heading']
            : []),
        ],
        lines: [
          ...(plan?.stories ?? [])
            .filter(({ id }) => plan?.storyMarks?.changed.includes(id))
            .map(({ id, text }) => `${id}. ${text}`),
          ...(plan?.storyMarks?.removed ?? []).map((text) => `Taken out: ${text}`),
        ],
        attribute: piece.attribute,
      }
    // F5 Task 7: a dry run's fix carries what it saw, and left no incident to read.
    if (piece.kind === 'fix' && piece.dryRun !== null && live.fix === null) {
      const { signInStatus, attributesReleased, attributesAsked } = piece.dryRun
      live.fix = {
        environment: 'production',
        incident: null,
        unread: null,
        dryRun: { signInStatus, attributesReleased, attributesAsked },
        outage: null,
        loadRehearsal: null,
      }
    }
    // M280: a load rehearsal's fix carries the platform's reason, and left no incident to read.
    if (piece.kind === 'fix' && piece.loadRehearsal !== null && live.fix === null) {
      live.fix = {
        environment: 'staging',
        incident: null,
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: { reason: piece.loadRehearsal.reason },
      }
    }
    // F6 Decision 9: the live address stopped answering, and its output is never ours to read
    // (§14): the lead looks in the code. Minors m198: since A1 a live member that stops has an
    // Incident; one heard in the outage's window is read, as an incident's fix reads its own.
    if (piece.kind === 'fix' && piece.outage !== null && live.fix === null) {
      const exitId = exitIncidentIn(store.historyOf(live.projectId), piece.outage)
      // The review's Minor 9: a record we could not read is none, as before m198: never a stop.
      const read =
        exitId === null
          ? undefined
          : await call(live, 'listIncidents', 'production', () =>
              instances.incident(live.token, live.projectId, 'production', exitId),
            ).catch(() => undefined)
      live.fix = {
        environment: 'production',
        incident:
          read === undefined || read === 'high'
            ? null
            : {
                exitReason: read.exitReason,
                failedCheck: read.failedCheck,
                logTail: read.logTail,
                prompt: read.prompt,
                diffSinceHealthy: read.diffSinceHealthy,
              },
        unread: read === 'high' ? 'high' : null,
        dryRun: null,
        outage: piece.outage,
        loadRehearsal: null,
      }
    }
    if (piece.kind === 'fix' && piece.incidentId !== null && live.fix === null) {
      const incidentId = piece.incidentId
      // Where it did not start: F4's fixes were all the trying-out address's (F5 Decision 13).
      const environment = piece.environment ?? 'staging'
      const read = await call(live, 'listIncidents', environment, () =>
        instances.incident(live.token, live.projectId, environment, incidentId),
      )
      live.fix =
        read === 'high'
          ? {
              environment,
              incident: null,
              unread: 'high',
              dryRun: null,
              outage: null,
              loadRehearsal: null,
            }
          : read === undefined
            ? {
                environment,
                incident: null,
                unread: 'missing',
                dryRun: null,
                outage: null,
                loadRehearsal: null,
              }
            : {
                dryRun: null,
                outage: null,
                loadRehearsal: null,
                environment,
                incident: {
                  exitReason: read.exitReason,
                  failedCheck: read.failedCheck,
                  logTail: read.logTail,
                  prompt: read.prompt,
                  diffSinceHealthy: read.diffSinceHealthy,
                },
                unread: null,
              }
    }
  }

  function agreedAnswers(live: Live): Record<string, string> {
    let answers: Record<string, string> = {}
    for (const { body } of store.listMessages(live.conversation.id)) {
      const said = body as { kind: string; answers?: Record<string, string> }
      if (said.kind === 'agreed' && said.answers !== undefined) answers = said.answers
    }
    return answers
  }

  /** Decision 13: whose emails may be staff. Their description, answers, lines of the list, messages. */
  function theirWords(live: Live): string[] {
    const { wrong, kept } = listTalkOf(store, live.conversation.id)
    const words = [
      current(live).description,
      ...Object.values(intakeOf(store, live.conversation.id).answers),
      ...wrong,
      ...kept.map(({ text }) => text),
    ]
    for (const { from, body } of store.listMessages(live.conversation.id)) {
      if (from !== 'person') continue
      const said = body as {
        kind: string
        text?: unknown
        answers?: Record<string, string>
      }
      if (typeof said.text === 'string') words.push(said.text)
      if (said.kind === 'agreed' && said.answers !== undefined)
        words.push(...Object.values(said.answers))
    }
    return words
  }

  return { pieceFor, agreedAnswers, theirWords }
}
