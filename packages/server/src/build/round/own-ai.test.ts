import { describe, expect, it, vi } from 'vitest'
import type { Instance } from '../../platform/releases.js'
import { agreedChange } from '../testing/changes.js'
import {
  agreed,
  ALICE,
  commit,
  done,
  EXPLAINED,
  harness,
  held,
  NEW_TOKEN,
  PAGE,
  PROJECT,
  read,
  said,
  startedRound,
  stateOf,
  STRAIGHT,
  TOKEN,
  until,
  untilStatus,
  write,
  type H,
  type Options,
} from '../testing/harness.js'
import { finished, pretend, saves } from '../testing/pretend.js'

/**
 * AN APP THAT USES AI: ITS INSTRUCTOR IS TOLD ONCE THAT A LARGER MODEL IS THERE TO ASK FOR (Rich, 2026-12-23).
 * It is ours to say, in every builder's rounds, and never at very-high, where there is none. The round has ended by
 * then, and never waits for it.
 */
const manifest = (level: string, ...models: string[]) =>
  `manifest: 1\nname: reading-responses\nai:\n  models: [${models.join(', ')}]\ndata:\n  classification: ${level}\n`
const SMALL_ONE = manifest('low', 'ubc-luna')
const PAGES = write('public/weeks.html', PAGE)
const TWICE = { lead: [commit(), done(), commit(), done()] }
const builds = (content: string, more: Partial<Options> = {}) =>
  startedRound({
    script: STRAIGHT,
    autoBuild: true,
    files: { 'manifest.yaml': content },
    ...more,
  })
const told = (h: H, id: string) => said(h, id).filter(({ kind }) => kind === 'own-ai')
const untilTold = (h: H, id: string) =>
  until(
    () => told(h, id).length > 0,
    () => said(h, id),
  )
/** Long enough for all that is read after a round, which here answers at once. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 30))
const reads = (h: H) => h.did.filter((one) => one === 'getFile manifest.yaml').length

describe('an app that uses AI', () => {
  it.each(['low', 'medium', 'high'])(
    'at %s: told once it is built, after the round’s own line, and the page with it',
    async (level) => {
      const { h, id } = await builds(manifest(level, 'ubc-luna'))
      await untilTold(h, id)
      expect(told(h, id)).toEqual([{ from: 'we', kind: 'own-ai', round: 1 }])
      expect(
        said(h, id)
          .map(({ kind }) => kind)
          .slice(-2),
      ).toEqual(['built', 'own-ai'])
      const last = h.frames.filter((frame) => frame.kind === 'state').at(-1)
      expect(last?.kind === 'state' && last.thread.at(-1)?.kind).toBe('own-ai')
      expect(stateOf(h, id)).toBe('built')
    },
  )

  it('told in the same words when another builder writes the app', async () => {
    const other = pretend(async ({ desk }) => {
      await saves(desk, PAGES)
      return finished()
    })
    const { h, id } = await builds(manifest('high', 'ubc-luna'), {
      builder: other.builder,
    })
    await untilTold(h, id)
    expect(told(h, id)).toHaveLength(1)
  })

  it.each([
    ['its data is very-high', manifest('very-high', 'default-chat-onprem')],
    ['its data is very-high, by the earlier name', manifest('confidential', 'ubc-luna')],
    ['it says no level', 'ai:\n  models: [ubc-luna]\n'],
    ['its level cannot be read', manifest('*level', 'ubc-luna')],
    ['it uses no AI', 'data:\n  classification: low\n'],
    ['it has an embedding model alone', manifest('low', 'default-embed')],
    ['it has the larger model already', manifest('low', 'ubc-terra')],
  ])('nothing is said when %s', async (_, content) => {
    const { h, id } = await builds(content)
    await until(
      () => reads(h) === 1,
      () => h.did,
    )
    await settled()
    expect(told(h, id)).toEqual([])
  })

  it('it is read once, at the commit that was built', async () => {
    const refs: string[] = []
    const { h, id } = await builds(SMALL_ONE, {
      fileRead: (path, _n, ref) => {
        if (path === 'manifest.yaml') refs.push(ref)
      },
    })
    await untilTold(h, id)
    expect(refs).toEqual([h.started[0]!.commitSha])
  })
})

describe('the round has ended before it is looked for', () => {
  /** manifest.yaml's read, held until the test lets it answer. */
  const heldRead = () => {
    const answer = held<void>()
    const fileRead = (path: string) =>
      path === 'manifest.yaml' ? answer.promise : undefined
    return { answer, fileRead }
  }

  it.each([
    ['uses AI', SMALL_ONE],
    ['has no AI', 'manifest: 1\n'],
  ])('a read that hangs keeps nobody waiting, for an app that %s', async (_, content) => {
    const { answer, fileRead } = heldRead()
    const { h, id, conversation } = await builds(content, { fileRead, script: TWICE })
    await until(
      () => reads(h) === 1,
      () => h.did,
    )
    expect(h.store.latestRun(id)?.status).toBe('done')
    expect(stateOf(h, id)).toBe('built')
    expect(h.rounds.held()).toBe(0)
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    // Stop, now, is on a round that is built: it stays so.
    h.rounds.stop(conversation)
    expect(h.store.latestRun(id)?.status).toBe('done')
    // And the app's next piece of work begins, and ends, meanwhile.
    const change = agreedChange(h)
    h.rounds.start(change, TOKEN)
    await untilStatus(h, change.id, 'done')
    expect([...told(h, id), ...told(h, change.id)]).toEqual([])
    // Both answer at last, and it is said once.
    answer.resolve(undefined)
    await settled()
    expect([...told(h, id), ...told(h, change.id)]).toHaveLength(
      content === SMALL_ONE ? 1 : 0,
    )
  })

  it('a read that fails is logged, and changes nothing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { h, id } = await builds(SMALL_ONE, {
      fileRead: (path) => {
        if (path === 'manifest.yaml') throw new Error('away')
      },
    })
    await until(
      () => log.mock.calls.length > 0,
      () => h.did,
    )
    expect(log.mock.calls.flat().join(' ')).toMatch(/larger model.*away/)
    expect(log.mock.calls.flat().join(' ')).not.toContain(TOKEN)
    log.mockRestore()
    expect(told(h, id)).toEqual([])
    expect(h.store.latestRun(id)?.status).toBe('done')
    expect(stateOf(h, id)).toBe('built')
  })

  it('the conversation gone by then: nothing is said, and nothing is logged', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { answer, fileRead } = heldRead()
    const { h, id } = await builds(SMALL_ONE, { fileRead })
    await until(
      () => reads(h) === 1 && !h.hub.busy(id),
      () => h.did,
    )
    h.store.forgetApp(PROJECT.id)
    answer.resolve(undefined)
    await settled()
    expect(log.mock.calls).toEqual([])
    log.mockRestore()
    expect(h.store.listMessages(id)).toEqual([])
  })
})

describe('once an app', () => {
  it('not again for a change to it, by them or by somebody else', async () => {
    const { h, id } = await builds(SMALL_ONE, {
      script: { lead: [...TWICE.lead, commit(), done()] },
    })
    await untilTold(h, id)
    const BOB = { ...ALICE, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }
    h.store.rememberPerson(BOB)
    const mine = agreedChange(h)
    const theirs = agreedChange(h, undefined, BOB)
    expect(h.store.getConversation(theirs.id, BOB.id)).toBeDefined()
    for (const change of [mine, theirs]) {
      h.rounds.start(change, TOKEN)
      await untilStatus(h, change.id, 'done')
      await settled()
      expect(told(h, change.id)).toEqual([])
    }
    expect(told(h, id)).toHaveLength(1)
  })

  it('an app that had AI before anybody was told of it is told at its next change, whatever that changes', async () => {
    const h = harness({
      script: { lead: [commit(), done()] },
      autoBuild: true,
      files: { 'manifest.yaml': manifest('medium', 'default-chat') },
    })
    const change = agreedChange(h)
    h.rounds.start(change, TOKEN)
    await untilTold(h, change.id)
    expect(told(h, change.id)).toHaveLength(1)
  })

  it('an app that gains AI in a change is told then', async () => {
    const { h, id } = await builds('data:\n  classification: high\n', {
      script: {
        lead: [
          commit(),
          done(),
          read('manifest.yaml'),
          commit([PAGES, write('manifest.yaml', manifest('high', 'ubc-luna'))]),
          done(),
        ],
      },
    })
    await untilStatus(h, id, 'done')
    await settled()
    expect(told(h, id)).toEqual([])
    const change = agreedChange(h)
    h.rounds.start(change, TOKEN)
    await untilTold(h, change.id)
    expect(told(h, change.id)).toEqual([{ from: 'we', kind: 'own-ai', round: 1 }])
  })

  it('another app of theirs is told of its own', async () => {
    const { h, id } = await builds(SMALL_ONE, { script: TWICE })
    await untilTold(h, id)
    const other = agreed(h)
    h.store.setState(other.id, 'agreed', { projectId: 'another-app' })
    h.rounds.start(h.store.conversationById(other.id)!, TOKEN)
    await untilTold(h, other.id)
    expect(told(h, other.id)).toHaveLength(1)
  })
})

describe('a round that was not built at its first try', () => {
  it('a failed build and then a good one: told once, after the good one', async () => {
    const { h, id } = await builds(SMALL_ONE, {
      autoBuild: false,
      script: { ...TWICE, explaining: [EXPLAINED] },
    })
    const build = (n: number) =>
      until(
        () => h.started.length === n,
        () => h.did,
      )
    await build(1)
    h.emit('build.failed', { buildId: 'build-1', reason: 'npm ci failed' })
    await build(2)
    expect(told(h, id)).toEqual([])
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilTold(h, id)
    await settled()
    expect(told(h, id)).toHaveLength(1)
  })

  it('Stop, and then Carry on: nothing at the Stop, and told once when it is built', async () => {
    const deploy = held<Instance>()
    const { h, id, conversation } = await builds(SMALL_ONE, {
      script: { lead: [...STRAIGHT['lead']!, done()] },
      deploy: () => deploy.promise,
    })
    await until(
      () => h.releasesMade.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await untilStatus(h, id, 'stopped')
    deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'healthy' })
    await settled()
    expect(told(h, id)).toEqual([])
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilTold(h, id)
    await settled()
    expect(told(h, id)).toHaveLength(1)
  })

  it('our server starting again part-way: told once when it is built, and not at the next change', async () => {
    const files = { 'manifest.yaml': SMALL_ONE }
    const first = await builds(SMALL_ONE, { autoBuild: false })
    await until(
      () => first.h.started.length === 1,
      () => first.h.did,
    )
    const second = harness(
      {
        script: { lead: [commit(), done()] },
        autoBuild: true,
        files,
        sessionIds: 'after',
      },
      first.h.file,
      first.h.store,
    )
    second.started.push(...first.h.started)
    second.rounds.interruptedOnBoot()
    second.buildStatus.set('build-1', 'succeeded')
    second.rounds.carryOn(second.store.getConversation(first.id, ALICE.id)!, NEW_TOKEN)
    await untilTold(second, first.id)
    const change = agreedChange(second)
    second.rounds.start(change, NEW_TOKEN)
    await untilStatus(second, change.id, 'done')
    await settled()
    expect(told(second, first.id)).toHaveLength(1)
    expect(told(second, change.id)).toEqual([])
  })
})
