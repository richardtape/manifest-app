import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { packagesRefused, pinnedIn, SKELETON_PACKAGES } from './packages.js'

/** pi may add a package: only with a lockfile that says exactly what it installs, from npm. */
const REGISTRY = 'https://registry.npmjs.org/'
type Data = Record<string, unknown>
const BEFORE = {
  name: 'app',
  type: 'module',
  dependencies: { express: '4.22.3', 'ubc-manifest-signin': '1.0.0' },
}
const added = (more: Data = {}, over: Data = {}) => ({
  ...BEFORE,
  dependencies: { ...BEFORE.dependencies, marked: '14.1.0' },
  ...more,
  ...over,
})
const entry = (name: string, version: string) => ({
  version,
  resolved: `${REGISTRY}${name}/-/${name}-${version}.tgz`,
})
/** The lockfile npm would write for a package.json, with these entries besides. */
function lockOf(pkg: Data, entries: Data = {}, over: Data = {}) {
  const { dependencies, devDependencies, optionalDependencies, peerDependencies } = pkg
  const direct = Object.fromEntries(
    Object.entries((dependencies ?? {}) as Record<string, string>).map(([name, v]) => [
      `node_modules/${name}`,
      entry(name, v),
    ]),
  )
  const root = {
    name: 'app',
    dependencies,
    devDependencies,
    optionalDependencies,
    peerDependencies,
  }
  return JSON.stringify({
    name: 'app',
    lockfileVersion: 3,
    packages: { '': root, ...direct, ...entries },
    ...over,
  })
}
const refused = (pkg: Data, lockfile: string | null = lockOf(pkg), before = BEFORE) =>
  packagesRefused(
    { packageJson: before },
    { packageJson: JSON.stringify(pkg), lockfile },
    pinnedIn(before),
  )

describe('a package is added with its lockfile', () => {
  it('a new package at one version, with a lockfile that lists it from npm, passes', () => {
    expect(refused(added())).toBeNull()
    expect(refused(added({ devDependencies: { vitest: '3.0.0-beta.1' } }))).toBeNull()
    expect(refused(added(), lockOf(added(), {}, { lockfileVersion: 2 }))).toBeNull()
  })

  it('package.json changed and the lockfile did not is refused', () => {
    expect(refused(added(), null)).toMatch(/package-lock\.json.*same commit/)
  })

  it('a change that installs nothing different needs no lockfile', () => {
    expect(refused({ ...BEFORE, scripts: { start: 'node server.js' } }, null)).toBeNull()
  })

  it('a package.json that is not an object is refused', () => {
    expect(
      packagesRefused({ packageJson: BEFORE }, { packageJson: '[1', lockfile: '{}' }, []),
    ).toMatch(/package\.json must stay valid JSON/)
  })

  it.each([
    '^14.1.0',
    '~14.1.0',
    '*',
    '',
    '14',
    '14.1.x',
    '>=14.1.0',
    '14.1.0 || 15.0.0',
    'v14.1.0',
    'latest',
    'npm:other@1.0.0',
    'https://example.com/marked.tgz',
    'git+ssh://git@github.com/o/marked.git',
    'github:o/marked',
    'o/marked',
    'file:../marked',
    'link:../marked',
    'workspace:*',
  ])('a version that is not one exact version is refused: "%s"', (version) => {
    for (const section of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
      'overrides',
    ]) {
      const pkg = added({
        [section]: {
          ...(section === 'dependencies' ? added().dependencies : {}),
          marked: version,
        },
      })
      const why = refused(pkg)
      expect(why, section).toContain('marked')
      expect(why, section).toMatch(/one exact version/)
    }
  })

  it('an override nested under another is held to the same, and npm’s $name is let through', () => {
    const nested = (value: string) => added({ overrides: { express: { qs: value } } })
    expect(refused(nested('^6.0.0'))).toMatch(/qs.*one exact version/)
    expect(refused(nested('6.14.0'))).toBeNull()
    expect(refused(nested('$marked'))).toBeNull()
    expect(refused(added({ overrides: { qs: '$@scope/name' } }))).toBeNull()
    expect(refused(added({ dependencies: { marked: '$express' } }))).toMatch(
      /one exact version/,
    )
  })

  it('workspaces are refused: they install from folders, not from npm', () => {
    expect(refused(added({ workspaces: ['parts/*'] }))).toMatch(/workspaces/)
  })

  it.each([
    ['a package missing', { ...BEFORE }],
    [
      'another version',
      added({ dependencies: { ...BEFORE.dependencies, marked: '14.0.0' } }),
    ],
    [
      'a package more',
      added({
        dependencies: { ...BEFORE.dependencies, marked: '14.1.0', qs: '6.14.0' },
      }),
    ],
    ['a section more', added({ devDependencies: { qs: '6.14.0' } })],
  ])('a lockfile whose root has %s is refused', (_, locked) => {
    expect(refused(added(), lockOf(locked))).toMatch(/does not list the same packages/)
  })

  it.each([
    ['not JSON', '{ "lockfileVersion": '],
    ['of version 1', lockOf(added(), {}, { lockfileVersion: 1 })],
    ['without packages', JSON.stringify({ lockfileVersion: 3 })],
    ['without a root', JSON.stringify({ lockfileVersion: 3, packages: {} })],
    ['with an entry that is nothing', lockOf(added(), { 'node_modules/qs': null })],
  ])('a lockfile %s is refused', (_, lockfile) => {
    expect(refused(added(), lockfile)).toMatch(/cannot be read/)
  })

  it.each([
    ['another registry', 'https://registry.yarnpkg.com/qs/-/qs-6.14.0.tgz'],
    ['a look-alike host', 'https://registry.npmjs.org.evil.example/qs.tgz'],
    ['a user at another host', 'https://registry.npmjs.org@evil.example/qs.tgz'],
    ['no TLS', 'http://registry.npmjs.org/qs/-/qs-6.14.0.tgz'],
    ['the mirror', 'http://127.0.0.1:7108/qs/-/qs-6.14.0.tgz'],
    ['a file', 'file:../qs'],
    ['a git address', 'git+ssh://git@github.com/o/qs.git#abc'],
  ])('an address in it that is %s is refused', (_, resolved) => {
    const lockfile = lockOf(added(), {
      'node_modules/qs': { version: '6.14.0', resolved },
    })
    const why = refused(added(), lockfile)
    expect(why).toContain('node_modules/qs')
    expect(why).toContain(REGISTRY)
  })

  it.each([
    ['a link', 'node_modules/qs', { resolved: 'parts/qs', link: true }],
    [
      'a link at npm’s address',
      'node_modules/qs',
      { ...entry('qs', '1.0.0'), link: true },
    ],
    ['a folder of the app', 'parts/qs', { version: '1.0.0' }],
    ['without an address', 'node_modules/qs', { version: '1.0.0' }],
    ['bundled, but in nothing', 'node_modules/qs', { version: '1.0.0', inBundle: true }],
  ])('an entry that is %s is refused', (_, key, value) => {
    expect(refused(added(), lockOf(added(), { [key]: value }))).toContain(key)
  })

  it('a package bundled inside another has no address, as npm writes it', () => {
    const bundled = {
      'node_modules/marked/node_modules/qs': { version: '1.0.0', inBundle: true },
    }
    expect(refused(added(), lockOf(added(), bundled))).toBeNull()
  })

  it.each([
    [
      'changed',
      added({ dependencies: { ...added().dependencies, express: '5.1.0' } }),
      'express',
    ],
    ['gone', added({}, { dependencies: { express: '4.22.3' } }), 'ubc-manifest-signin'],
    [
      'moved to another section',
      added(
        {},
        {
          dependencies: { 'ubc-manifest-signin': '1.0.0' },
          devDependencies: { express: '4.22.3' },
        },
      ),
      'express',
    ],
    [
      'given again in another section, which npm puts first',
      added({ optionalDependencies: { express: '5.1.0' } }),
      'express',
    ],
    ['overridden', added({ overrides: { express: '5.1.0' } }), 'express'],
    ['overridden by "."', added({ overrides: { express: { '.': '5.1.0' } } }), 'express'],
  ])('a package the app came with, %s, is refused by name', (_, pkg, name) => {
    expect(refused(pkg)).toContain(`${name} came with the app`)
  })

  it('pinned are the skeleton’s, and each piece of ours the app has', () => {
    expect(
      pinnedIn({
        dependencies: {
          'ubc-manifest-live': '1.0.0',
          'ubc-web-components': '1.0.0',
          marked: '14.1.0',
        },
      }),
    ).toEqual([...SKELETON_PACKAGES, 'ubc-manifest-live', 'ubc-web-components'])
  })

  /** The platform's own, beside this repository: read, and never changed. */
  const skeleton = (file: string) =>
    readFileSync(
      new URL(
        `../../../../../../manifest/blueprints/node-ts-mongo/skeleton/${file}`,
        import.meta.url,
      ),
      'utf8',
    )

  it('our list of the skeleton’s packages is the skeleton’s own', () => {
    const { dependencies } = JSON.parse(skeleton('package.json')) as {
      dependencies: Record<string, string>
    }
    expect([...SKELETON_PACKAGES].sort()).toEqual(Object.keys(dependencies).sort())
  })

  it('the skeleton’s own two files, as npm wrote them, pass', () => {
    const after = {
      packageJson: skeleton('package.json'),
      lockfile: skeleton('package-lock.json'),
    }
    expect(packagesRefused({ packageJson: {} }, after, [])).toBeNull()
  })
})
