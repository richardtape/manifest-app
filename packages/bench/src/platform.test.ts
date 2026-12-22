import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DeployFailed } from './redeploy.ts'
import { AppGone } from './scenario.ts'
import type { Person } from '../../../scripts/walk/sign-in.ts'
import {
  checksSha,
  DECIDES,
  DOES_NOT_DECIDE,
  deployFiles,
  preflight,
  readSpend,
  recordedSlugs,
  recordProject,
  recordSlug,
  redeploy,
  removeProject,
  spendRows,
  sweep,
  traceFellBack,
  type PreflightOptions,
  type SpendRow,
} from './platform.ts'

const at = (time: string) => new Date(`2026-12-21T${time}Z`)
const row = (startTime: string, model_group: string, spend = 0.01): SpendRow => ({
  startTime: `2026-12-21 ${startTime}`,
  model_group,
  spend,
  status: 'success',
})

describe('readSpend', () => {
  const [from, to] = [at('10:00:00'), at('11:00:00')]
  it('adds the window up, and ignores rows outside it', () => {
    const spend = readSpend(
      [
        row('09:59:59', 'ubc-qwen-27b', 5),
        row('10:00:00.5', 'default-chat-large', 0.2),
        row('10:30:00', 'default-chat', 0.1),
        row('11:00:01', 'default-chat-onprem', 5),
      ],
      from,
      to,
    )
    expect(spend.usd).toBeCloseTo(0.3)
    expect(spend).toMatchObject({ fellBack: false, by: null, unnamed: 0 })
  })
  it('reads a time without a zone as UTC', () => {
    const rows = [{ ...row('', 'default-chat'), startTime: '2026-12-21T10:30:00.1' }]
    expect(readSpend(rows, from, to).usd).toBeCloseTo(0.01)
  })
  for (const group of ['default-chat-onprem', 'ubc-qwen-27b'])
    it(`says a ${group} row fell back, and names it`, () => {
      expect(readSpend([row('10:30:00', group)], from, to)).toMatchObject({
        fellBack: true,
        by: group,
      })
    })
  it('allows the group it is told of, which the intake session named, and no other', () => {
    const rows = [row('10:10:00', 'ubc-luna', 0.1), row('10:30:00', 'ubc-terra', 0.2)]
    expect(readSpend(rows.slice(0, 1), from, to).fellBack).toBe(true)
    expect(readSpend(rows.slice(0, 1), from, to, ['ubc-luna'])).toMatchObject({
      usd: 0.1,
      fellBack: false,
    })
    expect(readSpend(rows, from, to, ['ubc-luna'])).toMatchObject({ by: 'ubc-terra' })
  })
  it('passes over a row with no group, and counts it', () => {
    const rows = [row('10:30:00', '', 0.1), { ...row('10:31:00', ''), model_group: null }]
    const spend = readSpend(rows, from, to)
    expect(spend).toMatchObject({ fellBack: false, by: null, unnamed: 2 })
    expect(spend.usd).toBeCloseTo(0.11)
  })
  it('is nothing for an empty window', () => {
    expect(readSpend([], from, to)).toEqual({
      usd: 0,
      fellBack: false,
      by: null,
      unnamed: 0,
    })
  })
})

describe('spendRows', () => {
  const fake = (counts: number[]) => {
    let now = 0
    let reads = 0
    return {
      deps: {
        query: () => {
          const n = counts[Math.min(reads++, counts.length - 1)]!
          return JSON.stringify(Array.from({ length: n }, () => row('10:00:00', 'x')))
        },
        sleep: async (ms: number) => void (now += ms),
        now: () => now,
      },
      elapsed: () => now,
    }
  }
  it('waits until the count is unchanged for 20 s', async () => {
    const { deps, elapsed } = fake([1, 2, 3])
    expect(await spendRows(deps)).toHaveLength(3)
    expect(elapsed()).toBe(30_000)
  })
  it('says so when psql answers nothing', async () => {
    await expect(spendRows({ query: () => '\n' })).rejects.toThrow(
      'psql answered nothing',
    )
  })
  it('waits no longer than 90 s', async () => {
    const { deps, elapsed } = fake(Array.from({ length: 100 }, (_, i) => i))
    await spendRows(deps)
    expect(elapsed()).toBe(90_000)
  })
})

describe('traceFellBack', () => {
  const entry = (more: object) => ({ entry: JSON.stringify(more) })
  it('is any model entry that fell back, whatever its agent', () => {
    const rows = [
      entry({ kind: 'move', move: 'x' }),
      entry({ kind: 'model', agent: 'planner', fallback: true, stalled: 'quiet' }),
    ]
    expect(traceFellBack(rows)).toBe(true)
    expect(traceFellBack([{ entry: { kind: 'model', fallback: true } }])).toBe(true)
  })
  it('passes over null, unknown kinds and what it cannot read', () => {
    expect(
      traceFellBack([
        entry({ kind: 'model', fallback: null }),
        entry({ kind: 'model', fallback: false }),
        entry({ kind: 'new', fallback: true }),
        { entry: 'not json' },
        { entry: 'null' },
      ]),
    ).toBe(false)
  })
})

// ---- the platform, pretended ----

interface Sent {
  method: string
  path: string
  body: unknown
  change: boolean
  /** The `Idempotency-Key`, of a change. */
  key?: string | undefined
}
type Reply = { status?: number; body: unknown }

/** A `Person` whose every call is answered by `route`. */
function person(route: (sent: Sent) => Reply | undefined, me = 'me-1') {
  const sent: Sent[] = []
  let steps = 0
  const call = async (method: string, path: string, body: unknown, key?: string) => {
    const change = method !== 'GET'
    const one = { method, path, body, change, key }
    sent.push(one)
    const reply = route(one) ?? { status: 404, body: { error: { code: 'NOT_FOUND' } } }
    return { status: reply.status ?? 200, body: reply.body, ms: 1, headers: {} }
  }
  const owner = {
    user: 'colleague',
    me: { id: me },
    jar: { cookies: () => [{ value: 'c00kie-secret' }] },
    call: (m: string, p: string, b?: unknown, h?: Record<string, string>) =>
      call(m, p, b, h?.['idempotency-key']),
    change: (m: string, p: string, b?: unknown) => call(m, p, b, crypto.randomUUID()),
    stepUp: async () => {
      steps++
      return { status: 302, location: '/' }
    },
  } as unknown as Person
  return { owner, sent, steps: () => steps }
}

describe('sweep', () => {
  const NOW = Date.parse('2026-12-21T12:00:00Z')
  /** So many minutes before now. */
  const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString()
  const line = (slug: string, minutes: number, projectId: string | null = null) =>
    `${JSON.stringify({ slug, at: ago(minutes), projectId })}\n`
  const project = (slug: string, over: object = {}) => ({
    id: `id-${slug}`,
    slug,
    owner: { id: 'me-1' },
    launchedAt: null,
    createdAt: ago(59),
    ...over,
  })
  const setup = (lines: string[], projects: object[], deleteStatus = 200) => {
    let text = lines.join('')
    const writes: { text: string; deletes: number }[] = []
    const { owner, sent } = person(({ method, path }) => {
      if (method === 'GET' && path === '/v1/projects') return { body: projects }
      if (method === 'DELETE') return { status: deleteStatus, body: {} }
      return undefined
    })
    const deletes = () =>
      sent.filter((one) => one.method === 'DELETE').map((one) => one.path)
    const file = {
      read: () => text,
      write: (next: string) => {
        writes.push({ text: next, deletes: deletes().length })
        text = next
      },
    }
    const swept = () => sweep(owner, { file, now: () => NOW })
    return { owner, sent, deletes, file, writes, swept, text: () => text }
  }

  it('with an id, removes that project only, and only if ours and never launched', async () => {
    const lines = [
      line('ours', 60, 'id-ours'),
      line('theirs', 60, 'id-theirs'),
      line('launched', 60, 'id-launched'),
      // Ours is gone, and another of that name has been made since.
      line('retaken', 60, 'id-gone'),
    ]
    const { swept, deletes, writes, text } = setup(lines, [
      project('ours'),
      project('by-hand'),
      project('theirs', { owner: { id: 'someone' } }),
      project('launched', { launchedAt: ago(30) }),
      project('retaken'),
    ])
    const said = await swept()
    expect(deletes()).toEqual(['/v1/projects/id-ours'])
    expect(text()).toBe(lines[1]! + lines[2]!)
    expect(said).toContain('removed ours')
    expect(said.find((one) => one.startsWith('left theirs'))).toMatch(/another/)
    expect(said.find((one) => one.startsWith('left launched'))).toMatch(/launched/)
    // Each line goes only after its delete has answered.
    expect(writes[0]!.deletes).toBe(1)
    expect(writes[0]!.text).not.toContain('id-ours')
  })

  it('without an id, removes only what was created within 10 minutes of the line', async () => {
    const slugs = ['at-once', 'at-ten', 'before', 'after', 'theirs', 'launched']
    const lines = slugs.map((slug) => line(slug, 60))
    const { swept, deletes, text } = setup(lines, [
      project('at-once', { createdAt: ago(60) }),
      project('at-ten', { createdAt: ago(50) }),
      project('before', { createdAt: ago(60.01) }),
      project('after', { createdAt: ago(49.99) }),
      project('theirs', { owner: { id: 'someone' } }),
      project('launched', { launchedAt: ago(30) }),
    ])
    const said = await swept()
    expect(deletes()).toEqual(['/v1/projects/id-at-once', '/v1/projects/id-at-ten'])
    expect(text()).toBe(lines.slice(2).join(''))
    for (const slug of slugs.slice(2))
      expect(said.some((one) => one.startsWith(`left ${slug}: `))).toBe(true)
  })

  it('drops a line with no project once it is 10 minutes old, and keeps a newer one', async () => {
    const lines = [line('old', 11), line('old-id', 11, 'id-x'), line('new', 9)]
    const { swept, deletes, text } = setup(lines, [])
    const said = await swept()
    expect(deletes()).toEqual([])
    expect(text()).toBe(lines[2])
    expect(said).toEqual(
      ['old', 'old-id'].map(
        (slug) => `dropped ${slug}: no project of colleague's has it`,
      ),
    )
  })

  it('keeps the line when the delete is refused', async () => {
    const { swept, text } = setup([line('ours', 60, 'id-ours')], [project('ours')], 500)
    await expect(swept()).rejects.toThrow('deleteProject id-ours: 500')
    expect(text()).toContain('id-ours')
  })

  it('stops at a damaged file, and deletes nothing', async () => {
    for (const bad of [
      'ours\n',
      '{"slug":"ours"\n',
      '{"slug":"ours","at":"yesterday","projectId":null}\n',
      `{"slug":"ours","at":"${ago(1)}"}\n`,
      'null\n',
    ]) {
      const { swept, sent, writes } = setup(
        [line('ours', 60, 'id-ours'), bad],
        [project('ours')],
      )
      await expect(swept()).rejects.toThrow(/slugs\.txt is damaged at line 2/)
      expect(sent).toEqual([])
      expect(writes).toEqual([])
    }
  })

  it('refuses when it cannot tell who the owner is', async () => {
    const { file } = setup([line('ours', 60, 'id-ours')], [])
    const { owner } = person(() => ({ body: [project('ours', { owner: {} })] }), '')
    await expect(sweep(owner, { file })).rejects.toThrow(/who .* is/)
  })

  it('does not record over a line that holds a project', () => {
    const lines = [line('ours', 60, 'id-ours')]
    const { file, text } = setup(lines, [])
    expect(() => recordSlug('ours', file)).toThrow(/ours .* sweep first/)
    expect(text()).toBe(lines[0])
  })

  it('says which slugs the file holds at this moment', () => {
    const { file } = setup([line('a', 1), line('b', 1, 'id')], [])
    expect(recordedSlugs(file)).toEqual(['a', 'b'])
  })

  it('reads what recordSlug and recordProject write', async () => {
    const { file, swept, deletes, text } = setup([], [project('ours')])
    recordSlug('ours', file, () => NOW - 60 * 60_000)
    recordProject('ours', 'id-ours', file)
    expect(JSON.parse(text())).toEqual({
      slug: 'ours',
      at: ago(60),
      projectId: 'id-ours',
    })
    await swept()
    expect(deletes()).toEqual(['/v1/projects/id-ours'])
    expect(text()).toBe('')
  })
})

// ---- deploying files ----

interface Platform {
  build?: object
  instance?: object
  stepUpOn?: string
}
function platform(over: Platform = {}) {
  let asked = 0
  let stepped = false
  return person(({ method, path, body }) => {
    const is = `${method} ${path}`
    if (over.stepUpOn === is && !stepped) {
      stepped = true
      return { status: 403, body: { error: { code: 'STEP_UP_REQUIRED' } } }
    }
    if (is === 'POST /v1/projects') return { status: 201, body: { id: 'p1' } }
    if (is === 'GET /v1/projects/p1/tree')
      return {
        body: {
          commitSha: 'base',
          truncated: false,
          entries: [
            { path: 'src', type: 'directory' },
            { path: 'src/seed.js', type: 'file' },
            { path: 'same.txt', type: 'file' },
            { path: 'manifest.yaml', type: 'file' },
          ],
        },
      }
    if (path.startsWith('/v1/projects/p1/file?'))
      return { body: { content: path.includes('same.txt') ? 'same' : 'seeded' } }
    if (is === 'POST /v1/projects/p1/commits')
      return { status: 201, body: { commitSha: 'new' } }
    if (is === 'POST /v1/projects/p1/builds')
      return { status: 202, body: { id: 'b1', status: 'running' } }
    if (is === 'GET /v1/builds/b1')
      return {
        body:
          ++asked < 3 ? { status: 'running' } : (over.build ?? { status: 'succeeded' }),
      }
    if (is === 'POST /v1/projects/p1/releases') return { status: 201, body: { id: 'r1' } }
    if (is === 'GET /v1/projects/p1/environments')
      return {
        body: [
          { id: 'e-st', kind: 'staging', url: 'https://x.staging', instance: null },
          {
            id: 'e-sb',
            kind: 'sandbox',
            url: 'https://x.sandbox/',
            instance: { releaseId: 'r0' },
          },
        ],
      }
    if (is === 'POST /v1/environments/e-sb/deploy')
      return { body: { state: 'healthy', ...over.instance, body } }
    if (is === 'GET /v1/environments/e-sb/incidents')
      return {
        body: { incidents: [{ exitReason: 'exit 1', failedCheck: 'GET /health: 502' }] },
      }
    return undefined
  })
}
const manifest = (name: string) =>
  `blueprint: node-ts-mongo@1\nname: ${name}\nservices:\n  - name: db\n`
const FILES = { 'manifest.yaml': manifest('golden'), 'same.txt': 'same' }
const quiet = { sleep: async () => {}, record: () => {}, recordId: () => {} }

describe('deployFiles', () => {
  it('records the slug before the project, commits, builds, releases and deploys', async () => {
    const { owner, sent } = platform()
    const order: number[] = []
    const made = await deployFiles(owner, 'office-hours', FILES, {
      ...quiet,
      record: (slug) => {
        expect(slug).toBe('office-hours')
        order.push(sent.length)
      },
      recordId: (slug, projectId) => {
        expect([slug, projectId]).toEqual(['office-hours', 'p1'])
        order.push(sent.length)
      },
    })
    expect(made).toEqual({ projectId: 'p1', address: 'https://x.sandbox' })
    // The slug before anything is asked, the id as soon as the project is.
    expect(order).toEqual([0, 1])
    expect(sent.filter((one) => one.change).map((one) => [one.path, one.body])).toEqual([
      [
        '/v1/projects',
        {
          slug: 'office-hours',
          blueprint: 'node-ts-mongo@1',
          audience: { scale: 'class', burst: 'steady' },
        },
      ],
      [
        '/v1/projects/p1/commits',
        {
          baseCommit: 'base',
          message: 'The benchmark files',
          changes: [
            { op: 'delete', path: 'src/seed.js' },
            { op: 'write', path: 'manifest.yaml', content: manifest('office-hours') },
          ],
        },
      ],
      ['/v1/projects/p1/builds', { commitSha: 'new' }],
      ['/v1/projects/p1/releases', { buildId: 'b1' }],
      ['/v1/environments/e-sb/deploy', { releaseId: 'r1' }],
    ])
  })

  it('refuses files without exactly one top-level name, before anything is made', async () => {
    for (const bad of [
      {},
      { 'manifest.yaml': 'blueprint: a@1\nservices:\n  - name: db\n' },
      { 'manifest.yaml': 'name: a\nname: b\n' },
    ]) {
      const { owner, sent } = platform()
      await expect(
        deployFiles(owner, 'office-hours', bad as Record<string, string>, {
          ...quiet,
          record: () => {
            throw new Error('recorded')
          },
        }),
      ).rejects.toThrow('exactly one top-level `name:`')
      expect(sent).toEqual([])
    }
  })

  it('stops when createProject answers without an id', async () => {
    const { owner, sent } = person(({ path }) =>
      path === '/v1/projects' ? { status: 201, body: {} } : undefined,
    )
    await expect(deployFiles(owner, 'office-hours', FILES, quiet)).rejects.toThrow(
      'createProject answered without an id',
    )
    expect(sent).toHaveLength(1)
  })

  it('steps up once when asked, and calls again', async () => {
    const { owner, steps } = platform({ stepUpOn: 'POST /v1/projects/p1/releases' })
    await deployFiles(owner, 'office-hours', FILES, quiet)
    expect(steps()).toBe(1)
  })

  it('says a failed build in the platform own words, and no cookie', async () => {
    const { owner } = platform({
      build: { status: 'failed', error: 'npm ci failed c00kie-secret sk-abcdef123456' },
    })
    const error = await deployFiles(owner, 'office-hours', FILES, quiet).catch(String)
    expect(error).toContain('npm ci failed')
    expect(error).not.toMatch(/c00kie-secret|sk-abcdef/)
  })

  it('throws on a 200 whose instance failed', async () => {
    const { owner } = platform({ instance: { state: 'failed' } })
    await expect(deployFiles(owner, 'office-hours', FILES, quiet)).rejects.toThrow(
      'GET /health: 502',
    )
  })
})

// ---- a call the network dropped ----

/** What Node's fetch throws when the connection goes. */
const reset = () =>
  new TypeError('fetch failed', {
    cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }),
  })

/** `platform`, but the first `times` calls of `what` are dropped; what was sent is kept. */
function dropping(what: string, times: number, over: Platform = {}) {
  const made = platform(over)
  const tried: (string | undefined)[] = []
  const { call } = made.owner
  made.owner.call = async (method, path, body, headers) => {
    if (`${method} ${path}`.startsWith(what)) {
      tried.push(headers?.['idempotency-key'])
      if (tried.length <= times) throw reset()
    }
    return call(method, path, body, headers)
  }
  return { ...made, tried }
}

describe('a call the network dropped', () => {
  const waits: number[] = []
  const o = { ...quiet, sleep: async (ms: number) => void waits.push(ms) }

  it('sends a change again with the same key, after a wait', async () => {
    waits.length = 0
    const { owner, tried } = dropping('POST /v1/projects', 2)
    await deployFiles(owner, 'office-hours', FILES, o)
    const first = tried.slice(0, 3)
    expect(first[0]).toMatch(/.{8}/)
    expect(new Set(first).size).toBe(1)
    expect(waits.slice(0, 2).every((ms) => ms > 0)).toBe(true)
  })

  it('asks again for what it was reading', async () => {
    for (const what of [
      'GET /v1/projects/p1/tree',
      'GET /v1/projects/p1/file?',
      'GET /v1/builds/b1',
    ]) {
      const { owner, tried } = dropping(what, 1)
      await deployFiles(owner, 'office-hours', FILES, o)
      expect(tried.length, what).toBeGreaterThan(1)
    }
  })

  it('gives up after three, and names the cause', async () => {
    const { owner, tried } = dropping('GET /v1/projects/p1/tree', 9)
    const error = await deployFiles(owner, 'office-hours', FILES, o).catch((one) => one)
    expect(tried).toHaveLength(3)
    expect(String(error)).toContain('GET /v1/projects/p1/tree: fetch failed')
    expect(String(error)).toContain('UND_ERR_SOCKET')
    expect(error).not.toBeInstanceOf(DeployFailed)
  })

  it('throws anything else at once', async () => {
    const { owner } = platform()
    let calls = 0
    owner.call = async () => {
      calls++
      throw new Error('a certificate Node does not trust')
    }
    await expect(removeProject(owner, 'p1', o)).rejects.toThrow('certificate')
    expect(calls).toBe(1)
  })

  it('asks again while the platform says it has not finished, and then gives up', async () => {
    const half = {
      status: 500,
      body: { error: { code: 'PROJECT_TEARDOWN_INCOMPLETE' } },
    }
    let calls = 0
    const keys = new Set<string | undefined>()
    const { owner } = person(() => (++calls < 3 ? half : { status: 200, body: {} }))
    const { call } = owner
    owner.call = async (method, path, body, headers) => {
      keys.add(headers?.['idempotency-key'])
      return call(method, path, body, headers)
    }
    await removeProject(owner, 'p1', o)
    expect(calls).toBe(3)
    // The same key would only be told the same answer.
    expect(keys.size).toBe(3)
    await expect(removeProject(person(() => half).owner, 'p1', o)).rejects.toThrow(
      'PROJECT_TEARDOWN_INCOMPLETE',
    )
  })

  it('takes a 404 on the second try to mean the project is deleted', async () => {
    const gone = () => ({ status: 404, body: { error: { code: 'NOT_FOUND' } } })
    const { owner } = person(gone)
    const { call } = owner
    const keys: (string | undefined)[] = []
    owner.call = async (method, path, body, headers) => {
      keys.push(headers?.['idempotency-key'])
      if (keys.length === 1) throw reset()
      return call(method, path, body, headers)
    }
    await removeProject(owner, 'p1', o)
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
    // At once, it is a delete that failed.
    await expect(removeProject(person(gone).owner, 'p1', o)).rejects.toThrow(
      'deleteProject p1: 404',
    )
  })

  it('says a failed build or start as the app’s own, and a refusal as not', async () => {
    for (const over of [
      { build: { status: 'failed', error: 'x' } },
      { instance: { state: 'failed' } },
    ]) {
      const { owner } = platform(over)
      await expect(deployFiles(owner, 'office-hours', FILES, o)).rejects.toBeInstanceOf(
        DeployFailed,
      )
    }
    const { owner } = person(() => ({ status: 503, body: {} }))
    const error = await deployFiles(owner, 'office-hours', FILES, o).catch((one) => one)
    expect(error).not.toBeInstanceOf(DeployFailed)
  })
})

describe('redeploy', () => {
  /** The address answers with each in turn, the last for ever; a clock that sleeping moves. */
  const address = (answers: number[]) => {
    let at = 0
    let clock = 0
    return {
      ...quiet,
      now: () => clock,
      sleep: async (ms: number) => void (clock += ms),
      fetch: (async () =>
        new Response(null, {
          status: answers[Math.min(at++, answers.length - 1)]!,
        })) as unknown as typeof fetch,
    }
  }
  const deploys = (sent: Sent[]) =>
    sent.filter((one) => one.path === '/v1/environments/e-sb/deploy').length

  it('tries the same release once more, and says the app did not come back', async () => {
    for (const [over, answers] of [
      [{ instance: { state: 'failed' } }, [200]],
      [{}, [502]],
    ] as const) {
      const { owner, sent } = platform(over)
      await expect(redeploy(owner, 'p1', address([...answers]))).rejects.toBeInstanceOf(
        AppGone,
      )
      expect(deploys(sent)).toBe(2)
    }
  })

  it('passes over one failure', async () => {
    const { owner, sent } = platform()
    // Down for the whole of the first wait, then up.
    await redeploy(owner, 'p1', address([...Array<number>(95).fill(502), 200]))
    expect(deploys(sent)).toBe(2)
  })

  it('leaves a refusal of the platform as ours', async () => {
    for (const status of [401, 500]) {
      const { owner } = person(({ path }) =>
        path.endsWith('/environments')
          ? {
              body: [
                {
                  id: 'e',
                  kind: 'sandbox',
                  url: 'https://x',
                  instance: { releaseId: 'r' },
                },
              ],
            }
          : { status, body: { error: { code: 'NO' } } },
      )
      const error = await redeploy(owner, 'p1', address([200])).catch((one) => one)
      expect(error).not.toBeInstanceOf(AppGone)
      expect(String(error)).toContain(`${status}`)
    }
  })

  it('deploys the sandbox release again, and waits until the address answers', async () => {
    const { owner, sent } = platform()
    const answers = [502, 502, 302]
    const asked: string[] = []
    await redeploy(owner, 'p1', {
      ...quiet,
      fetch: (async (url: string) => {
        asked.push(url)
        return new Response(null, { status: answers.shift()! })
      }) as typeof fetch,
    })
    expect(sent.at(-1)).toMatchObject({
      path: '/v1/environments/e-sb/deploy',
      body: { releaseId: 'r0' },
    })
    expect(asked).toHaveLength(3)
  })
})

// ---- preflight ----

interface World {
  window?: string
  down?: string
  webhook?: number
  large?: string
  gateway?: number
  gatewayFellBack?: boolean
  fallback?: string
  networks?: number
  dirty?: boolean
  /** What git says is changed in our server's checkout; null: nothing listens on 7105. */
  server?: string | null
  manifestDirty?: boolean
  /** What our own server's doctor answers. */
  doctor?: number
  /** A certificate Node does not trust. */
  untrusted?: boolean
  /** The fallback LiteLLM says is in force; a number is its status. */
  inForce?: string[] | number
}
function world(w: World = {}, checker?: string) {
  const logs: string[] = []
  const fetched: string[] = []
  const fake = (async (url: string, init?: RequestInit) => {
    fetched.push(`${init?.method ?? 'GET'} ${url}`)
    if (w.down && url.startsWith(w.down)) throw new TypeError('fetch failed')
    if (url.endsWith('/webhooks/github'))
      return new Response('{}', { status: w.webhook ?? 404 })
    if (w.untrusted && url.startsWith('https://app.'))
      throw new TypeError('fetch failed', {
        cause: { code: 'SELF_SIGNED_CERT_IN_CHAIN' },
      })
    if (url.endsWith('/v1/me')) return new Response('{}', { status: 401 })
    if (url.endsWith('/api/__doctor'))
      return Response.json({ name: 'manifest-app' }, { status: w.doctor ?? 200 })
    if (url.includes('/fallback/')) {
      expect(url).toMatch(
        /^http:\/\/127\.0\.0\.1:7106\/fallback\/default-chat(-large)?\?fallback_type=general$/,
      )
      expect(JSON.stringify(init?.headers)).toContain('sk-master-secret')
      if (!url.includes('-large')) return new Response('{}', { status: 404 })
      if (typeof w.inForce === 'number') return new Response('{}', { status: w.inForce })
      return Response.json({ fallback_models: w.inForce ?? ['ubc-terra'] })
    }
    if (url.endsWith('/model/info'))
      return Response.json({
        data: [
          {
            model_name: 'default-chat-large',
            litellm_params: { model: `openai/${w.large ?? 'gpt-6.2-sol'}` },
          },
          { model_name: 'ubc-terra', litellm_params: { model: 'openai/gpt-6.1-terra' } },
          { model_name: 'default-chat', litellm_params: { model: 'openai/gpt-6-luna' } },
        ],
      })
    return new Response('{"error":"Bearer gw-secret was refused"}', {
      status: w.gateway ?? 200,
      headers: w.gatewayFellBack ? { 'x-litellm-attempted-fallbacks': '1' } : {},
    })
  }) as typeof fetch
  const { owner } = person(({ path }) => {
    if (path === '/v1/intake-sessions')
      return {
        status: 201,
        body: { key: 'sk-intake-secret', session: { model: 'default-chat' } },
      }
    if (path === '/v1/blueprints')
      return { body: [{ ref: 'node@1', provides: { authProviders: ['cwl'] } }] }
    if (path === '/v1/blueprints/node%401/knowledge-pack')
      return { body: { files: [{ path: 'AGENTS.md', content: 'x' }] } }
    return undefined
  })
  const o: PreflightOptions = {
    fetch: fake,
    env: { LITELLM_MASTER_KEY: 'sk-master-secret', UBC_AI_GATEWAY_API_KEY: 'gw-secret' },
    run: (command, args) => {
      if (command === 'docker') return 'n\n'.repeat(w.networks ?? 5)
      if (command === 'lsof') {
        // As lsof does when it finds nothing.
        if (w.server === null) throw new Error('Command failed: lsof')
        if (args.includes('cwd')) return 'p62655\nfcwd\nn/live/packages/server\n'
        return '62655\n'
      }
      const [flag, dir] = args
      if (flag === '-C' && dir!.startsWith('/live')) {
        if (args.includes('--show-toplevel')) return '/live\n'
        if (!args.includes('status')) return 'beef123\n'
        expect(args).toContain('packages/server')
        return w.server ?? ''
      }
      if (flag === '-C')
        return args.includes('status') ? (w.manifestDirty ? ' M a\n' : '') : 'feed456\n'
      return args.includes('status') ? (w.dirty ? ' M a.ts\n' : '') : 'abc1234\n'
    },
    readText: (path) => {
      if (path.endsWith('platform-window')) return `${w.window ?? 'FREE'}\n`
      if (path.endsWith('.env'))
        return `SECRET=1\nMANIFEST_CAPABLE_MODEL_FALLBACK=${w.fallback ?? 'ubc-terra'}\n`
      return path
    },
    readDir: () => ['b.ts', 'a.ts'],
    owner: async () => owner,
    log: (line) => logs.push(line),
    apps: 12,
    ...(checker ? { checker } : {}),
  }
  return { o, logs, fetched }
}

describe('preflight', () => {
  const refusal = async (w: World, checker?: string) => {
    const { o } = world(w, checker)
    return preflight('gpt-6.2-sol', o).then(
      () => 'passed',
      (error: Error) => error.message,
    )
  }

  it('fills the setup, and says how many apps and intake sessions', async () => {
    const { o, logs } = world()
    const setup = await preflight('gpt-6.2-sol', o)
    expect(setup).toMatchObject({
      model: 'gpt-6.2-sol',
      intakeModel: 'default-chat',
      harness: 'abc1234',
      blueprint: 'node@1',
      checker: 'qwen4-35b-a3b',
      checkerAnsweredBy: [],
    })
    expect(setup.packSha).toMatch(/^[0-9a-f]{64}$/)
    expect(setup.checksSha).toMatch(/^[0-9a-f]{64}$/)
    expect(logs.join('\n')).toContain('12 apps')
    expect(logs.join('\n')).toContain('13 to 109 intake sessions')
    expect(JSON.stringify([setup, logs])).not.toContain('secret')
  })

  it('says which product makes the apps', async () => {
    const setup = await preflight('gpt-6.2-sol', world().o)
    expect(setup).toMatchObject({
      server: { from: '/live', commit: 'beef123', dirty: false },
      manifest: 'feed456',
      intakeResolvesTo: ['gpt-6-luna'],
      fallbacks: {
        'default-chat-large': ['ubc-terra (gpt-6.1-terra)'],
        'default-chat': [],
      },
    })
    expect(setup.personaSha).toMatch(/^[0-9a-f]{64}$/)
    const dirty = await preflight('gpt-6.2-sol', world({ manifestDirty: true }).o)
    expect(dirty.manifest).toBe('feed456+dirty')
  })

  it('counts the apps to be kept, and the one being made, among the networks', async () => {
    const said = (networks: number, keeps: number) =>
      preflight('gpt-6.2-sol', { ...world({ networks }).o, keeps }).then(
        () => 'passed',
        (error: Error) => error.message,
      )
    expect(await said(30, 4)).toBe('passed')
    expect(await said(31, 4)).toMatch(/31 Docker networks.*5 more/)
    expect(await said(35, 0)).toBe('passed')
  })

  it('marks a dirty tree', async () => {
    const { o } = world({ dirty: true })
    expect((await preflight('gpt-6.2-sol', o)).harness).toBe('abc1234+dirty')
  })

  const cases: [string, World, RegExp, string?][] = [
    ['a taken window', { window: 'BUSY rich' }, /platform window .* BUSY rich/],
    ['7100 down', { down: 'http://127.0.0.1:7100/v1' }, /7100 does not answer/],
    [
      'the edge down',
      { down: 'https://app.' },
      /app\.manifest\.internal does not answer/,
    ],
    ['our own server down', { doctor: 502 }, /our server on 7105: .* 502/],
    ['an untrusted certificate', { untrusted: true }, /NODE_EXTRA_CA_CERTS/],
    ['the GitHub driver', { webhook: 401 }, /local source driver/],
    [
      'another capable model',
      { large: 'gpt-6-luna' },
      /default-chat-large .* gpt-6-luna/,
    ],
    ['a refusing gateway', { gateway: 503 }, /gateway answered 503/],
    ['a gateway falling back', { gatewayFellBack: true }, /fell back/],
    ['checker = the model', {}, /checker: .* model being tested/, 'gpt-6.2-sol'],
    ['checker = the fallback model', {}, /checker: .* fallback/, 'gpt-6.1-terra'],
    ['checker = the fallback group', {}, /checker: .* fallback/, 'ubc-terra'],
    ['nothing on 7105', { server: null }, /our server on 7105/],
    [
      'our server from a changed checkout',
      { server: ' M packages/server/src/app.ts\n' },
      /packages\/server.*\/live/,
    ],
    ['too many networks', { networks: 36 }, /36 Docker networks/],
  ]
  for (const [name, w, message, checker] of cases)
    it(`refuses ${name}, naming it`, async () => {
      const said = await refusal(w, checker)
      expect(said).toMatch(message)
      expect(said).not.toContain('gw-secret')
    })

  it('stops at the first thing wrong', async () => {
    const { o, fetched } = world({ window: 'BUSY' })
    await preflight('gpt-6.2-sol', o).catch(() => {})
    expect(fetched).toEqual([])
  })

  it('allows 35 networks, and no fallback in force', async () => {
    expect(await refusal({ networks: 35, inForce: 404 })).toBe('passed')
  })

  it('believes the fallback in force over .env, and .env when nothing says', async () => {
    const terra = 'gpt-6.1-terra'
    expect(await refusal({ inForce: [] }, terra)).toBe('passed')
    expect(await refusal({ inForce: ['ubc-terra'], fallback: '' }, terra)).toMatch(
      /fallback/,
    )
    expect(await refusal({ inForce: 500 }, terra)).toMatch(/fallback/)
    expect(await refusal({ down: 'http://127.0.0.1:7106/fallback' }, terra)).toMatch(
      /fallback/,
    )
  })

  it('names a missing key', async () => {
    for (const name of ['LITELLM_MASTER_KEY', 'UBC_AI_GATEWAY_API_KEY']) {
      const { o } = world()
      delete o.env![name]
      await expect(preflight('gpt-6.2-sol', o)).rejects.toThrow(name)
    }
  })
})

describe('checksSha', () => {
  it('knows of every source file whether it decides a verdict', () => {
    const source = readdirSync(new URL('.', import.meta.url))
      .filter((name) => name.endsWith('.ts') && !/\.(test|live)\.ts$/.test(name))
      .map((name) => name.slice(0, -3))
    expect([...DECIDES, ...DOES_NOT_DECIDE].sort()).toEqual(source.sort())
  })

  it('changes with any file that decides, and with no test', () => {
    const sha = (changed: string) =>
      checksSha(
        (path) => (path.endsWith(`/${changed}`) ? 'changed' : 'as it was'),
        () => ['quiz.ts', 'requests.test.ts'],
      )
    expect(DECIDES).toContain('redeploy')
    const before = sha('nothing')
    for (const name of [...DECIDES.map((one) => `${one}.ts`), 'quiz.ts'])
      expect(sha(name), name).not.toBe(before)
    expect(sha('requests.test.ts')).toBe(before)
    expect(sha('run.ts')).toBe(before)
  })

  it('for one request leaves out the other requests’ own files, and nothing else', () => {
    const files = ['booking.ts', 'common.ts', 'download.ts', 'quiz.ts', 'reflections.ts']
    const sha = (changed: string) =>
      checksSha(
        (path) => (path.endsWith(`/${changed}`) ? 'changed' : 'as it was'),
        () => files,
        'quiz',
      )
    const before = sha('nothing')
    for (const name of ['quiz.ts', 'common.ts', 'download.ts', 'checker.ts'])
      expect(sha(name), name).not.toBe(before)
    for (const name of ['booking.ts', 'reflections.ts'])
      expect(sha(name), name).toBe(before)
  })
})
