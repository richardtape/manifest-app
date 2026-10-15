import type { Schemas } from '@manifest/contract'
import type { TheirAgent } from '@manifest-app/server/progress'
import { useEffect, useRef, useState } from 'react'
import { OurRefusal, type Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { refusalOf } from '../../platform/refusal.js'
import { linkTo } from '../../router.js'
import { words } from '../../words.js'
import { AT_WORK_READ_MS, atWorkOf, buildsAsked, type Builds } from './at-work.js'
import { agentTitle, nameOf, whoseAgent } from './their-work.js'

const w = words.agents.work

/** What their agents' reads answered: ours, the platform's list, and each running build's state. */
export interface TheirWork {
  agents: TheirAgent[]
  tokens: Schemas['Token'][]
  builds: Builds
}

/** A read that ended the session, ours or the platform's. */
const signedOut = (error: unknown) =>
  error instanceof OurRefusal
    ? error.status === 401
    : refusalOf(error).kind === 'signed-out'

/**
 * F7 TASKS 2 AND 3 (D7.5): THEIR AGENTS, READ, and read again every minute while the page that asked
 * is drawn: ours (`…/their-agents`), the platform's tokens in the person's session, and `getBuild` for
 * each build of theirs history has no end for (BF-M1; a read that fails is no answer). `null` until
 * the first read answers; `'refused'` when it is refused, until one answers. A later read refused
 * keeps the agents and tokens read, quietly, and forgets which builds were running (the review's I2). Signed out is the shell's. Our server's `404` (it keeps nobody on the
 * app, so it has no history of it) is no agent of theirs, never a refusal. **m215:** the agents and
 * tokens are drawn as soon as they answer, and each build folded in as its own read answers, so one
 * slow `getBuild` holds back nothing; until it answers, a build keeps what the read before said of it
 * (a minute old at most, as between reads), and one whose read fails is no longer known to run.
 */
export function useTheirWork(
  platform: Platform,
  ours: Ours,
  projectId: string,
  expire: () => void,
): TheirWork | 'refused' | null {
  const [work, setWork] = useState<TheirWork | 'refused' | null>(null)
  const ended = useRef(expire)
  ended.current = expire
  useEffect(() => {
    let live = true
    let latest = 0
    // Our server keeping nobody on the app (its 404: no watch kept, so no history) has none to say.
    const theirs = () =>
      ours.theirAgents(projectId).catch((error: unknown) => {
        if (error instanceof OurRefusal && error.status === 404) return []
        throw error
      })
    /** One build's state as its read answered (undefined: failed), if no read has begun since. */
    const fold = (
      read: number,
      buildId: string,
      status: Schemas['Build']['status'] | undefined,
    ) => {
      if (!live || read !== latest) return
      setWork((before) => {
        if (before === null || before === 'refused') return before
        const builds = new Map(before.builds)
        if (status === undefined) builds.delete(buildId)
        else builds.set(buildId, status)
        return { ...before, builds }
      })
    }
    const read = () => {
      const mine = ++latest
      return Promise.all([theirs(), platform.listTokens(projectId)]).then(
        ([agents, tokens]) => {
          if (!live || mine !== latest) return
          const asked = buildsAsked(agents)
          setWork((before) => {
            const known = before === null || before === 'refused' ? null : before.builds
            return {
              agents,
              tokens,
              builds: new Map(
                asked.flatMap((buildId) => {
                  const status = known?.get(buildId)
                  return status === undefined ? [] : [[buildId, status] as const]
                }),
              ),
            }
          })
          for (const buildId of asked)
            platform.getBuild(buildId).then(
              (build) => fold(mine, buildId, build.status),
              (error: unknown) => {
                if (!live) return
                if (signedOut(error)) return ended.current()
                fold(mine, buildId, undefined)
              },
            )
        },
        (error: unknown) => {
          if (!live) return
          if (signedOut(error)) return ended.current()
          // The review's I2: what was read stays, but no build is known to run any more (never
          // working on a guess), and the page draws again, so a key's last use ages out.
          setWork((before) =>
            before === null || before === 'refused'
              ? 'refused'
              : { ...before, builds: new Map() },
          )
        },
      )
    }
    void read()
    const timer = setInterval(() => void read(), AT_WORK_READ_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [platform, ours, projectId])
  return work
}

/**
 * *"Sam Helper's agent 'Claude Code' is working on it too."* [See what it's done], one line for each
 * agent of theirs at work, with the working state's dot and **no duration** (we cannot know one);
 * `starting`, the change box, adds the rule at the moment it bites. Nothing when none is at work.
 */
export function WorkingToo({
  atWork,
  tokens,
  me,
  slug,
  starting = false,
}: {
  atWork: TheirAgent[]
  tokens: Schemas['Token'][]
  me: Pick<Schemas['Me'], 'id'>
  slug: string
  starting?: boolean
}) {
  if (atWork.length === 0) return null
  return (
    <div className="at-work">
      {atWork.map((agent) => {
        const token = tokens.find((one) => one.id === agent.tokenId)
        return (
          <p key={agent.tokenId} className="at-work__line body">
            <span className="at-work__dot" aria-hidden="true">
              <span className="mf-chip__dot mf-pulse" />
            </span>
            <span>
              {w.atWork(
                agentTitle(whoseAgent(agent, tokens, me.id), nameOf(agent, token)),
              )}
            </span>
            <a
              {...linkTo(
                `/apps/${encodeURIComponent(slug)}/agents/${encodeURIComponent(agent.tokenId)}`,
              )}
            >
              {w.seeWhat}
            </a>
          </p>
        )
      })}
      {starting ? <p className="body">{w.both}</p> : null}
    </div>
  )
}

/**
 * F7 TASK 3 (design §5e): AN AGENT OF THEIRS AT WORK, SAID BESIDE OURS (`atWorkOf`, D7.5), on a page
 * with its own work to show: a waiting conversation, the change box. **It never holds our line, and
 * ours never waits for it**: this draws a line, and nothing else on the page reads it. Its reads
 * refused draw nothing, never an error.
 */
export function AtWork({
  platform,
  ours,
  project,
  me,
  starting = false,
  expire,
  now = () => new Date(),
}: {
  platform: Platform
  ours: Ours
  project: Pick<Schemas['Project'], 'id' | 'slug'>
  me: Pick<Schemas['Me'], 'id'>
  starting?: boolean
  expire: () => void
  now?: () => Date
}) {
  const work = useTheirWork(platform, ours, project.id, expire)
  if (work === null || work === 'refused') return null
  return (
    <WorkingToo
      atWork={atWorkOf(work.agents, work.tokens, work.builds, now())}
      tokens={work.tokens}
      me={me}
      slug={project.slug}
      starting={starting}
    />
  )
}
