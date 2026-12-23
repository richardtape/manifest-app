import { existsSync, readdirSync, readFileSync } from 'node:fs'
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

it('finds the files it is meant to hold', () => {
  expect(sourcesIn('build')).not.toEqual([])
  expect(testsIn('build')).not.toEqual([])
})
