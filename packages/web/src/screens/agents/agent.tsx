import type { Schemas } from '@manifest/contract'
import type { AgentAct, TheirAgent, Whose } from '@manifest-app/server/progress'
import { useCallback, useEffect, useRef, useState } from 'react'
import { OurRefusal, type Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf } from '../../platform/refusal.js'
import { linkTo } from '../../router.js'
import { words } from '../../words.js'
import { dayWords } from '../going-live/steps.js'
import { clockWords } from '../keeping/lines.js'
import { TroubleNotice, type Trouble } from '../trouble.js'
import { refusalFrom } from './agents.js'
import { Marked } from './marked.js'
import { activeOf } from './model.js'
import {
  actSaid,
  dayHeading,
  doneTitle,
  nameOf,
  releasesOf,
  whoseAgent,
} from './their-work.js'

const w = words.agents.work

type Loaded =
  | { state: 'loading' }
  /** Neither our answer nor the platform's list names it, or our server keeps them on no such app. */
  | { state: 'missing' }
  | { state: 'trouble'; trouble: Trouble }
  | {
      state: 'ready'
      /** Null: it has access, and we have seen it do nothing. */
      agent: TheirAgent | null
      token: Schemas['Token'] | undefined
      whose: Whose
      name: string
      /** Each release a deploy names: its `createdAt`, null where its read failed. */
      versions: ReadonlyMap<string, string | null>
    }

/** A day's acts, newest first, under its heading. */
function daysOf(
  acts: AgentAct[],
  now: Date,
  timeZone?: string,
): { heading: string; acts: AgentAct[] }[] {
  const days: { heading: string; acts: AgentAct[] }[] = []
  for (const act of acts) {
    const heading = dayHeading(act.at, now, timeZone)
    const last = days.at(-1)
    if (last?.heading === heading) last.acts.push(act)
    else days.push({ heading, acts: [act] })
  }
  return days
}

/**
 * AN AGENT'S PAGE (F7 Task 2; design §5d, D7.6): `/apps/:slug/agents/:tokenId`, read-only for every
 * member (F6b D3's *see all*). What an agent of theirs has done, everything our watch heard and no
 * more (D7.1), newest first under the person's days, each act in our words and never its own (Q3, C3);
 * whose it is by the platform's `Token.mintedBy`; a revoked or expired one says when. Its reads are
 * ours (`…/their-agents`) and the person's own session (`listTokens`, and `getRelease` for each
 * version a deploy names). Nothing to press: revoking stays on *Agents*, one place.
 */
export function AgentPage({
  platform,
  ours,
  project,
  me,
  tokenId,
  expire,
  now = () => new Date(),
  timeZone,
}: {
  platform: Platform
  ours: Ours
  project: Schemas['Project']
  me: Pick<Schemas['Me'], 'id'>
  tokenId: string
  expire: () => void
  now?: () => Date
  timeZone?: string | undefined
}) {
  const clock = useRef(now)
  clock.current = now
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })
  const [reads, setReads] = useState(0)
  useEffect(() => {
    let current = true
    Promise.all([ours.theirAgents(project.id), platform.listTokens(project.id)])
      .then(async ([agents, tokens]) => {
        const agent = agents.find((one) => one.tokenId === tokenId) ?? null
        const token = tokens.find((one) => one.id === tokenId)
        if (agent === null && token === undefined) return null
        // m212: one the list has and our server told nothing of may be one of ours (a conversation's,
        // our watch, privacy answers'): typed into the address, it is no agent of theirs.
        if (agent === null) {
          const kept = await ours.minted(project.id)
          if (kept.ours.some((one) => one.tokenId === tokenId)) return null
        }
        // m219: whose it is, where no event named its maker, by the members' name for the platform's
        // `Token.mintedBy`, as Agents says it; a read that fails names nobody (m129's words).
        const maker =
          agent !== null && agent.maker !== ''
            ? agent.maker
            : token === undefined
              ? ''
              : await platform.listMembers(project.id).then(
                  (members) =>
                    members.find((one) => one.userId === token.mintedBy)?.displayName ??
                    '',
                  (error: unknown) => {
                    if (refusalOf(error).kind === 'signed-out') throw error
                    return ''
                  },
                )
        // Each version by its day; a read that fails is "a version", and signed out is the shell's.
        const versions = await Promise.all(
          releasesOf(agent === null ? [] : [agent]).map((releaseId) =>
            platform.getRelease(releaseId).then(
              (release): [string, string | null] => [releaseId, release.createdAt],
              (error: unknown): [string, string | null] => {
                if (refusalOf(error).kind === 'signed-out') throw error
                return [releaseId, null]
              },
            ),
          ),
        )
        return { agent, token, maker, versions: new Map(versions) }
      })
      .then(
        (read) => {
          if (!current) return
          if (read === null) return setLoaded({ state: 'missing' })
          const { agent, token, maker, versions } = read
          const named = {
            ...(agent ?? {
              tokenId,
              name: '',
              lastAt: '',
              building: false,
              asking: false,
              acts: [],
            }),
            maker,
          }
          setLoaded({
            state: 'ready',
            agent,
            token,
            whose: whoseAgent(named, token === undefined ? [] : [token], me.id),
            name: nameOf(named, token),
            versions,
          })
        },
        (error: unknown) => {
          if (!current) return
          // Someone our server keeps on no such app finds nothing here (its 404).
          if (error instanceof OurRefusal && error.status === 404)
            return setLoaded({ state: 'missing' })
          const refusal = refusalFrom(error)
          if (refusal.kind === 'signed-out') return expire()
          setLoaded({ state: 'trouble', trouble: refusal })
        },
      )
    return () => {
      current = false
    }
  }, [platform, ours, project.id, tokenId, me.id, reads, expire])
  const retry = useCallback(() => {
    setLoaded({ state: 'loading' })
    setReads((n) => n + 1)
  }, [])

  if (loaded.state === 'loading') return null
  if (loaded.state === 'trouble')
    return <TroubleNotice trouble={loaded.trouble} onRetry={retry} />
  if (loaded.state === 'missing')
    return (
      <p className="body-lead">
        {words.notFound.body} <a {...linkTo('/')}>{words.notFound.link}</a>
      </p>
    )

  const { agent, token, whose, name, versions } = loaded
  const at = clock.current()
  const ended =
    token === undefined
      ? null
      : token.revokedAt !== null
        ? w.revokedOn(dayWords(token.revokedAt, timeZone) ?? '')
        : activeOf(token, at)
          ? null
          : w.stoppedOn(dayWords(token.expiresAt, timeZone) ?? '')
  const acts = agent?.acts ?? []
  const slug = encodeURIComponent(project.slug)
  return (
    <div className="agent">
      <h1 className="page-title">{doneTitle(whose, name)}</h1>
      <p className="body-lead">{w.lead(project.name)}</p>
      {ended === null ? null : <p className="body">{ended}</p>}
      {acts.length === 0 ? (
        <p className="body">{w.none}</p>
      ) : (
        daysOf(acts, at, timeZone).map((day, i) => (
          <section
            key={day.heading}
            className="agent__day"
            aria-labelledby={`agent-day-${i}`}
          >
            <h2 className="heading" id={`agent-day-${i}`}>
              {day.heading}
            </h2>
            <ul className="agent__acts">
              {day.acts.map((act, j) => {
                const said = actSaid(act, project.name, versions, timeZone)
                return (
                  <li key={j} className="body">
                    <Marked
                      text={w.at(clockWords(act.at, timeZone), said.text)}
                      mono={said.mono}
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}
      <p className="body">
        <a {...linkTo(`/apps/${slug}/agents`)}>{w.back}</a>
      </p>
    </div>
  )
}
