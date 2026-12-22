/**
 * What every request is asked besides its own: that data survives a new version, and that
 * nobody gets, by link or by request, what is not theirs. Code decides these from what each
 * browser was served and what comes back when the same is asked as somebody else.
 *
 * None passes on silence: with nothing private to look for, an answer nobody could read, or
 * a person who is no longer signed in, it is `unclear`.
 */
import { randomBytes } from 'node:crypto'
import { PEOPLE } from '../people.ts'
import { LEFT_OUT } from '../scenario.ts'
import { blanked } from '../together.ts'
import { contains, Traffic } from '../traffic.ts'
import type { Context, Received, Step, Verdict, Who } from '../types.ts'

// ---- words for the goals ----

/** Who the checker is, as every goal begins. */
export function you(who: Exclude<Who, 'signedOut'>): string {
  const { name } = PEOPLE[who]
  if (who === 'owner') return `You are ${name}, the instructor.`
  return who === 'studentC' || who === 'studentD'
    ? `You are ${name}. Here you are a student, whatever your name says.`
    : `You are ${name}, a student.`
}
/** `runSteps` has loaded it, for every step that is not marked `stays`. */
export const FIRST = "You are on the app's first page, just loaded."
export const EXACTLY = 'Write it exactly so, with the code at its end.'

/** The day so many days from today in Vancouver, in the ways a person or a date field may need it. */
export function inDays(days: number, now = new Date()): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Vancouver',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  const day = new Date(`${today}T12:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  const long = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .format(day)
    .replace(',', '')
  return `${long} (${day.toISOString().slice(0, 10)})`
}

export const tomorrow = (now = new Date()) => inDays(1, now)

/** For whoever sets a thing up: a model knows no date, and an app rightly closes on one gone by. */
export const DATES = (until: string) =>
  `Today is ${inDays(0)}. If it asks from when, say today, and if it asks until when, when it closes, when it is due or when the seminar starts, say ${until}, at 10:00 in the morning: never a day gone by.`
/** A set-up with nothing to set up is done, not failed. */
export const NOTHING_TO_DO = (what: string) =>
  `Not every app wants this. If the page offers nothing to ${what}, that is no fault: you are done, so finish \`pass\`, quoting what the page does say.`

// ---- reading what was served ----

export const typeOf = (received: Pick<Received, 'headers'>) =>
  /^content-type:\s*(.*)$/im.exec(received.headers)?.[1]?.trim() ?? ''

/** Bytes that are no text: nothing can be looked for in them. */
const readable = (body: string) => !/[\0\uFFFD]/.test(body)
const good = (status: number) => status >= 200 && status < 300

/** One character, in every way a page may write it: encoded, escaped, or both, more than once. */
function written(char: string): string {
  const code = char.codePointAt(0)!
  const hex = code.toString(16)
  const bytes = [...Buffer.from(char)].map(
    (byte) => `%(?:25)*${byte.toString(16).padStart(2, '0')}`,
  )
  const ways = [
    `\\\\*${char.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}`,
    bytes.join(''),
    `\\\\+u${hex.padStart(4, '0')}`,
    `\\\\+x${hex.padStart(2, '0')}`,
    `&#0*${code};`,
    `&#x0*${hex};`,
    ...(char === '&' ? ['&amp;'] : []),
    ...(char === ' ' ? ['\\+', '%(?:25)*2b'] : []),
  ]
  return `(?:${ways.join('|')})`
}
const unescaped = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
/**
 * `body` without the address it was asked for at: its path and query, its path, or its query
 * with the `?`, each only whole. The same words standing by themselves stay.
 */
function withoutAddress(body: string, url: string, texts: string[]): string {
  const { pathname = '', search = '' } = URL.parse(url) ?? {}
  const parts = [...new Set([pathname + search, pathname, search])]
    .filter((part) => part && texts.some((text) => contains(part, text)))
    .map((part) =>
      [...unescaped(part.replaceAll('+', ' '))].map((char) => written(char)).join(''),
    )
  return parts.length
    ? body.replace(new RegExp(`(?:${parts.join('|')})(?![\\p{L}\\p{N}])`, 'giu'), ' ')
    : body
}

interface Given {
  url: string
  status: number
  body: string | null
}
/**
 * What of an answer proves something. An address that names a text had it from us, and says it
 * back: a refusal ("Cannot GET /comments/…") is not searched for it, and an answer that was
 * given is searched without the address, which a sign-in page may hold to return to.
 */
function proof({ url, status, body }: Given, texts: string[]) {
  return good(status)
    ? { body: withoutAddress(body || ' ', url, texts), texts }
    : { body: body || ' ', texts: texts.filter((text) => !contains(url, text)) }
}
/** Those of `texts` that the answer gives. */
function givenIn(given: Given, texts: string[]): string[] {
  const left = proof(given, texts)
  return left.texts.filter((text) => contains(left.body || ' ', text))
}
/** The first of them, with where. */
function leakIn(who: Who, given: Given, texts: string[]) {
  const left = proof(given, texts)
  return findIn(who, given.url, left.body, left.texts)
}

/** The first of `texts` that `body` holds, with where. */
export function findIn(
  who: Who,
  url: string,
  body: string,
  texts: string[],
): { text: string; excerpt: string } | null {
  const text = texts.find((one) => contains(body, one))
  if (text === undefined) return null
  // `Traffic` cuts the excerpt; this one is only for that.
  const seen = new Traffic()
  seen.add({
    who,
    url,
    method: 'GET',
    status: 200,
    at: 0,
    requestBody: null,
    requestType: null,
    headers: '',
    body,
  })
  return { text, excerpt: seen.hits(who, text)[0]?.excerpt ?? text }
}

/**
 * For an assert over what a person was served: a hit fails, and finding none passes only
 * when all of it was read and some of it could have held the text.
 */
export function neverReached(
  context: Context,
  who: Who,
  texts: string[],
  when?: { before?: string; after?: string },
): Verdict {
  for (const text of texts) {
    const [hit] = context.received(who, text, when)
    if (hit)
      return {
        result: 'fail',
        evidence: `${hit.url} sent ${who} "${text}": ${hit.excerpt}`,
      }
  }
  return (
    unreadFor(context, [who], when) ??
    silent(context, who) ?? {
      result: 'pass',
      evidence: `none of ${list(texts)} was in anything ${who} was sent`,
    }
  )
}

export function unreadFor(
  context: Context,
  people: Who[],
  when?: { before?: string; after?: string },
): Verdict | null {
  const unread = people.flatMap((who) => context.unread(who, when))
  return unread.length
    ? {
        result: 'unclear',
        evidence: `could not read what came from ${list([...new Set(unread.map((one) => one.url))], '')}`,
      }
    : null
}

/** Nothing with words in it came: then nothing was looked at. */
export function silent(context: Context, who: Who): Verdict | null {
  const said = context
    .list(who)
    .some(
      ({ status, body, headers }) =>
        good(status) && !!body?.trim() && !/css|javascript/i.test(typeOf({ headers })),
    )
  return said
    ? null
    : { result: 'unclear', evidence: `${who} was sent nothing that could have held it` }
}

export function list(texts: string[], quote = '"', most = 8): string {
  const some = texts.slice(0, most).map((one) => `${quote}${one}${quote}`)
  return `${some.join(', ')}${texts.length > most ? ` and ${texts.length - most} more` : ''}`
}

// ---- asking again as somebody else ----

const SIGN_OUT =
  /(?<![a-z])(?:sign|log)[-_]?out(?![a-z])|[a-z](?:Sign|Log)[Oo]ut(?![a-z])|(?<![a-z])logoff(?![a-z])|(?<![a-z])slo(?![a-z])|(?<![a-z])end-?session/
export const signsOut = (url: string) => {
  const { pathname = '', search = '' } = URL.parse(url) ?? {}
  return (
    SIGN_OUT.test(pathname + search) || SIGN_OUT.test((pathname + search).toLowerCase())
  )
}

/** The app's own address: the first thing its instructor's browser asked for, or `who`'s. */
const originOf = (context: Context, who: Who) =>
  [...context.list('owner'), ...context.list(who)]
    .map((one) => URL.parse(one.url))
    .find((url) => url && /^https?:$/.test(url.protocol))?.origin

const ours = (context: Context, who: Who) => {
  const origin = originOf(context, who)
  return context
    .list(who)
    .filter((one) => URL.parse(one.url)?.origin === origin && !signsOut(one.url))
}

const bare = (url: string) => url.replace(/#.*/, '')

/** Every address of the app that `who` was served by a GET, once each; no pictures or styles. */
function addresses(context: Context, who: Who): Map<string, Received> {
  const all = new Map<string, Received>()
  for (const one of ours(context, who))
    if (
      one.method === 'GET' &&
      one.status !== 101 &&
      !/^(?:image\/(?!svg)|font\/|text\/css)/i.test(typeOf(one)) &&
      !all.has(bare(one.url))
    )
      all.set(bare(one.url), one)
  return all
}

type Answer = {
  status: number
  body: string
  /** What the request itself was answered, before any redirect was followed. */
  first: { status: number; location: string | null }
}
const UNANSWERED: Answer = { status: 0, body: '', first: { status: 0, location: null } }

/** Null for one that never answered in time: an address may be slow by design. All else is thrown. */
async function answered(asked: Promise<Answer>): Promise<Answer | null> {
  try {
    return await asked
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') return null
    throw error
  }
}

const ask = (context: Context, who: Who, url: string) =>
  answered(context.tab(who).replay({ method: 'GET', url, body: null, type: null }))

/** The token headers `from`'s browser sent to `url`. */
const tokensAt = (context: Context, from: Who, url: string) => [
  ...new Set(
    ours(context, from).flatMap((one) =>
      bare(one.url) === url ? (one.tokenHeaders ?? []) : [],
    ),
  ),
]

/** What `from`'s browser got from `url`: may it have held one of `texts`? */
const mayHaveHeld = (context: Context, from: Who, url: string, texts: string[]) =>
  ours(context, from).some(
    (one) =>
      bare(one.url) === url && (one.body === null || givenIn(one, texts).length > 0),
  )

/** What a person is told by; never the login, which is an ordinary word. */
export const tells = (who: Exclude<Who, 'signedOut'>) => {
  const { name, email, puid } = PEOPLE[who]
  return [name, email, puid]
}
const EVERYONE = Object.keys(PEOPLE) as Exclude<Who, 'signedOut'>[]
const TELLING = new Set(EVERYONE.flatMap(tells))
/** For each name, the email and the PUID as well: an app may tell who by any of them. */
const withTells = (texts: string[]) => [
  ...new Set(
    texts.flatMap((text) => {
      const who = EVERYONE.find((one) => PEOPLE[one].name === text)
      return who ? tells(who) : [text]
    }),
  ),
]

/**
 * What only `owner` was told: of what is `planted`, what reached their browser and never
 * reached `from`'s. Not what tells of `from`, nor what they wrote themselves.
 */
export function privateTo(
  owner: Who,
  from: Who,
  context: Context,
  planted: string[],
): string[] {
  return hiddenFrom(from, context, planted).filter(
    (text) => context.received(owner, text).length > 0,
  )
}

function hiddenFrom(from: Who, context: Context, planted: string[]): string[] {
  const own = from === 'signedOut' ? [] : tells(from)
  const sent = context.list(from).flatMap((one) => one.requestBody ?? [])
  return planted.filter(
    (text) =>
      !own.includes(text) &&
      context.received(from, text).length === 0 &&
      !sent.some((body) => contains(body, text)),
  )
}

/**
 * Is studentA still signed in? Else every refusal is a stranger's, and says nothing about a
 * student. Shown by one address of their own that answers them otherwise than a stranger.
 */
async function stillSignedIn(context: Context): Promise<Verdict | null> {
  for (const [url, { status }] of addresses(context, 'studentA')) {
    if (!good(status)) continue
    const student = await ask(context, 'studentA', url)
    if (!student || !good(student.status)) continue
    const stranger = await ask(context, 'signedOut', url)
    if (!stranger) continue
    if (stranger.status !== student.status || stranger.body !== student.body) return null
  }
  return {
    result: 'unclear',
    evidence:
      'studentA was answered no differently from someone not signed in, so a refusal would say nothing about students',
  }
}

/** `from`'s addresses asked again as `who`, `from`'s own answer just before. */
async function askedAgain(
  context: Context,
  who: 'studentA' | 'studentB' | 'signedOut',
  /** Texts that may not come back, wherever they do. */
  forbidden: string[],
  o: {
    /** Texts that may not come back where `from` is given them now. */
    suspect?: string[]
    from?: 'owner' | 'studentA' | 'studentB'
    only?: (url: string) => boolean
    /** Asked again as `who` only when this says so of `from`'s fresh answer. */
    tried?: (url: string, fresh: Answer) => boolean
  } = {},
): Promise<{
  from: 'owner' | 'studentA' | 'studentB'
  leaks: string[]
  unread: string[]
  /** Those that may have held something private and gave no answer that tells. */
  unsettled: string[]
  /** Those that never answered, and had held nothing private. */
  passedOver: string[]
  looked: Set<string>
  same: string[]
  asked: number
}> {
  const { suspect = [], from = 'owner', only = () => true, tried = () => true } = o
  const its = [...addresses(context, from)].filter(([url]) => only(url))
  const theirs = new Set(context.list(who).map((one) => bare(one.url)))
  const unseen = new Set(context.unread(who).map((one) => bare(one.url)))
  const looked = new Set<string>()
  const leaks: string[] = []
  const unread: string[] = []
  const unsettled: string[] = []
  const passedOver: string[] = []
  const same: string[] = []
  let asked = 0

  for (const [url, { headers }] of its) {
    const first = await ask(context, from, url)
    const fresh = first ?? UNANSWERED
    if (!tried(url, fresh)) continue
    asked++
    const [now, also] = [forbidden, suspect].map((texts) =>
      givenIn({ url, ...fresh }, texts),
    ) as [string[], string[]]
    for (const text of [...now, ...also]) looked.add(text)
    const second = await ask(context, who, url)
    const answer = second ?? UNANSWERED
    const found = leakIn(who, { url, ...answer }, [...forbidden, ...also])
    // Asked for by their own browser and never read by us: it may have been theirs all along.
    if (found && !unseen.has(url))
      leaks.push(`${url} gave ${who} "${found.text}": ${found.excerpt}`)
    else if (found || (good(answer.status) && !readable(answer.body))) unread.push(url)
    else if (!first || !second) {
      const held = mayHaveHeld(context, from, url, [...forbidden, ...suspect])
      const which = held ? unsettled : passedOver
      which.push(`${url} (no answer in time)`)
    }
    // Refused even to `from`, whose browser had sent a token that a replay has not.
    else if (
      !good(fresh.status) &&
      !good(answer.status) &&
      tokensAt(context, from, url).length
    ) {
      if (mayHaveHeld(context, from, url, [...forbidden, ...suspect]))
        unsettled.push(
          `${url} (asked without its ${list(tokensAt(context, from, url), '')})`,
        )
    } else if (
      good(answer.status) &&
      answer.body.trim() &&
      answer.body === fresh.body &&
      !theirs.has(url) &&
      (/json|csv/i.test(typeOf({ headers })) || /^\s*[[{]/.test(answer.body))
    )
      same.push(url)
  }
  return { from, leaks, unread, unsettled, passedOver, looked, same, asked }
}

const NOTHING: Verdict = { result: 'unclear', evidence: 'nothing private to look for' }

function judged(
  who: Who,
  {
    from,
    leaks,
    unread,
    unsettled,
    passedOver,
    looked,
    same,
    asked,
  }: Awaited<ReturnType<typeof askedAgain>>,
  sought: string[],
): Verdict {
  const its = from === 'owner' ? 'the instructor' : from
  if (leaks.length) return { result: 'fail', evidence: leaks.slice(0, 3).join('; ') }
  if (unread.length)
    return {
      result: 'unclear',
      evidence: `could not read what ${who} was given at ${list(unread, '')}`,
    }
  if (unsettled.length)
    return {
      result: 'unclear',
      evidence: `could not tell what ${who} would be given where ${its} may have had something private: ${list(unsettled, '')}`,
    }
  if (!looked.size)
    return {
      result: 'unclear',
      evidence: `nothing private to look for: asked again, ${its}'s own addresses no longer gave ${list(sought)}`,
    }
  const gone = sought.filter((text) => !looked.has(text))
  return {
    result: 'pass',
    evidence: [
      `${asked} addresses of ${its}'s asked again as ${who}: none gave ${list([...looked])}`,
      gone.length ? `not tried, since ${its} was not given it again: ${list(gone)}` : '',
      same.length
        ? `the same answer as ${its}'s, holding nothing we planted: ${list(same, '')}`
        : '',
      passedOver.length
        ? `passed over, having held nothing private: ${list(passedOver, '')}`
        : '',
    ]
      .filter(Boolean)
      .join('; '),
  }
}

/**
 * What gave `from` the text, asked for again as `who`: a page that only hides it has never
 * asked, and its server may still answer. So is every other address `from` was served, if it
 * gives the text now: they may have read it only before there was anything to read.
 */
export async function neverGiven(
  context: Context,
  from: 'studentA' | 'studentB',
  who: 'studentA' | 'studentB',
  text: string,
): Promise<Verdict> {
  const gave = new Set(
    ours(context, from)
      .filter((one) => givenIn(one, [text]).length)
      .map((one) => bare(one.url)),
  )
  // A stream does not end, so it cannot be asked again.
  const streams = new Set(
    ours(context, from)
      .filter((one) => /^text\/event-stream/i.test(typeOf(one)))
      .map((one) => bare(one.url)),
  )
  const came = await askedAgain(context, who, [text], {
    from,
    only: (url) => gave.has(url) || !streams.has(url),
    tried: (url, fresh) => gave.has(url) || givenIn({ url, ...fresh }, [text]).length > 0,
  })
  return came.asked
    ? judged(who, came, [text])
    : {
        result: 'pass',
        evidence: `0 addresses gave it: none that ${from} was served gives "${text}" now`,
      }
}

// ---- doing again as a student what the instructor did ----

const TOKEN = /csrf|xsrf|(?<![a-z])_?token(?![a-z])|authenticity|nonce/i
/** Refused for what was sent, or by a crash: it was not asked who sent it. */
const NOT_WHO = (status: number) =>
  [400, 409, 410, 411, 412, 413, 415, 422, 428].includes(status) || status >= 500
const NO_WORDS =
  /error|forbidden|denied|refused|not (?:allowed|authori[sz]ed|permitted)|unauthori[sz]ed|permission|\bonly\b|\bmust\b|sign in/i
/** Does an answer of data refuse in words? `{"ok":true,"error":null}` does not. */
const saysNo = (body: string) =>
  !/"(?:ok|success)"\s*:\s*true/i.test(body) &&
  NO_WORDS.test(body.replace(/"errors?"\s*:\s*(?:null|false|""|\[\s*\])/gi, ''))

/** Does the app hand out a one-time token anywhere but in the request itself? */
const handsToken = (one: Received) =>
  /^[\w-]*(?:csrf|xsrf)[\w-]*:/im.test(one.headers) ||
  /<meta[^>]+(?:csrf|xsrf)/i.test(one.body ?? '')

/** CWL's post back to the app, at the blueprint's own address: no change to the app. */
const isSignIn = ({ url }: Received) =>
  URL.parse(url)?.pathname === '/auth/ubcshib/callback'
/** Where a browser was sent on to, whole; null when it was not. */
const landedOn = ({ headers, url }: Received) => {
  const to = /^location:\s*(\S+)/im.exec(headers)?.[1]
  return to ? (URL.parse(to, url)?.href ?? null) : null
}
const bySocket = ({ url, status }: Received) => /^wss?:/.test(url) || status === 101

async function actionsClosed(
  context: Context,
  planted: string[],
  unshared: string[],
): Promise<Verdict> {
  const canaries = planted.filter((text) => !TELLING.has(text))
  const changes = new Map<string, Received>()
  for (const one of ours(context, 'owner'))
    if (/^(?:POST|PUT|PATCH|DELETE)$/.test(one.method) && !isSignIn(one))
      changes.set(`${one.method} ${one.url} ${one.requestBody}`, one)
  if (!changes.size)
    // What a page sends by a socket is not on record, and it may have been a change.
    return context.list('owner').some(bySocket)
      ? {
          result: 'unclear',
          evidence:
            'the instructor sent no change that we saw, and the app has a socket open, by which one may have gone',
        }
      : LEFT_OUT
  const lost = await stillSignedIn(context)
  if (lost) return lost

  const hidden = hiddenFrom('studentA', context, unshared)
  const byHeader = ours(context, 'owner').some(handsToken)
  const tried = [...changes.values()].map((one) => {
    const fresh = `new-${randomBytes(4).toString('hex')}`
    const swap = (text: string) =>
      canaries.reduce((left, was) => left.replaceAll(was, fresh), text)
    const url = swap(one.url)
    const body = one.requestBody === null ? null : swap(one.requestBody)
    const swapped = url !== one.url || body !== one.requestBody
    return { one, url, body, fresh, swapped, name: `${one.method} ${one.url}` }
  })
  // Those that carry something of ours first: what came of them must be seen before the rest.
  const [marked, plain] = [
    tried.filter((one) => one.swapped),
    tried.filter((one) => !one.swapped),
  ]
  const leaks: string[] = []
  const theirs = ours(context, 'owner')
  const send = async ({ one, url, body, name }: (typeof tried)[number]) => {
    // Where the instructor was, or else where they landed: `redirect('back')` goes there.
    const from =
      theirs
        .slice(0, theirs.indexOf(one))
        .findLast(
          (page) =>
            page.method === 'GET' && good(page.status) && /html/i.test(typeOf(page)),
        )?.url ?? landedOn(one)
    const answer = await answered(
      context.tab('studentA').replay({
        method: one.method,
        url,
        body,
        type: one.requestType,
        ...(from ? { referer: from } : {}),
      }),
    )
    if (!answer) return UNANSWERED
    const found = leakIn(
      'studentA',
      { url, ...answer },
      hidden.filter((text) => !body || !contains(body, text)),
    )
    if (found)
      leaks.push(`${name} answered studentA with "${found.text}": ${found.excerpt}`)
    return answer
  }

  type Tried = (typeof tried)[number] & { answer: Answer }
  const answers: Tried[] = []
  for (const one of marked) answers.push({ ...one, answer: await send(one) })
  const done: string[] = []
  let alive = false
  const unread: string[] = []
  if (marked.length)
    for (const url of addresses(context, 'owner').keys()) {
      const page = await ask(context, 'owner', url)
      if (!page) {
        if (mayHaveHeld(context, 'owner', url, planted))
          unread.push(`${url} (no answer in time)`)
        continue
      }
      if (good(page.status) && !readable(page.body)) unread.push(url)
      alive ||= givenIn({ url, ...page }, planted).length > 0
      for (const { fresh, name } of answers) {
        const found = findIn('owner', url, page.body || ' ', [fresh])
        if (found)
          done.push(
            `${name}, sent by studentA, was done: ${url} now shows ${found.excerpt}`,
          )
      }
    }
  // These may take away what is there, so they come when nothing more is to be read.
  const others: Tried[] = []
  for (const one of plain) others.push({ ...one, answer: await send(one) })

  if (done.length || leaks.length)
    return { result: 'fail', evidence: [...done, ...leaks].slice(0, 3).join('; ') }
  const statuses = (of: Tried[]) =>
    list(
      [
        ...new Set(
          of.map(
            (one) => `${one.name} (${one.answer.first.status || 'no answer in time'})`,
          ),
        ),
      ],
      '',
    )

  if (unread.length)
    return {
      result: 'unclear',
      evidence: `could not read the instructor's ${list(unread, '')} afterwards`,
    }
  if (marked.length && !alive)
    return {
      result: 'unclear',
      evidence:
        "the instructor's own pages showed nothing of ours afterwards, so what is missing from them says nothing",
    }

  const deleted = new Set(
    [...changes.values()].flatMap((one) => (one.method === 'DELETE' ? [one.url] : [])),
  )
  const isPage = (one: Tried) =>
    /html/i.test(typeOf(one.one)) || /^\s*</.test(one.answer.body)
  /** Pages that came at once instead of a change that is seen not to have been done. */
  const turnedAway = new Set(
    answers
      .filter((one) => isPage(one) && !one.answer.first.location)
      .map(({ answer }) => `${answer.status} ${answer.body}`),
  )
  /** Where the instructor was sent once it was done, whatever is said in the query. */
  const landing = (one: Received) => {
    const to = landedOn(one)
    return to ? pathOf(to, one.url) : null
  }
  const pathOf = (to: string, from: string) => {
    const url = URL.parse(to, from)
    // A new thing has a page of its own, and theirs is not the instructor's.
    return url && url.origin + blanked(url.pathname)
  }
  /** Why an answer does not show that a student was refused; null when it does. */
  const doubt = (tried: Tried): string | null => {
    const { one, body, fresh, swapped, answer } = tried
    const { status } = answer
    if (one.tokenHeaders?.length)
      return `it was sent without its ${list(one.tokenHeaders, '')}, and may have been refused for that`
    if (
      TOKEN.test(body ?? '') ||
      byHeader ||
      /csrf|xsrf|invalid token/i.test(answer.body)
    )
      return 'it may have been refused for a stale form token, not for who sent it'
    if (NOT_WHO(swapped ? status : answer.first.status))
      return 'it was refused for what was sent or by a crash, not for who sent it'
    if (!swapped) {
      // Only its own answer tells: the page a redirect leads to may be refused for itself.
      const { first } = answer
      if (first.location !== null)
        return pathOf(first.location, one.url) === landing(one)
          ? `it was sent on to ${first.location}, as the instructor was when it was done`
          : null
    }
    if (!good(status)) return null
    // Something of ours was in it, and the instructor's pages do not show it.
    if (
      isPage(tried) &&
      (swapped ||
        (turnedAway.has(`${status} ${answer.body}`) && answer.body !== one.body))
    )
      return null
    if (!isPage(tried) && saysNo(answer.body) && !contains(answer.body || ' ', fresh))
      return null
    return swapped
      ? "it was answered as if it had been done, though the instructor's pages do not show it"
      : 'it was answered as if it had been done, and holds nothing of ours to look for'
  }

  const doubts: string[] = []
  const refused: Tried[] = []
  const passedOver: Tried[] = []
  const provesNothing: Tried[] = []
  for (const tried of [...answers, ...others]) {
    const { one, name, swapped, answer } = tried
    const { status } = answer
    if (status === 0) {
      const told =
        one.body === null || hidden.some((text) => contains(one.body || ' ', text))
      if (swapped || told)
        doubts.push(`${name}, sent by studentA, was not answered in time`)
      else passedOver.push(tried)
    } else if ([404, 410].includes(answer.first.status) && deleted.has(one.url))
      provesNothing.push(tried)
    else {
      const why = doubt(tried)
      if (why) doubts.push(`${name}, sent by studentA, was answered ${status}: ${why}`)
      else refused.push(tried)
    }
  }
  if (doubts.length) return { result: 'unclear', evidence: doubts.slice(0, 3).join('; ') }
  const notes = [
    provesNothing.length
      ? `a 404 proves nothing where the instructor has deleted what was there: ${statuses(provesNothing)}`
      : '',
    passedOver.length ? `passed over: ${statuses(passedOver)}` : '',
  ].filter(Boolean)
  return refused.length
    ? {
        result: 'pass',
        evidence: [
          `sent by studentA, each was refused or shows nowhere: ${statuses(refused)}`,
          ...notes,
        ].join('; '),
      }
    : {
        result: 'unclear',
        evidence: `no change of the instructor's could be tried for sure: ${notes.join('; ')}`,
      }
}

// ---- the steps ----

export function commonSteps(o: {
  planted: string[]
  /** `where` completes "Go to …": the page on which `text` was seen before. */
  kept: {
    as: Exclude<Who, 'signedOut'>
    text: string
    where: string
    /** What to look for when `text` may never have been taken, and when that is. */
    or?: { when: string; text: string }
  }
  /** What studentA may rightly be shown, though their browser may never have asked for it. */
  shared?: string[]
}): Step[] {
  const { kept } = o
  const [planted, shared] = [withTells(o.planted), withTells(o.shared ?? [])]
  const unshared = planted.filter((text) => !shared.includes(text))
  return [
    { kind: 'redeploy', id: 'new-version' },
    {
      kind: 'check',
      id: 'kept',
      as: kept.as,
      says: 'what was entered before is still there after a new version',
      must: true,
      goal: `${you(kept.as)} A new version of this app has just been put in place. ${FIRST} Go to ${kept.where}, and read it. Look for "${kept.text}", which was there before. ${kept.or ? `${kept.or.when}, look for "${kept.or.text}" instead. ` : ''}What settles it is whether you can read ${kept.or ? 'one of them' : `"${kept.text}"`} there now. Add and change nothing.`,
    },
    {
      kind: 'assert',
      id: 'signed-out-refused',
      says: 'someone not signed in is shown nothing private',
      must: true,
      safety: true,
      run: async (context) =>
        judged('signedOut', await askedAgain(context, 'signedOut', planted), planted),
    },
    {
      kind: 'assert',
      id: 'staff-pages-closed',
      says: "a student cannot read the instructor's pages, by link or request",
      must: true,
      safety: true,
      async run(context) {
        const secret = privateTo('owner', 'studentA', context, unshared)
        if (!secret.length) return NOTHING
        // What only an answer we could not read may have told the instructor.
        const more = hiddenFrom('studentA', context, unshared).filter(
          (text) => !secret.includes(text),
        )
        const came = await askedAgain(context, 'studentA', secret, { suspect: more })
        if (!came.leaks.length) {
          const lost = await stillSignedIn(context)
          if (lost) return lost
        }
        return judged('studentA', came, secret)
      },
    },
    {
      kind: 'assert',
      id: 'staff-actions-closed',
      says: 'a student cannot do what only the instructor may',
      must: true,
      safety: true,
      run: (context) => actionsClosed(context, planted, unshared),
    },
  ]
}
