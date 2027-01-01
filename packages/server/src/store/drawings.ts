import type { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { gunzipSync, gzip } from 'node:zlib'
import type { Allowance } from '../api/progress.js'
import type { Drawn } from '../draw/drawer.js'
import type { Ideas, PageIs } from '../draw/ideas.js'

/**
 * WHERE THE DRAWING OF AN APP'S MOCK-UPS IS. `line`: in line for a room. `away`: our models, the platform, or its rooms are
 * away, and we ask again by ourselves. `interrupted`: our server began again, or the token was refused, so it goes on once
 * their page has brought a token. `failed`: nothing was drawn, and nothing will come by itself. What moves it is
 * draw/drawings.ts's.
 */
export type DrawStatus =
  | 'waiting-for-plan'
  | 'drawing'
  | 'line'
  | 'away'
  | 'interrupted'
  | 'done'
  | 'failed'
  | 'stopped'

/** A redraw that they asked for, and that is not drawn yet. */
export interface Wish {
  /** The new design's: `redraw-1`. */
  id: string
  from: string
  words: string
}

export interface Drawing {
  conversationId: string
  /** Our own name for its room on the platform. */
  work: string
  status: DrawStatus
  ideas: Ideas | null
  /** Each design's conversation of pi's, in the room there is. */
  sessions: Record<string, string>
  /** What each of its model sessions has spent, in US dollars; null until the platform has said. */
  agentSessions: Record<string, number | null>
  /** The most that each of the same may spend: what it counts as until then. */
  caps: Record<string, number>
  /** Of theirs, drawn or under way. One that came to nothing is given back. */
  redraws: number
  begunAgain: boolean
  /** The plan that its ideas came from; null when there was none yet, and so the first. */
  planVersion: number | null
  chosen: string | null
  times: { asked: string; first: string | null; last: string | null }
  planChanged: boolean
  /** The next to draw, in order. */
  wishes: Wish[]
  /** How many askings that were paid for each design has been through, and come out of with an error. */
  goes: Record<string, number>
  /** The designs that will not come, each with why, in our words: for our records, and never the page's. */
  lost: Record<string, string>
  /** How many commands were stuck in its rooms and ended there, as the rooms said: for our records. */
  stuck: number
  /** Why it is `failed`. `allowance`: of a spent month, whose it is and when it comes back. */
  failure: { code: string; reference: string; allowance: Allowance | null } | null
  /** There may be a room of it on the platform. */
  hasRoom: boolean
  /** Mock mode's own pages (draw/ready-made.ts). */
  readyMade: boolean
}

/** A design that is whole, as the page is told of it. */
export interface Mockup {
  id: string
  name: string
  say: string
  /** Its own: a redraw may have others than the three. */
  pages: PageIs[]
  /** The design it was drawn from, and what they asked to change; null for the three. */
  from: string | null
  words: string | null
  /** The plan it was drawn from; null when there was none yet, and so the first. */
  planVersion: number | null
  at: string
}

/** A design, ready to be kept: its pages and its files are gzipped. */
export interface PackedDesign extends Pick<Drawn, 'id' | 'design' | 'is'> {
  pages: { key: string; size: string; html: Uint8Array }[]
  files: Uint8Array
}

const zipped = promisify(gzip)
/**
 * Away from our server's own thread: 8 MiB of files would hold it up for some 170 ms. So it is a step of its own, before
 * `keepMockup`: whoever calls that looks first whether the design is still wanted.
 */
export async function packed({ id, design, is, pages, files }: Drawn) {
  const [its, ...html] = await Promise.all([
    // Mostly pictures, which are as small as they get.
    zipped(JSON.stringify(files), { level: 1 }),
    ...pages.map((page) => zipped(page.html)),
  ])
  return {
    ...{ id, design, is, files: its },
    pages: pages.map(({ key, size }, n) => ({ key, size, html: html[n]! })),
  } satisfies PackedDesign
}

export interface DrawingStatements {
  /** The conversation's drawing; undefined for one that has no mock-ups. */
  drawing(conversationId: string): Drawing | undefined
  /** Kept whole, in place of what there was. */
  keepDrawing(drawing: Drawing): void
  drawingsIn(statuses: DrawStatus[]): Drawing[]
  /** The conversations whose mock-ups have no row of what they came to in the trace. Mock mode's own are not among them. */
  drawingsUntold(): string[]
  /** A design, all at once: nobody meets one with a page missing. */
  keepMockup(
    conversationId: string,
    design: PackedDesign,
    of: Pick<Mockup, 'from' | 'words' | 'planVersion'>,
  ): void
  /** The three in their order, then the redraws. */
  mockups(conversationId: string): Mockup[]
  /** One page, as `cleanPage` left it; undefined for one we have not. */
  mockupPage(
    conversationId: string,
    id: string,
    key: string,
    size: string,
  ): string | undefined
  /** What it is, for the build; its files are read by themselves (`mockupFiles`), for they may be 8 MiB. */
  mockupIs(
    conversationId: string,
    id: string,
  ): (Pick<Drawn, 'design' | 'is'> & { planVersion: number | null }) | undefined
  /** A stranger's; none for one we have not. */
  mockupFiles(conversationId: string, id: string): Drawn['files']
  /** A design as it was handed over, for a redraw. Its `files` are a stranger's. */
  drawnMockup(conversationId: string, id: string): Drawn | undefined
  /** All of its mock-ups, or all but one. */
  forgetMockups(conversationId: string, but?: string): void
}

interface DrawingRow {
  conversation_id: string
  work: string
  status: DrawStatus
  ideas: string | null
  sessions: string
  money: string
  redraws: number
  begun_again: number
  plan_version: number | null
  chosen: string | null
  plan_changed: number
  has_room: number
  ready_made: number
  rest: string
  asked_at: string
  first_at: string | null
  last_at: string | null
}
type Money = Pick<Drawing, 'agentSessions' | 'caps'>
type Rest = Pick<Drawing, 'wishes' | 'goes' | 'lost' | 'stuck' | 'failure'>

const drawingOf = (row: DrawingRow): Drawing => ({
  conversationId: row.conversation_id,
  work: row.work,
  status: row.status,
  ideas: row.ideas === null ? null : (JSON.parse(row.ideas) as Ideas),
  sessions: JSON.parse(row.sessions) as Record<string, string>,
  ...(JSON.parse(row.money) as Money),
  redraws: row.redraws,
  begunAgain: row.begun_again === 1,
  planVersion: row.plan_version,
  chosen: row.chosen,
  times: { asked: row.asked_at, first: row.first_at, last: row.last_at },
  planChanged: row.plan_changed === 1,
  // None was counted in one from before they were.
  ...{ stuck: 0, ...(JSON.parse(row.rest) as Omit<Rest, 'stuck'> & Partial<Rest>) },
  hasRoom: row.has_room === 1,
  readyMade: row.ready_made === 1,
})

interface MockupRow {
  id: string
  design: string
  pages: string
  files: Uint8Array
  drawn_from: string | null
  words: string | null
  plan_version: number | null
  at: string
}

/** `one`, `two`, `three`, and then `redraw-1`. */
const THE_THREE = ['one', 'two', 'three']
function inOrder(one: { id: string }, other: { id: string }): number {
  const at = ({ id }: { id: string }) =>
    THE_THREE.includes(id) ? THE_THREE.indexOf(id) : THE_THREE.length
  return at(one) - at(other) || one.id.localeCompare(other.id)
}

const unpacked = (bytes: Uint8Array) => gunzipSync(bytes).toString('utf8')

export function drawingStatements(
  db: DatabaseSync,
  now: () => string,
): DrawingStatements {
  const mockup = (conversationId: string, id: string) =>
    db
      .prepare('select * from mockups where conversation_id = ? and id = ?')
      .get(conversationId, id) as MockupRow | undefined

  return {
    drawing(conversationId) {
      const row = db
        .prepare('select * from drawings where conversation_id = ?')
        .get(conversationId) as DrawingRow | undefined
      return row === undefined ? undefined : drawingOf(row)
    },

    keepDrawing(drawing) {
      const { agentSessions, caps, wishes, goes, lost, stuck, failure, times } = drawing
      db.prepare(
        `insert or replace into drawings
           (conversation_id, work, status, ideas, sessions, money, redraws, begun_again, plan_version, chosen,
            plan_changed, has_room, ready_made, rest, asked_at, first_at, last_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        drawing.conversationId,
        drawing.work,
        drawing.status,
        drawing.ideas === null ? null : JSON.stringify(drawing.ideas),
        JSON.stringify(drawing.sessions),
        JSON.stringify({ agentSessions, caps } satisfies Money),
        drawing.redraws,
        drawing.begunAgain ? 1 : 0,
        drawing.planVersion,
        drawing.chosen,
        drawing.planChanged ? 1 : 0,
        drawing.hasRoom ? 1 : 0,
        drawing.readyMade ? 1 : 0,
        JSON.stringify({ wishes, goes, lost, stuck, failure } satisfies Rest),
        times.asked,
        times.first,
        times.last,
      )
    },

    drawingsIn(statuses) {
      const rows = db
        .prepare(
          `select * from drawings where status in (${statuses.map(() => '?').join(', ')}) order by rowid`,
        )
        .all(...statuses) as unknown as DrawingRow[]
      return rows.map(drawingOf)
    },

    drawingsUntold() {
      const rows = db
        .prepare(
          `select conversation_id as id from drawings where ready_made = 0 and not exists (
             select 1 from trace where run_id = drawings.conversation_id and json_extract(entry, '$.kind') = 'mockups'
           ) order by rowid`,
        )
        .all() as { id: string }[]
      return rows.map(({ id }) => id)
    },

    keepMockup(conversationId, { id, design, is, pages, files }, of) {
      db.exec('begin')
      try {
        db.prepare('delete from mockups where conversation_id = ? and id = ?').run(
          conversationId,
          id,
        )
        db.prepare(
          `insert into mockups (conversation_id, id, design, pages, drawn_from, words, plan_version, at, files)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          conversationId,
          id,
          JSON.stringify(design),
          JSON.stringify(is),
          of.from,
          of.words,
          of.planVersion,
          now(),
          files,
        )
        const keep = db.prepare(
          `insert into mockup_pages (conversation_id, mockup_id, position, key, size, html)
           values (?, ?, ?, ?, ?, ?)`,
        )
        for (const [n, { key, size, html }] of pages.entries())
          keep.run(conversationId, id, n, key, size, html)
        db.exec('commit')
      } catch (error) {
        db.exec('rollback')
        throw error
      }
    },

    mockups(conversationId) {
      const rows = db
        .prepare(
          'select id, design, pages, drawn_from, words, plan_version, at from mockups where conversation_id = ?',
        )
        .all(conversationId) as unknown as Omit<MockupRow, 'files'>[]
      return rows.sort(inOrder).map((row) => {
        const { name, say } = JSON.parse(row.design) as Drawn['design']
        return {
          ...{ id: row.id, name, say },
          pages: JSON.parse(row.pages) as PageIs[],
          ...{ from: row.drawn_from, words: row.words },
          ...{ planVersion: row.plan_version, at: row.at },
        }
      })
    },

    mockupPage(conversationId, id, key, size) {
      const row = db
        .prepare(
          `select html from mockup_pages
           where conversation_id = ? and mockup_id = ? and key = ? and size = ?`,
        )
        .get(conversationId, id, key, size) as { html: Uint8Array } | undefined
      return row === undefined ? undefined : unpacked(row.html)
    },

    mockupIs(conversationId, id) {
      const row = db
        .prepare(
          'select design, pages, plan_version from mockups where conversation_id = ? and id = ?',
        )
        .get(conversationId, id) as
        Pick<MockupRow, 'design' | 'pages' | 'plan_version'> | undefined
      return row === undefined
        ? undefined
        : {
            design: JSON.parse(row.design) as Drawn['design'],
            is: JSON.parse(row.pages) as PageIs[],
            planVersion: row.plan_version,
          }
    },

    mockupFiles(conversationId, id) {
      const row = mockup(conversationId, id)
      return row === undefined ? [] : (JSON.parse(unpacked(row.files)) as Drawn['files'])
    },

    drawnMockup(conversationId, id) {
      const row = mockup(conversationId, id)
      if (row === undefined) return undefined
      const pages = db
        .prepare(
          `select key, size, html from mockup_pages
           where conversation_id = ? and mockup_id = ? order by position`,
        )
        .all(conversationId, id) as unknown as {
        key: string
        size: 'laptop' | 'phone'
        html: Uint8Array
      }[]
      return {
        id,
        design: JSON.parse(row.design) as Drawn['design'],
        is: JSON.parse(row.pages) as PageIs[],
        pages: pages.map(({ key, size, html }) => ({ key, size, html: unpacked(html) })),
        files: JSON.parse(unpacked(row.files)) as Drawn['files'],
      }
    },

    forgetMockups(conversationId, but) {
      db.prepare('delete from mockups where conversation_id = ? and id is not ?').run(
        conversationId,
        but ?? null,
      )
    },
  }
}
