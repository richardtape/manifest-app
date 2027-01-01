import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openStore } from './db.js'
import { VERSION } from './migrate.js'
import { execOn, pragmaOf, scratchDir } from './testing.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})
function aFile(): string {
  const { dir, remove } = scratchDir()
  cleanups.push(remove)
  return join(dir, 'app.sqlite')
}

describe('a store that a newer program of ours has used', () => {
  const NEWER = `create table things_to_come (id text); pragma user_version = ${VERSION + 1};`

  it('is not opened: it says which versions, and nothing in it or beside it has changed', () => {
    const file = aFile()
    execOn(file, NEWER)
    const before = readFileSync(file)
    expect(() => openStore(file)).toThrow(
      new RegExp(
        `^Our server has not started.* version ${VERSION + 1}, .* up to ${VERSION}:.*newer program.*ORIENTATION`,
      ),
    )
    expect(readFileSync(file).equals(before)).toBe(true)
    expect(readdirSync(dirname(file))).toEqual(['app.sqlite'])
  })

  it('a new one, and one of this version, are opened, as often as you like', () => {
    const file = aFile()
    openStore(file).close()
    expect(pragmaOf(file, 'user_version')).toBe(VERSION)
    openStore(file).close()
    expect(pragmaOf(file, 'user_version')).toBe(VERSION)
  })
})
