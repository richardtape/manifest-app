import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { entry, hashOf } from '../testing/lockfile.js'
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
/** The lockfile npm would write for a package.json, with these entries besides. */
function lockOf(pkg: Data, entries: Data = {}, over: Data = {}) {
  const { dependencies, devDependencies, optionalDependencies, peerDependencies } = pkg
  const listed = {
    ...(peerDependencies as Record<string, string>),
    ...(dependencies as Record<string, string>),
    ...(devDependencies as Record<string, string>),
    ...(optionalDependencies as Record<string, string>),
  }
  const direct = Object.fromEntries(
    Object.entries(listed).map(([name, v]) => [`node_modules/${name}`, entry(name, v)]),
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
    [
      'overridden at the version it has',
      added({ overrides: { 'express@4.22.3': '5.1.0' } }),
      'express',
    ],
    [
      'overridden at a range, by "."',
      added({ overrides: { 'express@^4': { '.': '5.1.0' } } }),
      'express',
    ],
    ['overridden by "."', added({ overrides: { express: { '.': '5.1.0' } } }), 'express'],
  ])('a package the app came with, %s, is refused by name', (_, pkg, name) => {
    expect(refused(pkg)).toContain(`${name} came with the app`)
  })

  it('an override of another package, or of what a pinned one depends on, is none of the pinned', () => {
    for (const overrides of [
      { '@xmldom/xmldom@0.8.1': '0.8.15' },
      { 'express@4.22.3': { qs: '6.13.0' } },
      { 'express-more@1.0.0': '1.0.1' },
    ])
      expect(refused(added({ overrides })) ?? '').not.toContain('came with the app')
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

  it.each([
    [
      'another package’s tarball, and no hash',
      { version: '4.22.3', resolved: `${REGISTRY}is-odd/-/is-odd-3.0.1.tgz` },
    ],
    ['another package’s tarball', { ...entry('is-odd', '4.22.3') }],
    ['another version’s tarball', { ...entry('express', '5.1.0'), version: '4.22.3' }],
    [
      'a tarball by another way',
      {
        ...entry('express', '4.22.3'),
        resolved: `${REGISTRY}is-odd/../express/-/express-4.22.3.tgz`,
      },
    ],
    ['another package by its own name', { ...entry('is-odd', '4.22.3'), name: 'is-odd' }],
  ])('a pinned name that installs %s is refused', (_, value) => {
    const why = refused(added(), lockOf(added(), { 'node_modules/express': value }))
    expect(why).toContain('node_modules/express')
  })

  it.each([
    ['missing', undefined],
    ['at another version', entry('express', '5.1.0')],
  ])('a direct dependency whose entry is %s is refused', (_, value) => {
    const why = refused(added(), lockOf(added(), { 'node_modules/express': value }))
    expect(why).toMatch(/express.*4\.22\.3/)
  })

  it.each(['devDependencies', 'optionalDependencies', 'peerDependencies'])(
    'each of the %s has its entry too',
    (section) => {
      const pkg = added({ [section]: { qs: '6.14.0' } })
      const lockfile = lockOf(pkg, { 'node_modules/qs': undefined })
      expect(refused(pkg, lockfile)).toMatch(/qs.*6\.14\.0/)
    },
  )

  it('a peer npm may go without has no entry, and a dev version is the one installed', () => {
    const pkg = added({
      peerDependencies: { ms: '2.1.3' },
      peerDependenciesMeta: { ms: { optional: true } },
    })
    expect(refused(pkg, lockOf(pkg, { 'node_modules/ms': undefined }))).toBeNull()
    const twice = added({ devDependencies: { marked: '14.0.0' } })
    expect(refused(twice)).toBeNull()
  })

  it.each([
    ['none', undefined],
    ['an empty one', ''],
    ['not text', 7],
  ])('an entry whose hash is %s is refused', (_, integrity) => {
    const value = { ...entry('qs', '6.14.0'), integrity }
    const why = refused(added(), lockOf(added(), { 'node_modules/qs': value }))
    expect(why).toMatch(/node_modules\/qs.*integrity/)
  })

  it.each([
    [
      'a key that leads elsewhere',
      'node_modules/x/../express',
      { ...entry('is-odd', '3.0.1'), name: 'is-odd' },
    ],
    [
      'a name that leads elsewhere',
      'node_modules/qs',
      {
        ...entry('is-odd', '3.0.1'),
        name: 'x/../is-odd',
        resolved: `${REGISTRY}x/../is-odd/-/x/../is-odd-3.0.1.tgz`,
      },
    ],
    ['no version', 'node_modules/qs', { ...entry('qs', '6.14.0'), version: undefined }],
  ])('an entry with %s is refused', (_, key, value) => {
    expect(refused(added(), lockOf(added(), { [key]: value }))).toContain(key)
  })

  const own = entry('qs', '6.14.0').integrity
  it.each([
    ['a list', `${own} ${hashOf('other')}`],
    ['with options', `${own}?foo`],
    ['of a kind npm does not write', hashOf('qs', 'sha256')],
    ['of the wrong length', hashOf('qs', 'sha1').replace('sha1-', 'sha512-')],
    ['not base64 as it is written', own.replace(/.==$/, '!==')],
  ])('a hash that is %s is refused', (_, integrity) => {
    const value = { ...entry('qs', '6.14.0'), integrity }
    const why = refused(added(), lockOf(added(), { 'node_modules/qs': value }))
    expect(why).toMatch(/node_modules\/qs.*integrity/)
  })

  it('an old package’s sha1 passes', () => {
    const value = { ...entry('qs', '6.14.0'), integrity: hashOf('qs', 'sha1') }
    expect(refused(added(), lockOf(added(), { 'node_modules/qs': value }))).toBeNull()
  })

  it.each([
    ['another package', entry('is-odd', '3.0.1')],
    ['another version', entry('qs', '6.13.0')],
  ])('one hash for %s too is refused', (_, other) => {
    const lockfile = lockOf(added(), {
      'node_modules/qs': entry('qs', '6.14.0'),
      'node_modules/marked/node_modules/other': {
        ...other,
        name: other.resolved.split('/')[3],
        integrity: entry('qs', '6.14.0').integrity,
      },
    })
    expect(refused(added(), lockfile)).toMatch(/the same "integrity"/)
  })

  it('one package in two places has one hash, and passes', () => {
    const twice = {
      'node_modules/qs': entry('qs', '6.14.0'),
      'node_modules/marked/node_modules/qs': entry('qs', '6.14.0'),
    }
    expect(refused(added(), lockOf(added(), twice))).toBeNull()
  })

  it('what npm writes passes: scoped packages, other platforms’ and a deeper alias', () => {
    const pkg = added({
      devDependencies: { '@types/node': '22.0.0' },
      optionalDependencies: {
        fsevents: '2.3.3',
        '@rollup/rollup-win32-x64-msvc': '4.30.0',
      },
    })
    const lockfile = lockOf(pkg, {
      'node_modules/fsevents': {
        ...entry('fsevents', '2.3.3'),
        optional: true,
        os: ['darwin'],
      },
      'node_modules/string-width-cjs': {
        ...entry('string-width', '4.2.3'),
        name: 'string-width',
      },
      'node_modules/marked/node_modules/@scope/deep': entry('@scope/deep', '1.0.0-rc.1'),
    })
    expect(refused(pkg, lockfile)).toBeNull()
  })

  it.each([
    ['nothing', null],
    ['not an object', '{ broken'],
  ])('where what the app had is %s, no change to its packages is taken', (_, had) => {
    const after = { packageJson: JSON.stringify(added()), lockfile: lockOf(added()) }
    expect(packagesRefused({ packageJson: had }, after, pinnedIn(had))).toMatch(
      /cannot read the app’s package\.json/,
    )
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

  it('every package a new app starts with is pinned, and we name none the skeleton has not', () => {
    const packageJson = JSON.parse(skeleton('package.json')) as {
      dependencies: Record<string, string>
    }
    const names = Object.keys(packageJson.dependencies)
    expect(pinnedIn(packageJson)).toEqual(expect.arrayContaining(names))
    expect(names).toEqual(expect.arrayContaining(SKELETON_PACKAGES))
  })

  it('the skeleton’s own two files, as npm wrote them, pass', () => {
    const after = {
      packageJson: skeleton('package.json'),
      lockfile: skeleton('package-lock.json'),
    }
    expect(packagesRefused({ packageJson: {} }, after, [])).toBeNull()
  })
})
