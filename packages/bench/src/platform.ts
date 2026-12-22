/**
 * THE PLATFORM AROUND A RUN: what must be true before it, the gateway's spend and fallbacks,
 * files deployed as an app, and the removing of what a run left behind. Nothing happens on
 * import, and everything that touches the network, Docker or the disk can be replaced.
 * No error made here holds a key or a cookie.
 */
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { field, sql } from '../../../scripts/walk/making.ts'
import { signIn, type Answer, type Person } from '../../../scripts/walk/sign-in.ts'
import {
  DeployFailed,
  startFailed,
  untilBack,
  type RedeployOptions,
  type Waits,
} from './redeploy.ts'
import type { Request, RunFile } from './types.ts'

const EDGE = 'https://app.manifest.internal'
const CONTROL = 'http://127.0.0.1:7100'
const LITELLM = 'http://127.0.0.1:7106'
const GATEWAY = 'https://ai-gateway.apps.ltic.ubc.ca/v1/chat/completions'
const MANIFEST = '/Users/rich/Developer/manifest'
const BENCH_SRC = dirname(fileURLToPath(import.meta.url))
const SLUGS = join(BENCH_SRC, '../../../.data/bench/slugs.txt')
export const CHECKER = 'qwen4-35b-a3b'
const CAPABLE = 'default-chat-large'
/**
 * The groups a run's calls may be answered by, beside the one its intake key names: none of
 * the four apps uses AI.
 */
const ALLOWED = [CAPABLE, 'default-chat']
/** docker, psql and git are waited for no longer than this. */
const COMMAND_MS = 30_000
/** Network creation failed at 41 (2026-12-21). */
const MOST_NETWORKS = 36

const sleepFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Text that is not ours, fit to be told. */
export function safe(text: string, secrets: (string | undefined)[] = []): string {
  let out = text
  for (const secret of secrets) if (secret) out = out.replaceAll(secret, '[secret]')
  return out
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [secret]')
    .replace(/sk-[\w-]{6,}/g, '[secret]')
    .replace(/(manifest_(?:session|login)=)[^\s;"']+/g, '$1[secret]')
}

// ---- a call the network dropped ----

/**
 * The control plane is reached through the edge, and every route the platform changes, one for
 * each deploy and delete, reloads the edge's whole configuration, which now and then resets a
 * connection (the platform's own tests allow one request in 300 for each change).
 */
const TRIES = 3

/** What `fetch` throws when a connection goes, before an answer or while it is read. */
const dropped = (error: unknown): error is TypeError =>
  error instanceof TypeError && /^(?:fetch failed|terminated)$/.test(error.message)

/**
 * `send`, and twice more after a short wait while the connection is dropped. Only for what may
 * be sent twice: a read, a sign-in, or a change under one `Idempotency-Key`.
 */
export async function again<T>(
  what: string,
  send: () => Promise<T>,
  sleep: (ms: number) => Promise<void> = sleepFor,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send()
    } catch (error) {
      if (!dropped(error)) throw error
      if (attempt === TRIES) {
        const code = (error.cause as { code?: string } | undefined)?.code
        throw new Error(
          `${what}: ${error.message} (${code ?? 'no cause code'}), ${TRIES} times`,
          { cause: error },
        )
      }
      await sleep(1_000 * attempt)
    }
  }
}

/** One call in the owner's session. A change keeps its key however often it is sent. */
function send(
  owner: Person,
  method: string,
  path: string,
  body?: unknown,
  sleep?: (ms: number) => Promise<void>,
): Promise<Answer> {
  const headers = method === 'GET' ? undefined : { 'idempotency-key': randomUUID() }
  return again(`${method} ${path}`, () => owner.call(method, path, body, headers), sleep)
}

/** Deletes a project that never launched: the platform asks the second sign-in first. */
export async function removeProject(
  owner: Person,
  projectId: string,
  o: Waits = {},
): Promise<void> {
  await again('the second sign-in', () => owner.stepUp('/'), o.sleep)
  const path = `/v1/projects/${projectId}`
  let tries = 0
  const ask = () => {
    const headers = { 'idempotency-key': randomUUID() }
    return again(
      `DELETE ${path}`,
      () => {
        tries++
        return owner.call('DELETE', path, undefined, headers)
      },
      o.sleep,
    )
  }
  let answer = await ask()
  // The platform, when busy, stops part way and says to ask again. Ten apps left up so on
  // 2026-12-22 took Docker past the networks it can make.
  for (
    let more = 1;
    more <= 6 && field(answer.body, 'error', 'code') === 'PROJECT_TEARDOWN_INCOMPLETE';
    more++
  ) {
    await (o.sleep ?? sleepFor)(more * 5_000)
    answer = await ask()
  }
  // Gone on a second try: the first one's answer was what got lost.
  if (answer.status === 404 && tries > 1) return
  if (answer.status < 200 || answer.status >= 300)
    throw new Error(
      `deleteProject ${projectId}: ${answer.status} ${told(owner, JSON.stringify(answer.body)).slice(0, 600)}`,
    )
}

// ---- what the gateway spent, and whether it fell back ----

export interface SpendRow {
  /** UTC, written without a zone. */
  startTime: string
  model_group: string | null
  spend: number
  status: string | null
}
export interface Spend {
  usd: number
  fellBack: boolean
  /** The groups that should not have answered. */
  by: string | null
  /** Rows of the window with no group, which say nothing of who answered. */
  unnamed: number
}

const utc = (time: string) =>
  Date.parse(/(Z|[+-]\d\d(:?\d\d)?)$/.test(time) ? time : `${time.replace(' ', 'T')}Z`)

export function readSpend(
  rows: SpendRow[],
  from: Date,
  to: Date,
  /** Groups allowed beside the usual ones. */
  also: string[] = [],
): Spend {
  const allowed = [...ALLOWED, ...also]
  const window = rows.filter((row) => {
    const at = utc(row.startTime)
    return at >= from.getTime() && at <= to.getTime()
  })
  const others = [
    ...new Set(
      window
        .map((row) => row.model_group ?? '')
        .filter((group) => group !== '' && !allowed.includes(group)),
    ),
  ]
  return {
    usd: window.reduce((sum, row) => sum + Number(row.spend), 0),
    fellBack: others.length > 0,
    by: others.length ? others.join(', ') : null,
    unnamed: window.filter((row) => !row.model_group).length,
  }
}

const SPEND_SQL = `select coalesce(json_agg(t), '[]'::json) from (select "startTime", model_group, spend, status from "LiteLLM_SpendLogs" where "startTime" > (now() at time zone 'utc') - interval '1 day') t`

const spendQuery = () =>
  execFileSync(
    'docker',
    [
      ...['exec', 'manifest-postgres', 'psql', '-U', 'manifest', '-d', 'litellm'],
      ...['-At', '-c', SPEND_SQL],
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: COMMAND_MS },
  )

/** The last day's rows, once their count has been still for 20 s, or after 90 s. */
export async function spendRows(
  o: {
    query?: () => string
    sleep?: (ms: number) => Promise<void>
    now?: () => number
  } = {},
): Promise<SpendRow[]> {
  const { query = spendQuery, sleep = sleepFor, now = Date.now } = o
  const read = () => {
    const text = query().trim()
    if (!text)
      throw new Error('psql answered nothing for the spend: is manifest-postgres well?')
    return JSON.parse(text) as SpendRow[]
  }
  const began = now()
  let rows = read()
  let since = now()
  while (now() - since < 20_000 && now() - began < 90_000) {
    await sleep(5_000)
    const next = read()
    if (next.length !== rows.length) since = now()
    rows = next
  }
  return rows
}

// ---- our own trace's fallbacks ----

export interface TraceRow {
  /** A trace entry, as stored (JSON) or already read. */
  entry: unknown
}

/** Any model call that says it was answered by a fallback. What we do not know is passed over. */
export function traceFellBack(rows: TraceRow[]): boolean {
  return rows.some(({ entry }) => {
    let read = entry
    if (typeof read === 'string')
      try {
        read = JSON.parse(read)
      } catch {
        return false
      }
    const one = read as { kind?: unknown; fallback?: unknown } | null
    return one?.kind === 'model' && one.fallback === true
  })
}

/** A conversation's entries: its runs', and the planner's, traced under its own id. */
export function traceRows(conversationId: string, query: typeof sql = sql): TraceRow[] {
  return query<TraceRow>(
    'select entry from trace where run_id = ? or run_id in (select id from runs where conversation_id = ?)',
    conversationId,
    conversationId,
  )
}

// ---- the slugs a run made ----

export interface SlugFile {
  read(): string
  write(text: string): void
}
const slugFile: SlugFile = {
  read: () => (existsSync(SLUGS) ? readFileSync(SLUGS, 'utf8') : ''),
  write(text) {
    mkdirSync(dirname(SLUGS), { recursive: true })
    // Whole or not at all: a run can be stopped at any moment.
    writeFileSync(`${SLUGS}.new`, text)
    renameSync(`${SLUGS}.new`, SLUGS)
  },
}

/** One line of the file: a project a run set out to make. */
interface Line {
  slug: string
  /** When the line was written, before the project was asked for. */
  at: string
  projectId: string | null
}
/**
 * How long after its line a project with no id kept may have been created and be ours; and how
 * old a line with no project is when it is dropped.
 */
const SOON_MS = 10 * 60_000

/** Every line, or an error: a file half understood is not one to delete by. */
function linesIn(file: SlugFile): Line[] {
  return file
    .read()
    .split('\n')
    .flatMap((text, at) => {
      if (!text.trim()) return []
      let one: Partial<Line> | null = null
      try {
        one = JSON.parse(text) as Partial<Line> | null
      } catch {
        // Told below.
      }
      if (
        typeof one?.slug !== 'string' ||
        !one.slug ||
        Number.isNaN(Date.parse(String(one.at))) ||
        !(one.projectId === null || typeof one.projectId === 'string')
      )
        throw new Error(
          `.data/bench/slugs.txt is damaged at line ${at + 1}: put it right by hand, and run again`,
        )
      return [one as Line]
    })
}
const writeLines = (file: SlugFile, lines: Line[]) =>
  file.write(lines.map((line) => `${JSON.stringify(line)}\n`).join(''))

/** What a sweep has still to look at, as the file reads now. */
export const recordedSlugs = (file: SlugFile = slugFile): string[] =>
  linesIn(file).map((line) => line.slug)

/** Before its project is made: `makeApp`'s `onSlug`. */
export function recordSlug(
  slug: string,
  file: SlugFile = slugFile,
  now: () => number = Date.now,
): void {
  const lines = linesIn(file)
  // Its id is all that would ever remove that project.
  if (lines.some((line) => line.slug === slug && line.projectId !== null))
    throw new Error(`${slug} is still recorded with a project: sweep first`)
  const others = lines.filter((line) => line.slug !== slug)
  writeLines(file, [
    ...others,
    { slug, at: new Date(now()).toISOString(), projectId: null },
  ])
}
/** As soon as its project exists: what `makeApp`'s `onProject` calls, with the slug it was given. */
export function recordProject(
  slug: string,
  projectId: string,
  file: SlugFile = slugFile,
): void {
  const lines = linesIn(file)
  const line = lines.find((one) => one.slug === slug)
  if (line) line.projectId = projectId
  else lines.push({ slug, at: new Date().toISOString(), projectId })
  writeLines(file, lines)
}
/** Once its project is deleted. */
export function forgetSlug(slug: string, file: SlugFile = slugFile): void {
  writeLines(
    file,
    linesIn(file).filter((line) => line.slug !== slug),
  )
}

/**
 * Removes what runs left behind, and nothing else. A line with a project id is that project and
 * no other; one without (stopped before it was known) is a project of its slug created within
 * 10 minutes of the line. Either way only `owner`'s, and never a launched one. Answers a line
 * for each thing removed or left.
 */
export async function sweep(
  owner: Person,
  o: { file?: SlugFile; now?: () => number } = {},
): Promise<string[]> {
  const { file = slugFile, now = Date.now } = o
  const lines = linesIn(file)
  if (lines.length === 0) return []
  const me = field(owner.me, 'id')
  if (me === '') throw new Error(`sweep: the platform did not say who ${owner.user} is`)
  const answer = must(owner, 'listProjects', await send(owner, 'GET', '/v1/projects'))
  const projects = answer.body as {
    id: string
    slug: string
    owner: { id: string }
    createdAt: string
    launchedAt: string | null
  }[]
  const said: string[] = []
  for (const { slug, at, projectId } of lines) {
    const written = Date.parse(at)
    const project = projects.find((one) =>
      projectId === null ? one.slug === slug : one.id === projectId,
    )
    if (!project) {
      // A newer line's project may be on its way.
      if (now() - written > SOON_MS) {
        forgetSlug(slug, file)
        said.push(`dropped ${slug}: no project of ${owner.user}'s has it`)
      }
      continue
    }
    const after = Date.parse(project.createdAt) - written
    const left =
      project.owner.id !== me
        ? "it is another person's"
        : project.launchedAt !== null
          ? 'it has launched'
          : projectId === null && !(after >= 0 && after <= SOON_MS)
            ? 'it was not created within 10 minutes of our writing its slug, so it may not be ours'
            : null
    if (left) {
      said.push(`left ${slug}: ${left}`)
      continue
    }
    await removeProject(owner, project.id)
    forgetSlug(slug, file)
    said.push(`removed ${slug}`)
  }
  return said
}

// ---- files deployed as an app ----

/** The platform's own words for a refusal. */
function must(owner: Person, what: string, answer: Answer): Answer {
  if (answer.status >= 200 && answer.status < 300) return answer
  const said = ['code', 'message', 'hint', 'details']
    .map((key) => field(answer.body, 'error', key))
    .filter(Boolean)
    .join(' · ')
  throw new Error(
    `${what}: ${answer.status} ${told(owner, said || 'no reason given').slice(0, 800)}`,
  )
}
const told = (owner: Person, text: string) =>
  safe(
    text,
    owner.jar.cookies().map((cookie) => cookie.value),
  )

/** One call in the owner's session, stepping up once if asked. */
async function ask(
  owner: Person,
  what: string,
  method: string,
  path: string,
  body?: unknown,
  sleep?: (ms: number) => Promise<void>,
): Promise<unknown> {
  const call = () => send(owner, method, path, body, sleep)
  let answer = await call()
  if (field(answer.body, 'error', 'code') === 'STEP_UP_REQUIRED') {
    await again('the second sign-in', () => owner.stepUp('/'), sleep)
    answer = await call()
  }
  return must(owner, what, answer).body
}

interface Environment {
  id: string
  kind: string
  url: string
  instance: { releaseId: string } | null
}
async function sandbox(
  owner: Person,
  projectId: string,
  sleep?: (ms: number) => Promise<void>,
): Promise<Environment> {
  const all = (await ask(
    owner,
    'listEnvironments',
    'GET',
    `/v1/projects/${projectId}/environments`,
    undefined,
    sleep,
  )) as Environment[]
  const one = all.find((environment) => environment.kind === 'sandbox')
  if (!one) throw new Error(`project ${projectId} has no sandbox`)
  return one
}

/** A deploy that fails answers 200, with the instance saying so. */
async function deploy(
  owner: Person,
  environmentId: string,
  releaseId: string,
  sleep?: (ms: number) => Promise<void>,
) {
  const instance = await ask(
    owner,
    'deploy',
    'POST',
    `/v1/environments/${environmentId}/deploy`,
    { releaseId },
    sleep,
  )
  if (!startFailed(instance)) return
  const incidents = await ask(
    owner,
    'listIncidents',
    'GET',
    `/v1/environments/${environmentId}/incidents`,
    undefined,
    sleep,
  )
  const why = ['exitReason', 'failedCheck']
    .map((key) => field(incidents, 'incidents', '0', key))
    .filter(Boolean)
    .join(' · ')
  throw new DeployFailed(`the deploy failed: ${told(owner, why || 'no incident kept')}`)
}

export type { Waits }

/** The platform refuses a manifest whose `name` is not the slug, so that one line is ours. */
function named(files: Record<string, string>, slug: string): Record<string, string> {
  const manifest = files['manifest.yaml'] ?? ''
  const name = /^name:[^\r\n]*/gm
  if (manifest.match(name)?.length !== 1)
    throw new Error('manifest.yaml needs exactly one top-level `name:`')
  return { ...files, 'manifest.yaml': manifest.replace(name, `name: ${slug}`) }
}

/** A project's code as it stands, by path: what `deployFiles` puts up again. */
export async function projectFiles(
  owner: Person,
  projectId: string,
  o: Waits = {},
): Promise<Record<string, string>> {
  const project = `/v1/projects/${projectId}`
  const read = (what: string, path: string) =>
    ask(owner, what, 'GET', `${project}/${path}`, undefined, o.sleep)
  const tree = (await read('getTree', 'tree')) as {
    commitSha: string
    truncated: boolean
    entries: { path: string; type: string }[]
  }
  if (tree.truncated) throw new Error('getTree: the tree was cut short')
  const files: Record<string, string> = {}
  for (const { path, type } of tree.entries) {
    if (type !== 'file') continue
    const query = new URLSearchParams({ path, ref: tree.commitSha })
    const { content } = (await read('getFile', `file?${query}`)) as { content?: string }
    if (typeof content !== 'string') throw new Error(`getFile: ${path} came without text`)
    files[path] = content
  }
  return files
}

/** `files` as the whole of a new project's code, built, released and deployed to its sandbox. */
export async function deployFiles(
  owner: Person,
  slug: string,
  files: Record<string, string>,
  o: Waits & {
    record?: (slug: string) => void
    recordId?: (slug: string, projectId: string) => void
  } = {},
): Promise<{ projectId: string; address: string }> {
  const {
    sleep = sleepFor,
    now = Date.now,
    record = recordSlug,
    recordId = recordProject,
  } = o
  files = named(files, slug)
  const call = (what: string, method: string, path: string, data?: unknown) =>
    ask(owner, what, method, path, data, sleep)
  const blueprint =
    /^blueprint:\s*["']?([\w@.-]+)/m.exec(files['manifest.yaml'] ?? '')?.[1] ??
    (await listedBlueprint(owner, sleep))
  record(slug)
  const created = await call('createProject', 'POST', '/v1/projects', {
    slug,
    blueprint,
    audience: { scale: 'class', burst: 'steady' },
  })
  const projectId = field(created, 'id')
  if (!projectId) throw new Error('createProject answered without an id')
  recordId(slug, projectId)
  const project = `/v1/projects/${projectId}`
  const tree = (await call('getTree', 'GET', `${project}/tree`)) as {
    commitSha: string
    truncated: boolean
    entries: { path: string; type: string }[]
  }
  if (tree.truncated) throw new Error('getTree: the seeded tree was cut short')
  const seeded = new Set(
    tree.entries.filter((entry) => entry.type === 'file').map((entry) => entry.path),
  )
  const changes: { op: 'write' | 'delete'; path: string; content?: string }[] = [
    ...[...seeded]
      .filter((path) => !Object.hasOwn(files, path))
      .map((path) => ({ op: 'delete' as const, path })),
  ]
  for (const [path, content] of Object.entries(files)) {
    if (seeded.has(path)) {
      const query = new URLSearchParams({ path, ref: tree.commitSha })
      const held = await send(owner, 'GET', `${project}/file?${query}`, undefined, sleep)
      if (held.status === 200 && (held.body as { content?: string }).content === content)
        continue
    }
    changes.push({ op: 'write', path, content })
  }
  if (changes.length > 500)
    throw new Error(`createCommit takes at most 500 changes, not ${changes.length}`)
  let commitSha = tree.commitSha
  // The platform refuses an empty commit.
  if (changes.length > 0) {
    const commit = await call('createCommit', 'POST', `${project}/commits`, {
      baseCommit: tree.commitSha,
      message: 'The benchmark files',
      changes,
    })
    commitSha = field(commit, 'commitSha')
  }
  const started = await call('startBuild', 'POST', `${project}/builds`, {
    commitSha,
  })
  const buildId = field(started, 'id')
  const deadline = now() + 20 * 60_000
  for (;;) {
    const build = await call('getBuild', 'GET', `/v1/builds/${buildId}`)
    const status = field(build, 'status')
    if (status === 'succeeded') break
    if (status === 'failed')
      throw new DeployFailed(`the build failed: ${told(owner, field(build, 'error'))}`)
    if (now() > deadline) throw new Error(`the build ${buildId} did not end in 20 min`)
    await sleep(3_000)
  }
  const release = await call('createRelease', 'POST', `${project}/releases`, {
    buildId,
  })
  const environment = await sandbox(owner, projectId, sleep)
  await deploy(owner, environment.id, field(release, 'id'), sleep)
  return { projectId, address: environment.url.replace(/\/$/, '') }
}

async function listedBlueprint(
  owner: Person,
  sleep?: (ms: number) => Promise<void>,
): Promise<string> {
  const path = '/v1/blueprints'
  const list = (await ask(owner, 'listBlueprints', 'GET', path, undefined, sleep)) as {
    ref: string
    provides: { authProviders: string[] }
  }[]
  // As name-it.tsx's blueprintToUse does.
  const one = list.find((b) => b.provides.authProviders.includes('cwl')) ?? list[0]
  if (!one) throw new Error('no blueprint is listed')
  return one.ref
}

/** The sandbox's current release deployed again: `redeploy.ts` says when it came back. */
export async function redeploy(
  owner: Person,
  projectId: string,
  o: RedeployOptions = {},
): Promise<void> {
  const environment = await sandbox(owner, projectId)
  if (!environment.instance) throw new Error(`nothing is deployed to ${environment.url}`)
  const { releaseId } = environment.instance
  await untilBack(environment.url, () => deploy(owner, environment.id, releaseId), o)
}

// ---- before a run ----

export interface PreflightOptions {
  fetch?: typeof fetch
  env?: Record<string, string | undefined>
  /** A command's standard output. */
  run?: (command: string, args: string[]) => string
  readText?: (path: string) => string
  readDir?: (path: string) => string[]
  /** `colleague`, signed in. */
  owner?: () => Promise<Person>
  log?: (line: string) => void
  /** How many apps the run will make. */
  apps?: number
  /** How many of them will be left running. */
  keeps?: number
  label?: string
  checker?: string
}

const commandOutput = (command: string, args: string[]) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    cwd: BENCH_SRC,
    timeout: COMMAND_MS,
  })

/** A model's own name, without its provider. */
const bare = (model: string) => model.split('/').at(-1)!

const reacher =
  (send: typeof fetch) =>
  async (what: string, url: string, init: RequestInit = {}) => {
    try {
      return await send(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(60_000),
        ...init,
      })
    } catch (error) {
      // Never its cause's words, which may quote what was sent: only its code is read.
      const code = (error as { cause?: { code?: string } }).cause?.code ?? ''
      if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code))
        throw new Error(
          `start Node with NODE_EXTRA_CA_CERTS=${MANIFEST}/infra/ca/manifest-root.crt: ${what} answered with a certificate it does not trust (${code})`,
        )
      throw new Error(`${what} does not answer: start it, and run again`)
    }
  }

const sha = (parts: [string, string][]) =>
  createHash('sha256')
    .update(JSON.stringify(parts.sort(([a], [b]) => (a < b ? -1 : 1))))
    .digest('hex')

/** The source files of `src/`, beside `requests/`, that decide what a verdict is. */
export const DECIDES = [
  'scenario',
  'checker',
  'evidence',
  'gateway',
  'context',
  'tab',
  'ax',
  'in-page',
  'choices',
  'recorder',
  'together',
  'traffic',
  'names-in-json',
  'people',
  'redeploy',
]
/** And the rest. A new file goes in one list or the other: a test sees to it. */
export const DOES_NOT_DECIDE = [
  'run',
  'report',
  'score',
  'platform',
  'calibrate',
  'recheck',
  'usable',
  'persona',
  'rests-on',
  'types',
]

const REQUEST_FILES = ['reflections.ts', 'booking.ts', 'peer-feedback.ts', 'quiz.ts']
/** Of all that decides a verdict: two results with the same one were checked the same way. */
export function checksSha(
  readText = (path: string) => readFileSync(path, 'utf8'),
  readDir = (path: string): string[] => readdirSync(path),
  /** Only what decides this request's verdicts: the other requests' own files are left out. */
  only?: Request['id'],
): string {
  const others = REQUEST_FILES.filter((name) => only && name !== `${only}.ts`)
  const names = [
    ...readDir(join(BENCH_SRC, 'requests'))
      .filter((name) => !/\.(test|live)\.ts$/.test(name) && !others.includes(name))
      .map((name) => `requests/${name}`),
    ...DECIDES.map((name) => `${name}.ts`),
  ]
  return sha(names.map((name) => [name, readText(join(BENCH_SRC, name))]))
}

/** The window is free, both servers answer, and the source driver is the local one. */
export async function platformUp(o: PreflightOptions = {}): Promise<void> {
  const { fetch: send = fetch, readText = (path: string) => readFileSync(path, 'utf8') } =
    o
  const reach = reacher(send)

  const window = readText(`${MANIFEST}/.superpowers/sdd/platform-window`).trim()
  if (window !== 'FREE')
    throw new Error(`wait for the platform window to read FREE: it reads ${window}`)

  await reach('the control plane on 7100', `${CONTROL}/v1/me`)
  // Our own server's answer: the edge sends /v1 to the control plane, not to it.
  const ours = await reach('https://app.manifest.internal', `${EDGE}/api/__doctor`)
  const doctor = (await ours.json().catch(() => null)) as { name?: unknown } | null
  if (ours.status !== 200 || doctor?.name !== 'manifest-app')
    throw new Error(
      `start our server on 7105: https://app.manifest.internal/api/__doctor answered ${ours.status}, not manifest-app`,
    )

  const hook = await reach('the control plane on 7100', `${CONTROL}/webhooks/github`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  if (hook.status !== 404)
    throw new Error(
      `restart the control plane on the local source driver: /webhooks/github answered ${hook.status}, not 404`,
    )
}

export function networksFree(
  run: (command: string, args: string[]) => string = commandOutput,
  /** Apps to be left running, each with a network of its own. */
  keeps = 0,
): void {
  const networks = run('docker', ['network', 'ls', '-q']).split('\n').filter(Boolean)
  // Beside those kept there is the one being made. With none kept, the limit allows for it.
  const more = keeps ? keeps + 1 : 0
  if (networks.length + more >= MOST_NETWORKS)
    throw new Error(
      `run manifest's cleanup scripts${more ? ', or leave out --keep' : ''}: there are ${networks.length} Docker networks${more ? `, this run adds ${more} more` : ''}, and a run needs fewer than ${MOST_NETWORKS}`,
    )
}

/** The checkout whose code answers on 7105, by the directory its process was started in. */
function serverCheckout(
  run: (command: string, args: string[]) => string,
): NonNullable<RunFile['setup']['server']> {
  let cwd: string | undefined
  try {
    const pid = run('lsof', ['-nP', '-tiTCP:7105', '-sTCP:LISTEN']).split('\n')[0]!
    cwd = /^n(.+)$/m.exec(run('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn']))?.[1]
  } catch {
    // lsof fails when it finds nothing: told below.
  }
  if (!cwd)
    throw new Error(
      'start our server on 7105 as this user: lsof does not say which checkout it runs from',
    )
  const git = (dir: string, ...args: string[]) => run('git', ['-C', dir, ...args]).trim()
  const from = git(cwd, 'rev-parse', '--show-toplevel')
  const changed = git(
    from,
    'status',
    '--porcelain',
    '--untracked-files=no',
    '--',
    'packages/server',
  )
  if (changed)
    throw new Error(
      `commit or undo the changes to packages/server in ${from}, which our server on 7105 runs from: no commit would say what made the apps`,
    )
  return { from, commit: git(from, 'rev-parse', '--short', 'HEAD'), dirty: false }
}

/** A checkout's commit. As `git describe --dirty`: an untracked file does not make it dirty. */
export function commitOf(
  run: (command: string, args: string[]) => string = commandOutput,
  dir: string[] = [],
): string {
  const commit = run('git', [...dir, 'rev-parse', '--short', 'HEAD']).trim()
  const status = ['status', '--porcelain', '--untracked-files=no']
  return run('git', [...dir, ...status]).trim() ? `${commit}+dirty` : commit
}

/** Throws at the first thing wrong, naming the one thing to do; else what the run is made with. */
export async function preflight(
  expectModel: string,
  o: PreflightOptions = {},
): Promise<RunFile['setup']> {
  const {
    fetch: send = fetch,
    env = process.env,
    run = commandOutput,
    readText = (path: string) => readFileSync(path, 'utf8'),
    readDir = (path: string) => readdirSync(path),
    owner = () => signIn({ app: EDGE, user: 'colleague' }),
    log = console.log,
    apps = 12,
    keeps = 0,
    label = '',
    checker = CHECKER,
  } = o
  const reach = reacher(send)
  const needed = (name: string) => {
    const value = env[name]
    if (!value) throw new Error(`set ${name} in the environment`)
    return value
  }

  await platformUp(o)
  const server = serverCheckout(run)

  const masterKey = needed('LITELLM_MASTER_KEY')
  const info = await reach('LiteLLM on 7106', `${LITELLM}/model/info`, {
    headers: { authorization: `Bearer ${masterKey}` },
  })
  if (!info.ok) throw new Error(`LiteLLM's /model/info answered ${info.status}`)
  const { data } = (await info.json()) as {
    data: { model_name: string; litellm_params: { model: string } }[]
  }
  const modelsOf = (group: string) =>
    data
      .filter((entry) => entry.model_name === group)
      .map((entry) => bare(entry.litellm_params.model))
  const capable = modelsOf(CAPABLE)
  if (capable.length === 0 || capable.some((model) => model !== expectModel))
    throw new Error(
      `point ${CAPABLE} at ${expectModel}: it names ${capable.join(', ') || 'nothing'}`,
    )

  /** What LiteLLM answers `group` with now, when it fails; null when it does not say. */
  async function fallbackInForce(group: string): Promise<string[] | null> {
    try {
      const answer = await reach(
        'LiteLLM on 7106',
        `${LITELLM}/fallback/${encodeURIComponent(group)}?fallback_type=general`,
        { headers: { authorization: `Bearer ${masterKey}` } },
      )
      // LiteLLM's way of saying that there is none.
      if (answer.status === 404) return []
      const { fallback_models: models } = (await answer.json()) as {
        fallback_models?: unknown
      }
      return answer.ok && Array.isArray(models) ? models.map(String) : null
    } catch {
      return null
    }
  }
  /** That one line of manifest's .env, which is no secret, and nothing else of it. */
  function fallbackSet(): string[] {
    const line = /^MANIFEST_CAPABLE_MODEL_FALLBACK=([^#\n]*)/m.exec(
      readText(`${MANIFEST}/.env`),
    )?.[1]
    return (line ?? '')
      .replace(/["']/g, '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
  }

  const gatewayKey = needed('UBC_AI_GATEWAY_API_KEY')
  const answer = await reach("UBC's gateway", GATEWAY, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${gatewayKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: expectModel,
      messages: [{ role: 'user', content: 'Say OK.' }],
    }),
  })
  if (answer.status !== 200)
    throw new Error(
      `wait for ${expectModel} to answer: the gateway answered ${answer.status}`,
    )
  if (Number(answer.headers.get('x-litellm-attempted-fallbacks')) > 0)
    throw new Error(`wait for ${expectModel} to answer: the gateway fell back`)

  if (bare(checker) === expectModel)
    throw new Error(`choose another checker: ${checker} is the model being tested`)
  const fallbacks = (await fallbackInForce(CAPABLE)) ?? fallbackSet()
  if (fallbacks.flatMap((name) => [name, ...modelsOf(name)]).includes(checker))
    throw new Error(
      `choose another checker: ${checker} is the capable model's fallback (${fallbacks.join(', ')})`,
    )

  networksFree(run, keeps)

  // An app is made up to three times, and each making takes a session and one more for each of
  // up to two refusals: nine. This check takes one.
  log(
    `This run makes ${apps} apps, and may take ${apps + 1} to ${9 * apps + 1} intake sessions (a person may start 10 a day).`,
  )

  const person = await owner()
  // Its key is answered beside the model, and is neither read nor kept.
  const session = await ask(person, 'startIntakeSession', 'POST', '/v1/intake-sessions')
  const intakeModel = field(session, 'session', 'model')
  if (!intakeModel) throw new Error('the intake session named no model')
  const blueprint = await listedBlueprint(person)
  const pack = (await ask(
    person,
    'getKnowledgePack',
    'GET',
    `/v1/blueprints/${encodeURIComponent(blueprint)}/knowledge-pack`,
  )) as { files: { path: string; content: string }[] }

  const named = (groups: string[] | null) =>
    groups?.map((group) => {
      const models = modelsOf(group)
      return models.length ? `${group} (${models.join(', ')})` : group
    }) ?? null

  return {
    label,
    model: expectModel,
    intakeModel,
    intakeResolvesTo: modelsOf(intakeModel),
    fallbacks: {
      [CAPABLE]: named(fallbacks),
      ...(intakeModel === CAPABLE
        ? {}
        : { [intakeModel]: named(await fallbackInForce(intakeModel)) }),
    },
    server,
    manifest: commitOf(run, ['-C', MANIFEST]),
    personaSha: sha([['persona.ts', readText(join(BENCH_SRC, 'persona.ts'))]]),
    harness: commitOf(run),
    blueprint,
    packSha: sha(pack.files.map((file) => [file.path, file.content])),
    checker,
    checkerAnsweredBy: [],
    checkerRefusals: 0,
    checksSha: checksSha(readText, readDir),
  }
}
