import type { DatabaseSync } from 'node:sqlite'

/**
 * OUR USUAL MODEL NOT ANSWERING, WHILE IT LASTS (the slower model, Task 4): one at most. The model's
 * name and times, and nothing of anyone's.
 */
export interface ModelOutage {
  /** The model asked for, whose calls the fallback answers. */
  model: string
  /** When the first of the calls that began it failed: fell back, or was answered by nobody. */
  since: string
  /**
   * Since when the smaller model has answered every one of them; null while nobody does. What the
   * email says, so never a time when nothing answered.
   */
  smallerSince: string | null
  /** When the team was last emailed (claimed before it is sent); null: not yet, or it never went. */
  emailedAt: string | null
  /** That email is still on its way: a restart finishes it. */
  sending: boolean
}

export interface ModelOutageStatements {
  modelOutage(): ModelOutage | undefined
  /** Kept in place of the one before it. */
  keepModelOutage(outage: ModelOutage): void
  endModelOutage(): void
}

export function modelOutageStatements(db: DatabaseSync): ModelOutageStatements {
  return {
    modelOutage() {
      const row = db.prepare('select * from model_outage').get() as
        | {
            model: string
            since: string
            smaller_since: string | null
            emailed_at: string | null
            sending: number
          }
        | undefined
      return row === undefined
        ? undefined
        : {
            model: row.model,
            since: row.since,
            smallerSince: row.smaller_since,
            emailedAt: row.emailed_at,
            sending: row.sending === 1,
          }
    },
    keepModelOutage(outage) {
      db.prepare(
        `insert or replace into model_outage (id, model, since, smaller_since, emailed_at, sending)
         values (1, ?, ?, ?, ?, ?)`,
      ).run(
        outage.model,
        outage.since,
        outage.smallerSince,
        outage.emailedAt,
        outage.sending ? 1 : 0,
      )
    },
    endModelOutage() {
      db.prepare('delete from model_outage').run()
    },
  }
}
