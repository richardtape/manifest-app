import { describe, expect, it } from 'vitest'
import type { Change } from '../../platform/source.js'
import { lockfileOf } from '../testing/lockfile.js'
import { filesRefused, nameRefused } from './files.js'

/**
 * F3 TASK 6: THE GUARDS (Review Focus 1). A move the lead proposes that would harm the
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
  it('one path twice is sent back before the platform refuses it', () => {
    expect(guard([write('a.js', '1'), write('b.js'), write('a.js', '2')])).toMatch(
      /^a\.js is here twice/,
    )
    expect(guard([{ op: 'delete', path: 'server.js' }, write('server.js')])).toMatch(
      /^server\.js is here twice/,
    )
    // Two names to the platform, though not to a laptop.
    expect(guard([write('a.js'), write('A.js')])).toBeNull()
  })

  it('half of a character is no text, in a file or in its name; a whole one is', () => {
    expect(guard([write('a.js', "const x = '\ud83d'")])).toMatch(/^a\.js holds half of/)
    expect(guard([write('a\udc00.js')])).toMatch(/half of a character/)
    expect(guard([write('a.js', "const x = '\u{1f600} é'")])).toBeNull()
  })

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

describe('commit: the plan is what we agreed, and no builder’s to write', () => {
  const SENT_BACK =
    'docs/plan.md is what we agreed with them: build to it, never change it'

  it.each([
    ['written', write('docs/plan.md', '# Ours')],
    ['deleted', { op: 'delete', path: 'docs/plan.md' } as const],
    ['written by a part of it', write('docs/plan.md:2', '# Ours')],
  ])('docs/plan.md %s is sent back', (_, change) => {
    const tree = { paths: [...TREE.paths, 'docs/plan.md'] }
    for (const may of [false, true])
      expect(filesRefused([change], tree, PACKAGE, may)).toBe(SENT_BACK)
  })
})

const bytes = (path: string, head: string, size = head.length + 8): Change => {
  const file = Buffer.alloc(size)
  file.write(head, 'latin1')
  return { op: 'write', path, content: file.toString('base64'), encoding: 'base64' }
}
const KB = 1024
const MB = 1024 * KB

describe('commit: the platform’s own limits, said before it is asked', () => {
  it.each([
    ['a.png', '\x89PNG\r\n\x1a\n'],
    ['a.jpg', '\xff\xd8\xff'],
    ['a.jpeg', '\x89PNG\r\n\x1a\n'],
    ['a.gif', 'GIF87a'],
    ['b.gif', 'GIF89a'],
    ['a.webp', 'RIFF\0\0\0\0WEBP'],
    ['a.ico', '\0\0\x01\0'],
    ['a.pdf', '%PDF-\0'],
    ['a.woff', 'wOFF'],
    ['public/fonts/A.WOFF2', 'wOF2'],
    ['a.ttf', '\0\x01\0\0'],
    ['a.otf', 'OTTO'],
  ])('a picture, PDF or font passes as base64: %s', (path, head) => {
    expect(guard([bytes(path, head)])).toBeNull()
  })

  it('a picture, PDF or font of 2 MiB passes, and one byte more is refused by path and size', () => {
    expect(guard([bytes('big.woff2', 'wOF2', 2 * MB)])).toBeNull()
    expect(guard([bytes('big.woff2', 'wOF2', 2 * MB + 1)])).toBe(
      'big.woff2 is 2097153 bytes: a picture, PDF or font may be at most 2097152 bytes (2 MiB). Make it smaller, or leave it out of the app',
    )
  })

  it('a 30 MB file is refused by name', () => {
    expect(guard([bytes('media/lecture.mp4', 'ftyp', 30 * MB)])).toMatch(
      /^media\/lecture\.mp4 is 31457280 bytes: /,
    )
    expect(guard([write('data/dump.json', 'x'.repeat(30 * MB))])).toMatch(
      /^data\/dump\.json is 31457280 bytes: a text file may be at most 1048576 bytes \(1 MiB\)/,
    )
  })

  it('text is measured in bytes, and may hold no NUL', () => {
    expect(guard([write('a.txt', 'é'.repeat(MB / 2))])).toBeNull()
    expect(guard([write('a.txt', `${'é'.repeat(MB / 2)}x`)])).toMatch(
      /^a\.txt is 1048577/,
    )
    expect(guard([write('a.bin', 'a\0b')])).toMatch(/^a\.bin \(3 bytes\).*NUL/)
  })

  it('no other binary: not other bytes, nor another ending, nor text as base64', () => {
    expect(guard([bytes('a.png', 'PK\x03\x04\0', 20)])).toMatch(
      /^a\.png \(20 bytes\) is not a picture, PDF or font/,
    )
    expect(guard([bytes('public/app.js', '\x89PNG\r\n\x1a\n', 20)])).toMatch(
      /^public\/app\.js \(20 bytes\).*\.png, \.jpg/,
    )
    const text = Buffer.from('%PDF-1.4 all of it words').toString('base64')
    expect(
      guard([{ op: 'write', path: 'a.pdf', content: text, encoding: 'base64' }]),
    ).toMatch(/^a\.pdf \(24 bytes\) is text: send it as text/)
    expect(
      guard([{ op: 'write', path: 'a.png', content: 'not base64!', encoding: 'base64' }]),
    ).toMatch(/^a\.png.*base64/)
  })

  it('a base64 file is not searched for secrets as text, and its path still is checked', () => {
    // Base64 that reads as an access key's id, as it stands in the request.
    const content = `AAEAAAAA+AKIA0123456789ABCDEF+AA`
    const font: Change = { op: 'write', path: 'a.ttf', content, encoding: 'base64' }
    expect(Buffer.from(content, 'base64').toString('base64')).toBe(content)
    expect(guard([font])).toBeNull()
    expect(guard([{ ...font, path: '../a.ttf' }])).toMatch(/app's own files/)
  })

  it('at most 500 files in one commit', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => write(`f/${i}.js`))
    expect(guard(many(500))).toBeNull()
    expect(guard(many(501))).toBe(
      '501 files are too many for one commit, which takes at most 500: send them in several commits',
    )
  })

  it('and at most 8 MiB, counted as it is sent: base64 at its encoded size', () => {
    const fonts = (n: number) =>
      Array.from({ length: n }, (_, i) => bytes(`f/${i}.woff`, 'wOFF', 2 * MB))
    expect(guard(fonts(2))).toBeNull()
    // Three files of 2 MiB are 6 MiB of bytes and just over 8 MiB as they are sent.
    expect(guard(fonts(3))).toMatch(
      /^this commit is \d+ bytes as it is sent, and may be at most 8388608 \(8 MiB\).*f\/0\.woff/,
    )
  })
})

describe('commit: a builder that may add a package sends it with its lockfile', () => {
  const next = {
    ...PACKAGE,
    dependencies: { ...PACKAGE.dependencies, marked: '14.1.0' },
  }
  const lock = lockfileOf(next.dependencies)
  const pkg = write('package.json', JSON.stringify(next))
  const locked = write('package-lock.json', lock)
  const pi = (changes: Change[]) => filesRefused(changes, TREE, PACKAGE, true)

  it('both in one commit pass', () => {
    expect(pi([pkg, locked])).toBeNull()
  })

  it('ours may still not add a package', () => {
    expect(filesRefused([pkg, locked], TREE, PACKAGE, false)).toMatch(
      /cannot add a package/,
    )
    expect(guard([pkg, locked])).toMatch(/cannot add a package/)
  })

  it('either without the other is refused', () => {
    expect(pi([pkg])).toMatch(/same commit/)
    expect(pi([locked])).toMatch(/same commit/)
  })

  it('neither is ever deleted', () => {
    expect(pi([{ op: 'delete', path: 'package-lock.json' }, pkg])).toBe(
      'package-lock.json is never deleted',
    )
    expect(pi([{ op: 'delete', path: 'package.json' }])).toBe(
      'package.json is never deleted',
    )
  })

  it('the rule of the packages is asked of them', () => {
    const range = { ...next, dependencies: { ...next.dependencies, marked: '^14.1.0' } }
    expect(pi([write('package.json', JSON.stringify(range)), locked])).toMatch(
      /one exact version/,
    )
  })
})

describe('commit: what npm installs is only what the two files say, for every builder', () => {
  const tree = {
    paths: [...TREE.paths, 'node_modules/passport/lib/index.js', 'npm-shrinkwrap.json'],
  }
  const both = (change: Change) =>
    [false, true].map((may) => filesRefused([change], tree, PACKAGE, may))

  it.each([
    'node_modules/passport/lib/index.js',
    'Node_Modules/passport/index.js',
    'parts/node_modules/x.js',
    'node_modules',
  ])('%s is never written or deleted', (path) => {
    for (const why of [
      ...both(write(path)),
      ...both({ op: 'delete', path: 'node_modules/passport/lib/index.js' }),
    ])
      expect(why).toMatch(/^node_modules is what npm installs/)
    expect(guard([write(path)])).toContain(path)
  })

  it('a file only named like it passes', () => {
    expect(
      guard([write('docs/node_modules.md'), write('my_node_modules/a.js')]),
    ).toBeNull()
  })

  it.each(['npm-shrinkwrap.json', 'NPM-Shrinkwrap.JSON', 'parts/npm-shrinkwrap.json'])(
    '%s is never written: npm would install from it',
    (path) => {
      const [ours, pi] = both(write(path, '{}'))
      expect(ours).toMatch(/cannot add a package.*package-lock\.json/)
      expect(pi).toMatch(/npm-shrinkwrap\.json.*package-lock\.json/)
    },
  )

  it('nor deleted', () => {
    for (const why of both({ op: 'delete', path: 'npm-shrinkwrap.json' }))
      expect(why).toMatch(/package-lock\.json/)
  })
})

describe('commit: no model without the level of the app’s data', () => {
  const AI = 'ai:\n  models: [ubc-luna]\n'
  const commits = (content: string) => guard([write('manifest.yaml', content)])

  it.each(['low', 'medium', 'high', 'very-high', 'public', 'internal', 'confidential'])(
    'a model with the level %s passes, the platform’s earlier names too',
    (level) => {
      expect(commits(`${AI}data:\n  classification: ${level}\n`)).toBeNull()
    },
  )

  const WITH = `${AI}data:\n  classification: high\n`
  it.each([
    ['no level, which the platform would read as medium', AI],
    ['data, with no level in it', `${AI}data:\n  retention_days: 30\n`],
    ['a level only in a comment', `${AI}data:\n  # classification: high\n`],
    ['a level that is not one', `${AI}data:\n  classification: secret\n`],
    ['a level in capitals', `${AI}data:\n  classification: High\n`],
    ['an embedding model alone', 'ai:\n  models: [default-embed]\n'],
    ['its models in a shape we do not follow', 'ai:\n  models: &all\n    - ubc-luna\n'],
    ['no level, and text wrapped before it', `description: An app\n  for a class\n${AI}`],
  ])('is sent back with %s: the level is missing', (_, content) => {
    const why = commits(content)
    expect(why).toMatch(/names an AI model, so it must say how sensitive/)
    expect(why).toMatch(/data:.*classification:/)
    for (const level of [
      /low \(public information\)/,
      /medium \(internal, not personal\)/,
      /high \(any personal information/,
      /very-high \(health/,
    ])
      expect(why).toMatch(level)
    expect(why).toMatch(/what the app holds/)
  })

  it.each([
    ['the level twice', `${WITH}  classification: high\n`],
    ['a quoted key', `"ai": { models: [ubc-luna] }\ndata:\n  classification: high\n`],
    ['a key with an escape in it', '"a\\x69": { "mod\\x65ls": [ubc-luna] }\n'],
    [
      'all of it in braces',
      '{ ai: { models: [ubc-luna] }, data: { classification: low } }\n',
    ],
    ['a second document', `${WITH}---\n${AI}`],
    ['an unusual space before the level', `${AI}data: { classification:\u00a0low }\n`],
    ['a tab in it', `name:\tposts\n${WITH}`],
    [
      'a level beside something else in braces',
      `${AI}data: { classification: high, retention_days: 30 }\n`,
    ],
  ])(
    'is sent back with %s: we cannot read it, and never that the level is missing',
    (_, content) => {
      const why = commits(content)
      expect(why).toMatch(/we cannot read this manifest\.yaml/)
      expect(why).toMatch(/each top-level value on one line, or under `>`/)
      expect(why).toMatch(/no tabs/)
      expect(why).not.toMatch(/must say|missing|names an AI model/)
    },
  )

  it.each([
    [
      'a description wrapped onto a second line',
      `description: An app\n  for a class\n${WITH}`,
    ],
    ['the same, quoted', `description: "An app\n  for a class"\n${WITH}`],
    ['a leading ---', `---\n${WITH}`],
    ['a closing ...', `${WITH}...\n`],
    [
      'a list over several lines',
      `services: [\n  { type: mongo, name: db },\n]\n${WITH}`,
    ],
    ['a tab in a comment', `# one\ttwo\n${WITH}`],
    [
      'an unusual space in its description',
      `description: An app\u00a0for a class\n${WITH}`,
    ],
  ])('passes with a level, and %s', (_, content) => {
    expect(commits(content)).toBeNull()
  })

  it.each([
    ['no AI and no level', 'manifest: 1\nname: posts\n'],
    ['an empty list of models', 'ai:\n  models: []\n'],
    ['no AI, in a shape we do not follow', 'description: an app\n  for a class\n'],
  ])('passes with %s', (_, content) => {
    expect(commits(content)).toBeNull()
  })

  it('a commit that leaves manifest.yaml alone is not asked about it', () => {
    expect(guard([write('routes/list.js')])).toBeNull()
  })
})
