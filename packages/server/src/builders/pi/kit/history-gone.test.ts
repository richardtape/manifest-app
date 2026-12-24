import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { begin } from './history.mjs'

/** How often something is made in a `.git` as it is taken away, as pi's own git may; and how it is said. */
const meanwhile = vi.hoisted(() => ({ times: 0, code: 'ENOTEMPTY' }))
vi.mock('node:fs', async (whole) => {
  const fs = await whole<typeof import('node:fs')>()
  return {
    ...fs,
    rmSync(path: string | Buffer, options: object) {
      if (path.toString().endsWith('/app/.git') && meanwhile.times > 0) {
        meanwhile.times -= 1
        throw Object.assign(new Error('while it was removed'), { code: meanwhile.code })
      }
      fs.rmSync(path, options)
    },
  }
})

const HASH = 'c'.repeat(64)
it.each([
  ['ENOTEMPTY', 3, true],
  ['ENOENT', 1, true],
  ['ENOTEMPTY', 10_000, false],
  ['EACCES', 1, false],
])(
  'a .git that changes as it is taken away (%s, %d times) is taken away all the same: %s',
  (code, times, works) => {
    const folder = mkdtempSync(join(tmpdir(), 'kit-gone-'))
    try {
      const at = (path: string) => join(folder, path)
      for (const one of ['app/.git', 'job/files', 'job/apps', 'tmp'])
        mkdirSync(at(one), { recursive: true })
      writeFileSync(at(`job/files/${HASH}`), 'a\n')
      writeFileSync(at('job/apps/one.json'), JSON.stringify({ 'a.js': HASH }))
      Object.assign(meanwhile, { times, code })
      const its = { app: at('app'), job: at('job'), git: 'git', scratch: at('tmp') }
      if (!works) return expect(() => begin('one', its)).toThrow('while it was removed')
      begin('one', its)
      expect(readFileSync(at('app/a.js'), 'utf8')).toBe('a\n')
    } finally {
      meanwhile.times = 0
      rmSync(folder, { recursive: true })
    }
  },
)
