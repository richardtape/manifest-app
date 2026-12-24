import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanups } from '../../build/testing/fixtures.js'
import {
  ALICE,
  BASE,
  FILES,
  harness,
  NEW_TOKEN,
  type H,
  type Options,
} from '../../build/testing/harness.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Change } from '../../platform/source.js'
import { pi } from './index.js'
import { watching } from './pi-round.testing.js'
import { pretendPlace, type Pretended, type Step } from './pretend-place.testing.js'

/**
 * OUR SERVER DIES, at any moment a test chooses: its rows and the run's place are copied as they are just then, and
 * another server goes on from the copy. The first is left to finish on its own, and nothing of it is looked at.
 */
export interface Died {
  file: string
  its: Pretended
  id: string
  run: string
}

/** `turns`: what pi brings after it. */
export function diesNow(h: H, its: Pretended, id: string, turns: Step[][]): Died {
  const folder = mkdtempSync(join(tmpdir(), 'pi-crash-'))
  cleanups.push(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'app.sqlite')
  for (const part of ['', '-wal', '-shm'])
    if (existsSync(h.file + part)) cpSync(h.file + part, file + part)
  const copy = pretendPlace(turns)
  const run = h.store.latestRun(id)!.id
  cpSync(its.all(run), copy.all(run), { recursive: true })
  return { file, its: copy, id, run }
}

/** The platform's word for changes that leave each file as it was. */
export const nothingNew =
  (files: Record<string, string>) =>
  (_: number, { changes }: { changes: Change[] }) => {
    const now = { ...FILES, ...files }
    if (changes.every((one) => one.op === 'write' && now[one.path] === one.content))
      throw new PlatformRefusal('SOURCE_NOTHING_TO_COMMIT', 400)
  }

/** The next server, carried on. `head` and `files`: the app as the platform has it now. */
export function goesOn(
  { file, its, id }: Died,
  { head = BASE, files = {}, ...options }: Partial<Options> & { head?: string } = {},
) {
  const h = harness(
    {
      script: {},
      builder: pi(its.place, { lookMs: 5 }),
      autoBuild: true,
      sessionIds: 'after',
      files,
      commit: nothingNew(files),
      tree: () => ({
        commitSha: h.commits.length === 0 ? head : `e${h.commits.length}`.padEnd(40, '0'),
      }),
      ...options,
    },
    file,
  )
  h.rounds.interruptedOnBoot()
  h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
  return { h, ...watching(h, id, its) }
}
