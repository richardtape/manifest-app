import { describe, expect, it } from 'vitest'
import type { Saved } from '../builders/builder.js'
import type { Change } from '../platform/source.js'
import { atTheDesk } from './testing/at-the-desk.js'
import { startedRound, until, write } from './testing/harness.js'
import { entry, hashOf, lockfileOf } from './testing/lockfile.js'
import { pretend, SAID } from './testing/pretend.js'

describe('what a commit may carry', () => {
  const FONT = Buffer.from('wOF2\0\0\0\0')
  const font: Change = {
    op: 'write',
    path: 'public/a.woff2',
    content: FONT.toString('base64'),
    encoding: 'base64',
  }
  const had = { express: '4.22.2' }
  const dependencies = { ...had, marked: '14.1.0' }
  const lock = (more = {}) => write('package-lock.json', lockfileOf(dependencies, more))
  const packages = write('package.json', JSON.stringify({ type: 'module', dependencies }))
  const added = [packages, lock()]
  /** The app as it is, its lockfile included. */
  const app = (lockfile = lockfileOf(had)) => ({
    files: { 'package-lock.json': lockfile },
  })
  const may = { mayAddPackages: true }

  it('a package and its lockfile land for a builder that may add one, and no other', async () => {
    await atTheDesk(
      async (desk) => {
        expect(await desk.save(added, SAID)).toHaveProperty('saved')
        expect(desk.packageJson()).toMatchObject({ dependencies })
      },
      app(),
      may,
    )
    await atTheDesk(async (desk) => {
      expect(await desk.save(added, SAID)).toMatchObject({
        refused: expect.stringContaining('cannot add a package'),
      })
    }, app())
  })

  it('a package the app has with another hash is refused by save, which can read the app’s', async () => {
    const other = { ...entry('express', '4.22.2'), integrity: hashOf('other') }
    const changes = [packages, lock({ 'node_modules/express': other })]
    const { h } = await atTheDesk(
      async (desk) => {
        expect(desk.check(changes, SAID)).toBeNull()
        expect(await desk.save(changes, SAID)).toMatchObject({
          refused: expect.stringMatching(/node_modules\/express.*"integrity"/),
        })
      },
      app(),
      may,
    )
    expect(h.attempts).toEqual([])
  })

  it('a lockfile over 1 MiB is still read, and one that cannot be read lets none through', async () => {
    const large = lockfileOf(had, { 'node_modules/big': { note: 'x'.repeat(1_100_000) } })
    await atTheDesk(
      async (desk) => {
        expect(await desk.save(added, SAID)).toHaveProperty('saved')
      },
      app(large),
      may,
    )
    await atTheDesk(
      async (desk) => {
        expect(await desk.save(added, SAID)).toMatchObject({
          refused: expect.stringContaining('cannot read the app’s package-lock.json'),
        })
      },
      app('{}'),
      may,
    )
  })

  it('a Stop while the app’s lockfile is read, and nothing is committed', async () => {
    const answers: Saved[] = []
    const round: { stop?: () => void } = {}
    const { builder, did } = pretend(
      async ({ desk }) => {
        await until(
          () => round.stop !== undefined,
          () => 'no round',
        )
        answers.push(await desk.save(added, SAID))
        return { kind: 'stopped' }
      },
      { is: may },
    )
    const { h, conversation } = await startedRound({
      script: {},
      builder,
      ...app(),
      fileRead: (path) => void (path === 'package-lock.json' && round.stop?.()),
    })
    round.stop = () => h.rounds.stop(conversation)
    await until(
      () => did.includes('close 1'),
      () => did,
    )
    expect(answers).toEqual([expect.objectContaining({ code: 'STOPPED' })])
    expect(h.attempts).toEqual([])
  })

  it.each([
    '../x',
    '/etc/passwd',
    '.git/config',
    'node_modules/a.js',
    'docs/plan.md',
    'Dockerfile',
  ])(
    'an earlier save is not said to have changed %s, which no commit of a builder’s can',
    async (path) => {
      const { h } = await atTheDesk(async (desk) => {
        const lost = [{ op: 'delete' as const, path }]
        expect(await desk.save([font], { ...SAID, lost })).toHaveProperty('refused')
        const good = [{ op: 'delete' as const, path: 'public/old.html' }]
        expect(await desk.save([font], { ...SAID, lost: good })).toHaveProperty('saved')
      })
      expect(h.attempts).toHaveLength(1)
    },
  )

  it('a file is read whole, as its bytes, the text it has and a font alike', async () => {
    const { h } = await atTheDesk(async (desk) => {
      expect(await desk.bytes('routes/weeks.js')).toEqual({
        bytes: Buffer.from('export const weeks = []\n'),
      })
      await desk.save([font], SAID)
      expect(await desk.bytes('public/a.woff2')).toEqual({ bytes: FONT })
      expect(await desk.bytes('nothing.js')).toEqual({ unreadable: 'not-found' })
    })
    expect(h.commits[0]?.changes).toEqual([font])
  })
})
