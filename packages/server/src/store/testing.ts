import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * FOR TESTS ONLY: nothing outside a test file imports this. It reads the database file
 * behind the store's back, so a check of "no credential anywhere" sees every row the store
 * wrote, including the ones no method of the store would ever answer.
 */
const { DatabaseSync } = createRequire(import.meta.url)(
  'node:sqlite',
) as typeof import('node:sqlite')

/** Every row of every table, as one string per table. */
export function dumpAll(file: string): Record<string, string> {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const tables = db
      .prepare("select name from sqlite_master where type = 'table'")
      .all() as { name: string }[]
    return Object.fromEntries(
      tables.map(({ name }) => [
        name,
        JSON.stringify(db.prepare(`select * from "${name}"`).all()),
      ]),
    )
  } finally {
    db.close()
  }
}

/** A directory of its own, and a way to remove it. */
export function scratchDir(): { dir: string; remove: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'manifest-app-store-'))
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

/** A pragma's value in the file, read behind the store's back (the migration's tests). */
export function pragmaOf(file: string, name: 'user_version'): number {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    return (db.prepare(`pragma ${name}`).get() as Record<string, number>)[name] ?? -1
  } finally {
    db.close()
  }
}

/** Runs SQL against a file with no store in the way: to write what F2 left behind. */
export function execOn(file: string, sql: string): void {
  const db = new DatabaseSync(file)
  try {
    db.exec(sql)
  } finally {
    db.close()
  }
}

/** How a table was made, as the file says it. */
export function tableOf(file: string, name: string): string {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const row = db.prepare('select sql from sqlite_master where name = ?').get(name)
    return (row as { sql: string }).sql
  } finally {
    db.close()
  }
}
