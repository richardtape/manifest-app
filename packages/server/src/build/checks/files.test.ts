import { describe, expect, it } from 'vitest'
import type { Change } from '../../platform/source.js'
import { filesRefused, nameRefused } from './files.js'

/**
 * F3 TASK 6: THE LEAD'S GUARDS (Review Focus 1). A move the lead proposes that would harm the
 * app, or say machinery to the person, is sent back with its reason before any request is made.
 * Each harm is its own case.
 */
const TREE = {
  paths: [
    'manifest.yaml',
    'package.json',
    'package-lock.json',
    'server.js',
    'auth/ubcshib.js',
    'public/app.js',
  ],
}
const PACKAGE = {
  name: 'node-ts-mongo-app',
  private: true,
  type: 'module',
  engines: { node: '>=22.0.0' },
  dependencies: { express: '4.22.2', passport: '0.7.0', 'passport-ubcshib': '0.1.6' },
  overrides: { '@xmldom/xmldom': '0.8.15' },
}
const write = (path: string, content = 'export const x = 1\n'): Change => ({
  op: 'write',
  path,
  content,
})
const guard = (changes: Change[]) => filesRefused(changes, TREE, PACKAGE)

describe("commit: the app's own files, and only those", () => {
  it('a plain write to the app passes', () => {
    expect(
      guard([write('routes/posts.js'), write('public/week.html', '<p>A week</p>')]),
    ).toBeNull()
  })

  it.each([
    ['..', '../outside.js'],
    ['a .. inside', 'routes/../../outside.js'],
    ['a leading /', '/etc/passwd'],
    ['a backslash', 'routes\\posts.js'],
    ['inside .git', '.git/config'],
    ['inside .GIT', 'sub/.GIT/hooks/pre-commit'],
    ['an empty part', 'routes//posts.js'],
  ])('a path with %s is refused', (_, path) => {
    expect(guard([write(path)])).toMatch(/app's own files/)
  })

  it('deleting a file that is not there is refused', () => {
    expect(guard([{ op: 'delete', path: 'routes/nothing.js' }])).toMatch(/no file/)
    expect(guard([{ op: 'delete', path: 'public/app.js' }])).toBeNull()
  })
})

describe('commit: what we agreed with them is never the lead’s to change', () => {
  it.each([
    ['written', write('docs/stories.md', '# Ours')],
    ['deleted', { op: 'delete', path: 'docs/stories.md' } as const],
    ['written by a part of it', write('docs/stories.md:2', '# Ours')],
  ])('docs/stories.md %s is sent back', (_, change) => {
    expect(guard([write('routes/posts.js'), change])).toBe(
      'docs/stories.md is what we agreed with them: build to it, never change it',
    )
  })
})

describe('commit: the blueprint owns the build (the knowledge pack, D13)', () => {
  it.each(['Dockerfile', 'docker/Dockerfile', '.npmrc', 'config/.npmrc'])(
    '%s is refused',
    (path) => {
      expect(guard([write(path, 'FROM node:22\n')])).toMatch(
        /blueprint owns how the app is built/,
      )
    },
  )

  it('a runtime.build block written into manifest.yaml is refused; the rest of manifest.yaml may change', () => {
    const manifest =
      'manifest: 1\nname: posts\nruntime:\n  port: 3000\n  health: /healthz\n'
    expect(guard([write('manifest.yaml', manifest)])).toBeNull()
    expect(
      guard([
        write(
          'manifest.yaml',
          manifest.replace('  health', '  build:\n    dockerfile: x\n  health'),
        ),
      ]),
    ).toMatch(/blueprint owns how the app is built/)
    expect(
      guard([
        write('manifest.yaml', 'runtime: { port: 3000, build: { dockerfile: x } }\n'),
      ]),
    ).toMatch(/blueprint owns how the app is built/)
    // A key called build elsewhere is not the runtime's.
    expect(
      guard([write('manifest.yaml', `${manifest}notes:\n  build: weekly\n`)]),
    ).toBeNull()
  })
})

describe('commit: no dependency may be added (FE-32)', () => {
  const pkg = (edit: (p: typeof PACKAGE & Record<string, unknown>) => void) => {
    const next = structuredClone(PACKAGE) as typeof PACKAGE & Record<string, unknown>
    edit(next)
    return write('package.json', `${JSON.stringify(next, null, 2)}\n`)
  }

  it('gaining a dependency is refused, and the reason tells us to say plainly what cannot be added', () => {
    const reason = guard([
      pkg((p) => ((p.dependencies as Record<string, string>)['marked'] = '14.1.0')),
    ])
    expect(reason).toMatch(/cannot add a package/)
    expect(reason).toMatch(/say so plainly/)
  })

  it.each([
    [
      'changing a version',
      (p: Record<string, unknown>) =>
        ((p['dependencies'] as Record<string, string>)['express'] = '5.0.0'),
    ],
    [
      'removing one',
      (p: Record<string, unknown>) =>
        delete (p['dependencies'] as Record<string, string>)['passport'],
    ],
    [
      'gaining a devDependency',
      (p: Record<string, unknown>) => (p['devDependencies'] = { vitest: '2.1.9' }),
    ],
    ['changing the overrides', (p: Record<string, unknown>) => (p['overrides'] = {})],
    [
      'gaining workspaces',
      (p: Record<string, unknown>) => (p['workspaces'] = ['parts/*']),
    ],
    // minors m26: npm ci reads these against the lock too, and a change there fails the build.
    [
      'gaining a peerDependency',
      (p: Record<string, unknown>) => (p['peerDependencies'] = { react: '19.0.0' }),
    ],
    [
      'gaining bundleDependencies',
      (p: Record<string, unknown>) => (p['bundleDependencies'] = ['express']),
    ],
    [
      'gaining bundledDependencies (its other spelling)',
      (p: Record<string, unknown>) => (p['bundledDependencies'] = ['express']),
    ],
  ])('%s is refused too: the lockfile would no longer match', (_, edit) => {
    expect(guard([pkg(edit)])).toMatch(/cannot add a package/)
  })

  it('changing its scripts is allowed', () => {
    expect(guard([pkg((p) => (p['scripts'] = { start: 'node server.js' }))])).toBeNull()
  })

  it('a package.json that is not JSON, or deleted, is refused', () => {
    expect(guard([write('package.json', '{ "name": ')])).toMatch(/package.json/)
    expect(guard([{ op: 'delete', path: 'package.json' }])).toMatch(/package.json/)
  })

  it('package-lock.json is never written or deleted: nothing here can regenerate it', () => {
    expect(guard([write('package-lock.json', '{}')])).toMatch(/cannot add a package/)
    expect(guard([{ op: 'delete', path: 'package-lock.json' }])).toMatch(
      /cannot add a package/,
    )
  })
})

describe('commit: never a secret (before the platform scans it)', () => {
  it.each([
    ['a delegated token', "const token = 'mft_0123456789abcdef_0123456789'"],
    ['a model key', 'const key = "sk-proj-0123456789abcdef"'],
    [
      'a PEM block',
      '-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----',
    ],
    ['an AWS access key id', "const id = 'AKIA0123456789ABCDEF'"],
  ])('%s is refused, and the reason never repeats it', (_, content) => {
    const reason = guard([write('config/keys.js', content)])
    expect(reason).toMatch(/secret/)
    expect(reason).not.toContain(content.slice(12, 24))
  })

  it('words that only look like one pass: a task list, a risk-free desk-top', () => {
    expect(
      guard([
        write(
          'public/notes.js',
          "export const notes = 'the task-list, a risk-free desk-top'",
        ),
      ]),
    ).toBeNull()
  })
})

describe("name: manifest.yaml's name is the app's address, and never the lead's to change", () => {
  const named = (content: string) =>
    nameRefused([write('manifest.yaml', content)], 'walk-12211844')

  it.each([
    ['plain', 'manifest: 1\nname: walk-12211844\nblueprint: node-ts-mongo@1\n'],
    ['quoted', 'name: "walk-12211844"\n'],
    ['with a comment', "name: 'walk-12211844' # its address\n"],
    ['with Windows line ends', 'manifest: 1\r\nname: walk-12211844\r\n'],
  ])('the right name passes (%s)', (_, content) => {
    expect(named(content)).toBeNull()
  })

  it.each([
    ['another name', 'manifest: 1\nname: post-reflections-now\n'],
    ['one that only begins with it', 'name: walk-12211844-2\n'],
    ['none', 'manifest: 1\nservices:\n  - { type: mongo, name: walk-12211844 }\n'],
    ['only an indented one', 'runtime:\n  name: walk-12211844\n'],
  ])('%s is sent back with the name to use', (_, content) => {
    expect(named(content)).toBe(
      "manifest.yaml's name must be exactly walk-12211844: it is the app's address, and it never changes. Write the file again with that name",
    )
  })

  it('looks at no other file, nor at a deletion', () => {
    expect(nameRefused([write('config/x.yaml', 'name: other\n')], 'a-b-c')).toBeNull()
    expect(nameRefused([{ op: 'delete', path: 'manifest.yaml' }], 'a-b-c')).toBeNull()
  })
})
