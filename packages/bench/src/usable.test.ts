import { Script, runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { CheckerDown, type Gateway } from './gateway.ts'
import { looks, usable } from './usable.ts'

function tab(found: number, fits: boolean, broken = false) {
  const did: string[] = []
  const expressions: string[] = []
  return {
    did,
    expressions,
    async setWidth(width: number) {
      did.push(`width ${width}`)
    },
    async evaluate<T>(expression: string) {
      const axe = expression.includes('axe.run(')
      did.push(axe ? 'axe' : 'fits')
      expressions.push(expression)
      if (!axe && broken) throw new Error('the page went away')
      return (axe ? found : fits) as T
    },
  }
}

describe('usable', () => {
  it('counts axe findings, measures at 375, and puts the width back', async () => {
    const one = tab(2, false)
    expect(await usable(one)).toEqual({ axeSerious: 2, fits375: false })
    expect(one.did).toEqual(['axe', 'width 375', 'fits', 'width 1280'])
    for (const expression of one.expressions) new Script(expression)
  })

  it('puts the width back when the measuring fails', async () => {
    const one = tab(0, true, true)
    await expect(usable(one)).rejects.toThrow('went away')
    expect(one.did.at(-1)).toBe('width 1280')
  })

  it('does not call a page fitting when it is laid out wider than the phone', async () => {
    const one = tab(0, true)
    await usable(one)
    // A page with no viewport tag is laid out 980 wide on a phone, and overflows nothing.
    const root = { clientWidth: 980, scrollWidth: 980 }
    const document = {
      documentElement: root,
      body: { querySelectorAll: () => [] },
      querySelectorAll: () => [],
    }
    expect(runInNewContext(one.expressions[1]!, { document })).toBe(false)
    root.clientWidth = root.scrollWidth = 375
    expect(runInNewContext(one.expressions[1]!, { document })).toBe(true)
  })
})

describe('looks', () => {
  const judge = (content: string | Error) => {
    const asked: unknown[] = []
    const gateway = {
      async chat(body: unknown) {
        asked.push(body)
        if (content instanceof Error) throw content
        return { message: { content }, usd: 0 }
      },
    } as unknown as Gateway
    return { gateway, asked }
  }
  const read = (path: string) => Buffer.from(path)

  it('sends every picture, and reads the score', async () => {
    const { gateway, asked } = judge('Here: {"score": 4, "why": "Plain and clear."}')
    expect(await looks(gateway, ['a.png', 'b.png'], read)).toEqual({
      score: 4,
      why: 'Plain and clear.',
    })
    const sent = JSON.stringify(asked)
    for (const path of ['a.png', 'b.png'])
      expect(sent).toContain(`data:image/png;base64,${read(path).toString('base64')}`)
  })

  it('is null when the judge fails or says no score, never a lost run', async () => {
    for (const content of [
      new CheckerDown('down'),
      'I like it',
      '{"score": 9, "why": "x"}',
      '{"score": "4"}',
    ])
      expect(await looks(judge(content).gateway, ['a.png'], read)).toBeNull()
    expect(await looks(judge('{}').gateway, [], read)).toBeNull()
  })
})
