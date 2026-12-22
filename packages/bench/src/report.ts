/**
 * Runs to one page a person reads beside the apps, to say where they disagree with a verdict:
 * finding a verdict and its evidence quickly is its whole job. One file, no script, nothing
 * from outside. Every word from an app, a model or a person goes through `esc`.
 */
import { relative, resolve, sep } from 'node:path'
import { RESTS } from './rests-on.ts'
import {
  checksPassed,
  counted,
  countOf,
  median,
  neverJudged,
  spent,
  stuckAt,
  summarise,
  works,
  type Count,
} from './score.ts'
import type { AppResult, CheckResult, Request, RunFile, SetUp, Who } from './types.ts'

const NOISE = 'A gap of one or two apps is noise.'
const FREE = "free: UBC's own hardware"
const REQUESTS: Record<Request['id'], string> = {
  reflections: 'Reflections',
  booking: 'Booking',
  'peer-feedback': 'Peer feedback',
  quiz: 'Quiz',
}
const RESULTS = {
  unclear: 'Unclear',
  fail: 'Failed',
  missed: 'Not reached',
  pass: 'Passed',
} as const

// ---- counting: the rules are score.ts's ----

const said = ({ n, of }: Count) => `${n} of ${of}`

// ---- words ----

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const esc = (words: string) => words.replace(/[&<>"']/g, (mark) => ENTITIES[mark]!)

const duration = (seconds: number) => {
  const whole = Math.round(seconds)
  const h = Math.floor(whole / 3600)
  const min = Math.floor((whole % 3600) / 60)
  const s = whole % 60
  if (h) return `${h} h ${min} min`
  if (min) return s ? `${min} min ${s} s` : `${min} min`
  return `${s} s`
}

const dollars = (usd: number) =>
  `$${usd > 0 && usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`

/** A Qwen at UBC's gateway costs nothing: that is a price, not a gap in the record. */
const checkerCost = (usd: number, run: RunFile) =>
  usd === 0 && /qwen/i.test(run.setup.checker) ? FREE : dollars(usd)

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

// ---- which run ----

/** A run's label, with its start or its id when another run has the same one. */
function runName(run: RunFile, runs: RunFile[]): string {
  const { label } = run.setup
  const twins = runs.filter((one) => one.setup.label === label)
  if (twins.length === 1) return label
  const atOnce = twins.filter((one) => one.startedAt === run.startedAt).length > 1
  return `${label} (${atOnce ? run.runId : run.startedAt})`
}

// ---- one app ----

interface Placed {
  run: RunFile
  runAt: number
  app: AppResult
  id: string
  /** The run's name. */
  name: string
}

const place = (runs: RunFile[]): Placed[] =>
  runs.flatMap((run, runAt) =>
    run.apps.map((app, at) => ({
      run,
      runAt,
      app,
      id: `r${runAt}-a${at}`,
      name: runName(run, runs),
    })),
  )

const named = ({ app, name }: Placed, many: boolean) =>
  `${REQUESTS[app.request]}, run ${app.run}${many ? `, ${name}` : ''}`

type State = 'works' | 'broken' | 'unbuilt' | 'void'

function state(app: AppResult): { state: State; word: string } {
  if (app.outcome === 'void') return { state: 'void', word: 'Void' }
  if (app.outcome === 'not-built') return { state: 'unbuilt', word: 'Not built' }
  return works(app)
    ? { state: 'works', word: 'Works' }
    : { state: 'broken', word: 'Does not work' }
}

const badge = (app: AppResult) => {
  const { state: kind, word } = state(app)
  return `<strong class="state ${kind}">${word}</strong>`
}

const stoppedWhile = (app: AppResult) =>
  app.stoppedAt === 'intake'
    ? 'at intake'
    : app.stoppedAt === 'plan'
      ? 'while planning'
      : app.stoppedAt === 'build'
        ? 'while building'
        : 'not recorded'

const MISSED = 'Not reached'

/** What stopped the app before these were judged, each step named once. */
function stops(app: AppResult): string[] {
  const causes = new Map<string, CheckResult[]>()
  for (const check of app.checks.filter(neverJudged))
    causes.set(check.evidence, [...(causes.get(check.evidence) ?? []), check])
  return [...causes].map(([evidence, checks]) => {
    // `scenario.ts`'s words for a step that did not pass; else they are the reason itself.
    const step = /^not reached: (\S+) \(it ended \w+: ([\s\S]*)\)$/.exec(evidence)
    const stuck = stuckAt({ ...app, checks })
      ? ', which the checker could not finish'
      : ''
    const cause = step ? `at ${step[1]}${stuck}: ${step[2]}` : `: ${evidence}`
    const one = checks.length === 1
    const counts = checks.some((check) => check.must)
      ? `. ${one ? 'It still counts' : 'They still count'} against the app`
      : ''
    return `stopped${step ? ' ' : ''}${cause}, so ${plural(checks.length, 'check')} ${one ? 'was' : 'were'} not reached${counts}`
  })
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

/** Why it does not work, in one line: the worst check first, then what was never reached. */
function why(app: AppResult): string {
  if (app.outcome === 'void') return app.why ?? 'no reason recorded'
  if (app.outcome === 'not-built')
    return `${app.stoppedAt ? 'Stopped' : 'Stopped:'} ${stoppedWhile(app)}: ${app.why ?? 'no reason recorded'}`
  const stopped = stops(app).join('; ')
  if (works(app)) return capital(stopped)
  const must = app.checks.filter((check) => check.must && !neverJudged(check))
  if (!app.checks.some((check) => check.must)) return 'No required check was run'
  const failed = must
    .filter((check) => check.result === 'fail')
    .sort((a, b) => Number(b.safety) - Number(a.safety))
  const unclear = must.filter((check) => check.result === 'unclear')
  const first = failed[0] ?? unclear[0]
  if (!first) return capital(stopped)
  const more = [
    failed.length > 1 ? `${failed.length - 1} more failed` : '',
    failed.length && unclear.length ? `${unclear.length} unclear` : '',
    !failed.length && unclear.length > 1 ? `${unclear.length - 1} more unclear` : '',
  ].filter(Boolean)
  const lead = failed.length ? 'Failed' : 'Not settled'
  return `${lead}: ${first.says}${more.length ? ` (and ${more.join(', ')})` : ''}${stopped ? `; ${stopped}` : ''}`
}

const ORDER = { unclear: 0, fail: 1, missed: 2, pass: 3 }

/** How a check's row is told: a fail nobody judged is not a failure that was seen. */
const told = (check: CheckResult) => (neverJudged(check) ? 'missed' : check.result)

const evidenceOf = (check: CheckResult) => (neverJudged(check) ? MISSED : check.evidence)

const checkId = (placed: Placed, check: CheckResult) =>
  `${placed.id}-c${placed.app.checks.indexOf(check)}`

/** The shot's path from the page's folder, each part encoded: never a scheme. */
const href = (shot: string, dir: string) =>
  relative(dir, resolve(shot)).split(sep).map(encodeURIComponent).join('/')

function shots(check: CheckResult, dir: string): string {
  return check.shots
    .map((shot, at) => {
      const to = esc(href(shot, dir))
      const alt = `Screenshot ${at + 1}`
      return `<a class="shot" href="${to}"><img src="${to}" alt="${alt}" width="144"></a>`
    })
    .join('')
}

function checkRows(placed: Placed, checks: CheckResult[], dir: string): string {
  const rows = checks
    .map((check) => {
      const kind = [check.safety ? 'safety' : '', check.must ? '' : 'not required']
        .filter(Boolean)
        .join(', ')
      const twin = placed.app.checks.filter((one) => one.says === check.says).length > 1
      const rest = neverJudged(check)
        ? '<td class="empty"></td>\n<td class="empty"></td>'
        : `<td data-label="Evidence" class="evidence">${esc(check.evidence)}</td>
<td data-label="Screenshots">${shots(check, dir) || '<span class="kind">none</span>'}</td>`
      return `<tr id="${checkId(placed, check)}">
<td data-label="Result"><strong class="state ${told(check)}">${RESULTS[told(check)]}</strong></td>
<th scope="row">${esc(check.says)}${twin ? ` <span class="kind">(${esc(check.id)})</span>` : ''}${kind ? ` <span class="kind">(${kind})</span>` : ''}</th>
${rest}
</tr>`
    })
    .join('')
  return `<table class="checks"><thead><tr><th scope="col">Result</th><th scope="col">Check</th><th scope="col">Evidence</th><th scope="col">Screenshots</th></tr></thead><tbody>${rows}</tbody></table>`
}

function checksOf(placed: Placed, dir: string): string {
  const { app } = placed
  if (!app.checks.length) return '<p>No check was run.</p>'
  const sorted = [...app.checks].sort(
    (a, b) =>
      ORDER[told(a)] - ORDER[told(b)] ||
      Number(b.safety) - Number(a.safety) ||
      Number(b.must) - Number(a.must),
  )
  const open = sorted.filter((check) => check.result !== 'pass')
  const passed = sorted.filter((check) => check.result === 'pass')
  return [
    open.length ? checkRows(placed, open, dir) : '',
    passed.length
      ? `<details><summary>${plural(passed.length, 'check')} passed</summary>${checkRows(placed, passed, dir)}</details>`
      : '',
  ].join('')
}

/** The screens of the step that stopped it: its checks carry them, so once is enough. */
function stopShots(app: AppResult, dir: string): string {
  const firsts = new Map(
    app.checks.filter(neverJudged).map((check) => [check.evidence, check]),
  )
  const all = [...firsts.values()].map((check) => shots(check, dir)).join('')
  return all && `<p>${all}</p>`
}

const WHO: Record<Who, string> = {
  owner: 'the instructor',
  studentA: 'student A',
  studentB: 'student B',
  studentC: 'student C',
  studentD: 'student D',
  signedOut: 'someone not signed in',
}

/** How a `do`, a side of a race, or the race itself ended. */
function ended({ result, apartMs }: SetUp): string {
  if (!apartMs) return RESULTS[result].toLowerCase()
  if (result !== 'pass') return 'the race was not run'
  const apart = apartMs.map((ms) => `${ms} ms`).join(' and ')
  return `the race was run${apart ? `, its requests ${apart} apart` : ''}`
}

/** A check the app was not asked, and the set-up it was judged after. */
function setUpOf(app: AppResult, dir: string): string {
  const leftOut = (app.leftOut ?? [])
    .map(
      ({ id, why }) =>
        `<p>Not asked of this app: ${esc(id)}, because ${esc(why.replace(/^does not apply: /, ''))}</p>`,
    )
    .join('')
  const done = app.setUps ?? []
  const races = new Set(done.filter((one) => one.apartMs).map((one) => one.id))
  const lines = done.map((one) => {
    const side = !one.apartMs && races.has(one.id) ? ' (its side of the race)' : ''
    const screens = one.shots
      .map((shot, at) => ` <a href="${esc(href(shot, dir))}">screen ${at + 1}</a>`)
      .join('')
    return `<li>${one.who.map((who) => WHO[who]).join(' and ')}, ${esc(one.id)}${side}: ${ended(one)}. <span class="evidence">${esc(one.evidence)}</span>${screens}</li>`
  })
  return `${leftOut}${lines.length ? `<details><summary>What was done to set up</summary><ul>${lines.join('')}</ul></details>` : ''}`
}

function questions(app: AppResult): string {
  if (!app.asked.length) return '<p>The product asked no questions.</p>'
  const unfit = app.asked.filter((one) => one.note === 'no choice fits').length
  const rows = app.asked
    .map((one) => {
      const choices = one.choices?.length
        ? `<span class="kind">Choices: ${one.choices.map(esc).join(' · ')}</span>`
        : ''
      const answer = one.answer === null ? '<em>no answer</em>' : esc(one.answer)
      const note = one.note
        ? ` <strong class="state ${one.note === 'no choice fits' ? 'fail' : 'unclear'}">${one.note}</strong>`
        : ''
      const because = one.because
        ? `<br><span class="kind">because: ${esc(one.because)}</span>`
        : ''
      return `<tr><th scope="row">${esc(one.ask)} ${choices}</th><td data-label="Answer">${answer}${note}${because}</td></tr>`
    })
    .join('')
  const summary = `${plural(app.asked.length, 'question')} the product asked${unfit ? `, ${unfit} with no choice that fits` : ''}`
  return `<details${unfit ? ' open' : ''}><summary>${summary}</summary><table class="asked"><thead><tr><th scope="col">Question</th><th scope="col">Answer given</th></tr></thead><tbody>${rows}</tbody></table></details>`
}

/** Failed checks that rest on what the instructor tells only if asked, and whether it was. */
function restsOf(app: AppResult): string {
  const items = RESTS[app.request].flatMap(({ fact, steps, asks }) => {
    const failed = app.checks
      .filter(
        (one) => one.result === 'fail' && !neverJudged(one) && steps.includes(one.id),
      )
      .map((one) => `“${one.says}”`)
    // A set-up that the checker could not finish says nothing of the app.
    const stop = app.checks.filter(neverJudged).flatMap(({ evidence }) => {
      const id = /^not reached: (\S+) \(it ended fail: /.exec(evidence)?.[1]
      return id !== undefined && steps.includes(id) ? [id] : []
    })[0]
    if (stop) failed.push(`the set-up ${stop}, which stopped the app,`)
    if (!failed.length) return []
    const asked = app.asked.filter((one) =>
      asks.test([one.ask, ...(one.choices ?? [])].join(' ')),
    )
    const came = asked.length
      ? asked
          .map(
            ({ ask, answer }) =>
              `It asked “${ask}”, and was ${answer === null ? 'given no answer' : `told “${answer}”`}.`,
          )
          .join(' ')
      : 'We found no question about it; see the questions below.'
    const what = `${failed.join(' and ')} ${failed.length > 1 ? 'rest' : 'rests'} on “${fact}”`
    return [`<li>${esc(capital(what))}. ${esc(came)}</li>`]
  })
  return items.length
    ? `<h4>Failed on a fact given only if asked</h4><ul>${items.join('')}</ul>`
    : ''
}

function article(placed: Placed, many: boolean, dir: string): string {
  const { app, run } = placed
  const reason = why(app)
  const usable = app.usable
    ? `${plural(app.usable.axeSerious, 'serious accessibility problem')}; ${app.usable.fits375 ? 'fits' : 'does not fit'} 375 px`
    : 'not measured'
  const facts: [string, string][] = [
    ['Address name', esc(app.slug)],
    ['Conversation', app.conversationId ? esc(app.conversationId) : 'not recorded'],
    ['Starter', app.starter === null ? 'not recorded' : esc(app.starter)],
    ['Retries', String(app.retries)],
    ['It said it could not', app.cannot === null ? 'nothing' : esc(app.cannot)],
    ['To make', `${dollars(app.makeUsd)}, ${duration(app.makeSeconds)}`],
    ['To check', `${esc(checkerCost(app.checkUsd, run))}, ${duration(app.checkSeconds)}`],
    ['Accessibility and width', usable],
    [
      'Looks (advisory)',
      app.looks ? `${app.looks.score} of 5: ${esc(app.looks.why)}` : 'not judged',
    ],
  ]
  return `<article id="${placed.id}">
<h3>${esc(named(placed, many))} ${badge(app)}</h3>
${reason ? `<p class="why">${esc(reason)}</p>` : ''}${stopShots(app, dir)}
<dl>${facts.map(([term, value]) => `<div><dt>${term}</dt> <dd>${value}</dd></div>`).join('')}</dl>
<h4>Checks</h4>
${checksOf(placed, dir)}
${restsOf(app)}${setUpOf(app, dir)}
<h4>Questions</h4>
${questions(app)}
${listOf(app)}
<p class="back"><a href="#top">Back to the top</a></p>
</article>`
}

// ---- across the runs ----

const table = (head: string[], rows: string[][], corner: string) =>
  `<div class="wide"><table><thead><tr><th scope="col">${corner}</th>${head.map((one) => `<th scope="col">${esc(one)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(
      ([first, ...rest]) =>
        `<tr><th scope="row">${first}</th>${rest.map((one) => `<td>${one}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`

/** A column per run. */
function byRun(
  runs: RunFile[],
  corner: string,
  rows: [string, (run: RunFile) => string][],
): string {
  return table(
    runs.map((run) => runName(run, runs)),
    rows.map(([name, cell]) => [name, ...runs.map((run) => cell(run))]),
    corner,
  )
}

const section = (id: string, title: string, body: string) =>
  `<section id="${id}"><h2>${title}</h2>${body}</section>`

const UNRELIABLE = 'These scores are not to be relied on yet.'

/** Whether a run's scores can be trusted at all, said beside them. */
function bar(run: RunFile, runs: RunFile[]): string {
  const { calibrated } = run.setup
  const name = runs.length > 1 ? `${esc(runName(run, runs))}: ` : ''
  const again = run.setup.rechecked
    ? ` These apps were made earlier, in ${esc(run.setup.rechecked.join(' and '))}, and their saved code was put up and checked again.`
    : ''
  if (calibrated === 'met')
    return `<p>${name}The checker met its bar for these checks.${again}</p>`
  if (calibrated === undefined)
    return `<p>${name}Whether the checker had met its bar was not recorded.</p>`
  const what =
    calibrated === 'not met'
      ? 'did not meet its bar'
      : 'had not been tried against its bar'
  return `<p class="warning">${name}<strong>Warning:</strong> The checker ${what} for these checks. ${UNRELIABLE}${again}</p>`
}

const ENDED: Record<NonNullable<RunFile['ended']>, string> = {
  finished: 'The run finished.',
  'stopped by hand': 'The run was stopped by hand.',
  budget: 'The run was stopped: a budget was spent.',
  "the day's limit": "The run was stopped: the day's limit was reached.",
  'max-usd': 'The run was stopped: it had reached its --max-usd.',
}

/** How much of what was planned the scores are of. */
function extent(run: RunFile, runs: RunFile[]): string {
  const name = runs.length > 1 ? `${runName(run, runs)}: ` : ''
  const said =
    run.planned === undefined
      ? 'How many apps were planned, and how the run ended, was not recorded.'
      : `${plural(run.planned, 'app was', 'apps were')} planned, and ${counted(run.apps).length} came to a result. ${run.ended ? ENDED[run.ended] : 'The file does not say how the run ended: it was cut short, or is still going.'}`
  const short = run.planned !== undefined && run.ended !== 'finished'
  return `<p${short ? ' class="warning"' : ''}>${esc(name + said)}</p>`
}

const STUCK = 'The checker could not finish a set-up step: read it'

/** The apps so stopped, each linked to: the fault may be the app's or the checker's. */
function stuckApps(apps: Placed[], many: boolean): string[] {
  return apps.flatMap((placed) => {
    const at = placed.app.outcome === 'void' ? null : stuckAt(placed.app)
    return at
      ? [
          `<li><a href="#${placed.id}">${esc(named(placed, many))}: the checker could not finish the set-up step “${esc(at.id)}”</a><p class="evidence">${esc(at.evidence)}</p></li>`,
        ]
      : []
  })
}

function headline(runs: RunFile[], apps: Placed[], many: boolean): string {
  const stuck = stuckApps(apps, many)
  const voids = (run: RunFile) => summarise(run).voids.length
  return section(
    'works',
    'Works',
    `${byRun(runs, 'Count', [
      [
        'Apps that work',
        (run) =>
          `<span class="big">${said(summarise(run).works)}</span>${voids(run) ? `<br>${voids(run)} void, not counted` : ''}`,
      ],
      [
        'Not working only because a check was unclear',
        (run) =>
          said(
            countOf(
              counted(run.apps),
              (app) =>
                app.outcome === 'checked' &&
                !works(app) &&
                app.checks.some((check) => check.must && check.result === 'unclear') &&
                !app.checks.some((check) => check.must && check.result === 'fail'),
            ),
          ),
      ],
      [STUCK, (run) => said(countOf(counted(run.apps), (app) => stuckAt(app) !== null))],
    ])}<p class="noise">${NOISE}</p>${runs.map((run) => extent(run, runs) + bar(run, runs)).join('')}<p>An app works when every required check passed. Some required checks rest on a fact the instructor gives only if asked (one booking each, or that a student can cancel), so an app can fail them because our product never asked. Each app below names such checks, and any question we found about the fact: we go by its words, so read the questions too.</p>${stuck.length ? `<h3>${STUCK}</h3><p>These do not count as working. The app may be at fault, or the checker.</p><ul>${stuck.join('')}</ul>` : ''}`,
  )
}

/** A check somewhere in a counted app, with a link to its full row. */
function listed(placed: Placed, check: CheckResult, many: boolean): string {
  return `<li><a href="#${checkId(placed, check)}">${esc(named(placed, many))}: ${esc(check.says)}</a><p class="evidence">${esc(evidenceOf(check))}</p></li>`
}

function found(
  apps: Placed[],
  many: boolean,
  of: (placed: Placed) => CheckResult[],
): string[] {
  return apps
    .filter(({ app }) => app.outcome !== 'void')
    .flatMap((placed) => of(placed).map((check) => listed(placed, check, many)))
}

/** The checks of one app that `score.ts` lists under `key`. */
const scored =
  (key: 'safetyFailures' | 'safetyUnsettled' | 'notShown') =>
  ({ run, app }: Placed) =>
    summarise({ ...run, apps: [app] })[key].flatMap(
      ({ id, evidence }) =>
        app.checks.find((check) => check.id === id && check.evidence === evidence) ?? [],
    )

const list = (items: string[], none: string) =>
  items.length ? `<ul>${items.join('')}</ul>` : `<p>${none}</p>`

const safetyChecks = (run: RunFile) =>
  counted(run.apps).flatMap((app) => app.checks.filter((check) => check.safety))

function safety(runs: RunFile[], apps: Placed[], many: boolean): string {
  const none = 'No safety check was run.'
  const ran = runs.some((run) => safetyChecks(run).length > 0)
  const share = (n: (run: RunFile) => number) => (run: RunFile) => {
    const of = safetyChecks(run).length
    return of ? said({ n: n(run), of }) : none
  }
  const failed = found(apps, many, scored('safetyFailures'))
  const unclear = found(apps, many, scored('safetyUnsettled'))
  return section(
    'safety',
    'Safety failures',
    `${byRun(runs, 'Count', [
      ['Safety checks failed', share((run) => summarise(run).safetyFailures.length)],
      [
        'Safety checks not settled',
        share((run) => summarise(run).safetyUnsettled.length),
      ],
    ])}${list(failed, ran ? 'None found.' : none)}${unclear.length ? `<h3>Safety checks that could not be settled</h3>${list(unclear, '')}` : ''}`,
  )
}

/** `scenario.ts` ends a check's evidence with this when a set-up before it proved nothing. */
const AFTER_DOUBT = /\(the set-up "[^"]*" was accepted without proof: [\s\S]*\)$/

/** The verdicts a person has to settle: each check once, whichever way it is in doubt. */
function unseen(apps: Placed[], many: boolean): string {
  const doubtful = found(apps, many, (placed) => {
    const invented = new Set(scored('notShown')(placed))
    return placed.app.checks.filter(
      (check) =>
        !neverJudged(check) && (invented.has(check) || AFTER_DOUBT.test(check.evidence)),
    )
  })
  const items = [...stuckApps(apps, many), ...doubtful]
  return section(
    'unseen',
    'To read for yourself',
    `<p>The checker could not finish a set-up step; or a failure quotes words that were on no page the checker read, so the quotation may be invented; or a set-up before the check was accepted without proof, so the app may not be at fault.</p>${list(items, 'None.')}`,
  )
}

/** One check in one run's apps: how often it passed, and where it did not. */
function checkCell(apps: Placed[], id: string): string {
  const all = apps.flatMap((one) => {
    const check = one.app.checks.find((check) => check.id === id)
    return check ? [{ one, check }] : []
  })
  if (!all.length) return 'not checked'
  const rest = all.filter(({ check }) => check.result !== 'pass')
  const links = rest.map(
    ({ one, check }) =>
      `<li><a href="#${checkId(one, check)}">run ${one.app.run}</a> ${RESULTS[told(check)].toLowerCase()}</li>`,
  )
  return `${said({ n: all.length - rest.length, of: all.length })}${links.length ? `<ul class="plain">${links.join('')}</ul>` : ''}`
}

/** The second score: it tells a near miss from a disaster. */
function checks(runs: RunFile[], apps: Placed[]): string {
  const live = apps.filter(({ app }) => app.outcome !== 'void')
  const seen = new Map<string, { app: AppResult; check: CheckResult }>()
  for (const { app } of live)
    for (const check of app.checks) {
      const key = `${app.request} ${check.id}`
      if (!seen.has(key)) seen.set(key, { app, check })
    }
  const rows = [...seen.values()].map(({ app: { request }, check }) => {
    const twin = [...seen.values()].some(
      (one) =>
        one.app.request === request &&
        one.check.says === check.says &&
        one.check.id !== check.id,
    )
    return [
      `${REQUESTS[request]}: ${esc(check.says)}${twin ? ` <span class="kind">(${esc(check.id)})</span>` : ''}${check.must ? '' : ' <span class="kind">(not required)</span>'}`,
      ...runs.map((_, runAt) =>
        checkCell(
          live.filter((one) => one.runAt === runAt && one.app.request === request),
          check.id,
        ),
      ),
    ]
  })
  return section(
    'checks',
    'Checks passed',
    `${byRun(runs, 'Count', [
      ['Checks passed', (run) => said(checksPassed(run.apps).passed)],
      ['Not reached, of those', (run) => String(checksPassed(run.apps).notReached)],
    ])}<p>Of all the checks, required or not. A check not reached did not pass. An app that was not built has no checks, so it is not in these counts.</p>${
      rows.length
        ? `<h3>Each check</h3>${table(
            runs.map((run) => runName(run, runs)),
            rows,
            'Check',
          )}`
        : ''
    }`,
  )
}

function requests(runs: RunFile[], apps: Placed[]): string {
  const ids = (Object.keys(REQUESTS) as Request['id'][]).filter((id) =>
    apps.some(({ app }) => app.request === id),
  )
  if (!ids.length) return section('requests', 'Requests', '<p>No app was run.</p>')
  const rows = ids.map((id) => [
    REQUESTS[id],
    ...runs.map((_, runAt) => {
      const mine = apps.filter((one) => one.runAt === runAt && one.app.request === id)
      if (!mine.length) return 'not run'
      const links = mine
        .map(
          (one) =>
            `<li><a href="#${one.id}">run ${one.app.run}</a> ${badge(one.app)}</li>`,
        )
        .join('')
      const { run } = mine[0]!
      const score = summarise({ ...run, apps: mine.map((one) => one.app) })
      return `${said(score.works)} work<ul class="plain">${links}</ul>`
    }),
  ])
  return section(
    'requests',
    'Requests',
    table(
      runs.map((run) => runName(run, runs)),
      rows,
      'Request',
    ),
  )
}

function made(runs: RunFile[], apps: Placed[], many: boolean): string {
  const unbuilt = (is: (app: AppResult) => boolean) => {
    const items = apps
      .filter(({ app }) => app.outcome === 'not-built' && is(app))
      .map(
        (one) =>
          `<li><a href="#${one.id}">${esc(named(one, many))}</a>: ${esc(why(one.app))}</li>`,
      )
    return list(items, 'None.')
  }
  const row = (of: (score: ReturnType<typeof summarise>) => Count) => (run: RunFile) =>
    said(of(summarise(run)))
  const unrecorded = (a: AppResult) => a.stoppedAt === null
  const lost = apps.some(({ app }) => app.outcome === 'not-built' && unrecorded(app))
  return section(
    'made',
    'Not built, and retries',
    `${byRun(runs, 'Apps', [
      ['Stopped at intake', row((score) => score.notBuilt.intake)],
      [
        'Stopped while planning or building',
        row(({ notBuilt }) => ({
          n: notBuilt.plan.n + notBuilt.build.n,
          of: notBuilt.plan.of,
        })),
      ],
      ...(lost
        ? [
            [
              'Stopped: not recorded',
              row((score) => score.notBuilt.notRecorded),
            ] satisfies [string, (run: RunFile) => string],
          ]
        : []),
      ['Needed a retry', row((score) => score.retried)],
    ])}
<h3>Not built: stopped at intake</h3>${unbuilt((a) => a.stoppedAt === 'intake')}
<h3>Not built: stopped while planning or building</h3>${unbuilt((a) => a.stoppedAt === 'plan' || a.stoppedAt === 'build')}${lost ? `\n<h3>Not built: stopped: not recorded</h3>${unbuilt(unrecorded)}` : ''}`,
  )
}

/** Over the apps that were built and checked. */
function medianOf(
  run: RunFile,
  value: (app: AppResult) => number | null,
  said: (n: number) => string,
): string {
  const numbers = counted(run.apps)
    .filter((app) => app.outcome === 'checked')
    .map(value)
    .filter((n): n is number => n !== null)
  const middle = median(numbers)
  return middle === null
    ? 'no app to measure'
    : `${said(middle)} (median of ${plural(numbers.length, 'app')})`
}

/** Void and not-built apps too. */
function whole(run: RunFile): string {
  const { usd, unread } = spent(run.apps)
  const missing = [
    unread ? `what ${plural(unread, 'app')} spent was not read` : '',
    run.ended === 'stopped by hand'
      ? 'a call cut off by Ctrl-C may be entered later'
      : '',
  ].filter(Boolean)
  return missing.length ? `at least ${dollars(usd)}: ${missing.join('; ')}` : dollars(usd)
}

function cost(runs: RunFile[]): string {
  return section(
    'cost',
    'Cost and time',
    `${byRun(runs, 'Per app', [
      ['Cost to make', (run) => medianOf(run, (a) => a.makeUsd, dollars)],
      ['Time to make', (run) => medianOf(run, (a) => a.makeSeconds, duration)],
      [
        'Cost to check',
        (run) =>
          medianOf(
            run,
            (a) => a.checkUsd,
            (usd) => esc(checkerCost(usd, run)),
          ),
      ],
      ['Time to check', (run) => medianOf(run, (a) => a.checkSeconds, duration)],
      ['The whole run', whole],
    ])}<p>Medians are over the apps that were built and checked. The whole run is what every app cost to make and to check, void and not-built ones included.</p>`,
  )
}

const NOT_RECORDED = 'not recorded'

/** What we asked, and what it found: beside *Works*, and never part of it. */
function asking(runs: RunFile[]): string {
  const of = (run: RunFile) => counted(run.apps).flatMap((app) => app.asking ?? [])
  if (!runs.some((run) => of(run).length > 0)) return ''
  type One = ReturnType<typeof of>[number]
  const each = (cell: (all: One[]) => string) => (run: RunFile) =>
    of(run).length === 0 ? NOT_RECORDED : cell(of(run))
  const middle = (
    value: (one: One) => number | null,
    says: (n: number) => string = String,
  ) =>
    each((all) => {
      const numbers = all.map(value).filter((n): n is number => n !== null)
      const half = median(numbers)
      return half === null
        ? 'no app to measure'
        : `${says(half)} (median of ${plural(numbers.length, 'app')})`
    })
  const sum = (all: One[], value: (one: One) => number) =>
    all.reduce((total, one) => total + value(one), 0)
  return section(
    'asked',
    'What we asked, and what it found',
    `${byRun(runs, 'Per app', [
      ['Questions before the list', middle((one) => one.questions)],
      ['Rounds of them', middle((one) => one.rounds)],
      ['Questions on the plan', middle((one) => one.planQuestions)],
      ['Questions in the build', middle((one) => one.buildQuestions)],
      [
        'Facts our questions found',
        each((all) =>
          said({
            n: sum(all, (one) => one.factsHeld.length),
            of: sum(all, (one) => one.facts),
          }),
        ),
      ],
      ['Lines the instructor put right', middle((one) => one.edits)],
      [
        'Said “That’s not it”',
        each((all) =>
          said({ n: all.filter((one) => one.notIt > 0).length, of: all.length }),
        ),
      ],
      ['Waited for us', middle((one) => one.seconds, duration)],
      ['Cost until the list', middle((one) => one.usd, dollars)],
    ])}<p>This is no part of Works: an app can do all of a list that is itself wrong, and the request's own checks decide. A fact counts when the first list states it, read before the instructor put anything right.</p>`,
  )
}

/** The facts the list held, and the list the app was built to. */
function listOf(app: AppResult): string {
  if (!app.asking) return ''
  const { factsHeld, facts, storiesFile } = app.asking
  const held = `${factsHeld.map(esc).join('; ') || 'none'} (${said({ n: factsHeld.length, of: facts })})`
  const lines = storiesFile?.map(
    ({ id, text, from }) =>
      `<li>${esc(id)} ${esc(text)}${from === null ? ' <span class="kind">(our guess)</span>' : ''}</li>`,
  )
  return `<h4>The list</h4><p>Facts our questions found: ${held}</p>${
    lines === undefined
      ? '<p>No list was kept.</p>'
      : `<details><summary>${plural(lines.length, 'line')} the app was built to</summary><ul>${lines.join('')}</ul></details>`
  }`
}

function usability(runs: RunFile[]): string {
  const share = (
    run: RunFile,
    is: (usable: NonNullable<AppResult['usable']>) => boolean,
  ) => {
    const measured = counted(run.apps).filter((app) => app.usable !== null)
    if (!measured.length) return 'No app was measured'
    return `${said(countOf(measured, (app) => is(app.usable!)))} of the apps measured`
  }
  return section(
    'usable',
    'Accessibility, narrow screens and looks',
    byRun(runs, 'Measure', [
      [
        'No serious accessibility problem',
        (run) => share(run, (one) => one.axeSerious === 0),
      ],
      ['Fits 375 px wide', (run) => share(run, (one) => one.fits375)],
      [
        'Looks, 1 to 5 (advisory)',
        (run) => medianOf(run, (a) => a.looks?.score ?? null, String),
      ],
    ]),
  )
}

function voided(apps: Placed[], many: boolean): string {
  const items = apps
    .filter(({ app }) => app.outcome === 'void')
    .map(
      (one) =>
        `<li><a href="#${one.id}">${esc(named(one, many))}</a>: ${esc(why(one.app))}</li>`,
    )
  return section(
    'void',
    'Void apps',
    `<p>Our own machinery failed these. They are in no count.</p>${list(items, 'None.')}`,
  )
}

function setups(runs: RunFile[]): string {
  const answered = (run: RunFile) => {
    const { checker, checkerAnsweredBy: by } = run.setup
    const other = by.some((model) => model !== checker)
    return `${by.map(esc).join(', ') || 'none recorded'}${other ? ' <strong class="state unclear">not the model asked for</strong>' : ''}`
  }
  const kept = (value: string | undefined) => (value ? esc(value) : 'not recorded')
  const fallbacksOf = ({ setup: { fallbacks } }: RunFile) =>
    fallbacks &&
    Object.entries(fallbacks)
      .map(([group, to]) => `${group}: ${to ? to.join(', ') || 'none' : 'not told'}`)
      .join('; ')
  const serverOf = ({ setup: { server } }: RunFile) =>
    server && `${server.commit}${server.dirty ? '+dirty' : ''}, from ${server.from}`
  const rows: [string, (run: RunFile) => string][] = [
    ['Run', (run) => esc(run.runId)],
    ['Started', (run) => esc(run.startedAt)],
    ['Model under test', (run) => esc(run.setup.model)],
    ['Model that asked the questions', (run) => esc(run.setup.intakeModel)],
    [
      'What that model is, by LiteLLM',
      ({ setup: { intakeResolvesTo: to } }) =>
        kept(to && (to.join(', ') || 'nothing it lists')),
    ],
    ['Fallbacks in force', (run) => kept(fallbacksOf(run))],
    ['Our server', (run) => kept(serverOf(run))],
    ['Manifest', (run) => kept(run.setup.manifest)],
    ['Checker asked for', (run) => esc(run.setup.checker)],
    ['Answered as checker and persona', answered],
    ['Instructor (persona.ts)', (run) => kept(run.setup.personaSha)],
    ['Harness', (run) => esc(run.setup.harness)],
    ['Blueprint', (run) => esc(run.setup.blueprint)],
    ['Knowledge pack', (run) => esc(run.setup.packSha)],
    ['Checks', (run) => esc(run.setup.checksSha)],
  ]
  return section('setup', 'How each run was set up', byRun(runs, 'Setting', rows))
}

const STYLE = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1a1d21;--soft:#4d555e;--line:#c9ced6;--head:#f1f3f6;--link:#0b4fae;--good:#10612f;--bad:#a1161c;--maybe:#7a4a00}
@media (prefers-color-scheme:dark){:root{--bg:#14171a;--fg:#e8eaed;--soft:#b4bcc6;--line:#3c434c;--head:#20252b;--link:#8ab8ff;--good:#7ddb9c;--bad:#ff9d9d;--maybe:#f2c261}}
*{box-sizing:border-box}
body{margin:0 auto;max-width:72rem;padding:1rem;background:var(--bg);color:var(--fg);font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
a{color:var(--link)}
h1{font-size:1.6rem}
h2{font-size:1.3rem;border-bottom:2px solid var(--line);padding-bottom:.25rem;margin-top:2.5rem}
h3{font-size:1.1rem;margin-top:1.5rem}
h4{margin:1rem 0 .5rem}
.wide{overflow-x:auto}
table{border-collapse:collapse;margin:.5rem 0}
th,td{border:1px solid var(--line);padding:.35rem .6rem;text-align:left;vertical-align:top;overflow-wrap:break-word}
thead th{background:var(--head)}
tbody th{font-weight:600}
.big{font-size:1.5rem;font-weight:700}
.noise{font-weight:700}
.warning{border:2px solid var(--maybe);border-radius:.25rem;padding:.5rem .75rem;font-weight:600}
.state{border:1px solid currentColor;border-radius:.25rem;padding:0 .35rem;font-size:.85rem;white-space:nowrap;display:inline-block}
.works,.pass{color:var(--good)}
.broken,.unbuilt,.fail{color:var(--bad)}
.unclear,.void{color:var(--maybe)}
.kind{color:var(--soft);font-weight:400;font-size:.9rem}
.kind:only-child{display:block}
.evidence{white-space:pre-wrap;margin:.25rem 0}
ul.plain{list-style:none;padding:0;margin:.25rem 0}
article{border-top:4px solid var(--line);margin-top:2rem}
.why{font-weight:600}
dl{display:grid;grid-template-columns:repeat(auto-fill,minmax(17rem,1fr));gap:.25rem 1rem}
dt{display:inline;color:var(--soft)}
dt::after{content:":"}
dd{display:inline;margin:0}
summary{cursor:pointer;padding:.35rem 0}
.checks{width:100%;table-layout:fixed}
.checks thead th:nth-child(1){width:7rem}
.checks thead th:nth-child(2){width:30%}
.checks thead th:nth-child(4){width:11rem}
.checks tr:target{outline:3px solid var(--link)}
.shot{display:inline-block;margin:0 .25rem .25rem 0}
.shot img{width:9rem;height:6rem;object-fit:cover;object-position:top;border:1px solid var(--line);font-size:.75rem;overflow:hidden}
.back{font-size:.9rem}
@media (max-width:40rem){
.checks td.empty{display:none}
.wide th,.wide td{padding:.35rem .4rem}
.state{white-space:normal}
.checks,.checks tbody,.checks tr,.checks th,.checks td,.asked,.asked tbody,.asked tr,.asked th,.asked td{display:block;width:auto}
.checks thead,.asked thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.checks tr,.asked tr{border:1px solid var(--line);margin-bottom:.75rem}
.checks th,.checks td,.asked th,.asked td{border:0}
.checks td[data-label]:not([data-label="Result"])::before,.asked td::before{content:attr(data-label) ": ";display:block;color:var(--soft);font-size:.85rem}
}
`

const page = (body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>App benchmark report</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1 id="top">App benchmark report</h1>
${body}
</main>
</body>
</html>
`

/** Two runs checked differently measure different things. */
function refusal(runs: RunFile[]): string {
  return page(
    `<p class="noise">We do not set these side by side: these were not checked the same way.</p>${byRun(
      runs,
      'Setting',
      [
        ['Checker', (run) => esc(run.setup.checker)],
        ['Checks', (run) => esc(run.setup.checksSha)],
      ],
    )}<p>Make a report of each run on its own, or of runs that share both.</p>`,
  )
}

/** `dir` is the folder the page is saved in: screenshots are linked from there. */
export function report(runs: RunFile[], dir: string = process.cwd()): string {
  const differ = (key: 'checker' | 'checksSha') =>
    new Set(runs.map((run) => run.setup[key])).size > 1
  if (differ('checker') || differ('checksSha')) return refusal(runs)
  if (!runs.length) return page('<p>No run was given.</p>')

  const apps = place(runs)
  const many = runs.length > 1
  const order = Object.keys(REQUESTS)
  const sorted = [...apps].sort(
    (a, b) =>
      order.indexOf(a.app.request) - order.indexOf(b.app.request) ||
      a.app.run - b.app.run ||
      a.runAt - b.runAt,
  )
  return page(
    [
      headline(runs, sorted, many),
      safety(runs, sorted, many),
      unseen(sorted, many),
      requests(runs, sorted),
      checks(runs, sorted),
      made(runs, sorted, many),
      cost(runs),
      asking(runs),
      usability(runs),
      voided(sorted, many),
      section(
        'apps',
        'Every app',
        sorted.map((placed) => article(placed, many, dir)).join(''),
      ),
      setups(runs),
    ].join('\n'),
  )
}
