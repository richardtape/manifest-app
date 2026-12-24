import { describe, expect, it } from 'vitest'
import type { Desk, ModelHeard } from '../../builders/builder.js'
import { ModelError } from '../../model/client.js'
import { storeTrace } from '../../runtime/trace.js'
import {
  PAGE,
  held,
  said,
  startedRound,
  until,
  untilStatus,
  viewOf,
  write,
  type Options,
} from '../testing/harness.js'
import { finished, pretend, saves, type Turn } from '../testing/pretend.js'

/** A builder that asks its model without our client, and tells of each answer (`Desk.modelAnswered`). */
const WAITS = { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, againMs: [5] }
const ANSWER: ModelHeard = {
  model: 'default-chat-large',
  costUsd: null,
  fallback: false,
  firstWordMs: 900,
  longestQuietMs: 20,
  status: 200,
}
const away = () => {
  throw new ModelError('MODEL_UNREACHABLE')
}
const round = async (
  go: (turn: Turn) => ReturnType<Parameters<typeof pretend>[0]>,
  options: Partial<Options> = {},
) => {
  const { builder, turns } = pretend(go)
  const begun = await startedRound({
    ...{ script: {}, builder, autoBuild: true, waits: WAITS },
    ...options,
  })
  return { ...begun, turns }
}

describe('a model that answered a builder without our client', () => {
  it('after a wait, pi’s first answer is the round at work again, and a built round needs nothing', async () => {
    const answered = held<void>()
    const { h, id } = await round(async ({ turn, desk }) => {
      if (turn < 3) return away()
      desk.modelAnswered(ANSWER)
      await answered.promise
      await saves(desk, write('public/weeks.html', PAGE))
      return finished()
    })
    await until(
      () =>
        viewOf(h, id)?.status === 'working' &&
        h.frames.length > 0 &&
        h.did.filter((d) => d.startsWith('getTree')).length === 3,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)).toMatchObject({ needs: null, reference: null })
    expect(h.store.latestRun(id)?.detail?.away).toBeNull()
    answered.resolve()
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)).toMatchObject({ needs: null, reference: null })
  })

  it('after a wait, an answer and then a stall is told, and not tried again by itself', async () => {
    const { h, id, turns } = await round(({ turn, desk }) => {
      if (turn === 1) return away()
      desk.modelAnswered(ANSWER)
      throw new ModelError('MODEL_STALLED')
    })
    await until(
      () => viewOf(h, id)?.needs?.kind === 'stalled',
      () => viewOf(h, id),
    )
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'stalled',
      why: 'quiet',
      smaller: false,
    })
    expect(turns).toHaveLength(2)
  })

  it.each<[string, Partial<ModelHeard>]>([
    ['nobody answering', { status: 502, firstWordMs: null, longestQuietMs: null }],
    ['a refusal', { status: 429, firstWordMs: null, longestQuietMs: null, refused: 'x' }],
  ])('%s is no answer: the wait goes on, and nothing is traced', async (_, over) => {
    const { h, id, turns } = await round(({ desk }) => {
      desk.modelAnswered({ ...ANSWER, ...over })
      throw new ModelError('MODEL_STALLED')
    })
    await until(
      () => turns.length === 1 && viewOf(h, id)?.needs?.kind === 'stalled',
      () => viewOf(h, id),
    )
    expect(answers(h, id)).toEqual([])
  })

  /** The trace's answers of the round. */
  const answers = (h: Awaited<ReturnType<typeof round>>['h'], id: string) =>
    storeTrace(h.store)
      .list(h.store.latestRun(id)!.id)
      .filter(({ kind }) => kind === 'model')
  const once = async (work: (desk: Desk) => void) => {
    const { h, id } = await round(({ desk }) => {
      work(desk)
      return { kind: 'limit', reason: null }
    })
    await untilStatus(h, id, 'needs-you')
    return { h, id }
  }

  it('each answer is traced, one that broke off too, and never what was said', async () => {
    const { h, id } = await once((desk) => {
      desk.modelAnswered(ANSWER)
      desk.modelAnswered({ ...ANSWER, status: 502 })
      desk.modelAnswered({ ...ANSWER, status: 504 })
    })
    expect(answers(h, id)).toMatchObject([
      {
        agent: 'builder',
        asked: 'default-chat-large',
        fallback: false,
        received: { firstWordMs: 900, longestQuietMs: 20 },
      },
      { answered: null, stalled: 'broken' },
      { answered: null, stalled: 'quiet' },
    ])
  })

  it('the smaller model’s line is said once a round', async () => {
    const { h, id } = await once((desk) => {
      desk.modelAnswered({ ...ANSWER, fallback: true })
      desk.modelAnswered({ ...ANSWER, fallback: true })
    })
    expect(said(h, id).filter(({ kind }) => kind === 'fallback')).toHaveLength(1)
  })

  const none = { firstWordMs: null, longestQuietMs: null }
  it.each<[string, Partial<ModelHeard>, [string, boolean | null][]]>([
    ['our usual model answered', {}, [['default-chat-large', false]]],
    ['the smaller one did', { fallback: true }, [['default-chat-large', true]]],
    [
      'an answer began and broke off',
      { status: 502, fallback: true },
      [['default-chat-large', true]],
    ],
    ['nobody answered', { status: 502, ...none }, [['default-chat-large', null]]],
    [
      'its provider refused us',
      { status: 401, refused: 'provider_error', ...none },
      [['default-chat-large', null]],
    ],
    ['the cap was used', { status: 429, refused: 'budget_exceeded', ...none }, []],
    ['our key had ended', { status: 401, refused: 'expired_key', ...none }, []],
    ['whoever asked went away', { status: 499, ...none }, []],
    ['it was quiet, and no headers came', { status: 504, ...none }, []],
  ])(
    'the model’s health is known by it as by our own client: %s',
    async (_, over, heard) => {
      const told: [string, boolean | null][] = []
      const { h, id } = await round(
        ({ desk }) => {
          desk.modelAnswered({ ...ANSWER, ...over })
          return { kind: 'limit', reason: null }
        },
        { onModel: (asked, fallback) => void told.push([asked, fallback]) },
      )
      await untilStatus(h, id, 'needs-you')
      expect(told).toEqual(heard)
    },
  )

  it('once the leg has closed, it does nothing', async () => {
    let kept: Desk | undefined
    const { h, id } = await once((desk) => void (kept = desk))
    kept!.modelAnswered({ ...ANSWER, fallback: true })
    kept!.keepPlace('late')
    expect(answers(h, id)).toEqual([])
    expect(said(h, id).map(({ kind }) => kind)).not.toContain('fallback')
    expect(h.store.latestRun(id)?.place).toBeNull()
  })
})
