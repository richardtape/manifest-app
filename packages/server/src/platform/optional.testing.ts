import type { Guided, Optional } from './optional.js'

/** AN OPTIONAL PIECE AS THE PLATFORM WILL SERVE IT (better apps, Task 7), for the tests. */
export const PLAIN = {
  name: 'node-ts-mongo-app',
  private: true,
  type: 'module',
  dependencies: { express: '4.22.3', mongodb: '7.10.1' },
}
/** Words found nowhere else: seen in a prompt, a log or a frame, the lockfile leaked. */
export const LOCK_MARK = 'sha512-THE-LOCKFILES-OWN-TEXT'
const PACKAGE_TEXT = `${JSON.stringify(
  { ...PLAIN, dependencies: { ...PLAIN.dependencies, 'ubc-manifest-live': '0.1.0' } },
  null,
  2,
)}\n`
export const LOCK_TEXT = `${JSON.stringify(
  {
    name: PLAIN.name,
    lockfileVersion: 3,
    packages: {
      'node_modules/ubc-manifest-live': { version: '0.1.0', integrity: LOCK_MARK },
    },
  },
  null,
  2,
)}\n`
const DESCRIPTION = "Everybody's screen changes as things happen, with no reload."
export const GUIDE = '# Live updates\n\nPublish a change once it is saved.'

export const LIVE: Optional = {
  name: 'live',
  path: 'optional/live/SKILL.md',
  description: DESCRIPTION,
  guide: GUIDE,
  packageJson: PACKAGE_TEXT,
  lockfile: LOCK_TEXT,
}
export const LIVE_FILES = [
  {
    path: 'optional/live/SKILL.md',
    content: `---\nname: live\ndescription: "${DESCRIPTION}"\n---\n\n${GUIDE}\n`,
  },
  { path: 'optional/live/package.json', content: PACKAGE_TEXT },
  { path: 'optional/live/package-lock.json', content: LOCK_TEXT },
]

/** A PIECE EVERY NEW APP HAS (Task 8), as the platform serves it: its guide alone. */
export const SIGNIN: Guided = {
  name: 'signin',
  path: 'pieces/signin/SKILL.md',
  guide: '# Sign-in and roles\n\nGuard a route with `signin.requireStaff`.',
}
export const SIGNIN_FILES = [
  {
    path: 'pieces/signin/SKILL.md',
    content: `---\nname: signin\ndescription: Use when people sign in.\n---\n\n${SIGNIN.guide}\n`,
  },
]
/** One whose package has a name of its own, and a second guide, for the builder alone (Task 8). */
export const COMPONENTS: Guided[] = [
  {
    name: 'components',
    path: 'pieces/components/SKILL.md',
    guide: 'A page is made of elements.',
  },
  {
    name: 'components',
    path: 'pieces/components/GUIDE.md',
    guide: '# Guide to the elements\n\n## ubc-chart\nBars.',
    builder: true,
  },
]
export const COMPONENTS_FILES = [
  // As the platform lists them, by name: the second guide first.
  { path: 'pieces/components/GUIDE.md', content: `${COMPONENTS[1]!.guide}\n` },
  {
    path: 'pieces/components/SKILL.md',
    content: `---\nname: ubc-web-components\ndescription: Use when you build a page.\n---\n${COMPONENTS[0]!.guide}\n`,
  },
]
/** package.json of an app with these packages, beside the plain one's. */
export const packageWith = (...packages: string[]) => ({
  ...PLAIN,
  dependencies: {
    ...PLAIN.dependencies,
    ...Object.fromEntries(packages.map((name) => [name, '0.1.0'])),
  },
})
