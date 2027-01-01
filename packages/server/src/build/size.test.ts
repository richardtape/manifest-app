import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

/** No source file in these folders is over 400 lines, and no test file over 800. */
const SOURCE = fileURLToPath(new URL('..', import.meta.url))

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

/**
 * A static `import` or `export … from` a relative path: `type`, and the path. Only a whole statement
 * of types is dropped as it is compiled (`verbatimModuleSyntax`): `import { type A }` loads the file.
 */
const FROM =
  /^(?:import|export)\s+(type\s+)?(?:[\w$\s,*]*(?:\{[^}]*\})?\s*from\s+)?'(\.[^']+)'/gm
/** The files this one loads by a relative path, wherever they are: none by `import type`. */
const loadedBy = (file: string) =>
  [...readFileSync(SOURCE + file, 'utf8').matchAll(FROM)]
    .filter(([, type]) => !type)
    .map(([, , path]) => join(dirname(file), path!.replace(/\.js$/, '.ts')))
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

it.each(sourcesIn('build', 'builders', 'draw'))('%s is at most 400 lines', (file) =>
  expect(linesOf(file)).toBeLessThanOrEqual(400),
)

it.each(testsIn('build', 'builders', 'draw'))('%s is at most 800 lines', (file) =>
  expect(linesOf(file)).toBeLessThanOrEqual(800),
)

it('no file in build/, builders/ or draw/ is in an import cycle', () => {
  const cycles = sourcesIn('build', 'builders', 'draw').flatMap(
    (file) => cycleOf(file)?.join(' -> ') ?? [],
  )
  expect(cycles).toEqual([])
})

it('finds the files it is meant to hold', () => {
  expect(sourcesIn('build')).not.toEqual([])
  expect(testsIn('build')).not.toEqual([])
  expect(sourcesIn('draw')).not.toEqual([])
  expect(sourcesIn('build').flatMap(loadedBy)).not.toEqual([])
})
