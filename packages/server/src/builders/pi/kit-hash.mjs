import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * WHICH KIT AN IMAGE WAS MADE FROM. scripts/pi-image.sh labels the image with this, and our server compares it with
 * the kit it has itself (place.ts): the two are written together, and one without the other fails in ways that
 * nobody could read.
 */
const KIT = fileURLToPath(new URL('./kit', import.meta.url))

/**
 * Of every file, by its name and what is in it; no test, and nothing whose name begins with a dot.
 *
 * @param {string} [folder]
 */
export function hashOfKit(folder = KIT) {
  const all = createHash('sha256')
  const names = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile() && !/^\.|\.test\.ts$/.test(one.name))
    .map((one) => join(one.parentPath, one.name).slice(folder.length + 1))
    .sort()
  for (const name of names) {
    const its = createHash('sha256').update(readFileSync(join(folder, name)))
    all.update(`${name}\0${its.digest('hex')}\n`)
  }
  return all.digest('hex')
}

if (import.meta.main) process.stdout.write(`${hashOfKit()}\n`)
