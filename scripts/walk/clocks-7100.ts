/**
 * F5b'S WALK ON THE REAL PLATFORM, WITH F6b SITTING 7's (F5b Task 8, Step 4; the coordinated run's
 * A8, half two): an app made through our API as the page drives it, Going live's three steps in the
 * person's session, `operator` playing the Manifest team and UBC, then the run's notes (A1, A3, A4,
 * A6, A7) on the launched app. Through `https://app.manifest.internal`, at Rich's word, in a window
 * the coordinator gives. Its first run on 7100 is its proof, step by step.
 *
 * Each step is its own command, run in order, each writing what it saw to `<out>/log.txt`, its
 * screenshots beside it, and what the next step needs to `<out>/state.json`:
 *
 *   W=scripts/walk/clocks-7100.ts
 *   export NODE_EXTRA_CA_CERTS=/Users/rich/Developer/manifest/infra/ca/manifest-root.crt
 *   node $W check                  what must be true first; changes nothing anywhere
 *   node $W people                 instructor, colleague, student and operator sign in once (THE WALK
 *                                  TYPES THE LAPTOP IdP's TEST PASSWORDS, each the person's own name:
 *                                  Rich's word); operator's admin grant follows, never ours to run
 *   node $W make [slug [words]] [--resume]
 *                                  instructor makes the app THROUGH OUR API, as the page drives it: the
 *                                  description, the questions answered, the name and blueprint (at
 *                                  the offered name's own slug, or at <slug>: an edited address), the
 *                                  project (a REAL private GitHub repository nothing deletes), the plan
 *                                  agreed, the first round built by the real lead; then trying-out
 *                                  (A3: the new instance named by listEnvironments at once)
 *   node $W change <words> [--stop-at-plan]
 *                                  a change, through our API: planned (by which model: A1), its words
 *                                  read for machinery, agreed, built; what it stopped on, if anything
 *   node $W page <path> [press…]   instructor's page at 1440 and 375: one clock card, everything inside
 *                                  its card, no machinery outside a closed disclosure; then each press
 *                                  by its name, in order (`answer-all` types an answer into every empty
 *                                  field of the assessment)
 *   node $W team <act> [env] [attr…]
 *                                  operator, as the Manifest team and UBC: submit-assessment,
 *                                  approve-assessment, submit <env>, active <env> [attr…] (the package's
 *                                  attributes, and any more named), approve-release
 *   node $W trying-out             moment 9's press in their session; A3: the new instance named at once
 *   node $W launch                 the dry run, then the live address, in the owner's session (steps up)
 *   node $W team-watch [minutes]   RICH'S CLICK: operator answers the team's queue for a project made from
 *                                  now (filed, then UBC's answer; a sign-off signed), 40 s after each
 *   node $W records                the launch records and the checklist, as the owner reads them
 *   node $W mail                   every email the walk caused, word for word, to <out>/emails.md
 *
 * `OUT=<dir>` (default `$TMPDIR/clocks-7100`). `APP=<origin>` (default the edge's). Our server must
 * be in EDGE MODE (`pnpm dev`, no `MANIFEST_APP_PLAN_MODEL`: ORIENTATION's *Doing a sitting on
 * 7100*), its keeper emailing to Mailpit (7111/7112). Node 24 runs this file as it is.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { machineryIn } from '../../packages/web/src/screens/machinery.ts'
import { launchChrome, Page, Report, signIn, type Person } from './index.ts'
import {
  agree,
  field,
  makeApp,
  mint,
  must as mustOf,
  ok,
  planOf,
  planWords,
  short,
  sql,
  stateOf,
  until,
  type Answer,
} from './making.ts'

const APP = process.env['APP'] ?? 'https://app.manifest.internal'
const MAILPIT = process.env['MAILPIT'] ?? 'http://127.0.0.1:7112'
const OUT = process.env['OUT'] ?? join(tmpdir(), 'clocks-7100')
const STATE = join(OUT, 'state.json')
const WIDTHS = [1440, 375]
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
mkdirSync(OUT, { recursive: true })

const [step = 'help', ...args] = process.argv.slice(2)
const report = new Report(OUT)
const log = (line: string) => report.log(`${step}: ${line}`)

interface State {
  started?: string
  projectId?: string
  slug?: string
  name?: string
  making?: string
  change?: string
}
const state = (): State =>
  existsSync(STATE) ? (JSON.parse(readFileSync(STATE, 'utf8')) as State) : {}
const save = (more: State) =>
  writeFileSync(STATE, JSON.stringify({ ...state(), ...more }, null, 2))
function need<K extends keyof State>(key: K): NonNullable<State[K]> {
  const value = state()[key]
  if (value === undefined) throw new Error(`no ${key} in ${STATE}: run the step before`)
  return value as NonNullable<State[K]>
}

const people = new Map<string, Person>()
async function as(user: string): Promise<Person> {
  const known = people.get(user)
  if (known) return known
  const person = await signIn({ app: APP, user })
  people.set(user, person)
  return person
}
const must = (what: string, answer: Answer) => mustOf(log, what, answer)

/** A call that may ask the second sign-in: stepped up once (the IdP's own name typed), then again. */
async function stepped(person: Person, call: () => Promise<Answer>, returnTo = '/') {
  let answer = await call()
  if (
    answer.status === 403 &&
    field(answer.body, 'error', 'code') === 'STEP_UP_REQUIRED'
  ) {
    const up = await person.stepUp(returnTo)
    log(`${person.user} signed in again (${up.status})`)
    answer = await call()
  }
  return answer
}

// ---- the steps ----

async function check() {
  const doctor = await fetch(`${APP}/api/__doctor`).then(
    async (r) => `${r.status} ${await r.text()}`,
    (e) => `nothing (${String(e)})`,
  )
  report.check(
    'our server answers through the edge',
    doctor.includes('manifest-app'),
    doctor,
  )
  const ours = await fetch('http://127.0.0.1:7105/auth/login?returnTo=/', {
    redirect: 'manual',
  }).catch(() => undefined)
  report.check(
    'our server is in EDGE mode (7105 proxies no /auth to the mock)',
    ours !== undefined && ours.status !== 302,
    `7105's /auth/login answered ${ours?.status}`,
  )
  const me = await fetch(`${APP}/v1/me`).catch(() => undefined)
  report.check(
    'the platform answers through the edge (401 unsigned)',
    me?.status === 401,
    `${me?.status}`,
  )
  const mail = await fetch(`${MAILPIT}/api/v1/info`).catch(() => undefined)
  report.check('Mailpit answers', mail?.ok === true, `${mail?.status}`)
  report.check(
    'Node trusts the platform CA',
    (process.env['NODE_EXTRA_CA_CERTS'] ?? '').endsWith('manifest-root.crt'),
  )
}

async function signEveryoneIn() {
  for (const user of ['instructor', 'colleague', 'student', 'operator']) {
    const person = await as(user)
    const me = person.me as Record<string, unknown>
    log(
      `${user} signed in: ${short({ name: me['displayName'], role: me['role'], mayBuild: me['mayBuild'] })}`,
    )
  }
  log(
    "operator's admin grant is the platform session's or Rich's (`admin-grant.sh grant opr000001 \"<reason>\"`), never ours",
  )
}

const WORDS =
  "A page where students post a short reflection on each week's reading, with their name, and see the others' only after posting their own. I read them all before the seminar. About 120 students."

/**
 * MAKING IT, AS THE PAGE DRIVES IT (`making.ts`), in instructor's session, the questions answered
 * as a person would here: a choice's first, else "Not sure"; on the plan and after it, "Whatever
 * is usual". A run that stops is resumed (`--resume`: the conversation in state.json).
 */
async function make(
  slug: string | undefined,
  words: string | undefined,
  resume: boolean,
) {
  const owner = await as('instructor')
  const resumed = resume ? state().making : undefined
  // A run stopped before its handover is resumed at the slug it began with.
  const at = slug ?? (resumed === undefined ? undefined : state().slug)
  let planned = false
  const made = await makeApp({
    owner,
    app: APP,
    ...(at === undefined ? {} : { slug: at }),
    words: words ?? WORDS,
    ...(resumed === undefined ? {} : { resume: resumed }),
    answer: async (questions) =>
      Object.fromEntries(
        questions.map((q) => [
          q.id,
          q.choices?.[0] ??
            (planned
              ? 'Whatever is usual for a class like mine: you decide.'
              : 'Not sure: you decide.'),
        ]),
      ),
    log,
    // The slug as this run has it, never a run before's: an absent one is left out.
    onConversation: (id) =>
      writeFileSync(
        STATE,
        JSON.stringify(
          { ...state(), started: new Date().toISOString(), making: id, slug: at },
          null,
          2,
        ),
      ),
    onSlug: (chosen) => save({ slug: chosen }),
    onProject: (projectId, name) => save({ projectId, name }),
    onPlan: (said) => {
      planned = true
      report.check(
        'the plan says no machinery',
        machineryIn(said).length === 0,
        machineryIn(said).join(', '),
      )
    },
  })
  log(`made: ${short(made)}`)
  report.check('the first round was built', made.built, made.built ? '' : made.why)
}

async function change(words: string, stopAtPlan: boolean) {
  const projectId = need('projectId')
  const owner = await as('instructor')
  const { token, tokenId } = await mint(owner, projectId, `Changing — ${words}`, log)
  const started = must(
    'the change, asked',
    await owner.call('POST', `/api/apps/${projectId}/conversations`, {
      words,
      token,
      tokenId,
    }),
  )
  const id = field(started.body, 'id')
  save({ change: id })
  let f = await until(
    owner,
    id,
    APP,
    log,
    'planned',
    (x) => ['plan-ready', 'waiting'].includes(stateOf(x)),
    15 * 60_000,
    5_000,
  )
  const plan = planOf(f)
  log(`the change's plan (${stateOf(f)}): ${planWords(plan)}`)
  report.check(
    "the change's plan says no machinery (m143)",
    machineryIn(planWords(plan)).length === 0,
    machineryIn(planWords(plan)).join(', '),
  )
  // A1: our store keeps the plan's words and when, never which model wrote it; a high app's
  // change planned at all is the fix (it was never planned before ec7cf43).
  const kept = sql<{ version: number; at: string }>(
    'select version, at from plans where conversation_id = ? order by version',
    id,
  )
  log(`planned: ${short(kept)}`)
  if (stopAtPlan || stateOf(f) !== 'plan-ready') return
  await agree(
    owner,
    id,
    f,
    async (questions) =>
      Object.fromEntries(
        questions.map((q) => [
          q.id,
          'Whatever is usual for a class like mine: you decide.',
        ]),
      ),
    log,
  )
  f = await until(
    owner,
    id,
    APP,
    log,
    'built',
    (x) => stateOf(x) === 'built',
    60 * 60_000,
    10_000,
  )
  log(
    `the change: ${stateOf(f)}, round ${field(f, 'round', 'status')}, needs ${field(f, 'round', 'needs') || 'nothing'}`,
  )
  // m142: whether the lead read what the draft printed (its trace's platform operations).
  const traced = sql<{ entry: string }>(
    'select t.entry from trace t join runs r on r.id = t.run_id where r.conversation_id = ? order by t.seq',
    id,
  ).map((row) => JSON.parse(row.entry) as { kind?: string; operation?: string })
  const operations = [
    ...new Set(traced.filter((e) => e.kind === 'platform').map((e) => e.operation)),
  ]
  log(`the round's platform operations: ${operations.join(', ')}`)
}

async function page(path: string, presses: string[]) {
  const owner = await as('instructor')
  const chrome = await launchChrome()
  const tab = await Page.open(chrome, { base: APP, out: OUT, allowWrites: true })
  await tab.adopt(owner.jar.cookies())
  const slug = need('slug')
  const at = path.replace('<slug>', slug)
  for (const width of WIDTHS) {
    await tab.setWidth(width)
    await tab.go(at)
    await sleep(3_000)
    const cards = await tab.run(
      () => document.querySelectorAll('main .mf-clockitem').length,
    )
    report.check(`${width} ${at}: one clock card at most`, cards <= 1, `${cards}`)
    const layout = await tab.layout()
    report.check(
      `${width} ${at}: everything fits, every card's children inside`,
      layout.length === 0,
      layout.join('; '),
    )
    const said = await tab.words('main', '.mono')
    report.check(
      `${width} ${at}: no machinery outside a closed disclosure`,
      machineryIn(said).length === 0,
      machineryIn(said).join(', '),
    )
    log(`${width} ${at}: ${said.slice(0, 1200)}`)
    await tab.shot(`${at.split('/').pop()}-before`)
  }
  await tab.setWidth(1440)
  for (const press of presses) {
    if (press === 'answer-all') {
      const n = await tab.run(
        () => document.querySelectorAll('.going-live__step--current textarea').length,
      )
      for (let i = 0; i < n; i++) {
        const value = await tab.run(
          (k: number) =>
            document.querySelectorAll<HTMLTextAreaElement>(
              '.going-live__step--current textarea',
            )[k]?.value ?? '',
          i,
        )
        if (value.trim() !== '') continue
        const id = await tab.run(
          (k: number) =>
            document.querySelectorAll<HTMLTextAreaElement>(
              '.going-live__step--current textarea',
            )[k]?.id ?? '',
          i,
        )
        await tab.type({ id }, 'Not decided yet.')
      }
      await sleep(2_000)
      log(`answered every empty field (${n} fields)`)
      continue
    }
    await tab.press(press)
    log(`pressed [${press}]`)
    await sleep(6_000)
    log(`after [${press}]: ${(await tab.words('main', '.mono')).slice(0, 1200)}`)
    await tab.shot(`after-${press}`)
  }
  report.finish([tab])
}

async function team(act: string, environment?: string, extra: string[] = []) {
  const projectId = need('projectId')
  const admin = await as('operator')
  if ((admin.me as Record<string, unknown>)['role'] !== 'admin')
    throw new Error(
      "operator is not an administrator yet: the admin grant first (the platform session's or Rich's)",
    )
  const base = `/v1/projects/${projectId}/launch-records`
  const ref = `A8-${act}-${Date.now().toString(36)}`
  if (act === 'submit-assessment')
    must(
      'submitPrivacyAssessment',
      await admin.change('POST', `${base}/privacy-assessment/submission`, {
        reference: ref,
      }),
    )
  else if (act === 'approve-assessment')
    must(
      'recordPrivacyAssessment approved',
      await admin.change('POST', `${base}/privacy-assessment`, {
        state: 'approved',
        reviewer: "A8's walk (a pretend Privacy Office)",
        externalTicketRef: 'PIA-2026-A8-1',
      }),
    )
  else if (act === 'submit')
    must(
      `submitIamRegistration ${environment}`,
      await admin.change('POST', `${base}/iam-registration/${environment}/submission`, {
        reference: ref,
      }),
    )
  else if (act === 'active') {
    const records = must('getLaunchRecords', await admin.call('GET', base))
    const record = JSON.parse(
      field(
        records.body,
        environment === 'staging' ? 'stagingRegistration' : 'iamRegistration',
      ) || '{}',
    ) as Record<string, unknown>
    const pkg = (record['package'] ?? {}) as { attributes?: { name: string }[] }
    const asked = (pkg.attributes ?? []).map((a) => a.name)
    // §9 one state at a time: a change the team filed with UBC (`change_requested`) is
    // `submitted` by UBC's answer first, then `active` (the platform's 409 on 7100, A8).
    const states =
      record['state'] === 'change_requested' ? ['submitted', 'active'] : ['active']
    for (const next of states)
      must(
        `recordIamRegistration ${environment} ${next}`,
        await admin.change('POST', `${base}/iam-registration`, {
          environment,
          entityId: record['entityId'],
          acsUrl: record['acsUrl'],
          sloUrl: record['sloUrl'],
          // What UBC registered changes only when it registers it (the platform's 400 on 7100):
          // `submitted` keeps the registered list; `active` is the new one.
          registeredAttributes:
            next === 'active'
              ? [...new Set([...asked, ...extra])]
              : (record['registeredAttributes'] as string[]),
          state: next,
          externalTicketRef: `IAM-A8-${environment}`,
        }),
      )
  } else if (act === 'approve-release') {
    const owner = await as('instructor')
    const readiness = must(
      'getLaunchReadiness',
      await owner.call('GET', `/v1/projects/${projectId}/launch-readiness`),
    )
    const releaseId = field(readiness.body, 'candidateReleaseId')
    const preview = must(
      'createApprovalPreview',
      await stepped(admin, () =>
        admin.change('POST', `/v1/releases/${releaseId}/approval-preview`),
      ),
    )
    must(
      'approveRelease',
      await stepped(admin, () =>
        admin.change('POST', `/v1/releases/${releaseId}/approve`, {
          previewId: field(preview.body, 'id'),
          reason: "A8's walk",
        }),
      ),
    )
  } else throw new Error(`no such act: ${act}`)
}

/**
 * MOMENT 9's PRESS, as `put.tsx` makes it in the person's session: the draft's release to trying-out.
 * **A3's note**: the run's eighth minors round (I1) rests on `listEnvironments` naming the new
 * instance as soon as `deploy` answers healthy, so it is read at once, and again a second later.
 */
async function tryingOut() {
  const projectId = need('projectId')
  const owner = await as('instructor')
  const list = must(
    'listEnvironments',
    await owner.call('GET', `/v1/projects/${projectId}/environments`),
  )
  const envs = (
    Array.isArray(list.body)
      ? list.body
      : ((list.body as { environments?: unknown[] }).environments ?? [])
  ) as {
    kind: string
    id: string
    instance?: { id?: string; releaseId?: string } | null
  }[]
  const sandbox = envs.find((e) => e.kind === 'sandbox')
  const staging = envs.find((e) => e.kind === 'staging')
  const releaseId = sandbox?.instance?.releaseId ?? ''
  if (releaseId === '' || staging === undefined)
    throw new Error(`no draft release to put on trying-out: ${short(envs)}`)
  const answered = must(
    'deploy to trying-out (their session)',
    await owner.change('POST', `/v1/environments/${staging.id}/deploy`, { releaseId }),
  )
  const instance = field(answered.body, 'id') || field(answered.body, 'instanceId')
  const at = (answer: Answer) =>
    (
      ((Array.isArray(answer.body)
        ? answer.body
        : (answer.body as { environments?: unknown[] }).environments) ??
        []) as typeof envs
    ).find((e) => e.kind === 'staging')?.instance?.id ?? ''
  const now = at(await owner.call('GET', `/v1/projects/${projectId}/environments`))
  await sleep(1_000)
  const later = at(await owner.call('GET', `/v1/projects/${projectId}/environments`))
  log(
    `deploy answered ${field(answered.body, 'state')} with instance ${instance}; listEnvironments named ${now} at once, ${later} a second later`,
  )
  report.check(
    'A3: listEnvironments names the new instance as soon as deploy answers healthy',
    instance !== '' && now === instance,
    `${instance} / ${now}`,
  )
}

/**
 * THE OWNER'S LAST TWO PRESSES, in their session as the page makes them (F5's, clicked there before;
 * Rich clicks them at his own): the dry run, then the live address; each steps up when asked.
 */
async function launch() {
  const projectId = need('projectId')
  const slug = need('slug')
  const owner = await as('instructor')
  const rehearsed = await stepped(
    owner,
    () => owner.change('POST', `/v1/projects/${projectId}/rehearsal`),
    `/apps/${slug}/going-live?then=dry-run`,
  )
  log(
    `the dry run: ${rehearsed.status} in ${rehearsed.ms} ms, passed ${field(rehearsed.body, 'passed') || short(rehearsed.body)}`,
  )
  const readiness = must(
    'getLaunchReadiness',
    await owner.call('GET', `/v1/projects/${projectId}/launch-readiness`),
  )
  log(
    `ready: ${field(readiness.body, 'ready')}; ${short(((readiness.body as { items?: { id: string; state: string }[] }).items ?? []).map((i) => `${i.id} ${i.state}`))}`,
  )
  const list = must(
    'listEnvironments',
    await owner.call('GET', `/v1/projects/${projectId}/environments`),
  )
  const envs = (
    Array.isArray(list.body)
      ? list.body
      : ((list.body as { environments?: unknown[] }).environments ?? [])
  ) as { kind: string; id: string; hostname?: string }[]
  const production = envs.find((e) => e.kind === 'production')
  const live = await stepped(
    owner,
    () =>
      owner.change('POST', `/v1/environments/${production?.id}/deploy`, {
        releaseId: field(readiness.body, 'candidateReleaseId'),
      }),
    `/apps/${slug}/going-live?then=live`,
  )
  log(
    `Let your students in: ${live.status} in ${live.ms} ms, ${field(live.body, 'state') || short(live.body)}`,
  )
  const launchedAt = field(
    (await owner.call('GET', `/v1/projects/${projectId}`)).body,
    'launchedAt',
  )
  report.check(
    'live',
    launchedAt !== '',
    `launchedAt ${launchedAt}; ${production?.hostname ?? ''}`,
  )
}

/**
 * RICH'S CLICK, the other side (F5b Step 5): `operator` as the Manifest team and UBC, from the
 * team's own queue, for a project instructor made after this began (never the walk's app, never
 * the platform's own demos). Each item is answered `DELAY` after it is first seen, so the page
 * shows every wait: a send filed (submitted), then UBC's answer recorded; a change filed, then
 * UBC's `submitted` and `active` with what it asked; a sign-off request signed off.
 */
async function teamWatch(minutes: number) {
  const DELAY = 40_000
  const began = Date.now()
  const seen = new Map<string, number>()
  const done = new Set<string>()
  log(`watching the team's queue for ${minutes} minutes, for projects made from now`)
  /** A read in a person's session, signed in again when their session has ended (a long day). */
  const read = async (user: string, path: string) => {
    let answer = await (await as(user)).call('GET', path)
    if (answer.status === 401) {
      people.delete(user)
      answer = await (await as(user)).call('GET', path)
      log(`${user} signed in again: ${answer.status}`)
    }
    if (!ok(answer))
      log(`${path} as ${user}: ${answer.status} ${short(answer.body, 200)}`)
    return answer
  }
  while (Date.now() < began + minutes * 60_000) {
    const mine = (await read('instructor', '/v1/projects')).body as
      | { projects?: { id: string; slug: string; createdAt: string }[] }
      | { id: string; slug: string; createdAt: string }[]
    const list = Array.isArray(mine) ? mine : (mine.projects ?? [])
    const watched = new Set(
      list.filter((p) => Date.parse(p.createdAt) >= began).map((p) => p.id),
    )
    const queue = (await read('operator', '/v1/queue')).body as {
      items?: {
        kind: string
        project: { id: string; slug: string }
        subjectId: string
        environment: string | null
      }[]
    }
    for (const item of queue.items ?? []) {
      if (!watched.has(item.project.id)) continue
      const key = `${item.kind}|${item.project.id}|${item.environment}|${item.subjectId}`
      if (done.has(key)) continue
      if (!seen.has(key)) {
        seen.set(key, Date.now())
        log(`seen: ${item.kind} ${item.environment ?? ''} on ${item.project.slug}`)
      }
      if (Date.now() - seen.get(key)! < DELAY) continue
      done.add(key)
      save({ projectId: item.project.id, slug: item.project.slug })
      try {
        if (item.kind === 'privacy-assessment-to-submit') await team('submit-assessment')
        else if (item.kind === 'privacy-assessment') await team('approve-assessment')
        else if (
          item.kind === 'iam-registration-to-submit' ||
          item.kind === 'iam-change-to-file'
        )
          await team('submit', item.environment ?? 'production')
        else if (item.kind === 'iam-registration' || item.kind === 'iam-change-request')
          await team('active', item.environment ?? 'production')
        else if (item.kind === 'release-approval') await team('approve-release')
        log(`answered: ${item.kind} ${item.environment ?? ''} on ${item.project.slug}`)
      } catch (error) {
        log(`could not answer ${item.kind}: ${String(error)}`)
      }
    }
    await sleep(10_000)
  }
}

async function records() {
  const projectId = need('projectId')
  const owner = await as('instructor')
  const r = must(
    'getLaunchRecords',
    await owner.call('GET', `/v1/projects/${projectId}/launch-records`),
  )
  for (const key of ['privacyAssessment', 'stagingRegistration', 'iamRegistration']) {
    const one = JSON.parse(field(r.body, key) || 'null') as Record<string, unknown> | null
    log(
      `${key}: ${one === null ? 'none' : short({ state: one['state'], sentAt: one['sentAt'], submittedAt: one['submittedAt'], changeRequestedFrom: one['changeRequestedFrom'], registered: one['registeredAttributes'], requested: one['requestedAttributes'], updatedAt: one['updatedAt'] })}`,
    )
  }
  const readiness = must(
    'getLaunchReadiness',
    await owner.call('GET', `/v1/projects/${projectId}/launch-readiness`),
  )
  log(
    `checklist: ${short(
      (
        (
          readiness.body as {
            items?: { id: string; state: string; since?: string | null }[]
          }
        ).items ?? []
      ).map((i) => `${i.id} ${i.state}${i.since ? ` since ${i.since}` : ''}`),
      1200,
    )}`,
  )
}

async function mail() {
  const since = Date.parse(need('started'))
  const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=200`)).json()) as {
    messages: {
      ID: string
      Created: string
      Subject: string
      To: { Address: string }[]
    }[]
  }
  const ours = list.messages.filter((m) => Date.parse(m.Created) >= since)
  const lines: string[] = [`# Emails since ${need('started')}`, '']
  for (const m of ours.reverse()) {
    const full = (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as {
      Text: string
    }
    lines.push(
      `## ${m.Subject}`,
      `To: ${m.To.map((t) => t.Address).join(', ')} · ${m.Created}`,
      '',
      full.Text,
      '',
    )
  }
  writeFileSync(join(OUT, 'emails.md'), lines.join('\n'))
  log(
    `${ours.length} emails: ${short(
      ours.map((m) => `${m.To[0]?.Address}: ${m.Subject}`),
      1500,
    )}`,
  )
}

const steps: Record<string, () => Promise<void>> = {
  check,
  people: signEveryoneIn,
  make: () => {
    const [slug, words] = args.filter((a) => !a.startsWith('--'))
    return make(slug, words, args.includes('--resume'))
  },
  change: () =>
    change(
      args.filter((a) => !a.startsWith('--')).join(' '),
      args.includes('--stop-at-plan'),
    ),
  page: () => page(args[0] ?? '/apps/<slug>/going-live', args.slice(1)),
  team: () => team(args[0] ?? '', args[1], args.slice(2)),
  'trying-out': tryingOut,
  'team-watch': () => teamWatch(Number(args[0] ?? 120)),
  launch,
  records,
  mail,
}
const run = steps[step]
if (run === undefined) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0])
  process.exit(step === 'help' ? 0 : 2)
}
await run()
if (step !== 'page') report.finish([])
