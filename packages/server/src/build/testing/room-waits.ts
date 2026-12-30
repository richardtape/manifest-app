import type { Builder, Desk } from '../../builders/builder.js'
import { RoomWait } from '../../builders/rooms.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { dumpAll } from '../../store/testing.js'
import { cleanups } from './fixtures.js'
import { startedRound, until, viewOf, type H, type Options } from './harness.js'
import { pretendRooms } from './rooms.js'

/**
 * WHOLE ROUNDS THAT WAIT FOR A ROOM, with a builder that does no more than ask for one and then write a page: what the
 * platform answers to each asking, and what becomes of the work once there is a room, are each test's.
 */

export const LINE = { kind: 'line', place: 2 } as const
export const ROOMS = { kind: 'rooms' } as const
export const waiting = { state: 'waiting', place: 2 } as const
/** To one asking: a place in the line, a refusal, or a room. */
export type Answer = typeof waiting | Error | 'room' | (() => Promise<unknown>)
/** With a room: what stops the work, or how long it waits for the model, before the page is saved. Nothing, unless said. */
export type Work = Error | Promise<void>

export const ASK = {
  image: 'agent',
  agentModel: 'default-chat-large',
  level: null,
} as const
export const none = () => new PlatformRefusal('ROOMS_NOT_OFFERED', 503)
export const away = () => new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
export const down = () => new ModelError('MODEL_UNREACHABLE', 401)

/** What pi makes of the answers, without pi. */
export function roomBuilder(work: Work[]): Builder {
  let n = 0
  async function go(desk: Desk) {
    const opened = await desk.rooms().open(ASK)
    if (opened.state === 'waiting')
      throw new RoomWait({ kind: 'line', place: opened.place })
    const its = work[n++]
    if (its instanceof Error) throw its
    await its
    const account = 'One page.'
    await desk.save([{ op: 'write', path: 'public/a.html', content: '<p>a</p>\n' }], {
      message: account,
      line: account,
      account,
    })
    return { kind: 'done', line: account, account, cannot: null, heard: 0 } as const
  }
  return {
    name: 'rooms',
    limits: { capUsd: 2, durationMinutes: 240 },
    wantsDetail: false,
    mayAddPackages: false,
    inRooms: true,
    open: (_job, desk) => ({
      async go() {
        try {
          return await go(desk)
        } catch (error) {
          if (desk.stopped()) return { kind: 'stopped' }
          if (error instanceof PlatformRefusal && error.code === 'ROOMS_NOT_OFFERED')
            throw new RoomWait({ kind: 'rooms' })
          throw error
        }
      },
      forget: () => undefined,
      agreed: () => undefined,
      close: async () => undefined,
    }),
  }
}

export const QUICK = { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, lineMs: 5 }
export const NEVER = 60_000

/** `answers`: to each asking for a room in turn, the last again and again. */
export async function begun(
  answers: Answer[],
  { work = [], ...options }: Partial<Options> & { work?: Work[] } = {},
) {
  const opens: { token: string; sessionId: string; key: string }[] = []
  const platform = pretendRooms((real) => ({
    async open(token, projectId, ask) {
      const answer = answers[Math.min(opens.length, answers.length - 1)]!
      opens.push({ token, sessionId: ask.sessionId, key: ask.key })
      if (typeof answer === 'function') {
        const its = await answer()
        if (its === waiting) return waiting
      }
      if (answer instanceof Error) throw answer
      if (typeof answer === 'object') return answer
      return real.open(token, projectId, ask)
    },
  }))
  const round = await startedRound({
    script: {},
    builder: roomBuilder(work),
    rooms: platform.rooms,
    autoBuild: true,
    waits: { ...QUICK, againMs: [NEVER] },
    ...options,
  })
  const { h, id, conversation } = round
  // A try that is under way as the test ends must not find the store closed.
  cleanups.push(async () => {
    h.rounds.stop(conversation)
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
  })
  const asked = (times: number) =>
    until(
      () => opens.length >= times && !h.hub.busy(id),
      () => ({ opens: opens.length, view: viewOf(h, id) }),
    )
  const needs = (kind: string) =>
    until(
      () => viewOf(h, id)?.needs?.kind === kind && !h.hub.busy(id),
      () => viewOf(h, id),
    )
  return { ...round, opens, asked, needs, platform }
}

export const problems = (h: H) =>
  JSON.parse(dumpAll(h.file)['problems']!) as { code: string }[]
export const rowsOf = (h: H, id: string) =>
  h.store
    .listTrace(h.store.latestRun(id)!.id)
    .map(({ entry }) => entry as { kind: string })
export const waitsIn = (h: H, id: string) =>
  rowsOf(h, id).filter(({ kind }) => kind === 'wait')
/** What the page showed, one after another, each once. */
export const shown = (h: H) =>
  h.frames
    .flatMap((f) => (f.kind === 'state' && f.round !== null ? [f.round] : []))
    .map((r) => (r.status === 'needs-you' ? (r.needs?.kind ?? 'nothing') : r.status))
    .filter((one, i, all) => one !== all[i - 1])
export const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
/** Longer than many tries of `QUICK`. */
export const WHILE = 120
