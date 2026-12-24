import { describe, expect, it } from 'vitest'
import { agreedChange } from '../testing/changes.js'
import {
  agreed,
  commit,
  done,
  STRAIGHT,
  PAGE,
  read,
  said,
  startedRound,
  TOKEN,
  untilStatus,
  write,
  type H,
  type Options,
} from '../testing/harness.js'
import { finished, pretend, saves } from '../testing/pretend.js'

/**
 * AN APP THAT USES AI: ITS INSTRUCTOR IS TOLD ONCE THAT A LARGER MODEL IS THERE TO ASK FOR (Rich, 2026-12-23).
 * It is ours to say, in every builder's rounds, and never at very-high, where there is none.
 */
const manifest = (level: string, ...models: string[]) =>
  `manifest: 1\nname: reading-responses\nai:\n  models: [${models.join(', ')}]\ndata:\n  classification: ${level}\n`
const PAGES = write('public/weeks.html', PAGE)
const builds = (content: string, more: Partial<Options> = {}) =>
  startedRound({
    script: STRAIGHT,
    autoBuild: true,
    files: { 'manifest.yaml': content },
    ...more,
  })
const told = (h: H, id: string) => said(h, id).filter(({ kind }) => kind === 'own-ai')

describe('an app that uses AI', () => {
  it.each(['low', 'medium', 'high'])(
    'at %s: told once it is built, after the round’s own line',
    async (level) => {
      const { h, id } = await builds(manifest(level, 'ubc-luna'))
      await untilStatus(h, id, 'done')
      expect(told(h, id)).toEqual([{ from: 'we', kind: 'own-ai', round: 1 }])
      expect(
        said(h, id)
          .map(({ kind }) => kind)
          .slice(-2),
      ).toEqual(['built', 'own-ai'])
      const last = h.frames.filter((frame) => frame.kind === 'state').at(-1)
      expect(last?.kind === 'state' && last.thread.at(-1)?.kind).toBe('own-ai')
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
    await untilStatus(h, id, 'done')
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
    await untilStatus(h, id, 'done')
    expect(told(h, id)).toEqual([])
  })

  it('a manifest.yaml that cannot be had says nothing, and the round is built all the same', async () => {
    const { h, id } = await builds(manifest('low', 'ubc-luna'), {
      fileRead: (path) => {
        if (path === 'manifest.yaml') throw new Error('away')
      },
    })
    await untilStatus(h, id, 'done')
    expect(told(h, id)).toEqual([])
  })

  it('it is read once, at the commit that was built', async () => {
    const refs: string[] = []
    const { h, id } = await builds(manifest('low', 'ubc-luna'), {
      fileRead: (path, _n, ref) => {
        if (path === 'manifest.yaml') refs.push(ref)
      },
    })
    await untilStatus(h, id, 'done')
    expect(refs).toEqual([h.started[0]!.commitSha])
  })

  it('once an app: not again for a change to it, whoever asks', async () => {
    const { h, id } = await builds(manifest('low', 'ubc-luna'), {
      script: { lead: [commit(), done(), commit(), done()] },
    })
    await untilStatus(h, id, 'done')
    const change = agreedChange(h)
    h.rounds.start(change, TOKEN)
    await untilStatus(h, change.id, 'done')
    expect(told(h, id)).toHaveLength(1)
    expect(told(h, change.id)).toEqual([])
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
    expect(told(h, id)).toEqual([])
    const change = agreedChange(h)
    h.rounds.start(change, TOKEN)
    await untilStatus(h, change.id, 'done')
    expect(told(h, change.id)).toEqual([{ from: 'we', kind: 'own-ai', round: 1 }])
  })

  it('another app of theirs is told of its own', async () => {
    const { h, id } = await builds(manifest('low', 'ubc-luna'), {
      script: { lead: [commit(), done(), commit(), done()] },
    })
    await untilStatus(h, id, 'done')
    const other = agreed(h)
    h.store.setState(other.id, 'agreed', { projectId: 'another-app' })
    h.rounds.start(h.store.conversationById(other.id)!, TOKEN)
    await untilStatus(h, other.id, 'done')
    expect(told(h, other.id)).toHaveLength(1)
  })
})
