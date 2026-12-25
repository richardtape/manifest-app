import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  filesOf,
  forPlanner,
  installedIn,
  optionalIn,
  packagesOf,
  piecesOf,
  stateOf,
  stateOfText,
  withGuides,
} from './optional.js'
import {
  COMPONENTS,
  COMPONENTS_FILES,
  LIVE,
  LIVE_FILES,
  LOCK_TEXT,
  packageWith,
  PLAIN,
  SIGNIN,
  SIGNIN_FILES,
} from './optional.testing.js'

/**
 * PIECES AN APP HAS ONLY IF IT NEEDS THEM (better apps, Task 7): which an app has is what its own
 * package.json says, and what we write into it keeps everything else.
 */
afterEach(() => void vi.restoreAllMocks())

describe('optionalIn: the pieces in a knowledge pack', () => {
  const without = (path: string) => LIVE_FILES.filter((file) => !file.path.endsWith(path))
  const instead = (path: string, content: string) => [
    ...without(path),
    { path: `optional/live/${path}`, content },
  ]

  it('one, whole: its name and description from the front matter, its guide without it', () => {
    expect(optionalIn([{ path: 'AGENTS.md', content: 'x' }, ...LIVE_FILES])).toEqual([
      LIVE,
    ])
    expect(LIVE.guide).not.toContain('description:')
  })

  it('none, for a pack with none, and nothing is logged', () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(optionalIn([{ path: 'AGENTS.md', content: 'x' }])).toEqual([])
    expect(warned).not.toHaveBeenCalled()
  })

  it.each([
    ['no guide', without('SKILL.md')],
    ['no package.json', without('/package.json')],
    ['no lockfile', without('package-lock.json')],
    ['a guide with no front matter', instead('SKILL.md', '# Live\n')],
    ['no description', instead('SKILL.md', '---\nname: live\n---\n# Live\n')],
    [
      'the name of another',
      instead('SKILL.md', '---\nname: other\ndescription: x\n---\n# Live\n'),
    ],
    [
      'a description we cannot read',
      instead('SKILL.md', '---\nname: live\ndescription: >\n  x\n---\n# Live\n'),
    ],
    [
      'a package.json without its package',
      instead('package.json', '{"dependencies":{}}'),
    ],
    ['a lockfile that is not JSON', instead('package-lock.json', LOCK_TEXT.slice(1))],
  ])('%s: left out, with one log line that names the piece alone', (_, files) => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(optionalIn(files)).toEqual([])
    expect(warned.mock.calls).toEqual([
      ['An optional piece is not whole, and is left out: live'],
    ])
  })
})

describe('stateOf: whether an app has a piece, and whether it can be given it', () => {
  const dependencies = PLAIN.dependencies
  it.each([
    ['the plain one', PLAIN, 'plain'],
    [
      'another name, and its keys in another order',
      {
        dependencies: Object.fromEntries(Object.entries(dependencies).reverse()),
        name: 'seminar-board',
      },
      'plain',
    ],
    [
      'fields npm installs nothing by',
      { ...PLAIN, scripts: { start: 'node .' } },
      'plain',
    ],
    ['the piece', JSON.parse(LIVE.packageJson), 'has'],
    [
      'the piece at an older version',
      {
        ...PLAIN,
        dependencies: { ...dependencies, 'ubc-manifest-live': '0.0.1' },
      },
      'has',
    ],
    [
      'another version',
      { ...PLAIN, dependencies: { ...dependencies, express: '4.0.0' } },
      'other',
    ],
    [
      'a package more',
      { ...PLAIN, dependencies: { ...dependencies, marked: '1.0.0' } },
      'other',
    ],
    ['a package fewer', { ...PLAIN, dependencies: { express: '4.22.3' } }, 'other'],
    ['overrides', { ...PLAIN, overrides: { express: '5.0.0' } }, 'other'],
    ['workspaces', { ...PLAIN, workspaces: ['parts/*'] }, 'other'],
    ['a devDependency', { ...PLAIN, devDependencies: { marked: '1.0.0' } }, 'other'],
    ['nothing we could read', null, 'other'],
  ])('%s', (_, packageJson, state) => {
    expect(stateOf(LIVE, packageJson)).toBe(state)
  })

  it('package.json that is not there, or not JSON, is neither', () => {
    expect(stateOfText(LIVE, null)).toBe('other')
    expect(stateOfText(LIVE, '{')).toBe('other')
  })
})

describe('installedIn: the guides of the pieces every new app has (Task 8)', () => {
  it('each by its folder, without its front matter; nothing else of the pack', () => {
    const files = [
      { path: 'AGENTS.md', content: 'x' },
      ...LIVE_FILES,
      ...SIGNIN_FILES,
      { path: 'pieces/signin/more.md', content: 'x' },
    ]
    expect(installedIn(files)).toEqual([SIGNIN])
  })

  it('a second guide after its first, whole, and for the builder alone', () => {
    expect(installedIn([...COMPONENTS_FILES, ...SIGNIN_FILES])).toEqual([
      ...COMPONENTS,
      SIGNIN,
    ])
  })

  describe('a third one, of what few apps need', () => {
    const extras = { path: 'pieces/components/EXTRAS.md', content: '# Extras\n' }
    const optional = (version?: string) => ({
      path: 'optional/live/package.json',
      content: JSON.stringify({
        dependencies: version === undefined ? {} : { 'ubc-web-components': version },
      }),
    })
    const EXTRAS = {
      name: 'components',
      path: extras.path,
      guide: '# Extras',
      builder: true,
      version: '0.3.0',
    }

    it('comes last, for the builder alone, with the version that a new app has', () => {
      const pieces = installedIn([optional('0.3.0'), extras, ...COMPONENTS_FILES])
      expect(pieces).toEqual([...COMPONENTS, EXTRAS])
      expect(forPlanner(pieces)).toEqual([COMPONENTS[0]])
    })
    it('is left out when no version is known', () => {
      expect(installedIn([optional(), extras, ...COMPONENTS_FILES])).toEqual(COMPONENTS)
      expect(installedIn([extras, ...COMPONENTS_FILES])).toEqual(COMPONENTS)
    })
    it('goes to an app of that version, and to none made earlier, which has the other two', () => {
      const pieces = [...COMPONENTS, EXTRAS] as typeof COMPONENTS
      const at = (version: string) => ({
        dependencies: { 'ubc-web-components': version },
      })
      for (const alike of ['0.3.0', '0.3.1', '0.3.12'])
        expect(piecesOf(pieces, at(alike)), alike).toEqual(pieces)
      expect(piecesOf(pieces, at('0.3.0-rc.1'))).toEqual(COMPONENTS)
      expect(piecesOf(pieces, at('0.30.0'))).toEqual(COMPONENTS)
      expect(piecesOf(pieces, at('0.2.0'))).toEqual(COMPONENTS)
      expect(piecesOf(pieces, at('0.1.0-rc.1'))).toEqual(COMPONENTS)
    })
  })

  it('no second guide without a first: what it goes on from is not there', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const [second, first] = COMPONENTS_FILES
    expect(installedIn([second!])).toEqual([])
    expect(installedIn([second!, { ...first!, content: 'no front matter' }])).toEqual([])
  })

  it.each([
    ['no front matter', '# Sign-in\n'],
    ['nothing after it', '---\nname: signin\n---\n\n'],
  ])('a guide with %s: left out, with one log line that names it alone', (_, content) => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(installedIn([{ path: 'pieces/signin/SKILL.md', content }])).toEqual([])
    expect(warned.mock.calls).toEqual([
      ["An installed piece's guide cannot be read, and is left out: signin"],
    ])
  })
})

describe('packagesOf', () => {
  it('the names in dependencies; none for what we cannot read', () => {
    expect(packagesOf(PLAIN)).toEqual(['express', 'mongodb'])
    for (const none of [null, 'x', {}, { dependencies: [] }])
      expect(packagesOf(none)).toEqual([])
  })
})

describe('filesOf and withGuides', () => {
  it.each([
    [[], ''],
    [['ubc-manifest-signin'], `\n\n## pieces/signin/SKILL.md\n\n${SIGNIN.guide}`],
    [['ubc-manifest-live'], `\n\n## optional/live/SKILL.md\n\n${LIVE.guide}`],
    [
      ['ubc-manifest-signin', 'ubc-manifest-live'],
      `\n\n## pieces/signin/SKILL.md\n\n${SIGNIN.guide}\n\n## optional/live/SKILL.md\n\n${LIVE.guide}`,
    ],
  ])('an app with %j is shown the guides of those alone', (packages, guides) => {
    expect(withGuides('The pack.', [SIGNIN, LIVE], packageWith(...packages))).toBe(
      `The pack.${guides}`,
    )
  })

  it('the components, by the name of their own package, both guides', () => {
    const both = COMPONENTS.map(({ path, guide }) => `\n\n## ${path}\n\n${guide}`).join(
      '',
    )
    const pieces = [SIGNIN, ...COMPONENTS]
    expect(withGuides('The pack.', pieces, packageWith('ubc-web-components'))).toBe(
      `The pack.${both}`,
    )
    expect(withGuides('The pack.', pieces, packageWith('ubc-manifest-components'))).toBe(
      'The pack.',
    )
  })

  it("the app's own package.json, everything kept but its dependencies; the lockfile byte for byte", () => {
    const app = {
      name: 'seminar-board',
      type: 'module',
      imports: { '#lib/*': './lib/*' },
      scripts: { start: 'node server.js' },
      dependencies: PLAIN.dependencies,
      engines: { node: '>=22.0.0' },
    }
    const live = JSON.parse(LIVE.packageJson) as typeof PLAIN
    expect(filesOf(LIVE, JSON.stringify(app))).toEqual([
      {
        path: 'package.json',
        content: `${JSON.stringify({ ...app, dependencies: live.dependencies }, null, 2)}\n`,
      },
      { path: 'package-lock.json', content: LOCK_TEXT },
    ])
  })

  it('the guide comes after the pack for an app that has the piece, and never otherwise', () => {
    expect(withGuides('The pack.', [LIVE], JSON.parse(LIVE.packageJson))).toBe(
      `The pack.\n\n## optional/live/SKILL.md\n\n${LIVE.guide}`,
    )
    expect(withGuides('The pack.', [LIVE], PLAIN)).toBe('The pack.')
    expect(withGuides('The pack.', [], JSON.parse(LIVE.packageJson))).toBe('The pack.')
  })
})
