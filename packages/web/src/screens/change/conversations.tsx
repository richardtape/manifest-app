import type { Schemas } from '@manifest/contract'
import type { AppConversation } from '@manifest-app/server/progress'
import { Card, StateChip } from '@manifest-app/ui'
import { useEffect, useState } from 'react'
import type { Ours } from '../../ours/api.js'
import { linkTo } from '../../router.js'
import { words } from '../../words.js'
import { agoWords } from '../preview/facts.js'
import { PressNotice } from './notice.js'
import { pressFailed, type Notice } from './press.js'

const c = words.change.conversations
const t = words.together

/**
 * A row's chip, in words: one of the five states, and a waiting one's place. Another's wait is
 * theirs, never "you" (F6b D3).
 */
function said(row: AppConversation, me: string): string {
  switch (row.chip) {
    case 'waiting':
      // F6b Task 14 (D14.3): a new detail asked for waits on whoever has it, never in a line.
      return row.waitsOn === null
        ? c.waiting(row.line?.place ?? 1)
        : words.building.chip.waitingOn[row.waitsOn]
    case 'steady':
      return c.built
    case 'notyet':
      return row.state === 'set-aside' ? c.setAside : c.stopped
    case 'working':
      return c.working
    case 'attention':
      return row.by.id === me ? c.attention : t.needs(row.by.name)
  }
}

/**
 * THE APP'S CONVERSATIONS (walk-through moment 8; F4 Task 9): every piece of work on it, newest
 * first, and where each one left it: its title, a link to it, its chip, and when.
 */
export function AppConversations({
  ours,
  project,
  me,
  expire,
  now,
  timeZone,
}: {
  ours: Ours
  project: Schemas['Project']
  /** F6b D3: the reader, whose own are marked *(you)*. */
  me: Pick<Schemas['Me'], 'id'>
  expire: () => void
  now: () => Date
  timeZone: string | undefined
}) {
  const [rows, setRows] = useState<AppConversation[] | null>(null)
  const [reference, setReference] = useState<Notice>()
  useEffect(() => {
    let live = true
    ours.conversationsOn(project.id).then(
      (answered) => live && setRows(answered),
      (error: unknown) => {
        if (!live) return
        const failed = pressFailed(error, 'conversationsOn')
        if (failed.expired) expire()
        else setReference(failed)
      },
    )
    return () => {
      live = false
    }
  }, [ours, project.id, expire])

  const slug = encodeURIComponent(project.slug)
  return (
    <div className="conversations">
      <h1 className="page-title" id="conversations-title">
        {c.title}
      </h1>
      <p className="body-lead">{c.lead(project.name)}</p>
      {reference === undefined ? null : (
        <div role="alert">
          <Card tone="attention">
            <PressNotice
              notice={reference}
              name={project.name}
              couldnt={words.refused.body}
            />
          </Card>
        </div>
      )}
      {rows === null ? null : rows.length === 0 ? (
        <p>{c.none}</p>
      ) : (
        <ul className="conversations__list" aria-labelledby="conversations-title">
          {rows.map((row) => (
            <li key={row.id} className="conversations__row">
              <span className="conversations__by">
                {`${row.by.id === me.id ? `${row.by.name} ${t.you}` : row.by.name} · `}
              </span>
              <a
                className="conversations__title"
                {...linkTo(`/apps/${slug}/conversations/${encodeURIComponent(row.id)}`)}
              >
                {row.title}
              </a>
              <StateChip state={row.chip} label={said(row, me.id)} />
              <span className="conversations__when">
                {agoWords(new Date(row.updatedAt), now(), timeZone)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
