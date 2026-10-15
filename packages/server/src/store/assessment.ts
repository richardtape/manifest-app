import type { DatabaseSync } from 'node:sqlite'
import type { AnswerRow } from '../api/progress.js'

/**
 * F5b TASK 5: THE PRIVACY ASSESSMENT'S ANSWERS, OUR WORK IN PROGRESS (the design's §4; version 9),
 * over the store's one database (`db.ts`), as `minted.ts` keeps F6b's. Each gap of a draft, keyed on
 * the draft's `generatedAt` and the gap's id (FE-46): our agent's suggestion, so leaving the page
 * never pays twice, and the person's answer as they type it, so a collaborator sees the same.
 */
export interface AssessmentStatements {
  /**
   * The draft's gaps, kept once, in its order. A new draft carries the latest earlier draft's answer
   * to a gap with the same id and the same words (Decision 9), never one whose words changed. Held
   * again, a draft keeps what it has.
   */
  holdDraft(
    projectId: string,
    generatedAt: string,
    gaps: { key: string; section: string; ask: string }[],
  ): void
  /** Our agent's suggestions for a held draft, by gap; the draft is suggested from now on. */
  keepSuggestions(
    projectId: string,
    generatedAt: string,
    suggestions: { key: string; suggested: string | null }[],
  ): void
  /** The draft's gaps in its order; none when it was never held. */
  answersFor(projectId: string, generatedAt: string): AnswerRow[]
  /** Whether our agent has answered for the draft. */
  suggestedFor(projectId: string, generatedAt: string): boolean
  /** A person's answer to a gap the draft holds, as typed; false (nothing written) when it holds none. */
  editAnswer(
    projectId: string,
    generatedAt: string,
    key: string,
    answer: string,
    personId: string,
  ): boolean
}

interface AnswerRecord {
  key: string
  section: string
  ask: string
  suggested: string | null
  answer: string | null
  edited_by: string | null
  updated_at: string
}

const rowOf = (row: AnswerRecord): AnswerRow => ({
  key: row.key,
  section: row.section,
  ask: row.ask,
  suggested: row.suggested,
  answer: row.answer,
  editedBy: row.edited_by,
  updatedAt: row.updated_at,
})

export function assessmentStatements(
  db: DatabaseSync,
  now: () => string,
): AssessmentStatements {
  return {
    holdDraft(projectId, generatedAt, gaps) {
      const held = db
        .prepare(
          'select 1 from assessment_answers where project_id = ? and generated_at = ? limit 1',
        )
        .get(projectId, generatedAt)
      if (held !== undefined) return
      // The latest earlier draft's answer to the same gap in the same words, if anyone typed one.
      const carried = db.prepare(
        `select answer, edited_by from assessment_answers
          where project_id = ? and key = ? and ask = ? and answer is not null and generated_at < ?
          order by generated_at desc limit 1`,
      )
      const insert = db.prepare(
        `insert into assessment_answers (project_id, generated_at, key, position, section, ask,
                                         answer, edited_by, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      // m183: a draft is held before any budget is checked, so an app keeps its newest three drafts
      // held (by when, never the time the caller hands) and the newest one a person answered in, the
      // carry-over's source; any older one goes. (An answer whose gap is in neither is not carried.)
      const prune = db.prepare(
        `delete from assessment_answers
          where project_id = ?1 and generated_at not in (
            select generated_at from (
              select generated_at from assessment_answers where project_id = ?1
               group by generated_at order by max(rowid) desc limit 3)
            union
            select * from (
              select generated_at from assessment_answers
               where project_id = ?1 and answer is not null
               order by generated_at desc limit 1))`,
      )
      const at = now()
      db.exec('begin')
      try {
        gaps.forEach((gap, position) => {
          const before = carried.get(projectId, gap.key, gap.ask, generatedAt) as
            { answer: string; edited_by: string | null } | undefined
          insert.run(
            projectId,
            generatedAt,
            gap.key,
            position,
            gap.section,
            gap.ask,
            before?.answer ?? null,
            before?.edited_by ?? null,
            at,
          )
        })
        prune.run(projectId)
        db.exec('commit')
      } catch (error) {
        db.exec('rollback')
        throw error
      }
    },

    keepSuggestions(projectId, generatedAt, suggestions) {
      const at = now()
      const update = db.prepare(
        `update assessment_answers set suggested = ?, suggested_at = ?, updated_at = ?
          where project_id = ? and generated_at = ? and key = ?`,
      )
      db.exec('begin')
      try {
        for (const { key, suggested } of suggestions)
          update.run(suggested, at, at, projectId, generatedAt, key)
        db.exec('commit')
      } catch (error) {
        db.exec('rollback')
        throw error
      }
    },

    answersFor(projectId, generatedAt) {
      const rows = db
        .prepare(
          `select key, section, ask, suggested, answer, edited_by, updated_at
             from assessment_answers where project_id = ? and generated_at = ? order by position`,
        )
        .all(projectId, generatedAt) as unknown as AnswerRecord[]
      return rows.map(rowOf)
    },

    suggestedFor(projectId, generatedAt) {
      return (
        db
          .prepare(
            `select 1 from assessment_answers
              where project_id = ? and generated_at = ? and suggested_at is not null limit 1`,
          )
          .get(projectId, generatedAt) !== undefined
      )
    },

    editAnswer(projectId, generatedAt, key, answer, personId) {
      const { changes } = db
        .prepare(
          `update assessment_answers set answer = ?, edited_by = ?, updated_at = ?
            where project_id = ? and generated_at = ? and key = ?`,
        )
        .run(answer, personId, now(), projectId, generatedAt, key)
      return Number(changes) > 0
    },
  }
}
