import type { Schemas } from '@manifest/contract'
import type { AppConversation, TheirAgent, Whose } from '@manifest-app/server/progress'
import { Card, StateChip } from '@manifest-app/ui'
import { useEffect, useState } from 'react'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { linkTo } from '../../router.js'
import { words } from '../../words.js'
import { atWorkOf } from '../agents/at-work.js'
import { activeOf } from '../agents/model.js'
import { nameOf, rowTitle, whoseAgent } from '../agents/their-work.js'
import { useTheirWork, WorkingToo } from '../agents/working-too.js'
import { useRole } from '../keeping/role.js'
import { agoWords } from '../preview/facts.js'
import { PressNotice } from './notice.js'
import { pressFailed, type Notice } from './press.js'

const c = words.change.conversations
const t = words.together
const w = words.agents.work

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
 * F7 TASK 2 (design §5c): one list, ours and theirs. An agent of theirs is placed by its latest act
 * among ours by theirs; its token as the platform lists it (undefined: not listed), and whose it is.
 */
type Row =
  | { kind: 'ours'; row: AppConversation; at: number }
  | {
      kind: 'theirs'
      agent: TheirAgent
      whose: Whose
      token: Schemas['Token'] | undefined
      at: number
    }

/**
 * Their agents placed among ours by time, newest first, each list kept in its own order: ours as our
 * server lists them (newest started first), theirs by latest act. An agent goes before the first of
 * ours last touched before its latest act.
 */
function merged(ours: Row[], theirs: Row[]): Row[] {
  const out: Row[] = []
  let i = 0
  let j = 0
  while (i < ours.length || j < theirs.length) {
    const next =
      j >= theirs.length || (i < ours.length && ours[i]!.at >= theirs[j]!.at)
        ? ours[i++]!
        : theirs[j++]!
    out.push(next)
  }
  return out
}

/**
 * THE APP'S CONVERSATIONS (walk-through moment 8; F4 Task 9): every piece of work on it, newest
 * first, and where each one left it: its title, a link to it, its chip, and when. **F7 Task 2**: a row
 * per agent of theirs that has acted (design §5c), its title a link to its page; its chip *needs you*
 * while one of its questions waits, else *working* while it is at work (Task 3's `atWorkOf`, D7.5),
 * else none, its time its latest act's; a revoked or expired one's row stays. Their read is ours
 * (`…/their-agents`) and the person's own session (`listTokens`, `getBuild`), again every minute;
 * refused, ours are still listed. **F7 Task 3**: at its top, an agent of theirs at work is said.
 */
export function AppConversations({
  platform,
  ours,
  project,
  me,
  expire,
  now,
  timeZone,
}: {
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  /** F6b D3: the reader, whose own are marked *(you)*. */
  me: Pick<Schemas['Me'], 'id' | 'displayName'>
  expire: () => void
  now: () => Date
  timeZone: string | undefined
}) {
  const [rows, setRows] = useState<AppConversation[] | null>(null)
  const [reference, setReference] = useState<Notice>()
  const theirs = useTheirWork(platform, ours, project.id, expire)
  // Who answers an agent's question (FE-50): a helper's chip says an owner does.
  const role = useRole(platform, project.id, me)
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
  const read = theirs === null || theirs === 'refused' ? null : theirs
  // Task 3 (D7.5): at work by its key's use or a running build, decided at each read and each draw.
  const working =
    read === null ? [] : atWorkOf(read.agents, read.tokens, read.builds, now())
  const atWork = new Set(working.map((one) => one.tokenId))
  // Ours refused: what our server could not answer is said, and theirs are still listed.
  const ourRows = rows ?? (reference === undefined ? null : [])
  const listed: Row[] | null =
    ourRows === null
      ? null
      : merged(
          ourRows.map((row): Row => ({
            kind: 'ours',
            row,
            at: Date.parse(row.updatedAt),
          })),
          read === null
            ? []
            : read.agents.map((agent): Row => {
                const token = read.tokens.find((one) => one.id === agent.tokenId)
                return {
                  kind: 'theirs',
                  agent,
                  token,
                  whose: whoseAgent(agent, read.tokens, me.id),
                  at: Date.parse(agent.lastAt),
                }
              }),
        )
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
      {theirs === 'refused' ? <p className="body">{w.couldntRead}</p> : null}
      {read === null ? null : (
        <WorkingToo atWork={working} tokens={read.tokens} me={me} slug={project.slug} />
      )}
      {listed === null ? null : listed.length === 0 ? (
        // Never "nothing" for what our server could not answer.
        rows === null ? null : (
          <p>{c.none}</p>
        )
      ) : (
        <ul className="conversations__list" aria-labelledby="conversations-title">
          {listed.map((one) =>
            one.kind === 'ours' ? (
              <li key={one.row.id} className="conversations__row">
                <span className="conversations__by">
                  {`${one.row.by.id === me.id ? `${one.row.by.name} ${t.you}` : one.row.by.name} · `}
                </span>
                <a
                  className="conversations__title"
                  {...linkTo(
                    `/apps/${slug}/conversations/${encodeURIComponent(one.row.id)}`,
                  )}
                >
                  {one.row.title}
                </a>
                <StateChip state={one.row.chip} label={said(one.row, me.id)} />
                <span className="conversations__when">
                  {agoWords(new Date(one.row.updatedAt), now(), timeZone)}
                </span>
              </li>
            ) : (
              <TheirRow
                key={`agent:${one.agent.tokenId}`}
                agent={one.agent}
                whose={one.whose}
                token={one.token}
                meName={me.displayName}
                slug={slug}
                working={atWork.has(one.agent.tokenId)}
                helper={role === 'helper'}
                now={now}
                timeZone={timeZone}
              />
            ),
          )}
        </ul>
      )}
    </div>
  )
}

/**
 * An agent of theirs among our conversations (design §5c): *"Sam Helper · Their agent 'Claude
 * Code'"*, the reader's own *"… (you) · Your agent '…'"*, and nobody named before *"An agent '…'"*;
 * its title a link to its page; *needs you* while one of its questions waits, linked to *Agents*
 * where it is answered; else *working* while it is at work (Task 3); a revoked or expired one says so
 * after its title.
 */
function TheirRow({
  agent,
  whose,
  token,
  meName,
  slug,
  working,
  helper,
  now,
  timeZone,
}: {
  agent: TheirAgent
  whose: Whose
  token: Schemas['Token'] | undefined
  /** m214: the reader's name, for their own agent whose maker no event named. */
  meName: string
  slug: string
  /** Task 3 (D7.5): its key used in the last five minutes, or a build of its running. */
  working: boolean
  helper: boolean
  now: () => Date
  timeZone: string | undefined
}) {
  const name = nameOf(agent, token)
  const by =
    whose === 'yours'
      ? `${agent.maker === '' ? meName : agent.maker} ${t.you}`
      : whose.name === null
        ? null
        : whose.name
  const ended =
    token === undefined
      ? null
      : token.revokedAt !== null
        ? w.revoked
        : activeOf(token, now())
          ? null
          : w.stoppedWorking
  return (
    <li className="conversations__row">
      {by === null ? null : <span className="conversations__by">{`${by} · `}</span>}
      <a
        className="conversations__title"
        {...linkTo(`/apps/${slug}/agents/${encodeURIComponent(agent.tokenId)}`)}
      >
        {rowTitle(whose, name)}
      </a>
      {ended === null ? null : (
        <span className="conversations__ended">{` · ${ended}`}</span>
      )}
      {agent.asking ? (
        <a className="conversations__chip" {...linkTo(`/apps/${slug}/agents`)}>
          <StateChip state="attention" label={helper ? w.needsOwner : w.asking} />
        </a>
      ) : working ? (
        <StateChip state="working" label={c.working} />
      ) : null}
      <span className="conversations__when">
        {agoWords(new Date(agent.lastAt), now(), timeZone)}
      </span>
    </li>
  )
}
