import { describe, expect, it } from 'vitest'
import type { Chrome } from '../../../scripts/walk/index.ts'
import { openContext } from './context.ts'
import type { Tab, TabOptions } from './tab.ts'
import type { Who } from './types.ts'

function fake(failing?: Who) {
  const opened: TabOptions[] = []
  let launched = 0
  let stopped = 0
  const context = openContext({
    origin: 'https://x.manifest.internal',
    out: '/tmp/shots',
    launch: async () => {
      launched++
      return { stop: () => stopped++ } as unknown as Chrome
    },
    open: async (options) => {
      opened.push(options)
      if (options.who === failing) throw new Error('could not be opened')
      return {
        read: async () => `read by ${options.who}`,
        setWidth: async () => {},
      } as unknown as Tab
    },
  })
  return { context, opened, launched: () => launched, stopped: () => stopped }
}

describe('openContext', () => {
  it('opens one Chrome, and a tab per person on first use', async () => {
    const { context, opened, launched } = fake()
    const owner = context.tab('owner')
    expect(launched()).toBe(0)
    expect(await owner.read()).toBe('read by owner')
    await context.tab('owner').setWidth(375)
    await context.tab('studentA').read()
    await context.tab('signedOut').read()
    expect(launched()).toBe(1)
    expect(opened.map((one) => [one.who, one.login])).toEqual([
      ['owner', 'colleague'],
      ['studentA', 'student'],
      ['signedOut', null],
    ])
    expect(opened.every((one) => one.traffic === opened[0]!.traffic)).toBe(true)
  })

  it('reads one Traffic, between marks', async () => {
    const { context, opened } = fake()
    await context.tab('owner').read()
    const traffic = opened[0]!.traffic
    const served = (body: string | null) => ({
      who: 'owner' as const,
      url: 'https://x.manifest.internal/',
      method: 'GET',
      status: 200,
      at: Date.now(),
      requestBody: null,
      requestType: null,
      headers: '',
      body,
    })
    traffic.add(served('canary-1'))
    context.mark('m')
    traffic.add(served(null))
    expect(context.received('owner', 'canary-1', { before: 'm' })).toHaveLength(1)
    expect(context.received('owner', 'canary-1', { after: 'm' })).toHaveLength(0)
    expect(context.unread('owner', { after: 'm' })).toHaveLength(1)
    expect(context.list('owner')).toHaveLength(2)
  })

  it('stops Chrome when closed, whatever happened, and opens nothing after', async () => {
    const { context, stopped, launched } = fake('owner')
    await expect(context.tab('owner').read()).rejects.toThrow('could not be opened')
    await context.close()
    await context.close()
    expect(stopped()).toBe(1)
    await expect(context.tab('studentA').read()).rejects.toThrow('closed')
    expect(launched()).toBe(1)
  })

  it('launches no Chrome for a context never used', async () => {
    const { context, launched, stopped } = fake()
    await context.close()
    expect([launched(), stopped()]).toEqual([0, 0])
  })
})
