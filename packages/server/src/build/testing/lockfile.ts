import { createHash } from 'node:crypto'

/** A hash as npm writes one, a different one for each thing named. */
export const hashOf = (named: string, algorithm = 'sha512') =>
  `${algorithm}-${createHash(algorithm).update(named).digest('base64')}`

/** A lockfile's entry for a package from npm. */
export const entry = (name: string, version: string) => ({
  version,
  resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`,
  integrity: hashOf(`${name}@${version}`),
})

/** A lockfile that lists these as the app's own, each from npm, with these entries besides. */
export const lockfileOf = (
  dependencies: Record<string, string>,
  more: Record<string, unknown> = {},
) =>
  JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': { dependencies },
      ...Object.fromEntries(
        Object.entries(dependencies).map(([name, version]) => [
          `node_modules/${name}`,
          entry(name, version),
        ]),
      ),
      ...more,
    },
  })
