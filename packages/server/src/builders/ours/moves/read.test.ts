import { describe, expect, it } from 'vitest'
import { partsOf } from '../../../agents/parts.js'
import { FILES, roundContext, runOf } from '../ours.testing.js'

describe('read', () => {
  it("answers the files' contents at the base, keeps them for the view, and a file it cannot read is one line", async () => {
    const r = roundContext()
    const result = await runOf(
      'read',
      { paths: ['server.js', 'big.bin', 'nowhere.js'] },
      r.context,
    )
    expect(result.report).toContain("import express from 'express'")
    expect(result.report).toMatch(/big\.bin: too large to read/)
    expect(result.report).toMatch(/nowhere\.js: there is no such file/)
    expect(r.did).toEqual([
      'file server.js@169f00c',
      'file big.bin@169f00c',
      'file nowhere.js@169f00c',
    ])
    expect(r.kept).toEqual([{ path: 'server.js', content: FILES['server.js'] }])
    expect(result.stop).toBeUndefined()
  })
})

describe('read, a part of what we agreed (when it is too long to be shown whole)', () => {
  const LONG = Array.from({ length: 200 }, (_, n) => `Rule ${n}, and why it is.`).join(
    '\n',
  )

  it('answers that part of the file, under the path it was asked by; a part that is not there is one line', async () => {
    const r = roundContext()
    r.files['docs/plan.md'] = LONG
    const result = await runOf(
      'read',
      { paths: ['docs/plan.md:2', 'docs/plan.md:99', 'docs/plan.md:0'] },
      r.context,
    )
    expect(r.kept).toEqual([{ path: 'docs/plan.md:2', content: partsOf(LONG)[1] }])
    expect(result.report).toMatch(/docs\/plan\.md:99: there is no such file/)
    expect(result.report).toMatch(/docs\/plan\.md:0: there is no such file/)
    expect(r.did[0]).toBe('file docs/plan.md@169f00c')
  })

  it('and only of those two files: any other path is a path', async () => {
    const r = roundContext()
    await runOf('read', { paths: ['server.js:2'] }, r.context)
    expect(r.did).toEqual(['file server.js:2@169f00c'])
  })
})
