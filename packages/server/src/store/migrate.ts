import type { DatabaseSync } from 'node:sqlite'

/**
 * THE FILE'S VERSION (`pragma user_version`), and how an older one is brought up to it.
 *
 * - 0: F2 never set one, so every file it left is at 0. Its schema counts as version 1.
 * - 2: F3 Decision 12. `conversations` gains `building` and `built`. SQLite cannot alter a
 *   `check`, so the table is rebuilt.
 * - 3: F3 Task 8. `runs` gains `detail`, the round's own facts; `questions` is a new table,
 *   which `schema.sql` makes.
 * - 4: F4 Decision 14. `conversations` gains `waiting` and `set-aside`, and `waiting_since`, its
 *   place in the app's line. Rebuilt again, as for 2: one rebuild brings 0, 2 or 3 up to it.
 * - 5: F6 Decision 3. `persons` gains `email`, `here_at` and `last_here`; `apps`, `members`,
 *   `watch_tokens`, `history` and `emails` are new tables, which `schema.sql` makes.
 * - 6: F6b D5. `minted`, the ids of the tokens our page mints, is a new table, which
 *   `schema.sql` makes.
 * - 7: F6b sitting 5 (the review's I2). `watched`, the id of every watch token we were handed, is a
 *   new table, which `schema.sql` makes: the current one is still `watch_tokens`'.
 * - 8: the adoption note's question 10 (`EventFrame.actor`). `history` gains `actor`, who acted, as
 *   the platform sent it; an event kept before names nobody.
 * - 9: F5b Task 5. `assessment_answers`, the privacy assessment's answers as our agent suggested and
 *   the person typed them, is a new table, which `schema.sql` makes.
 * - 10: minors m97. `member_names`, every person ever kept as a member of an app by their newest
 *   name, is a new table, which `schema.sql` makes; filled here from the members kept now.
 * - 11: 6836-BFB8. `problems` gains `reason`, why a model's answer was refused, in our words; a
 *   problem kept before has none.
 * - 12: the slower model. `plans` gains `written_by`, `smaller` when the smaller model wrote it; a plan
 *   kept before says nothing.
 * - 13: the slower model. `model_outage`, our usual model not answering while it lasts, is a new table,
 *   which `schema.sql` makes.
 * - 14: `model_outage` gains `smaller_since`, for a time when no model answers at all; an outage kept
 *   before had the smaller one answering from its start.
 * - 15: asking better questions. `conversations` gains `stories`, the list to agree. Rebuilt again,
 *   and now with a `waiting_since` to keep: one rebuild brings any older file up to it.
 * - 16: a second builder. `runs` gains `builder`, who writes the app in it, ours for every run kept
 *   before; and `place`, the builder's own.
 * - 17: `own`, this store's own id, is a new table, which `schema.sql` makes.
 * - 18: the mock-ups. `conversations` gains `choosing`: rebuilt again, as for 15. `drawings`, `mockups` and `mockup_pages`
 *   are new tables, which `schema.sql` makes.
 *
 * `schema.sql` runs first, and makes a new file's tables as they are now. Only an existing
 * table keeps the definition it was made with, which is what this corrects.
 */
export const VERSION = 18

const versionOf = (db: DatabaseSync): number =>
  (db.prepare('pragma user_version').get() as { user_version: number }).user_version

/**
 * A STORE THAT A NEWER PROGRAM OF OURS HAS WRITTEN IS NOT OPENED: it may hold what this one does not know, and would be
 * served wrongly without a word. Asked first of all, before anything is changed in it.
 */
export function refuseNewer(db: DatabaseSync): void {
  const version = versionOf(db)
  if (version > VERSION)
    throw new Error(
      `Our server has not started. Its store is at version ${version}, and this program knows versions up to ${VERSION}: a newer program of ours has used it. Nothing in it was changed. Start the newer program, or go back as its docs/ORIENTATION.md says beside "Version ${version}".`,
    )
}

/**
 * The one definition of `conversations`, read out of `schema.sql` itself, so the rebuild can
 * never disagree with it.
 */
function conversationsColumns(schema: string): string {
  const found = /create table if not exists conversations \(([\s\S]*?)\n\);/.exec(schema)
  if (found?.[1] === undefined)
    throw new Error('schema.sql defines no conversations table')
  return found[1]
}

/** The columns every version has. `waiting_since`, version 4's, is copied when the file has it. */
const COLUMNS =
  'id, person_id, project_id, title, state, description, created_at, updated_at'

export function migrate(db: DatabaseSync, schema: string): void {
  const version = versionOf(db)
  if (version < 18) rebuildConversations(db, schema)
  if (version < 3) {
    // A new file's runs already have it (schema.sql); sitting 2's do not.
    const columns = db.prepare('pragma table_info(runs)').all() as { name: string }[]
    if (!columns.some((column) => column.name === 'detail'))
      db.exec('alter table runs add column detail text')
  }
  if (version < 5) {
    // A new file's persons already have them (schema.sql); F5's do not.
    const columns = db.prepare('pragma table_info(persons)').all() as { name: string }[]
    for (const column of ['email', 'here_at', 'last_here'])
      if (!columns.some((has) => has.name === column))
        db.exec(`alter table persons add column ${column} text`)
  }
  if (version < 8) {
    // A new file's history already has it (schema.sql); version 7's does not.
    const columns = db.prepare('pragma table_info(history)').all() as { name: string }[]
    if (!columns.some((column) => column.name === 'actor'))
      db.exec('alter table history add column actor text')
  }
  if (version < 10)
    // The names of the members kept now; anyone taken off before this version is not known.
    db.exec(
      `insert or ignore into member_names (project_id, user_id, display_name)
       select project_id, user_id, display_name from members`,
    )
  if (version < 11) {
    // A new file's problems already have it (schema.sql); version 10's do not.
    const columns = db.prepare('pragma table_info(problems)').all() as { name: string }[]
    if (!columns.some((column) => column.name === 'reason'))
      db.exec('alter table problems add column reason text')
  }
  if (version < 12) {
    // A new file's plans already have it (schema.sql); version 11's do not.
    const columns = db.prepare('pragma table_info(plans)').all() as { name: string }[]
    if (!columns.some((column) => column.name === 'written_by'))
      db.exec('alter table plans add column written_by text')
  }
  if (version < 14) {
    // A new file's outage already has it (schema.sql); version 13's does not.
    const columns = db.prepare('pragma table_info(model_outage)').all() as {
      name: string
    }[]
    if (!columns.some((column) => column.name === 'smaller_since')) {
      db.exec('alter table model_outage add column smaller_since text')
      db.exec('update model_outage set smaller_since = since')
    }
  }
  if (version < 16) {
    // A new file's runs already have them (schema.sql); version 15's do not.
    const columns = db.prepare('pragma table_info(runs)').all() as { name: string }[]
    if (!columns.some((column) => column.name === 'builder'))
      db.exec("alter table runs add column builder text not null default 'ours'")
    if (!columns.some((column) => column.name === 'place'))
      db.exec('alter table runs add column place text')
  }
  if (version < VERSION) db.exec(`pragma user_version = ${VERSION}`)
}

function rebuildConversations(db: DatabaseSync, schema: string): void {
  // SQLITE'S OWN TWELVE STEPS (its "Making Other Kinds Of Table Schema Changes"). Foreign keys
  // off, OUTSIDE the transaction, where the pragma is a no-op: `messages`, `plans` and `runs`
  // reference `conversations`, and name it, so they reach the new table once it is renamed.
  db.exec('pragma foreign_keys = off')
  const had = db.prepare('pragma table_info(conversations)').all() as { name: string }[]
  // Without its place, a change waiting its turn would be waiting for nothing, for good.
  const columns = had.some((column) => column.name === 'waiting_since')
    ? `${COLUMNS}, waiting_since`
    : COLUMNS
  try {
    db.exec('begin')
    try {
      db.exec(`create table conversations_next (${conversationsColumns(schema)}\n)`)
      db.exec(
        `insert into conversations_next (${columns}) select ${columns} from conversations`,
      )
      db.exec('drop table conversations')
      db.exec('alter table conversations_next rename to conversations')
      db.exec(
        'create index if not exists conversations_by_person on conversations (person_id)',
      )
      db.exec(
        'create index if not exists conversations_by_project on conversations (project_id, state)',
      )
      const broken = db.prepare('pragma foreign_key_check').all()
      if (broken.length > 0)
        throw new Error('the rebuilt conversations broke a reference')
      db.exec('commit')
    } catch (error) {
      db.exec('rollback')
      throw error
    }
  } finally {
    db.exec('pragma foreign_keys = on')
  }
}
