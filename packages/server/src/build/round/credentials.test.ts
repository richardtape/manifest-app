import { describe, expect, it } from 'vitest'
import { dumpAll } from '../../store/testing.js'
import { BASE, until, startedRound, untilStatus, STRAIGHT } from '../testing/harness.js'

describe('no credential anywhere (Global Constraints)', () => {
  it('after a whole round: no mft_ and no sk- in any prompt, any table, or any frame', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    expect(JSON.stringify(h.model.calls)).not.toMatch(/mft_|sk-/)
    expect(JSON.stringify(dumpAll(h.file))).not.toMatch(/mft_|sk-/)
    expect(JSON.stringify(h.frames)).not.toMatch(/mft_|sk-/)
  })

  it('the trace says what each platform call named: the commits, the build, the release, the sandbox and its instance', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    const platform = h.store
      .listTrace(h.store.latestRun(id)!.id)
      .map((t) => t.entry as { kind: string; operation?: string; named?: string | null })
      .filter((e) => e.kind === 'platform')
      .map((e) => `${e.operation} ${e.named}`)
    expect(platform).toEqual(
      expect.arrayContaining([
        'startAgentSession session-1',
        `createCommit dry run on ${BASE}`,
        `createCommit on ${BASE}`,
        `startBuild ${'c1'.padEnd(40, '0')}`,
        'createRelease build-1',
        'deploy sandbox',
        'getInstanceOutput instance-1',
        'endAgentSession session-1',
      ]),
    )
  })
})
