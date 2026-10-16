import type { Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import { describe, expect, it } from 'vitest'
import { words } from '../../words.js'
import {
  agoWords,
  attemptFact,
  needsIncidents,
  releasesToRead,
  servingFact,
} from './facts.js'

/**
 * THE TWO FACTS, FOR ONE ADDRESS (F4 Task 5, walk-through moment 7). *Serving right now* is the
 * environment's own `instance`, "the instance the hostname reaches", never `listInstances`' first
 * entry. *The last attempt* cannot be read from the list's order: it is "the one seen most
 * recently first" (F4 sitting 1, M3: a new instance was listed SECOND while it started). Since
 * contract 1.5.0 an instance carries when the deploy made it (FE-38), so a failed attempt is the
 * last one when it was made after the one serving, whatever its version.
 */
const TZ = 'America/Vancouver'
const f = words.preview.facts
const ENV_ID = '33333333-3333-4333-8333-333333333331'

const release = (id: string, createdAt: string): Schemas['Release'] =>
  ({ id, createdAt }) as Schemas['Release']
const OLD = release('r-old', '2026-09-28T22:12:00.000Z') // 3:12pm in Vancouver
const NEW = release('r-new', '2026-09-28T23:00:00.000Z')

/** A time on 28 September, UTC. */
const at = (hhmm: string) => `2026-09-28T${hhmm}:00.000Z`

const instance = (
  id: string,
  releaseId: string,
  state: Schemas['Instance']['state'],
  /** When the deploy made it (FE-38). */
  made: string,
  serving = false,
): Schemas['InstanceSummary'] => ({
  id,
  environmentId: ENV_ID,
  releaseId,
  kind: 'web',
  state,
  lastSeenAt: state === 'healthy' ? '2026-09-28T23:10:00.000Z' : null,
  createdAt: made,
  serving,
  replacing: null,
})
const env = (
  kind: Schemas['Environment']['kind'],
  serving: Schemas['InstanceSummary'] | null,
): Schemas['Environment'] => ({
  id: ENV_ID,
  projectId: '22222222-2222-4222-8222-222222222222',
  kind,
  hostname: `reading-responses.${kind}.manifest.internal`,
  url: `https://reading-responses.${kind}.manifest.internal`,
  instance:
    serving === null
      ? null
      : {
          id: serving.id,
          environmentId: serving.environmentId,
          releaseId: serving.releaseId,
          kind: serving.kind,
          state: serving.state,
          lastSeenAt: serving.lastSeenAt,
          createdAt: serving.createdAt,
        },
  instances:
    serving === null
      ? []
      : [
          {
            id: serving.id,
            environmentId: serving.environmentId,
            releaseId: serving.releaseId,
            kind: serving.kind,
            state: serving.state,
            lastSeenAt: serving.lastSeenAt,
            createdAt: serving.createdAt,
          },
        ],
})
const incident = (instanceId: string, createdAt: string): Schemas['Incident'] => ({
  id: `incident-${instanceId}`,
  instanceId,
  releaseId: 'r-new',
  exitReason: 'the readiness probe never answered 200',
  logTail: '',
  failedCheck: 'GET /healthz',
  diffSinceHealthy: '',
  createdAt,
  cause: 'deploy',
  replacing: null,
  prompt: '',
})
const NOW = new Date('2026-09-28T23:14:00.000Z')

describe('serving right now', () => {
  it("is the address's own instance, with its version's date", () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    expect(servingFact(env('sandbox', serving), OLD, TZ)).toEqual({
      words: 'The version from 28 September, 3:12pm',
      tone: 'steady',
    })
  })

  it('nothing on the draft yet says when it appears; elsewhere, only that nothing is there', () => {
    expect(servingFact(env('sandbox', null), undefined, TZ)).toEqual({
      words: f.nothingDraft,
      tone: 'neutral',
    })
    expect(f.nothingDraft).toBe(
      'Nothing there yet. It appears when the first build is done.',
    )
    expect(servingFact(env('staging', null), undefined, TZ).words).toBe(f.nothing)
  })

  it('a version whose date cannot be read is still answering, without a date', () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    expect(servingFact(env('sandbox', serving), undefined, TZ)).toEqual({
      words: words.facts.answering,
      tone: 'steady',
    })
  })

  it('an address reaching one that is not answering says so in our words', () => {
    const asleep = instance('i-1', OLD.id, 'hibernated', at('22:15'), true)
    expect(servingFact(env('sandbox', asleep), OLD, TZ).words).toBe(words.facts.asleep)
  })
})

describe('the last attempt', () => {
  it('is the same version when the one serving was the last to go there', () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    expect(attemptFact(env('sandbox', serving), [serving], [], NOW, TZ)).toEqual({
      words: f.same,
      tone: 'steady',
      failed: false,
      instanceId: 'i-1',
      incidentId: null,
    })
    expect(f.same).toBe("The same version. It's the one answering.")
  })

  it('a newer version that failed: "didn\'t start, 4 minutes ago", from its incident, listed second or first', () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    const failed = instance('i-2', NEW.id, 'failed', at('23:05'))
    const incidents = [incident('i-2', '2026-09-28T23:10:00.000Z')]
    const expected = {
      words: "Didn't start, 4 minutes ago. Nobody lost anything.",
      tone: 'attention',
      failed: true,
      instanceId: 'i-2',
      // Why it did not start, for [What went wrong] (F4 Task 10).
      incidentId: 'incident-i-2',
    }
    // "Seen most recently first" (M3): the serving one is seen all the time, so it leads.
    for (const list of [
      [serving, failed],
      [failed, serving],
    ])
      expect(attemptFact(env('sandbox', serving), list, incidents, NOW, TZ)).toEqual(
        expected,
      )
  })

  it('a failure made BEFORE the one serving is not the last attempt, whatever its version', () => {
    const serving = instance('i-1', NEW.id, 'healthy', at('23:08'), true)
    const older = instance('i-0', OLD.id, 'failed', at('22:25'))
    const sameAgain = instance('i-9', NEW.id, 'failed', at('23:02'))
    const incidents = [
      incident('i-9', '2026-09-28T23:05:00.000Z'),
      incident('i-0', '2026-09-28T22:30:00.000Z'),
    ]
    expect(
      attemptFact(
        env('sandbox', serving),
        [serving, sameAgain, older],
        incidents,
        NOW,
        TZ,
      ),
    ).toMatchObject({ words: f.same, failed: false })
  })

  it('an attempt on its way up is under way, wherever the list puts it', () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    for (const state of ['pending', 'building', 'provisioning', 'starting'] as const) {
      const rising = instance('i-2', NEW.id, state, at('23:13'))
      for (const list of [
        [serving, rising],
        [rising, serving],
      ])
        expect(attemptFact(env('sandbox', serving), list, [], NOW, TZ)).toEqual({
          words: f.underWay,
          tone: 'working',
          failed: false,
          instanceId: 'i-2',
          incidentId: null,
        })
    }
    expect(f.underWay).toBe('Under way, started a moment ago.')
  })

  it('with nothing serving, a failure is the last attempt; with nothing tried, there is none', () => {
    const failed = instance('i-2', NEW.id, 'failed', at('23:05'))
    expect(
      attemptFact(
        env('sandbox', null),
        [failed],
        [incident('i-2', '2026-09-28T23:10:00.000Z')],
        NOW,
        TZ,
      ),
    ).toMatchObject({ failed: true, instanceId: 'i-2' })
    expect(attemptFact(env('production', null), [], [], NOW, TZ)).toBeNull()
  })

  it('m22: with nothing serving, an older failure is not the last attempt once a newer one passed and was taken down', () => {
    const failed = instance('i-1', NEW.id, 'failed', at('23:00'))
    const passed = instance('i-2', NEW.id, 'gone', at('23:05'))
    const none = env('production', null)
    expect(
      attemptFact(none, [passed, failed], [incident('i-1', at('23:01'))], NOW, TZ),
    ).toBeNull()
    expect(needsIncidents(none, [passed, failed])).toBe(false)
    // The newest made failing is still the last attempt.
    const again = instance('i-3', NEW.id, 'failed', at('23:10'))
    expect(
      attemptFact(none, [again, passed, failed], [incident('i-3', at('23:11'))], NOW, TZ),
    ).toMatchObject({ failed: true, instanceId: 'i-3' })
    expect(needsIncidents(none, [again, passed, failed])).toBe(true)
  })

  it('a newer version that failed before an older one was put back is not the last attempt (FE-38: a rollback)', () => {
    const failed = instance('i-2', NEW.id, 'failed', at('23:05'))
    const putBack = instance('i-3', OLD.id, 'healthy', at('23:10'), true)
    expect(
      attemptFact(
        env('sandbox', putBack),
        [putBack, failed],
        [incident('i-2', at('23:06'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ words: f.same, failed: false, instanceId: 'i-3' })
  })

  it('the same version failing AFTER the one serving is the last attempt', () => {
    const serving = instance('i-1', NEW.id, 'healthy', at('23:01'), true)
    const again = instance('i-9', NEW.id, 'failed', at('23:10'))
    expect(
      attemptFact(
        env('sandbox', serving),
        [serving, again],
        [incident('i-9', at('23:11'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ failed: true, instanceId: 'i-9', incidentId: 'incident-i-9' })
  })

  it('of several failures after the one serving, the last is the newest made, even before its incident is written', () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    const first = instance('i-2', NEW.id, 'failed', at('23:05'))
    const second = instance('i-4', NEW.id, 'failed', at('23:09'))
    for (const list of [
      [serving, first, second],
      [serving, second, first],
    ])
      expect(
        attemptFact(
          env('sandbox', serving),
          list,
          [incident('i-2', at('23:06'))],
          NOW,
          TZ,
        ),
      ).toMatchObject({
        words: "Didn't start. Nobody lost anything.",
        failed: true,
        instanceId: 'i-4',
        incidentId: null,
      })
  })

  it('a failure with no incident to date it still says it did not start', () => {
    const failed = instance('i-2', NEW.id, 'failed', at('23:05'))
    expect(attemptFact(env('sandbox', null), [failed], [], NOW, TZ)).toMatchObject({
      words: "Didn't start. Nobody lost anything.",
      failed: true,
      incidentId: null,
    })
  })

  it('names the one version it must read, the one serving: a failure is dated by its own instance (FE-38)', () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    expect(releasesToRead(env('sandbox', serving))).toEqual(['r-old'])
    expect(releasesToRead(env('sandbox', null))).toEqual([])
  })
})

describe('agoWords', () => {
  it.each([
    ['2026-09-28T23:13:30.000Z', 'a moment ago'],
    ['2026-09-28T23:12:30.000Z', 'a minute ago'],
    ['2026-09-28T23:10:00.000Z', '4 minutes ago'],
    ['2026-09-28T22:10:00.000Z', 'an hour ago'],
    ['2026-09-28T18:14:00.000Z', '5 hours ago'],
    ['2026-09-26T22:12:00.000Z', 'on 26 September, 3:12pm'],
    // A clock a little ahead is never "in 2 minutes".
    ['2026-09-28T23:16:00.000Z', 'a moment ago'],
  ])('%s is "%s"', (then, said) => {
    expect(agoWords(new Date(then), NOW, TZ)).toBe(said)
  })
})

describe('contract 1.9.0: a live member that stopped while it served (A1)', () => {
  /** The platform's record of a member that stopped while it served (`Incident.cause`). */
  const stoppedIncident = (
    instanceId: string,
    createdAt: string,
    cause: Schemas['Incident']['cause'] = 'exit',
  ): Schemas['Incident'] => ({ ...incident(instanceId, createdAt), cause })

  it('serving right now: the live address’s member stopped, none answering: "Your students can\'t reach it", never "It never answered"', () => {
    const stopped = instance('i-1', OLD.id, 'failed', at('22:15'), true)
    expect(servingFact(env('production', stopped), OLD, TZ)).toEqual({
      words: "Your students can't reach it",
      tone: 'attention',
    })
  })

  it('elsewhere a failed one still never answered', () => {
    const failed = instance('i-1', NEW.id, 'failed', at('23:05'))
    expect(servingFact(env('staging', failed), NEW, TZ).words).toBe('It never answered')
  })

  it.each(['exit', 'exit_stopped'] as const)(
    'the last attempt: a member that stopped while it served (%s) is no attempt that failed: it answered, then stopped',
    (cause) => {
      const stopped = instance('i-1', OLD.id, 'failed', at('22:15'), true)
      expect(
        attemptFact(
          env('production', stopped),
          [stopped],
          [stoppedIncident('i-1', at('23:05'), cause)],
          NOW,
          TZ,
        ),
      ).toEqual({
        words: 'The same version. It answered, then stopped.',
        tone: 'steady',
        failed: false,
        instanceId: 'i-1',
        incidentId: null,
      })
    },
  )

  it('a deploy that failed after it stopped (a start again that did not start) is the last attempt', () => {
    const stopped = instance('i-1', OLD.id, 'failed', at('22:15'), true)
    const again = instance('i-2', OLD.id, 'failed', at('23:08'))
    expect(
      attemptFact(
        env('production', stopped),
        [again, stopped],
        [stoppedIncident('i-1', at('23:05')), incident('i-2', at('23:09'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ failed: true, instanceId: 'i-2', incidentId: 'incident-i-2' })
  })

  it('a class app: the first stopped, the second serving (asServed’s), is the same version answering', () => {
    const first = instance('i-a', OLD.id, 'failed', at('22:15'), true)
    const second = instance('i-b', OLD.id, 'healthy', at('22:15'), true)
    expect(
      attemptFact(
        env('production', second),
        [first, second],
        [stoppedIncident('i-a', at('23:05'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ words: f.same, failed: false, instanceId: 'i-b' })
  })
})

describe('contract 1.10.0 (FE-63): the platform’s replacement of a member that stopped is never an attempt', () => {
  /** A member the platform started to replace one that stopped (`InstanceSummary.replacing`). */
  const replacement = (
    id: string,
    replacing: string,
    state: Schemas['Instance']['state'],
    made: string,
    serving = false,
  ): Schemas['InstanceSummary'] => ({
    ...instance(id, OLD.id, state, made, serving),
    replacing,
  })
  const exitOf = (instanceId: string, createdAt: string): Schemas['Incident'] => ({
    ...incident(instanceId, createdAt),
    cause: 'exit',
  })

  it('m262: a replacement on its way up is not "Under way": a class app’s rest still answering is the same version', () => {
    const first = instance('i-a', OLD.id, 'failed', at('22:15'), true)
    const second = instance('i-b', OLD.id, 'healthy', at('22:15'), true)
    for (const state of ['pending', 'provisioning', 'starting'] as const) {
      const coming = replacement('i-c', 'i-a', state, at('23:13'))
      expect(
        attemptFact(
          env('production', second),
          [coming, first, second],
          [exitOf('i-a', at('23:12'))],
          NOW,
          TZ,
        ),
      ).toEqual({
        words: f.same,
        tone: 'steady',
        failed: false,
        instanceId: 'i-b',
        incidentId: null,
      })
    }
  })

  it('m199: a replacement that never started is not "Didn’t start", and needs no Incident read', () => {
    const first = instance('i-a', OLD.id, 'failed', at('22:15'), true)
    const second = instance('i-b', OLD.id, 'healthy', at('22:15'), true)
    const never = replacement('i-c', 'i-a', 'failed', at('23:08'))
    const list = [never, first, second]
    expect(needsIncidents(env('production', second), [never, second])).toBe(false)
    expect(
      attemptFact(
        env('production', second),
        list,
        [
          exitOf('i-a', at('23:06')),
          { ...incident('i-c', at('23:09')), replacing: 'i-a' },
        ],
        NOW,
        TZ,
      ),
    ).toMatchObject({ words: f.same, failed: false, instanceId: 'i-b' })
  })

  it('a person’s change that didn’t start, made before a replacement now serving, is still the last attempt: the set is dated by the deploy the replacement began from', () => {
    const first = instance('i-a', OLD.id, 'failed', at('22:15'))
    const theirs = instance('i-p', NEW.id, 'failed', at('23:00'))
    const now = replacement('i-c', 'i-a', 'healthy', at('23:06'), true)
    const with_ = replacement('i-d', 'i-a', 'healthy', at('23:06'), true)
    const list = [now, with_, theirs, first]
    expect(needsIncidents(env('production', now), list)).toBe(true)
    expect(
      attemptFact(
        env('production', now),
        list,
        [incident('i-p', at('23:01')), exitOf('i-a', at('23:05'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ failed: true, instanceId: 'i-p', incidentId: 'incident-i-p' })
  })

  it('a replacement of a replacement is dated by the deploy the first began from; one whose start is no longer listed, by itself, as before', () => {
    const first = instance('i-a', OLD.id, 'failed', at('22:15'))
    const theirs = instance('i-p', NEW.id, 'failed', at('23:00'))
    const once = replacement('i-c', 'i-a', 'failed', at('23:02'))
    const twice = replacement('i-e', 'i-c', 'healthy', at('23:07'), true)
    expect(
      attemptFact(
        env('production', twice),
        [twice, once, theirs, first],
        [incident('i-p', at('23:01'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ failed: true, instanceId: 'i-p' })
    expect(
      attemptFact(
        env('production', twice),
        [twice, theirs],
        [incident('i-p', at('23:01'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ words: f.same, failed: false, instanceId: 'i-e' })
  })

  it('a replacement that served, then stopped, serving still (a solo app’s crash loop): read its Incident, and it answered, then stopped (the review’s I1)', () => {
    const first = instance('i-a', OLD.id, 'failed', at('22:15'))
    const again = replacement('i-r', 'i-a', 'failed', at('22:40'), true)
    const list = [again, first]
    expect(needsIncidents(env('production', again), list)).toBe(true)
    expect(
      attemptFact(
        env('production', again),
        list,
        [exitOf('i-a', at('22:39')), exitOf('i-r', at('23:05'))],
        NOW,
        TZ,
      ),
    ).toEqual({
      words: f.stopped,
      tone: 'steady',
      failed: false,
      instanceId: 'i-r',
      incidentId: null,
    })
  })

  it('with nothing serving, a replacement is dated by the deploy it began from: a person’s change that didn’t start before it is still the last attempt (the review’s M3)', () => {
    const first = instance('i-a', OLD.id, 'gone', at('22:15'))
    const theirs = instance('i-p', NEW.id, 'failed', at('23:00'))
    const replaced = replacement('i-r', 'i-a', 'gone', at('23:05'))
    expect(needsIncidents(env('production', null), [replaced, theirs, first])).toBe(true)
    expect(
      attemptFact(
        env('production', null),
        [replaced, theirs, first],
        [incident('i-p', at('23:01'))],
        NOW,
        TZ,
      ),
    ).toMatchObject({ failed: true, instanceId: 'i-p' })
    // Its start no longer listed: dated by itself, as `madeAt` dates one.
    expect(
      attemptFact(env('production', null), [replaced, theirs], [], NOW, TZ),
    ).toBeNull()
  })

  it('an instance with no `replacing` at all (an older mock’s) is a deploy’s, as before', () => {
    const serving = instance('i-1', OLD.id, 'healthy', at('22:15'), true)
    const older: Partial<Schemas['InstanceSummary']> = instance(
      'i-2',
      NEW.id,
      'starting',
      at('23:13'),
    )
    delete older.replacing
    expect(
      attemptFact(
        env('sandbox', serving),
        [serving, older as Schemas['InstanceSummary']],
        [],
        NOW,
        TZ,
      ),
    ).toMatchObject({ words: f.underWay, instanceId: 'i-2' })
  })
})

describe('m282: a test with everyone at once’s own deploys on trying-out are never an attempt', () => {
  /**
   * A load rehearsal on trying-out: from its start to staging given back its own shape (`takenDownAt`), its end when it
   * never was, and open while it runs. Trying-out takes no deploy of a person's meanwhile (`LOAD_REHEARSAL_RUNNING`).
   */
  const run = (
    from: string,
    state: Schemas['LoadRehearsal']['state'],
    takenDownAt: string | null,
    finishedAt: string | null = takenDownAt,
  ): Schemas['LoadRehearsal'] => ({
    ...fixtures.LOAD_REHEARSAL_RUNNING,
    id: `run-${from}`,
    releaseId: OLD.id,
    state,
    createdAt: from,
    finishedAt,
    takenDownAt,
    pollAfterSeconds: state === 'running' ? 10 : null,
  })
  const staging = (serving: Schemas['InstanceSummary'] | null) => env('staging', serving)

  it('a run under way (open to now): its deploy on its way up is not "Under way"; the one serving is the same version', () => {
    const theirs = instance('i-s', OLD.id, 'healthy', at('22:15'), true)
    const shape = instance('i-r', OLD.id, 'starting', at('23:12'))
    const list = [shape, theirs]
    // Without the run read, it reads as theirs (what m282 found).
    expect(attemptFact(staging(theirs), list, [], NOW, TZ)).toMatchObject({
      words: f.underWay,
    })
    expect(
      attemptFact(staging(theirs), list, [], NOW, TZ, [
        run(at('23:10'), 'running', null),
      ]),
    ).toEqual({
      words: f.same,
      tone: 'steady',
      failed: false,
      instanceId: 'i-s',
      incidentId: null,
    })
  })

  it('a run’s deploy that never started (production’s shape could not start; theirs restored, nothing given back) is not "Didn’t start", and needs no Incident read', () => {
    const theirs = instance('i-s', OLD.id, 'healthy', at('22:15'), true)
    const never1 = instance('i-r1', OLD.id, 'failed', at('22:31'))
    const never2 = instance('i-r2', OLD.id, 'failed', at('22:31'))
    const list = [never1, never2, theirs]
    const runs = [run(at('22:30'), 'failed', at('22:32'))]
    // Without the run read, its members read as their change that didn't start (what m282 found).
    expect(needsIncidents(staging(theirs), list)).toBe(true)
    expect(attemptFact(staging(theirs), list, [], NOW, TZ)).toMatchObject({
      failed: true,
    })
    expect(needsIncidents(staging(theirs), list, runs)).toBe(false)
    expect(
      attemptFact(staging(theirs), list, [incident('i-r1', at('22:32'))], NOW, TZ, runs),
    ).toEqual({
      words: f.same,
      tone: 'steady',
      failed: false,
      instanceId: 'i-s',
      incidentId: null,
    })
  })

  it('their own change that didn’t start just before the run is still the last attempt after it: the run’s serving is dated by the deploy before it', () => {
    const theirs = instance('i-s', OLD.id, 'gone', at('22:15'))
    const tried = instance('i-p', NEW.id, 'failed', '2026-09-28T22:29:59.000Z')
    const shape = instance('i-r', OLD.id, 'gone', at('22:31'))
    const back = instance('i-g', OLD.id, 'healthy', at('22:44'), true)
    const list = [back, shape, tried, theirs]
    const runs = [run(at('22:30'), 'passed', at('22:45'))]
    expect(needsIncidents(staging(back), list, runs)).toBe(true)
    expect(
      attemptFact(staging(back), list, [incident('i-p', at('22:30'))], NOW, TZ, runs),
    ).toMatchObject({ failed: true, instanceId: 'i-p', incidentId: 'incident-i-p' })
    // The deploy before it no longer listed: dated by the run's start, as `madeAt` dates one.
    expect(
      attemptFact(staging(back), [back, shape, tried], [], NOW, TZ, runs),
    ).toMatchObject({ words: f.same, instanceId: 'i-g' })
  })

  it('their redeploy of the same version that didn’t start, just before the run, is still the last attempt: the run’s serving is dated by one that served', () => {
    const theirs = instance('i-s', OLD.id, 'gone', at('22:15'))
    const again = instance('i-p', OLD.id, 'failed', at('22:28'))
    const back = instance('i-g', OLD.id, 'healthy', at('22:44'), true)
    const runs = [run(at('22:30'), 'passed', at('22:45'))]
    expect(
      attemptFact(staging(back), [back, again, theirs], [], NOW, TZ, runs),
    ).toMatchObject({ failed: true, instanceId: 'i-p' })
  })

  it('their own deploy just after staging was given back is an attempt: under way, or didn’t start', () => {
    const back = instance('i-g', OLD.id, 'healthy', at('22:44'), true)
    const runs = [run(at('22:30'), 'passed', at('22:45'))]
    const after = (state: Schemas['Instance']['state']) =>
      instance('i-p', NEW.id, state, '2026-09-28T22:45:01.000Z')
    expect(
      attemptFact(staging(back), [after('starting'), back], [], NOW, TZ, runs),
    ).toMatchObject({ words: f.underWay, instanceId: 'i-p' })
    expect(
      attemptFact(staging(back), [after('failed'), back], [], NOW, TZ, runs),
    ).toMatchObject({ failed: true, instanceId: 'i-p' })
  })

  it('a run that ended with staging never given back (`takenDownAt` null): its window closes at its end, so the next deploy, theirs, is an attempt', () => {
    const shape = instance('i-r1', OLD.id, 'healthy', at('22:31'), true)
    const never = instance('i-r2', OLD.id, 'failed', at('22:32'))
    const runs = [run(at('22:30'), 'teardown_failed', null, at('22:44'))]
    expect(attemptFact(staging(shape), [never, shape], [], NOW, TZ, runs)).toMatchObject({
      words: f.same,
      instanceId: 'i-r1',
    })
    const theirs = instance('i-p', NEW.id, 'starting', at('23:13'))
    expect(
      attemptFact(staging(shape), [theirs, never, shape], [], NOW, TZ, runs),
    ).toMatchObject({ words: f.underWay, instanceId: 'i-p' })
  })

  it('two runs: each one’s deploys are its own, and their change that didn’t start before both is still the last attempt (the serving dated back through both; the review’s M1)', () => {
    const theirs = instance('i-s', OLD.id, 'gone', at('22:00'))
    const never1 = instance('i-r1', OLD.id, 'failed', at('22:11'))
    const back1 = instance('i-g1', OLD.id, 'gone', at('22:19'))
    const tried = instance('i-p', NEW.id, 'failed', at('22:05'))
    const never2 = instance('i-r2', OLD.id, 'failed', at('22:31'))
    const back2 = instance('i-g2', OLD.id, 'healthy', at('22:39'), true)
    const list = [back2, never2, tried, back1, never1, theirs]
    const runs = [
      run(at('22:30'), 'failed', at('22:40')),
      run(at('22:10'), 'failed', at('22:20')),
    ]
    expect(
      attemptFact(staging(back2), list, [incident('i-p', at('22:06'))], NOW, TZ, runs),
    ).toMatchObject({ failed: true, instanceId: 'i-p' })
  })

  it('with nothing serving, a run’s newer instance does not make their earlier failure no last attempt (m22)', () => {
    const tried = instance('i-p', NEW.id, 'failed', at('22:25'))
    const shape = instance('i-r', OLD.id, 'gone', at('22:31'))
    const runs = [run(at('22:30'), 'abandoned', at('22:33'))]
    expect(attemptFact(staging(null), [shape, tried], [], NOW, TZ)).toBeNull()
    expect(attemptFact(staging(null), [shape, tried], [], NOW, TZ, runs)).toMatchObject({
      failed: true,
      instanceId: 'i-p',
    })
  })
})
