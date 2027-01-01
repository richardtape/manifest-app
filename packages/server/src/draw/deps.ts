import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Authoring } from '../platform/authoring.js'
import type { ConversationTokens } from '../platform/project.js'
import type { PlatformRooms } from '../platform/rooms.js'
import type { OnModel } from '../model/client.js'
import type { TraceEntry } from '../runtime/trace.js'
import type { Conversation, Store } from '../store/db.js'
import type { Drawing } from '../store/drawings.js'
import type { Drawer } from './drawer.js'

/** What the drawings are made with. */
export interface DrawingsDeps {
  store: Store
  tokens: ConversationTokens
  sessions: AgentSessions
  authoring: Pick<Authoring, 'tree' | 'readPackage'>
  rooms: PlatformRooms
  /** One for a server: in a room (`roomDrawer`), or mock mode's own pages (`readyMade`). */
  drawer: Drawer
  /** It is mock mode's: what it draws is shown in no other mode. */
  readyMade: boolean
  /** Whether this person's first app has mock-ups. */
  mayDraw(personId: string): boolean
  /** The model they are drawn with, of those a session offers: the one that would build the app. */
  modelOf(personId: string, offered: string[]): string | undefined
  /** Our model gateway: a key is sent to no other. */
  gateway: string
  onModel: OnModel
  trace(conversationId: string, entry: TraceEntry): void
  /** A problem's row, and its reference. */
  problem(conversation: Conversation, code: string, requestId: string | null): string
  /** Something that the page reads has changed. */
  changed(conversationId: string): void
  now?: () => Date
  /** Before the next asking: in line for a room; while the platform is away, first and then; and until spend has landed. */
  waits?: Partial<DrawingWaits>
}
export interface DrawingWaits {
  lineMs: number
  soonMs: readonly number[]
  againMs: readonly number[]
  landsMs: number
}

/** The same, for the parts of it. */
export interface DrawDeps extends DrawingsDeps {
  now: () => Date
  /** Its row, changed and kept in one step; nothing for a conversation that has gone. */
  change(conversationId: string, how: (drawing: Drawing) => void): void
  isOurs(baseUrl: string): boolean
}
