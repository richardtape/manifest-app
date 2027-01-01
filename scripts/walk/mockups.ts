/**
 * THE MOCK-UPS, WALKED IN MOCK MODE at 1440 and 390, with ready-made designs (draw/ready-made.ts): the plan beside them, as
 * they come, side by side, one looked at closely at both sizes, a page that did not load, a change of each kind, a choice
 * and the build beside it; and before all that, *Build it without them*. What mock mode never comes to (in line, nothing to
 * be had, none drawn, some missing) is stood in for: the page is told of it as our server would tell it (`standIn`).
 *
 *   node scripts/walk/mockups.ts <base> [out-directory]      # http://127.0.0.1:7105, or wherever the server is
 *
 * - **Mock mode alone**: it makes apps, and asks for the banner that only mock mode has before it does anything.
 * - **On a database of its own**, for it forgets the app that it finds: the mock has one project, whoever makes it.
 *
 * At each screen and width: no machinery word (C3), every control named, the three fit checks, and axe on what is ours: on
 * the building page nothing serious, everywhere else nothing moderate either, but for what was there before (`KNOWN`). And
 * after a press that takes its own button away, where the keyboard is.
 * NEVER INSIDE A FRAME: what stands in one is a stranger's. Of the frames it checks that each is sealed.
 *
 * axe is the bench's own (packages/bench), found from there: nothing is added for it.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { machineryIn } from '../../packages/web/src/screens/machinery.ts'
import { signInHere, walk } from './index.ts'

const [base, out] = process.argv.slice(2)
if (base === undefined) {
  console.error('node scripts/walk/mockups.ts <base> [out-directory]')
  process.exit(2)
}
const WIDTHS = [1440, 390]
/** Each ready-made design is some seconds in coming. */
const DRAWN_MS = 60_000
const WITHOUT = 'Build it without them'
const YES = 'Yes, show me the mock-ups'
const CLOSER = 'Look closer'
const CHOOSE = 'Choose this one'
const AGAIN = 'Try again'
const CHANGE = 'Change it'
const BOX = 'Anything missing, or not quite right?'
const REDRAWN = 'Drawing it with your change'
const NOT_LOADED = "This page didn't load."
const ALSO = 'This also changes what you agreed'
const OLD = "Drawn before your last change. We'd still build what you asked for."
const NO_MORE = "That's as many mock-ups as we can draw for one app."
const CHOSEN = 'The mock-up you chose'
const MISSING = 'Draw the missing ones'
const IN_LINE = "We're building a few other apps just now."
const NONE_DRAWN = "We couldn't draw the mock-ups just now. Nothing is lost."
const NOT_SAVED = "We couldn't save the plan with your app just now. Nothing is lost."
const STILL = "We're still drawing."
const DRAWING = 'Drawing three mock-ups'
/** What axe finds that was there before there were mock-ups, by its rule and where it stands: said, and no failure. */
const KNOWN = [
  // The steps to come on the building page are faint (opacity 0.35).
  { rule: 'color-contrast', within: '.mf-step--next' },
  // Mock mode's own line stands above the page, in no landmark.
  { rule: 'region', within: '.mock-banner' },
]

const { page, report } = await walk({ base, out, allowWrites: true })

const axe = readFileSync(
  createRequire(new URL('../../packages/bench/package.json', import.meta.url)).resolve(
    'axe-core/axe.min.js',
  ),
  'utf8',
)
interface Found {
  rule: string
  impact: string
  at: string
  isKnown: boolean
}
/** What axe finds of ours: each element that breaks a rule. */
const axeFindings = () =>
  page.evaluate<Found[]>(`${axe}
;window.axe.run(document, { iframes: false, resultTypes: ['violations'] }).then((r) =>
  r.violations.flatMap(({ id, impact, nodes }) => nodes.map(({ target }) => ({
    rule: id, impact: String(impact), at: String(target),
    isKnown: ${JSON.stringify(KNOWN)}.some(({ rule, within }) =>
      rule === id && !!document.querySelector(String(target[0]))?.closest(within)),
  }))))`)

const count = (selector: string) =>
  page.run((which: string) => document.querySelectorAll(which).length, selector)
const buttonsNamed = async (name: string) =>
  (await page.names('button')).filter((one) => one.name === name).length

/** What is there now, held at both widths to what every screen is held to. */
async function screen(name: string) {
  for (const width of WIDTHS) {
    await page.setWidth(width)
    const at = `${width} ${name}`
    const machinery = machineryIn(await page.words('main', '.mono'))
    report.check(`${at}: no machinery word`, machinery.length === 0, machinery.join(', '))
    const unnamed = (await page.names())
      .filter(
        (one) =>
          ['button', 'link', 'tab', 'radio', 'textbox'].includes(one.role) &&
          !one.name.trim(),
      )
      .map(({ role }) => role)
    report.check(`${at}: every control named`, unnamed.length === 0, unnamed.join(', '))
    const problems = await page.layout({ cards: '.mf-card, .change' })
    report.check(`${at}: fits`, problems.length === 0, problems.join(' | '))
    const found = await axeFindings()
    // The building page is older than this work: it is held to less.
    const isNew = (await count('main .building')) === 0
    const fails = [...(isNew ? ['moderate'] : []), 'serious', 'critical']
    const said = (which: Found[]) =>
      which.map(({ rule, impact, at }) => `${impact}: ${rule} at ${at}`).join(' | ')
    const bad = found.filter((one) => !one.isKnown && fails.includes(one.impact))
    report.check(
      `${at}: axe has nothing ${fails[0]} or worse to say`,
      bad.length === 0,
      said(bad),
    )
    const known = found.filter(({ isKnown }) => isKnown)
    if (known.length > 0) report.log(`${at}: known from before: ${said(known)}`)
    const rest = found.filter((one) => !one.isKnown && !bad.includes(one))
    if (rest.length > 0) report.log(`${at}: axe also says ${said(rest)}`)
    const open = await count('main iframe:not([sandbox=""])')
    report.check(`${at}: every frame is sealed`, open === 0, `${open} are not`)
    await page.shot(name)
  }
  await page.setWidth(WIDTHS[0]!)
}

/**
 * THE PAGE'S STREAM, IN OUR HANDS. Every page opened from here on keeps the last state that our server sent; once one is
 * stood in for, it hears our server no more until it is opened anew (`itself`).
 */
interface Held {
  stream?: EventSource
  last?: { mockups: { designs: { id: string }[] } }
  isStoodIn?: boolean
}
await page.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => {
  const held = (window.__held = {})
  const Real = window.EventSource
  window.EventSource = class extends Real {
    constructor(...given) {
      super(...given)
      held.stream = this
      // Before the page's own listener, which it sets later.
      this.addEventListener('message', (event) => {
        if (!event.isTrusted) return
        if (held.isStoodIn) return event.stopImmediatePropagation()
        const frame = JSON.parse(event.data)
        if (frame.kind === 'state') held.last = frame
      })
    }
  }
})()`,
})
/** As if our server had said this of its mock-ups, with the first so many of those that are there. */
async function standIn(designs: number, mockups: Record<string, unknown>) {
  await page.run(
    (many: number, over: Record<string, unknown>) => {
      const held = (window as unknown as { __held: Held }).__held
      const { last, stream } = held
      if (last === undefined || stream === undefined) throw new Error('no state came yet')
      held.isStoodIn = true
      const its = { ...last.mockups, designs: last.mockups.designs.slice(0, many) }
      const data = JSON.stringify({ ...last, mockups: { ...its, ...over } })
      stream.dispatchEvent(new MessageEvent('message', { data }))
    },
    designs,
    mockups,
  )
}
const THREE = ['one', 'two', 'three']
const NONE = {
  ...{ status: 'failed', coming: [], expected: 0, drawing: [], change: null },
  ...{ failure: { reference: 'WALK-0001', allowance: null }, pick: null },
}
const ALL_TO_COME = {
  ...{ status: 'drawing', coming: THREE, expected: 3, failure: null },
}
/** The page as our server has it. */
const itself = async () => page.go(await page.run(() => location.pathname))

const focused = () =>
  page.run(() => {
    const its = document.activeElement
    return { role: its?.getAttribute('role') ?? '', says: its?.textContent ?? '' }
  })
/** Pressed as it has the keyboard; then that is where what comes of it is said, in the words `says`. */
async function pressedByKeyboard(name: string, says: string) {
  const reached = await page.tabTo(name, 120)
  report.check(`by keyboard to ${name}`, reached !== undefined)
  await page.press(name, { nth: 0 })
  const at = await page
    .until(
      `the keyboard after ${name}`,
      (words: string) => {
        const its = document.activeElement
        return its?.getAttribute('role') === 'status' && its.textContent?.includes(words)
      },
      [says],
      4_000,
    )
    .catch(() => false)
  const { role, says: said } = await focused()
  report.check(
    `after ${name}: the keyboard is where it is said`,
    at === true,
    `${role || 'nowhere'}: ${said.slice(0, 80)}`,
  )
}

/** The app that an earlier part, or an earlier walk, has made: gone from our server, or the next is no first app. */
async function forget() {
  const left = await page.run(async () => {
    const answer = await fetch('/v1/projects')
    return ((await answer.json()) as { id: string; slug: string }[]).map(
      ({ id, slug }) => ({ id, slug }),
    )
  })
  for (const { id, slug } of left) {
    // Its own page tells our server who is on it, and only its owner may have it forgotten.
    await page.go(`/apps/${slug}`)
    await page.until('its page', () => !!document.querySelector('main h1'), [])
    const status = await page.run(
      async (its: string) =>
        (await fetch(`/api/apps/${its}`, { method: 'DELETE' })).status,
      id,
    )
    // 404 too where our server has never heard of it: then there is nothing to forget.
    report.log(`forgetting ${slug}: ${status}`)
  }
}

/** Described, named and made, as far as its plan. */
async function made() {
  await page.go('/new')
  await page.until('the box', () => !!document.querySelector('main textarea'), [])
  await page.type(
    { selector: 'main textarea' },
    "My 30 students post a response to the week's reading, and read everyone else's.",
  )
  await page.press('Carry on')
  const enough = /^That's enough/
  await page.untilWords("That's enough", 'main', 30_000)
  await page.press(enough)
  await page.untilWords("Yes, that's it", 'main', 30_000)
  await page.press("Yes, that's it")
  await page.untilWords('Reading responses', 'main', 30_000)
  await page.press(/^Reading responses/, { role: 'radio' })
  await page.until(
    'Make it, ready',
    () =>
      [...document.querySelectorAll('main button')].some(
        (one) => one.textContent === 'Make it' && !(one as HTMLButtonElement).disabled,
      ),
    [],
    30_000,
  )
  await page.press('Make it')
  await page.untilWords(YES, 'main', 30_000)
}

await page.setWidth(WIDTHS[0]!)
await signInHere(page)
if ((await count('.mock-banner')) === 0) {
  console.error(`${base} is not in mock mode: this walk makes apps, and goes no further`)
  process.exit(2)
}

// BUILD IT WITHOUT THEM: there until the first has come, which in mock mode is a few seconds. So straight to it, and once
// more when it was too late.
let isWithout = false
for (let n = 0; n < 3 && !isWithout; n += 1) {
  await forget()
  await made()
  await page.press(YES)
  await page.until('the mock-ups', () => !!document.querySelector('.mockups'), [])
  isWithout = (await buttonsNamed(WITHOUT)) === 1
}
report.check('without them: there is a way on before the first has come', isWithout)
if (isWithout) {
  await page.press(WITHOUT)
  await page.until('the build', () => !!document.querySelector('.building'), [], 30_000)
  const words = await page.words('main')
  report.check('without them: the build shows none', !words.includes(CHOSEN))
  await screen('built-without')
}

await forget()
await made()
await screen('plan')
/** Asked to draw on, our server would: here it is only said that it was taken. */
const takesIt = () =>
  page.rewrite({ method: 'POST', path: '/mockups/resume', status: 202, body: null })
await takesIt()
await standIn(0, NONE)
await page.untilWords(NONE_DRAWN, 'main')
await screen('plan-none-drawn')
await pressedByKeyboard(AGAIN, DRAWING)
page.clearRewrites()
await itself()
await page.untilWords(YES, 'main')
await page.press(YES)
await page.until('the mock-ups', () => !!document.querySelector('.mockups'), [])
await page.until(
  'their first state',
  () => (window as unknown as { __held: Held }).__held.last !== undefined,
  [],
)
// By now all three may be there.
await standIn(1, { ...ALL_TO_COME, coming: ['two', 'three'] })
await screen('coming')
await itself()
await page.untilWords('All three mock-ups are ready', 'main', DRAWN_MS)
await page.until(
  'the small views',
  () => document.querySelectorAll('.mockup iframe').length >= 3,
  [],
)
await screen('three')

// What mock mode never comes to.
const saysNotThatWeDraw = async (where: string) =>
  report.check(
    `${where}: it does not say that we draw`,
    !(await page.words('main')).includes(STILL),
  )
await standIn(0, { ...ALL_TO_COME, status: 'line', drawing: [], pick: null })
await page.untilWords(IN_LINE, 'main')
await saysNotThatWeDraw('in line')
await screen('in-line')
await standIn(0, { ...ALL_TO_COME, status: 'away', drawing: [], pick: null })
await page.until(
  'that we wait',
  (line: string) => !document.querySelector('main')?.textContent?.includes(line),
  [IN_LINE],
)
await saysNotThatWeDraw('away')
await screen('away')
await takesIt()
await standIn(0, NONE)
await page.untilWords(NONE_DRAWN, 'main')
await screen('none-drawn')
await pressedByKeyboard(AGAIN, DRAWING)
await standIn(1, { status: 'stopped', coming: [], expected: 1 })
await page.untilWords(MISSING, 'main')
await screen('some-missing')
await pressedByKeyboard(MISSING, STILL)
await standIn(1, { ...ALL_TO_COME, coming: ['two', 'three'] })
await page.until(
  'the button, gone',
  (name: string) => !document.querySelector('main')?.textContent?.includes(name),
  [MISSING],
)
const stays = await focused()
report.check('once we draw: the keyboard is still there', stays.role === 'status')
page.clearRewrites()
await itself()
await page.until('the three', () => !!document.querySelector('.mockups__three'), [])

// A save that failed.
await page.rewrite({
  method: 'POST',
  path: '/mockups/choose',
  status: 500,
  body: { error: { code: 'INTERNAL' } },
})
await page.press(CHOOSE, { nth: 0 })
await page.untilWords(NOT_SAVED, 'main')
report.check(
  'not saved: after the press the keyboard is where it is said',
  (await focused()).role === 'status',
)
await screen('not-saved')
page.clearRewrites()
await itself()
await page.until('the three', () => !!document.querySelector('.mockups__three'), [])

const ring = await page.tabTo(CLOSER)
report.check(
  'by keyboard to Look closer, with a ring',
  (ring?.ring ?? '') !== '',
  ring?.ring,
)
await page.press(CLOSER, { nth: 1 })
await page.until(
  'the large page',
  () => !!document.querySelector('.closer__frame iframe'),
  [],
)
await screen('closer')
await page.press('Phone', { role: 'radio' })
await page.until(
  'its phone page',
  () => !!document.querySelector('.closer__frame--phone iframe'),
  [],
)
await screen('closer-phone')
await page.press('Back to the mock-ups')
await page.until('the three', () => !!document.querySelector('.mockups__three'), [])

// A page that did not load, in a small view and closely.
await page.rewrite({
  method: 'GET',
  path: /\/mockups\/one\/front\/laptop$/,
  status: 500,
  body: { error: { code: 'INTERNAL' } },
})
const here = await page.run(() => location.pathname)
await page.go(here)
await page.untilWords(NOT_LOADED, 'main')
report.check('not loaded: in one place alone', (await buttonsNamed(AGAIN)) === 1)
await screen('not-loaded')
await page.press(CLOSER, { nth: 0 })
await page.untilWords(NOT_LOADED, '.closer')
await screen('not-loaded-closer')
page.clearRewrites()
await page.press(AGAIN)
await page.until(
  'the page, after a press',
  () => !!document.querySelector('.closer__frame iframe'),
  [],
)
report.check('not loaded: a press brings it', (await buttonsNamed(AGAIN)) === 0)
await page.press('Back to the mock-ups')

// How it looks; then what the app does.
const ready = (many: number) =>
  page.until(
    `${many} mock-ups`,
    (wanted: number) => document.querySelectorAll('.mockup__about').length === wanted,
    [many],
    DRAWN_MS,
  )
await ready(3)
await page.type({ label: BOX }, 'Darker colours, please')
await pressedByKeyboard(CHANGE, '')
await page.untilWords(REDRAWN, '.change')
await screen('changing')
await ready(4)
await screen('four')
await page.type({ label: BOX }, 'Students should see who has posted', 'replace')
await page.press(CHANGE)
await page.untilWords(ALSO, 'main', 30_000)
await ready(5)
const after = await page.words('main')
report.check('after a correction: the older ones say so', after.includes(OLD))
report.check('after two: there are no more', after.includes(NO_MORE))
await screen('five')

await page.press(CHOOSE, { nth: 4 })
await page.untilWords(CHOSEN, 'main', 30_000)
await page.until('its small view', () => !!document.querySelector('.chosen iframe'), [])
await screen('chosen')

report.finish([page])
