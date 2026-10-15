import type {
  Conversation,
  Intake,
  LineView,
  PieceView,
} from '@manifest-app/server/progress'
import { Button, Card, StateChip } from '@manifest-app/ui'
import { useState, type ReactNode } from 'react'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { linkTo } from '../../router.js'
import { words } from '../../words.js'
import { AtWork } from '../agents/working-too.js'
import { MessageBox } from '../building/thread.js'
import { SupportReference } from '../reference.js'
import { StartedBy, type Theirs } from './together.js'
import { pressFailed } from './press.js'

const w = words.change

/**
 * A press on one of these screens, sent: our server answers on the stream. What it could not
 * take is said with its reference; the session ending is the shell's to say.
 */
function usePress(expire: () => void) {
  const [reference, setReference] = useState<string>()
  const send = async (operation: string, call: () => Promise<void>) => {
    setReference(undefined)
    try {
      await call()
    } catch (error) {
      const failed = pressFailed(error, operation)
      if (failed.expired) expire()
      // Our server answers its own codes, never the platform's PROJECT_ARCHIVED (F6 Task 11).
      else if (!failed.archived) setReference(failed.reference)
    }
  }
  const notice =
    reference === undefined ? null : (
      <div role="alert">
        <Card tone="attention">
          <p className="body-lead">{words.building.couldntPress}</p>
          <SupportReference reference={reference} />
        </Card>
      </div>
    )
  return { send, notice }
}

/** What they asked for this piece of work, each in their words; whose, when not the reader's. */
function Asked({
  piece,
  theirs = null,
}: {
  piece: PieceView | null
  theirs?: Theirs
}): ReactNode {
  if (piece === null || piece.asked.length === 0) return null
  return (
    <section className="waiting__asked">
      <h2 className="subheading">
        {theirs === null ? w.asked : words.together.asked(theirs.name)}
      </h2>
      <ul>
        {piece.asked.map((asked, i) => (
          <li key={i}>{asked}</li>
        ))}
      </ul>
    </section>
  )
}

/**
 * THE LINE, SEEN FROM THE BACK OF IT (walk-through moment 8; F4 Decision 5): its top reads
 * waiting on someone, who holds the app and whether that one waits for them, and its place. Its
 * message box still takes their words, which join what they asked. Leave the line sets it aside.
 * **F7 Task 3**: an agent of theirs at work is said beside our holder line, and never holds it.
 */
export function WaitingScreen({
  platform,
  ours,
  conversation,
  intake,
  line,
  piece,
  me,
  theirs = null,
  expire,
  now,
}: {
  /** F7 Task 3: an agent of theirs at work, read in the person's session. */
  platform: Platform
  ours: Ours
  conversation: Conversation
  intake: Intake
  line: LineView | null
  piece: PieceView | null
  /** The reader: a holder that is not theirs is named (F6b D3). */
  me: { id: string }
  /** F6b D3: not the reader's: read-only (a wait holds nothing, so there is no Stop to offer). */
  theirs?: Theirs
  expire: () => void
  /** The shell's clock, for whether their agent is at work. */
  now?: () => Date
}) {
  const { send, notice } = usePress(expire)
  const id = conversation.id
  const slug = intake.project?.slug
  const holder = line?.holder ?? null
  const holderHref =
    holder === null || slug === undefined
      ? undefined
      : `/apps/${encodeURIComponent(slug)}/conversations/${encodeURIComponent(holder.id)}`
  return (
    <div className="waiting">
      <h1 className="page-title">{intake.project?.name ?? conversation.title}</h1>
      <StartedBy theirs={theirs} />
      {notice}
      <Card tone="waiting" className="waiting__card">
        <StateChip state="waiting" label={w.waitingChip} />
        {holder === null ? (
          <p className="body-lead">{w.startsSoon}</p>
        ) : holder.by.id !== me.id ? (
          // F6b D3: another member holds the app: who, and what, and a way to see it.
          <>
            <p className="body-lead">
              {words.together.holder(holder.by.name, holder.title)}
            </p>
            {holderHref === undefined ? null : (
              <p>
                <a {...linkTo(holderHref)}>{words.together.seeIt}</a>
              </p>
            )}
          </>
        ) : (
          <p className="body-lead">
            {w.waitingBefore}
            {slug === undefined ? (
              holder.title
            ) : (
              <a
                {...linkTo(
                  `/apps/${encodeURIComponent(slug)}/conversations/${encodeURIComponent(holder.id)}`,
                )}
              >
                {holder.title}
              </a>
            )}
            {w.waitingAfter(holder.waitingForYou, holder.waitingOn)}
          </p>
        )}
        {intake.project === null ? null : (
          <AtWork
            platform={platform}
            ours={ours}
            project={intake.project}
            me={me}
            expire={expire}
            {...(now === undefined ? {} : { now })}
          />
        )}
        {line === null ? null : <p>{w.place(line.place)}</p>}
        {theirs === null ? (
          <div className="describe__actions">
            <Button
              kind="secondary"
              onClick={() => void send('stop', () => ours.stop(id))}
            >
              {w.leave}
            </Button>
          </div>
        ) : null}
      </Card>
      <Asked piece={piece} theirs={theirs} />
      {theirs === null ? (
        <MessageBox
          id="waiting-message"
          label={w.addLabel}
          hint={w.addHint}
          send={w.send}
          onMessage={(said) => void send('message', () => ours.message(id, said))}
        />
      ) : null}
    </div>
  )
}

/**
 * A CHANGE SET ASIDE (Not now, or Leave the line): nothing was changed, and the box asks for
 * another, which is the conversation's next change.
 */
export function SetAsideScreen({
  ours,
  conversation,
  intake,
  piece,
  theirs = null,
  expire,
}: {
  ours: Ours
  conversation: Conversation
  intake: Intake
  piece: PieceView | null
  /** F6b D3: not the reader's: read-only. */
  theirs?: Theirs
  expire: () => void
}) {
  const { send, notice } = usePress(expire)
  const id = conversation.id
  return (
    <div className="waiting">
      <h1 className="page-title">{intake.project?.name ?? conversation.title}</h1>
      <StartedBy theirs={theirs} removed={piece?.stopped?.why === 'removed'} />
      {notice}
      <Card tone="plain" className="waiting__card">
        <StateChip state="notyet" label={w.conversations.setAside} />
        {/* Who set it aside, when it was not its own person (the sitting 3 review's I3). */}
        {piece?.stopped == null ? null : piece.stopped.why === 'removed' ? (
          <p className="body-lead">
            {words.together.removed(
              piece.stopped.by.name,
              intake.project?.name ?? conversation.title,
            )}
          </p>
        ) : piece.stopped.by.id === conversation.personId ? null : (
          <p className="body-lead">{words.together.stoppedBy(piece.stopped.by.name)}</p>
        )}
        <p className="body-lead">{w.setAside}</p>
      </Card>
      <Asked piece={piece} theirs={theirs} />
      {theirs === null ? (
        <MessageBox
          id="set-aside-message"
          label={w.instead}
          hint={w.nextHint}
          send={w.ask}
          onMessage={(said) => void send('message', () => ours.message(id, said))}
        />
      ) : null}
    </div>
  )
}
