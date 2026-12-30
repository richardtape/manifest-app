import { TODAY } from './room.env.mjs'

/**
 * The platform's own npm mirror, which pi installs from beside our own proxy: its NPM_CONFIG_REGISTRY, to the letter.
 * Another place to run pi has another, and says which (`Place.mirror`, builders/pi/place.ts). In a room of the
 * platform's npm writes npm's own addresses by itself, and there is nothing here to put back.
 */
export const MIRROR = TODAY.mirror
const NPM = 'https://registry.npmjs.org/'

/** A text, a mark, or anything else between them. */
const TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s"{}[\],:]+/g

/**
 * Whether this is where an entry keeps its own address: `packages.<place>.resolved`, or in the older half of a
 * lockfile, `dependencies.<name>` as deep as they go, and `.resolved`. A dependency may itself be named
 * `resolved`, and then its value is a version.
 */
function isAnAddress(path) {
  if (path.at(-1) !== 'resolved') return false
  if (path[0] === 'packages') return path.length === 3
  return (
    path.length >= 3 &&
    path.length % 2 === 1 &&
    path.slice(0, -1).every((key, n) => n % 2 === 1 || key === 'dependencies')
  )
}

/**
 * A lockfile with npm's own address where npm wrote the mirror's: at the START of an entry's own "resolved", and
 * nowhere else, so that any other address is still there to be refused (build/checks/lockfile.ts). Only those
 * letters change: all else stays as npm wrote it. What is no JSON is left as it is.
 *
 * @param {string} text
 * @param {string} mirror where whoever wrote it installs from, with its last `/`
 */
export function npmsOwn(text, mirror = MIRROR) {
  if (!text.includes(mirror)) return text
  try {
    JSON.parse(text)
  } catch {
    return text
  }
  /** Where we are: a key for each object we are in, and null for each list. */
  const path = []
  let isKey = false
  let done = ''
  let from = 0
  for (const { 0: token, index } of text.matchAll(TOKEN)) {
    if (token === '{') {
      path.push('')
      isKey = true
    } else if (token === '[') {
      path.push(null)
      isKey = false
    } else if (token === '}' || token === ']') {
      path.pop()
      isKey = false
    } else if (token === ',') isKey = path.at(-1) !== null
    else if (token === ':') isKey = false
    else if (isKey) path[path.length - 1] = JSON.parse(token)
    else if (token.startsWith(`"${mirror}`) && isAnAddress(path)) {
      done += text.slice(from, index + 1) + NPM
      from = index + 1 + mirror.length
    }
  }
  return done + text.slice(from)
}
