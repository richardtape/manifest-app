/** The platform's own npm mirror, which pi installs from: the image's NPM_CONFIG_REGISTRY, to the letter. */
export const MIRROR = 'http://host.docker.internal:7108/'

/**
 * A lockfile with npm's own address where npm wrote the mirror's: at the START of a "resolved", and nowhere
 * else, so that any other address is still there to be refused (build/checks/lockfile.ts). By its text, so
 * that all else stays as npm wrote it. A quote inside a JSON text is `\"`, so none of those is taken for one.
 *
 * @param {string} text
 */
export const npmsOwn = (text) =>
  text.replace(
    new RegExp(`("resolved"\\s*:\\s*")${MIRROR.replaceAll('.', '\\.')}`, 'g'),
    '$1https://registry.npmjs.org/',
  )
