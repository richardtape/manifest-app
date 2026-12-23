import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

/** No source file in these folders is over 400 lines, and no test file over 800. */
const SOURCE = fileURLToPath(new URL('..', import.meta.url))

/** Still over 400 lines: an entry goes as soon as its file is short enough. */
const STILL_TO_SPLIT = ['build/round.ts', 'build/moves.ts']

/** The .ts files under these folders, however deep; a folder that is not there has none. */
const filesIn = (...folders: string[]) =>
  folders
    .filter((folder) => existsSync(SOURCE + folder))
    .flatMap((folder) =>
      readdirSync(SOURCE + folder, { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.ts'))
        .map((file) => `${folder}/${file}`),
    )
    .sort()
const sourcesIn = (...folders: string[]) =>
  filesIn(...folders).filter((file) => !file.endsWith('.test.ts'))
const testsIn = (...folders: string[]) =>
  filesIn(...folders).filter((file) => file.endsWith('.test.ts'))
/** As `wc -l` counts them. */
const linesOf = (file: string) =>
  readFileSync(SOURCE + file, 'utf8').split('\n').length - 1

/** A static `import` or `export … from` a relative path: `type`, its names in braces, the path. */
const FROM =
  /^(?:import|export)\s+(type\s+)?(?:[\w$\s,*]*(\{[^}]*\})?\s*from\s+)?'(\.[^']+)'/gm
/** Every name in the braces is a type, and there is no name outside them. */
const typesAlone = (statement: string, names: string | undefined) =>
  names !== undefined &&
  /^(?:import|export)\s*\{/.test(statement) &&
  names
    .slice(1, -1)
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .every((name) => name.startsWith('type '))
/** The files this one loads by a relative path, wherever they are: none for a type's sake alone. */
const loadedBy = (file: string) =>
  [...readFileSync(SOURCE + file, 'utf8').matchAll(FROM)]
    .filter(([statement, type, names]) => !type && !typesAlone(statement, names))
    .map(([, , , path]) => join(dirname(file), path!.replace(/\.js$/, '.ts')))
    .filter((loaded) => loaded.endsWith('.ts') && existsSync(SOURCE + loaded))
/** The shortest way from a file back to itself, each file loading the next; null when there is none. */
const cycleOf = (file: string) => {
  const ways = [[file]]
  const seen = new Set<string>()
  for (const way of ways)
    for (const loaded of loadedBy(way.at(-1)!)) {
      if (loaded === file) return [...way, file]
      if (seen.has(loaded)) continue
      seen.add(loaded)
      ways.push([...way, loaded])
    }
  return null
}

it.each(sourcesIn('build', 'builders').filter((file) => !STILL_TO_SPLIT.includes(file)))(
  '%s is at most 400 lines',
  (file) => expect(linesOf(file)).toBeLessThanOrEqual(400),
)

it.each(testsIn('build', 'builders'))('%s is at most 800 lines', (file) =>
  expect(linesOf(file)).toBeLessThanOrEqual(800),
)

it('nothing in the list is short enough to leave it', () => {
  expect(STILL_TO_SPLIT.filter((file) => linesOf(file) <= 400)).toEqual([])
})

it('no file in build/ or builders/ is in an import cycle', () => {
  const cycles = sourcesIn('build', 'builders').flatMap(
    (file) => cycleOf(file)?.join(' -> ') ?? [],
  )
  expect(cycles).toEqual([])
})

it('finds the files it is meant to hold', () => {
  expect(sourcesIn('build')).not.toEqual([])
  expect(testsIn('build')).not.toEqual([])
  expect(sourcesIn('build').flatMap(loadedBy)).not.toEqual([])
})
