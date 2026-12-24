import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { RoundView } from '../../api/progress.js'
import { dumpAll } from '../../store/testing.js'
import {
  EXPLAINED,
  startedRound,
  TOKEN,
  until,
  untilStatus,
  viewOf,
} from '../../build/testing/harness.js'
import { finished, pretend, saves } from '../../build/testing/pretend.js'
import { asks, DONE_WORDS, LINE, made, piRound, say } from './pi-round.testing.js'
import { refusal } from './pretend-place.testing.js'

const VALUE = 'the-value-of-the-secret'
/** Every file under a folder, as text. */
const allIn = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'latin1'))
    .join('\n')

describe('what pi can read, and what is stored', () => {
  it('nothing pi can read holds the key, the token or a secret', async () => {
    const logged = [
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
    ]
    try {
      const { h, id, its, reaches, run, conversation, carryOn } = await piRound([
        [say(LINE), asks('We need the key of the library.', null, 'LIBRARY_KEY')],
        [{ proxy: refusal(429, 'budget_exceeded') }, { fail: `429 budget_exceeded` }],
        [{ write: 'a.js', text: 'export {}\n' }, { say: DONE_WORDS }],
      ])
      await reaches('paused')
      h.rounds.answer(conversation, viewOf(h, id)!.questions[0]!.id, VALUE)
      await reaches('needs-you', 'checkpoint')
      const place = allIn(join(its.folder(run()), '..'))
      carryOn()
      await reaches('done')
      expect(h.secretsSet.map(({ value }) => value)).toEqual([VALUE])
      expect(its.ups.map(({ key }) => key)).toEqual([
        'sk-test-key-1',
        'sk-test-key-1',
        'sk-test-key-2',
      ])
      const rest = { given: its.given, told: its.heard(), rows: dumpAll(h.file) }
      const all = JSON.stringify([
        place,
        rest,
        h.frames,
        ...logged.map(({ mock }) => mock.calls),
      ])
      // It is all there: the brief, the prompts, the row of the place.
      for (const seen of ['/job/brief.md', 'LIBRARY_KEY', 'sessions/'])
        expect(all).toContain(seen)
      expect(all).not.toContain('sk-test-key')
      expect(all).not.toContain(TOKEN)
      expect(all).not.toContain(VALUE)
    } finally {
      for (const one of logged) one.mockRestore()
    }
  })
})

describe('what the person sees', () => {
  /** What a page is told of a round: which step is where, each change once. */
  const steps = (frames: readonly { kind: string; round?: RoundView | null }[]) =>
    frames
      .flatMap((frame) =>
        frame.kind === 'state' && frame.round
          ? [frame.round.steps.map(({ key, state }) => `${key} ${state}`).join(', ')]
          : [],
      )
      .filter((one, n, all) => one !== all[n - 1])

  it('the page is told the same five steps, and no word of how', async () => {
    const { h, its } = await piRound([made(), made('<h1>Two</h1>\n')], {
      autoBuild: false,
      script: { explaining: [EXPLAINED] },
    })
    const ours = await startedRound({
      script: { explaining: [EXPLAINED] },
      builder: pretend(async ({ turn, desk }) => {
        await saves(desk, { op: 'write', path: 'public/weeks.html', content: `${turn}` })
        return finished()
      }).builder,
    })
    for (const one of [h, ours.h]) {
      await until(
        () => one.started.length === 1,
        () => one.did,
        30_000,
      )
      one.buildStatus.set('build-1', 'failed')
      one.emit('build.failed', { buildId: 'build-1', reason: 'npm ci failed' })
      await until(
        () => one.started.length === 2,
        () => one.did,
        30_000,
      )
      one.emit('build.succeeded', { buildId: 'build-2' })
      await untilStatus(one, one.store.agreedConversations()[0]?.id ?? idOf(one), 'done')
    }
    expect(steps(h.frames)).toEqual(steps(ours.h.frames))
    // The exact files and the platform's own words are behind the disclosure, as they are for ours.
    const seen = JSON.stringify(h.frames, (key, value: unknown) =>
      key === 'exact' ? undefined : value,
    )
    expect(seen).toContain(LINE)
    expect(seen).not.toMatch(
      /\bpi\b|container|docker|\/workspace|\/job|\/home|SYSTEM\.md|brief\.md|proxy|sessions?\/|\.html/i,
    )
    expect(its.prompts().length).toBe(2)
  })
  const idOf = (h: Awaited<ReturnType<typeof startedRound>>['h']) =>
    h.store.runsIn(['working', 'done'])[0]!.conversationId
})
