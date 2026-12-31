import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * WHICH KIT, AND WHICH IMAGE IS ITS OWN. The kit and our server are written together, and one without the other fails
 * in ways that nobody could read. So an image is named by the kit it was made from: two checkouts on one laptop each
 * have theirs, and neither takes the other's. scripts/pi-image.sh makes it by the name that this says.
 */
const KIT = fileURLToPath(new URL('./kit', import.meta.url))

/**
 * What decides the image: the Dockerfile, and each file it copies, by name. Never whatever else stands in the
 * folder, as an editor's own, which would make another image in that checkout alone. A test holds the two together.
 */
export const KIT_FILES = [
  'Dockerfile',
  'SYSTEM.md',
  ...['ask', 'bash', 'guard', 'say'].map((name) => `agent/extensions/${name}.ts`),
  ...['asks', 'guarding', 'progress'].map((name) => `agent/lib/${name}.ts`),
  ...['agent/models.json', 'agent/settings.json'],
  ...['app.mjs', 'closed-network', 'dev.env', 'ended.mjs', 'files.mjs', 'fresh.mjs'],
  ...['history.mjs', 'merge.mjs', 'mirror.mjs'],
  ...['proxy-answer.mjs', 'proxy-models.mjs', 'proxy-request.mjs', 'proxy.mjs'],
  ...['in-room', 'room.env.mjs', 'run-app', 'sign-in-as', 'signed-in.mjs', 'start-room'],
]

/**
 * The kit as it is now, by its hash; and the image made from it, by its name, with pi's version in it.
 *
 * @param {string} [folder]
 */
export function kitHere(folder = KIT) {
  const all = createHash('sha256')
  for (const name of KIT_FILES) {
    const its = createHash('sha256').update(readFileSync(join(folder, name)))
    all.update(`${name}\0${its.digest('hex')}\n`)
  }
  const hash = all.digest('hex')
  const dockerfile = readFileSync(join(folder, 'Dockerfile'), 'utf8')
  const version = /pi-coding-agent@([\d.]+)/.exec(dockerfile)?.[1]
  if (version === undefined) throw new Error('the Dockerfile names no version of pi')
  return { hash, image: `manifest-app-pi:${version}-${hash.slice(0, 12)}` }
}

if (import.meta.main) {
  const { hash, image } = kitHere()
  process.stdout.write(`${image} ${hash}\n`)
}
