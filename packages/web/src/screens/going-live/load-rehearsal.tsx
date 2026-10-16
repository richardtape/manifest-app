import type { Schemas } from '@manifest/contract'
import { Button, Card } from '@manifest-app/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf, refusedLine } from '../../platform/refusal.js'
import { navigate } from '../../router.js'
import { words } from '../../words.js'
import { PressNotice } from '../change/notice.js'
import { pressFailed, type Notice } from '../change/press.js'
import { mintRequest } from '../making/token.js'
import { StepUpCard } from '../trying-out/parts.js'
import type { Five, Row } from './checklist.js'
import { RowView } from './row.js'

const r = words.goingLive.rows
const o = words.goingLive.owners
const t = words.goingLive.loadRehearsal
const d = words.goingLive.dryRun

/** How often a run under way is read when its answer names no `pollAfterSeconds` (it always does while it runs). */
export const LOAD_POLL_S = 10
/** The platform's reason, handed to our server for the agent: one line, as much as our server keeps (m280's R6). */
const REASON = 500
/** For the agent alone (never shown), when a run that didn't keep up measured nothing: never a blank our server refuses. */
const NO_REASON = 'no reason was recorded'

/**
 * The platform's answers that mean the page's reading is out of date: nothing on trying-out now, or an app whose
 * audience no longer asks for one. The page reads again.
 */
const READ_AGAIN = new Set(['REHEARSAL_NO_CANDIDATE', 'LOAD_REHEARSAL_NOT_NEEDED'])

/**
 * M280, A TEST WITH EVERYONE AT ONCE — ITS ROW, pure (the platform's load rehearsal; Rich's words of 2026-10-16, manifest
 * `c3c25955`), read from the checklist item alone, as the dry run's is (R1). Since B's Task 6 a large course's or a
 * public app's item is `unmet` until a run of the version on trying-out passes:
 * - nothing on trying-out: not yet, once a version is there;
 * - a version there, not yet passed: needs you, theirs to start;
 * - passed: done.
 *
 * Keyed on `state` and a candidate, never on `why` (FE-9): a run under way is read from `listLoadRehearsals` (R2), by
 * the press, and for the bands by `loadUnderWay` (m283): working then, as the press draws it, and nothing to press.
 */
export function loadRehearsalRow(
  item: Schemas['LaunchReadinessItem'],
  candidate: boolean,
  underWay = false,
): Row {
  const row = (state: Five, said: string, action: Row['action'] = null): Row => ({
    id: item.id,
    state,
    owner: o.youAboutTen,
    name: r.loadRehearsal.name,
    words: said,
    address: null,
    when: null,
    action,
    apart: false,
  })
  if (item.state === 'not_built')
    return { ...row('notyet', r.notTracked), owner: o.nobody }
  if (item.state === 'met') return row('steady', r.loadRehearsal.met)
  if (!candidate) return row('notyet', r.once)
  return underWay
    ? row('working', t.running)
    : row('attention', r.loadRehearsal.yours, 'load-rehearsal')
}

/**
 * m283: WHETHER THE APP'S TEST WITH EVERYONE AT ONCE IS UNDER WAY, for the bands that read the checklist alone (the
 * Overview's and *Your apps*'), so its ten minutes raise no need of theirs. Asked only when its row would need them
 * (unmet, a version on trying-out), from `listLoadRehearsals`' newest, as the press finds one (R2). Lost alone: a
 * read refused, or unanswered within the client's read deadline (`READ_TIMEOUT_MS`, which the page waits for), is no
 * run, the need as before; signed out is the shell's.
 */
export async function loadUnderWay(
  platform: Pick<Platform, 'listLoadRehearsals'>,
  projectId: string,
  readiness: Schemas['LaunchReadiness'],
): Promise<boolean> {
  const theirs =
    readiness.candidateReleaseId !== null &&
    readiness.items.some((i) => i.id === 'load-rehearsal' && i.state === 'unmet')
  if (!theirs) return false
  try {
    return (
      (await platform.listLoadRehearsals(projectId)).loadRehearsals[0]?.state ===
      'running'
    )
  } catch (error) {
    const refusal = refusalOf(error)
    if (refusal.kind === 'signed-out') throw error
    if (refusal.kind === 'refused') console.warn(refusedLine(refusal))
    return false
  }
}

type Phase =
  /** The row as the page read it; `said`, a line of ours about the last press. */
  | { at: 'offer'; said: string | null }
  /** Pressed, or a run under way found: read at its own pollAfterSeconds until it ends (R3). */
  | { at: 'running' }
  /** How it ended, each for the version it ran on (`on`: m23), so a reading naming another gives way to the offer. */
  | { at: 'passed'; on: string }
  /** It didn't keep up: what it measured, for *[Fix it]*. */
  | { at: 'failed'; run: Schemas['LoadRehearsal']; on: string }
  | { at: 'step-up' }

const OFFER: Phase = { at: 'offer', said: null }

/**
 * A RUN UNDER WAY, OR HOW IT ENDED, PER APP, IN THIS PAGE'S MEMORY (R4, as the dry run's): *"You can leave: it carries
 * on."* is true of the platform, and here of its reads too. The row they come back to reads it, and never offers a
 * second run beside the first. Never browser storage: a reload forgets how it ended (m284), and finds a run still under
 * way again (`looked`).
 */
type Held = {
  phase: Phase
  /** The rows drawn now, told each change. */
  heard: Set<(phase: Phase) => void>
  /** The run's reads, which go on when the row is not drawn. */
  poll: ReturnType<typeof setInterval> | undefined
  /** Whether a run under way was looked for since this page began (R2): once. */
  looked: boolean
}
const held = new Map<string, Held>()

function heldFor(projectId: string): Held {
  let h = held.get(projectId)
  if (h === undefined) {
    h = { phase: OFFER, heard: new Set(), poll: undefined, looked: false }
    held.set(projectId, h)
  }
  return h
}

/** Forget every press: a fresh page (a test's, or a sign-in that reloads the app). */
export function forgetLoadRehearsals(): void {
  for (const h of held.values()) clearInterval(h.poll)
  held.clear()
}

/** The press's phase, held beyond the row: the same for every row drawn for this app. */
function useHeld(
  projectId: string,
): [Phase, (next: Phase | ((now: Phase) => Phase)) => void] {
  const [phase, setPhase] = useState<Phase>(() => heldFor(projectId).phase)
  useEffect(() => {
    const h = heldFor(projectId)
    h.heard.add(setPhase)
    setPhase(h.phase)
    return () => {
      h.heard.delete(setPhase)
    }
  }, [projectId])
  const set = useCallback(
    (next: Phase | ((now: Phase) => Phase)) => {
      const h = heldFor(projectId)
      h.phase = typeof next === 'function' ? next(h.phase) : next
      for (const hear of h.heard) hear(h.phase)
    },
    [projectId],
  )
  return [phase, set]
}

/**
 * M280, A TEST WITH EVERYONE AT ONCE, DRAWN AND PRESSED (the dry run's pattern: Rich's words of 2026-10-16). **Everything
 * here is the person's own session, in the browser**: our server never runs it, and is only handed what a run that didn't
 * keep up measured, for a fix.
 * - **[Run the test]** sends one `runLoadRehearsal`, stepped up; it answers at once with the run under way, which is read
 *   again at its own `pollAfterSeconds` until it ends (R3), whether or not the row is drawn: *"You can leave: it carries
 *   on."* It ends done, needs you with *[Fix it]* when it didn't keep up, or offered again when it could not finish.
 * - **A run already under way** (a reload, another tab) is found once by `listLoadRehearsals` (R2) and followed.
 * - **A second sign-in** is a card in place; *[Sign in again]* comes back with `?then=load-rehearsal`.
 */
export function LoadRehearsal({
  row,
  platform,
  ours,
  project,
  candidate = null,
  back,
  expire,
  onRan,
}: {
  row: Row
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  /** What would go live, as the page's reading names it: a run's end is that version's (m23). */
  candidate?: string | null
  /** Back from signing in again (`?then=load-rehearsal`): the same button, said so. */
  back: boolean
  expire: () => void
  /** It passed, or the page's reading is out of date: the page reads the checklist again. */
  onRan: () => void
}) {
  const [phase, set] = useHeld(project.id)
  const [pressedOnce, setPressedOnce] = useState(false)
  const [reference, setReference] = useState<Notice>()
  const [fixing, setFixing] = useState(false)
  const live = useRef(true)

  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])

  // The checklist says it passed (this run, or another's since): done, whatever was held.
  useEffect(() => {
    if (row.state !== 'steady') return
    set((p) => (p.at === 'running' || p.at === 'passed' ? p : OFFER))
  }, [row.state, set])

  // m23: how it ended was that version's; a reading naming another gives way to the offer.
  useEffect(() => {
    set((p) => ('on' in p && p.on !== candidate ? OFFER : p))
  }, [candidate, set])

  const slug = encodeURIComponent(project.slug)

  /** How a run ended: passed, done; didn't keep up, *[Fix it]*; could not finish, offered again (never counted). */
  const ended = (run: Schemas['LoadRehearsal']) => {
    if (run.state === 'passed') {
      set({ at: 'passed', on: run.releaseId })
      return onRan()
    }
    if (run.state === 'failed') return set({ at: 'failed', run, on: run.releaseId })
    set({ at: 'offer', said: t.unfinished })
  }

  /**
   * A RUN UNDER WAY, READ AGAIN AT ITS OWN `pollAfterSeconds` UNTIL IT ENDS (R3), whether or not the row is drawn. No
   * deadline of ours: the platform ends every run (`abandoned` when it stops). A read missed is the next one's; the run
   * gone (`404`), the offer again; signed out, the shell's.
   */
  const follow = (run: Schemas['LoadRehearsal']) => {
    if (run.state !== 'running') return ended(run)
    set({ at: 'running' })
    const h = heldFor(project.id)
    clearInterval(h.poll)
    let reading = false
    // A page that forgot its presses (a fresh one) hears nothing more of this run.
    const mine = () => held.get(project.id) === h
    const poll = setInterval(
      () => {
        if (reading) return
        reading = true
        platform.getLoadRehearsal(project.id, run.id).then(
          (now) => {
            reading = false
            if (now.state === 'running' || !mine()) return
            clearInterval(poll)
            ended(now)
          },
          (error) => {
            reading = false
            if (!mine()) return
            const refusal = refusalOf(error)
            if (refusal.kind === 'signed-out') {
              clearInterval(poll)
              return expire()
            }
            if (refusal.kind === 'refused' && refusal.code === 'NOT_FOUND') {
              clearInterval(poll)
              set(OFFER)
            }
          },
        )
      },
      // At most once a second, whatever the run asks (the review's M2): never a tight loop.
      Math.max(1, run.pollAfterSeconds ?? LOAD_POLL_S) * 1000,
    )
    h.poll = poll
  }

  /**
   * The app's newest run, when it is under way: followed. None (it ended a moment ago): the page reads again. Not
   * readable: we couldn't, with a reference, and the press again (the review's M4). A page that forgot its presses
   * meanwhile hears nothing of it.
   */
  const underWay = async () => {
    const h = heldFor(project.id)
    let newest: Schemas['LoadRehearsal'] | undefined
    try {
      newest = (await platform.listLoadRehearsals(project.id)).loadRehearsals[0]
    } catch (error) {
      if (held.get(project.id) !== h) return
      set(OFFER)
      const said = pressFailed(error, 'listLoadRehearsals')
      if (said.expired) return expire()
      if (live.current) setReference(said)
      return
    }
    if (held.get(project.id) !== h) return
    if (newest?.state === 'running') return follow(newest)
    set(OFFER)
    onRan()
  }

  // A RUN ALREADY UNDER WAY (R2: a reload, or another tab), looked for once while the press is offered, as the console
  // finds one. A run that ended is not read back (m284).
  const offered = row.action === 'load-rehearsal' && phase.at === 'offer'
  useEffect(() => {
    if (!offered) return
    const h = heldFor(project.id)
    if (h.looked) return
    h.looked = true
    platform.listLoadRehearsals(project.id).then(
      (list) => {
        const newest = list.loadRehearsals[0]
        if (
          newest?.state === 'running' &&
          held.get(project.id) === h &&
          h.phase.at === 'offer'
        )
          follow(newest)
      },
      (error) => {
        if (refusalOf(error).kind === 'signed-out') expire()
      },
    )
    // Looked for once per page (`looked`): the reads it starts are `follow`'s.
  }, [offered, project.id])

  const press = async () => {
    setPressedOnce(true)
    setReference(undefined)
    set({ at: 'running' })
    let run: Schemas['LoadRehearsal']
    try {
      run = await platform.runLoadRehearsal(project.id, crypto.randomUUID())
    } catch (error) {
      return refused(error)
    }
    follow(run)
  }

  const refused = (error: unknown) => {
    const refusal = refusalOf(error)
    const code = refusal.kind === 'refused' ? refusal.code : null
    if (code === 'STEP_UP_REQUIRED') return set({ at: 'step-up' })
    // Manifest runs one at a time: another app's, said, and nothing changed.
    if (code === 'LOAD_REHEARSAL_BUSY') return set({ at: 'offer', said: t.busy })
    // One is already running for this app (another tab, or before a reload): that one, followed.
    if (code === 'LOAD_REHEARSAL_RUNNING') return void underWay()
    if (code !== null && READ_AGAIN.has(code)) {
      set(OFFER)
      return onRan()
    }
    // Anything else, the dry run's REHEARSAL_RUNNING among them (`manifest-coord5`'s ruling 3): we couldn't, with a
    // reference, and the press again.
    set(OFFER)
    const said = pressFailed(error, 'runLoadRehearsal')
    if (said.expired) return expire()
    if (live.current) setReference(said)
  }

  /**
   * [FIX IT]: the fix already under way for this run, or a token minted in their session, named with Rich's line, and the
   * run and the platform's reason handed to our server with it, for the agent alone (R6).
   */
  const fix = async (run: Schemas['LoadRehearsal']) => {
    setFixing(true)
    setReference(undefined)
    const open = (id: string) =>
      navigate(`/apps/${slug}/conversations/${encodeURIComponent(id)}`)
    let step = 'fixForLoadRehearsal'
    try {
      const under = await ours.fixForLoadRehearsal(project.id, run.id)
      if (under !== null) return open(under.id)
      step = 'mintToken'
      const minted = await platform.mintToken(
        project.id,
        mintRequest(t.fixTitle, 'changing'),
        crypto.randomUUID(),
      )
      step = 'startChange'
      const made = await ours.startChange(project.id, {
        fix: {
          loadRehearsal: {
            loadRehearsalId: run.id,
            // One plain line, whatever it holds (a daemon's text: the review's M1), as our server keeps it.
            reason:
              (run.evidence?.reason ?? '')
                .replace(/[\s\p{Cc}]+/gu, ' ')
                .trim()
                .slice(0, REASON) || NO_REASON,
          },
        },
        token: minted.secret,
        tokenId: minted.token.id,
      })
      open(made.id)
    } catch (error) {
      setFixing(false)
      const said = pressFailed(error, step)
      if (said.expired) expire()
      else setReference(said)
    }
  }

  const noticeCard =
    reference === undefined ? null : (
      <div role="alert">
        <Card tone="attention">
          <PressNotice
            notice={reference}
            name={project.name}
            couldnt={words.tryingOut.couldnt}
            className="body-small"
          />
        </Card>
      </div>
    )
  const as = (state: Five, said: string): Row => ({
    ...row,
    state,
    words: said,
    action: null,
  })

  // Said to a screen reader as it goes: the button pressed is replaced by the working line, and the line by how it ended.
  switch (phase.at) {
    case 'running':
      return (
        <RowView row={as('working', t.running)} announce>
          <p className="body-small">{d.leave}</p>
        </RowView>
      )
    case 'passed':
      return <RowView row={as('steady', r.loadRehearsal.met)} announce />
    case 'failed':
      return (
        <RowView row={as('attention', t.failed)} announce>
          {noticeCard}
          <div className="going-live__row-action">
            <Button
              kind="secondary"
              size="sm"
              disabled={fixing}
              onClick={() => void fix(phase.run)}
            >
              {d.fixIt}
            </Button>
          </div>
        </RowView>
      )
    case 'step-up':
      return (
        <RowView row={{ ...row, action: null }}>
          <StepUpCard returnTo={`/apps/${slug}/going-live?then=load-rehearsal`} />
        </RowView>
      )
    case 'offer':
      if (row.action !== 'load-rehearsal') return <RowView row={row} />
      return (
        <RowView row={row}>
          {noticeCard}
          {back && !pressedOnce ? (
            <p className="body-small">{words.goingLive.letIn.again}</p>
          ) : null}
          {phase.said === null ? null : (
            <p className="body-small" role="status">
              {phase.said}
            </p>
          )}
          <div className="going-live__row-action">
            <Button kind="secondary" size="sm" onClick={() => void press()}>
              {t.button}
            </Button>
          </div>
        </RowView>
      )
  }
}
