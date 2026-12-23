import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Change } from '../../platform/source.js'
import { entry, hashOf } from '../testing/lockfile.js'
import { keptRefused } from './lockfile.js'

/**
 * npm looks in its cache by an entry's hash before it fetches the address, so the hash decides what
 * is installed: what the app already has keeps its own.
 */
const SKELETON = readFileSync(
  new URL(
    '../../../../../../manifest/blueprints/node-ts-mongo/skeleton/package-lock.json',
    import.meta.url,
  ),
  'utf8',
)
type Entry = Record<string, unknown>
type Lock = { packages: Record<string, Entry> }
/** The skeleton's lockfile, edited. */
const edited = (edit: (packages: Lock['packages']) => void) => {
  const lock = JSON.parse(SKELETON) as Lock
  edit(lock.packages)
  return JSON.stringify(lock)
}
const at = (packages: Lock['packages'], name: string) => packages[`node_modules/${name}`]!
const refused = (lockfile: string, present: string | null = SKELETON) =>
  keptRefused(
    [{ op: 'write', path: 'package-lock.json', content: lockfile }],
    async () =>
      present === null
        ? { unreadable: 'not-found' as const }
        : { bytes: Buffer.from(present) },
  )

describe('a package the app has keeps its hash', () => {
  const added = (packages: Lock['packages']) => {
    packages['node_modules/is-odd'] = entry('is-odd', '3.0.1')
    packages['node_modules/is-number'] = entry('is-number', '6.0.0')
  }

  it('a package added beside the skeleton’s passes', async () => {
    expect(await refused(edited(added))).toBeNull()
  })

  it.each(['passport', 'express', 'pause'])(
    '%s with another’s hash is refused by name',
    async (name) => {
      const lockfile = edited((packages) => {
        added(packages)
        at(packages, name)['integrity'] = at(packages, 'is-odd')['integrity']
      })
      expect(await refused(lockfile)).toMatch(
        new RegExp(`node_modules/${name}.*"integrity"`),
      )
    },
  )

  it('one npm moved elsewhere in the tree passes with its hash, and not with another', async () => {
    const moved = (integrity?: string) =>
      edited((packages) => {
        const was = at(packages, 'pause')
        packages['node_modules/passport/node_modules/pause'] = {
          ...was,
          ...(integrity === undefined ? {} : { integrity }),
        }
        packages['node_modules/pause'] = entry('pause', '0.1.0')
      })
    expect(await refused(moved())).toBeNull()
    expect(await refused(moved(hashOf('other')))).toMatch(
      /node_modules\/passport\/node_modules\/pause.*"integrity"/,
    )
  })

  it('a place keeps its package: no alias takes it over, at any version', async () => {
    const lockfile = edited((packages) => {
      packages['node_modules/pause'] = { ...entry('is-odd', '3.0.1'), name: 'is-odd' }
    })
    expect(await refused(lockfile)).toMatch(/node_modules\/pause.*must stay pause/)
  })

  it('and may change its version', async () => {
    const lockfile = edited((packages) => {
      packages['node_modules/pause'] = entry('pause', '0.1.0')
    })
    expect(await refused(lockfile)).toBeNull()
  })

  it.each([
    ['not there', null],
    ['not JSON', '{ '],
    ['without packages', '{}'],
  ])('where the app’s own lockfile is %s, none is taken', async (_, present) => {
    expect(await refused(SKELETON, present)).toMatch(
      /cannot read the app’s package-lock\.json/,
    )
  })

  it('a commit with no lockfile asks nothing of the platform', async () => {
    const changes: Change[] = [{ op: 'write', path: 'server.js', content: '' }]
    const never = () => Promise.reject(new Error('read'))
    expect(await keptRefused(changes, never)).toBeNull()
  })
})
