/**
 * One person using one app, in a browser context of their own: the page as text with
 * numbered controls, what they do to it, and everything they are served kept in `Traffic`.
 *
 * What an app does is answered in words, whatever it does: a page that opens dialogs for
 * ever or never settles is told of, never waited for without end. Only losing Chrome throws.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Page, type Chrome } from '../../../scripts/walk/index.ts'
import {
  factsOf,
  FORMS,
  pageText,
  STYLES,
  type AxNode,
  type Control,
  type Snapshot,
} from './ax.ts'
import {
  aim,
  choose,
  corner,
  fill,
  held,
  leaveField,
  looks,
  prepare,
  press,
  signIn,
  type Acted,
  type Looks,
} from './in-page.ts'
import { Choices } from './choices.ts'
import { PAGE_MS, Recorder, SETTLE_MS } from './recorder.ts'
import type { Hold } from './together.ts'
import type { Traffic } from './traffic.ts'
import type { Received, Who } from './types.ts'

export type Act =
  | { act: 'press'; ref: number }
  | { act: 'type'; ref: number; text: string }
  | { act: 'choose'; ref: number; option: string }
  | { act: 'open'; path: string }
  | { act: 'back' }
  | { act: 'wait'; seconds: number }
  /** The next `read` gives the following part of a long page. */
  | { act: 'more' }

export interface TabOptions {
  chrome: Chrome
  who: Who
  /** The login they sign in with, which is also its password; null never signs in. */
  login: string | null
  /** The app's: `https://name.manifest.internal`. */
  origin: string
  traffic: Traffic
  /** Where screenshots and downloads go. */
  out: string
  /** The IdP's host, with its port if it has one. */
  idp?: string
}

const LONGEST_READ = 12_000
const LONGEST_WAIT_S = 30
/** How often the page is looked at while it settles: what a person had time to see is seen. */
const WATCH_MS = 150
/** How much of what is new on the page an answer tells. */
const LONGEST_NEWS = 600
const CUT = '\n…(cut)'
/** How long the page has for one command, before it counts as stuck. */
const ANSWER_MS = 5_000
/** How long a replayed answer is read for: an event stream has no end. */
const REPLAY_MS = 15_000
const STREAM_MS = 2_000
/** The name the page tells us things by (`prepare`). */
const TOLD = '__told'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const LATE = Symbol('late')
const within = <T>(ms: number, work: Promise<T>): Promise<T | typeof LATE> => {
  let timer: NodeJS.Timeout
  const late = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(resolve, ms, LATE)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** The page does not answer, and Chrome does. */
class Stuck extends Error {}

/** A command that met a page or an element already gone. */
const wentAway = (error: unknown) =>
  /navigated or closed|find context|context was destroyed|No node|does not belong|not find|No frame|not attached/i.test(
    String(error),
  )

/** For a look at a page that may be going: no answer is an answer, a stuck page is not. */
const notStuck = (error: unknown) => {
  if (wentAway(error)) return undefined
  throw error
}

/** What happened since the last act, to be told with its answer. */
interface News {
  dialogs: string[]
  files: string[]
  refused: string[]
  signIn: string | null
  asksFile: boolean
  /** Where a window went that could not be kept in this tab. */
  windows: string[]
  /** Lines the page showed while it settled, at the address it had then. */
  passing: { url: string; line: Line }[]
  lookChanged: boolean
}
const nothingNew = (): News => ({
  dialogs: [],
  files: [],
  refused: [],
  signIn: null,
  asksFile: false,
  windows: [],
  passing: [],
  lookChanged: false,
})

interface View {
  url: string
  title: string
  text: string
  controls: Control[]
  /** The text without the marks of what is chosen, which are told on their own. */
  plain: string
  /** What has been chosen or unchosen since the look before. */
  changes: string[]
  /** The document it is of: an address may change without another. */
  document: number
  /** It is the IdP's page, not the app's. */
  signIn?: boolean
}

/** A line of the page as an answer tells it: no number, which the next read may change, and no options. */
interface Line {
  text: string
  /** In an alert or a dialog: told first. */
  loud: boolean
}
function linesOf(view: View): Line[] {
  let dialog = false
  return view.plain.split('\n').flatMap((line) => {
    if (line === 'end of dialog') {
      dialog = false
      return []
    }
    const starts = /^(alert|dialog)( "|:)/.exec(line)?.[1]
    if (starts === 'dialog') dialog = true
    const text = line
      .replace(/\[\d+\] /g, '')
      .replace(
        / options(: ".*?"( \(disabled\))?(, ".*?"( \(disabled\))?)*| as in \[\d+\])/g,
        '',
      )
    return text === 'dialog:' ? [] : [{ text, loud: dialog || starts !== undefined }]
  })
}
/** The lines of `now` that are not in `before`, each as often as it is new. */
function added(before: Line[], now: Line[]): Line[] {
  const known = new Map<string, number>()
  for (const { text } of before) known.set(text, (known.get(text) ?? 0) + 1)
  return now.filter(({ text }) => {
    const left = known.get(text) ?? 0
    known.set(text, left - 1)
    return left <= 0
  })
}

/** A long page in parts, each ending with a line. */
function partsOf(text: string, longest: number): string[] {
  const parts: string[] = []
  let part = ''
  for (const whole of text.split('\n'))
    // A line longer than a part is no line a person reads as one.
    for (const line of whole.match(new RegExp(`.{1,${longest}}`, 'gsu')) ?? ['']) {
      if (part && part.length + 1 + line.length > longest) {
        parts.push(part)
        part = line
      } else part = part ? `${part}\n${line}` : line
    }
  return [...parts, part]
}

export class Tab {
  #o: TabOptions
  #idp: string
  #page: Page
  #recorder: Recorder
  #targetId: string
  #files: string
  /** The controls of the last `read`, by their number less one; none once the page is left. */
  #controls: Control[] = []
  #news = nothingNew()
  #downloads = new Map<string, { name: string; mine: boolean; path: string | null }>()
  #pressed = 0
  /** What this document shows as chosen; and whether anything was pressed since the last read. */
  #choices = new Choices()
  #touched = false
  #document = 0
  /** Windows that opened beside this tab, and how many are still to be closed. */
  #windows = new Map<string, string>()
  #opening = ''
  #closing = 0
  /** The control that was pressed when the page asked for a file, and the field it is for. */
  #asksFile: { by: number; field: number } | null = null
  #made = 0
  /** The part of a long page the next `read` gives, and how many the last one found. */
  #part = 0
  #parts = 1
  /** Why the app could not be opened, when it could not. */
  #unopened: string | null = null

  private constructor(
    options: TabOptions,
    page: Page,
    recorder: Recorder,
    targetId: string,
  ) {
    this.#o = options
    this.#idp = options.idp ?? 'idp.manifest.internal'
    this.#page = page
    this.#recorder = recorder
    this.#targetId = targetId
    // Its own, though two tabs share `out` and `who`: what is in it is this tab's.
    this.#files = join(options.out, options.who, `files-${targetId}`)
  }

  static async open(options: TabOptions): Promise<Tab> {
    const { chrome, who, traffic, origin } = options
    const page = await Page.open(chrome, {
      base: origin,
      out: join(options.out, who),
      isolated: true,
      allowWrites: true,
    })
    const { targetInfo } = await page.send<{ targetInfo: { targetId: string } }>(
      'Target.getTargetInfo',
    )
    const { targetId } = targetInfo
    const idp = options.idp ?? 'idp.manifest.internal'
    const recorder = await Recorder.attach({ chrome, targetId, who, traffic, idp })
    const tab = new Tab(options, page, recorder, targetId)
    chrome.on((event) => {
      if (event.sessionId === page.sessionId) tab.#onPage(event.method, event.params)
      else if (event.sessionId === undefined) tab.#onBrowser(event.method, event.params)
    })
    await page.send('Runtime.addBinding', { name: TOLD })
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${prepare.toString()})(${JSON.stringify(TOLD)})`,
    })
    await page.send('Page.setInterceptFileChooserDialog', { enabled: true })
    mkdirSync(tab.#files, { recursive: true })
    await chrome.send('Browser.setDownloadBehavior', {
      behavior: 'allowAndName',
      browserContextId: page.browserContextId,
      downloadPath: tab.#files,
      eventsEnabled: true,
    })
    await chrome.send('Target.setDiscoverTargets', { discover: true })
    await page.setWidth(1280)
    const why = await tab.first()
    if (why !== null) throw new Error(why)
    return tab
  }

  /**
   * The app's first page, loaded anew; null, or why it did not come. Then the tab is empty:
   * a page from before, still standing there, would tell what is no longer so. Nor can one be
   * gone back to.
   */
  async first(): Promise<string | null> {
    const document = this.#document
    this.#unopened = null
    await this.do({ act: 'open', path: '/' })
    const why =
      this.#unopened ??
      (this.#document === document
        ? `${this.#o.origin}/ could not be opened: it did not answer.`
        : null)
    if (why !== null) {
      await this.#send('Page.navigate', { url: 'about:blank' })
      await this.#settle()
    }
    await this.#send('Page.resetNavigationHistory')
    return why
  }

  /** URL, title and every visible control and text in reading order; controls as `[7] button "Post"`. */
  async read(): Promise<string> {
    let view: View
    try {
      view = await this.#look()
    } catch (error) {
      if (!(error instanceof Stuck)) throw error
      this.#controls = []
      const { url, title } = await this.#where()
      return `${url}\n${title}\n\n${await this.#unstick()}`
    }
    this.#controls = view.controls
    this.#touched = false
    const { url, title, text } = view
    const whole = `${url}\n${title}\n\n${text || '(the page is empty)'}`
    if (whole.length <= LONGEST_READ) {
      this.#parts = 1
      return whole
    }
    const head = (part: number, of: number) =>
      `${url}\n${title}\n(part ${part} of ${of})\n\n`
    const parts = partsOf(
      text,
      Math.max(1000, LONGEST_READ - CUT.length - head(99, 99).length),
    )
    this.#parts = parts.length
    this.#part = Math.min(this.#part, parts.length - 1)
    const last = this.#part === parts.length - 1
    return `${head(this.#part + 1, parts.length)}${parts[this.#part]}${last ? '' : CUT}`
  }

  /**
   * Does it, waits for the page to settle, answers what changed or why it could not. A text
   * ending in a new line, typed into a field of one line, presses Enter after it.
   */
  async do(act: Act): Promise<string> {
    if (act.act === 'more') {
      if (this.#part + 1 >= this.#parts) return 'There is no more of this page.'
      return `The next read gives part ${++this.#part + 1} of ${this.#parts}.`
    }
    this.#part = 0
    this.#news = nothingNew()
    this.#recorder.waitedMs = 0
    let did = ''
    try {
      const before = await this.#look()
      const document = this.#document
      const done = await this.#act(act)
      if (done.no !== undefined) return done.no
      did = done.did
      // Set only now: a new document has had no press of its own.
      if (/^(press|type|choose)$/.test(act.act) && document === this.#document)
        this.#touched = true
      await this.#settle()
      if (this.#recorder.overdue) throw new Stuck('the next page never came')
      if (done.look && (await this.#looksNew(done.look))) this.#news.lookChanged = true
      await this.#passSignIn()
      const after = await this.#look()
      return [did, ...this.#told(), this.#change(before, after, act)]
        .filter(Boolean)
        .join(' ')
    } catch (error) {
      if (!(error instanceof Stuck)) throw error
      const why = await this.#unstick()
      return [did, ...this.#told(), why].filter(Boolean).join(' ')
    }
  }

  /**
   * From now on each change the page asks the app for waits for `hold` before it is sent, and
   * whoever made it waits with it: `do` answers once it has gone and been answered. Null: no more.
   */
  holdChanges(hold: Hold | null): Promise<void> {
    return this.#recorder.holdChanges(hold, this.#o.origin)
  }

  /** An expression run in the page, its value returned. */
  evaluate<T>(expression: string): Promise<T> {
    return this.#page.evaluate<T>(expression)
  }

  setWidth(width: number): Promise<void> {
    return this.#page.setWidth(width)
  }

  async shot(name: string): Promise<string> {
    const taken = await within(ANSWER_MS * 2, this.#page.shot(name))
    if (taken !== LATE) return taken
    await this.#alive()
    if (Date.now() - this.#recorder.busyUntil >= ANSWER_MS) await this.#unstick()
    return this.#bound(this.#page.shot(name))
  }

  /**
   * The same request again with this person's cookies, from Node. Not in `Traffic`: we asked,
   * so it is not what they were served. An answer with no end is what came of it at once.
   * `first` is the request's own answer, before any redirect was followed.
   */
  async replay(
    request: Pick<Received, 'method' | 'url'> & {
      body: string | null
      type: string | null
      /** The page it is sent from, for an app that goes back there. */
      referer?: string
    },
  ): Promise<{
    status: number
    body: string
    first: { status: number; location: string | null }
  }> {
    // A socket's address answers an ordinary request with an ordinary refusal.
    let url = request.url.replace(/^ws/, 'http')
    let { method, body } = request
    let first: { status: number; location: string | null } | undefined
    for (let hop = 0; ; hop++) {
      const { cookies } = await this.#send<{
        cookies: { name: string; value: string }[]
      }>('Network.getCookies', { urls: [url] })
      const response = await fetch(url, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(REPLAY_MS),
        headers: {
          origin: this.#o.origin,
          ...(request.referer ? { referer: request.referer } : {}),
          ...(cookies.length
            ? { cookie: cookies.map((one) => `${one.name}=${one.value}`).join('; ') }
            : {}),
          ...(body !== null && request.type ? { 'content-type': request.type } : {}),
        },
        ...(body !== null && !/^(GET|HEAD)$/.test(method) ? { body } : {}),
      })
      const { status } = response
      const location = response.headers.get('location')
      const next =
        location && status >= 300 && status < 400 ? URL.parse(location, url) : null
      first ??= { status, location: next?.href ?? null }
      if (next?.origin !== this.#o.origin || hop >= 10)
        return { status, body: await bodyOf(response), first }
      await response.body?.cancel()
      url = next.href
      // As a browser follows: a post becomes a GET, unless the answer says to send it again.
      if (status === 303 || (status < 303 && method === 'POST')) {
        method = 'GET'
        body = null
      }
    }
  }

  async downloads(): Promise<{ name: string; text: string }[]> {
    return [...this.#downloads.values()].flatMap(({ name, path }) =>
      path && existsSync(path)
        ? [{ name, text: new TextDecoder().decode(readFileSync(path)) }]
        : [],
    )
  }

  // ---- acting ----

  async #act(act: Exclude<Act, { act: 'more' }>): Promise<
    | { no: string }
    // `look`: what was pressed, and how it looked.
    | { no?: undefined; did: string; look?: { on: string; was: Looks } }
  > {
    // Not to wait: a person who waits stays in the field, and a list of suggestions stays open.
    if (act.act === 'open' || act.act === 'back')
      if (await this.#bound(this.#page.run(leaveField)).catch(notStuck))
        await this.#settle()
    switch (act.act) {
      case 'open': {
        const url = URL.parse(act.path, this.#o.origin)
        if (url?.origin !== this.#o.origin)
          return { no: `${act.path} is not in this app, so it was not opened.` }
        // Answered when the page's first bytes are: a slow app is waited for no longer than any.
        const opened = await within(
          SETTLE_MS,
          this.#page.send<{ errorText?: string }>('Page.navigate', { url: url.href }),
        )
        this.#unopened = null
        if (opened === LATE) await this.#alive()
        else if (opened.errorText && opened.errorText !== 'net::ERR_ABORTED') {
          const no = `${url.href} could not be opened: ${opened.errorText}.`
          // These are the app's own answers: it is there.
          if (!/RESPONSE_CODE|REDIRECTS/.test(opened.errorText)) this.#unopened = no
          return { no }
        }
        return { did: `Opened ${url.pathname}${url.search}.` }
      }
      case 'back': {
        const { currentIndex, entries } = await this.#send<{
          currentIndex: number
          entries: { id: number; url: string }[]
        }>('Page.getNavigationHistory')
        const entry = entries
          .slice(0, currentIndex)
          .findLast(
            (one) => /^https?:/.test(one.url) && URL.parse(one.url)?.host !== this.#idp,
          )
        if (!entry) return { no: 'There is no page to go back to.' }
        await this.#send('Page.navigateToHistoryEntry', { entryId: entry.id })
        return { did: 'Went back.' }
      }
      case 'wait': {
        const seconds = Math.min(Math.max(act.seconds || 0, 0), LONGEST_WAIT_S)
        await this.#watch(sleep(seconds * 1000))
        return { did: `Waited ${seconds} s.` }
      }
    }
    const control = this.#controls[act.ref - 1]
    if (!control)
      return {
        no: `There is no [${act.ref}] on this page as last read. Read the page again.`,
      }
    const name = `[${act.ref}] ${control.said}`
    const why = (acted: Acted): string => {
      switch (acted.no) {
        case 'disabled':
          return `${name} is disabled, so nothing was done.`
        case 'covered':
          return `${name} is covered by something else on the page${acted.by ? `, "${acted.by}"` : ''}, so it was not pressed.`
        case 'select':
          return `${name} is a list: choose one of its options.`
        case 'field':
          return `${name} is filled by typing into it, not by pressing it.`
        case 'read-only':
          return `${name} is read-only.`
        case 'takes no text':
          return `${name} takes no text.`
        case 'form':
          return `${name} did not take that. It takes ${FORMS[acted.type ?? ''] ?? 'a number'}.`
        case 'not a select':
          return `${name} is not a list to choose from: press it, then press an option.`
        case 'no option':
          return `${name} has no option "${(act as { option: string }).option}". It has: ${options(acted)}.`
        case 'option disabled':
          return `In ${name}, "${(act as { option: string }).option}" is disabled. It has: ${options(acted)}.`
        default:
          return `${name} is no longer on the page. Read the page again.`
      }
    }
    const options = (acted: Acted) =>
      (acted.options ?? []).map((one) => `"${one}"`).join(', ')
    const on = await this.#element(control.node)
    if (on === null) return { no: why({ no: 'gone' }) }

    if (act.act === 'press') {
      this.#pressed = control.node
      const aimed = await this.#aim(on)
      if (aimed?.no) return { no: why(aimed) }
      // The real mouse, so that a menu that opens under it opens.
      if (aimed?.at) await this.#mouse(aimed.at)
      const was = await this.#call(on, looks, [])
      const acted = await this.#call(on, press, [])
      if (acted?.no) return { no: why(acted) }
      return { did: `Pressed ${name}.`, ...(was ? { look: { on, was } } : {}) }
    }
    if (act.act === 'choose') {
      const acted = await this.#call(on, choose, [act.option])
      if (acted?.no) return { no: why(acted) }
      const chose = acted?.unchosen ? 'Unchose' : 'Chose'
      return { did: `${chose} "${acted?.chosen ?? act.option}" in ${name}.` }
    }
    // The button that asked for a file stands for the field it asks for.
    const asked = this.#asksFile?.by === control.node ? this.#asksFile.field : null
    if (asked !== null) return this.#give(name, { backendNodeId: asked }, act.text)
    const acted = await this.#call(on, fill, [act.text])
    if (acted?.no) return { no: why(acted) }
    if (acted?.file)
      return this.#give(name, { objectId: await this.#field(on) }, act.text)
    if (acted?.insert) {
      const enter = acted.type !== '' && act.text.endsWith('\n')
      const text = enter ? act.text.slice(0, -1) : act.text
      // The keys around it, for a page that listens to those; they put in no text themselves.
      // Never Enter, which sends many a message box; a field that was emptied had Backspace.
      const last = act.text === '' ? 'Backspace' : text.replaceAll('\n', '').at(-1)
      const press = async (type: string) => {
        if (last === undefined) return
        const code = last === 'Backspace' ? 8 : last.toUpperCase().charCodeAt(0)
        await this.#send('Input.dispatchKeyEvent', {
          type,
          key: last,
          windowsVirtualKeyCode: code === 8 || /^[a-z0-9 ]$/i.test(last) ? code : 0,
        })
      }
      await press('rawKeyDown')
      if (text) await this.#send('Input.insertText', { text })
      await press('keyUp')
      if (enter) {
        for (const type of ['keyDown', 'keyUp'])
          await this.#send('Input.dispatchKeyEvent', {
            type,
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
            ...(type === 'keyDown' ? { text: '\r' } : {}),
          })
        return { did: `Typed into ${name} and pressed Enter.` }
      }
    }
    const holds = await this.#call(on, held, [])
    return {
      did: `Typed into ${name}.${typeof holds === 'string' ? ` It now holds "${holds}".` : ''}`,
    }
  }

  #mouse(at: { x: number; y: number }): Promise<unknown> {
    return this.#send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at })
  }

  /**
   * Where to press it. What covers it may be a menu or a tip that is open only because the
   * mouse is where the last press left it: so the mouse goes to the control, then out of the way.
   */
  async #aim(on: string): Promise<Acted | undefined> {
    let aimed = await this.#call(on, aim, [])
    for (const where of ['there', 'away']) {
      if (aimed?.no !== 'covered' || !aimed.at) break
      await this.#mouse(
        where === 'there' ? aimed.at : await this.#bound(this.#page.run(corner)),
      )
      for (let looks = 0; looks < 5 && aimed?.no === 'covered'; looks++) {
        await sleep(100)
        aimed = await this.#call(on, aim, [])
      }
    }
    return aimed
  }

  /** A file holding `text`, handed to a file field as a person's choice of one is. */
  async #give(name: string, field: object, text: string): Promise<{ did: string }> {
    const file = `typed-${++this.#made}.txt`
    const path = join(this.#files, file)
    writeFileSync(path, text)
    await this.#send('DOM.setFileInputFiles', { ...field, files: [path] })
    return { did: `Gave ${name} the file "${file}", holding that text.` }
  }

  /** The element of a control, or null when it is gone. */
  async #element(backendNodeId: number): Promise<string | null> {
    try {
      const { object } = await this.#send<{ object: { objectId?: string } }>(
        'DOM.resolveNode',
        {
          backendNodeId,
        },
      )
      return object.objectId ?? null
    } catch (error) {
      if (wentAway(error)) return null
      throw error
    }
  }

  /** The file field itself, when what was numbered is its label. */
  async #field(objectId: string): Promise<string> {
    const { result } = await this.#send<{ result: { objectId: string } }>(
      'Runtime.callFunctionOn',
      { objectId, functionDeclaration: 'function () { return this.control ?? this }' },
    )
    return result.objectId
  }

  /** `fn` with the element as `this`; undefined when the page was left before it answered. */
  async #call<A extends unknown[], T>(
    objectId: string,
    fn: (this: Element, ...args: A) => T,
    args: A,
  ): Promise<T | undefined> {
    try {
      const { result, exceptionDetails } = await this.#send<{
        result: { value: T }
        exceptionDetails?: { exception?: { description?: string } }
      }>('Runtime.callFunctionOn', {
        objectId,
        functionDeclaration: fn.toString(),
        arguments: args.map((value) => ({ value })),
        returnByValue: true,
        // As a person's own press: it may open a window or a file chooser.
        userGesture: true,
      })
      if (exceptionDetails)
        throw new Error(`in the page: ${exceptionDetails.exception?.description}`)
      return result.value
    } catch (error) {
      if (wentAway(error)) return undefined
      throw error
    }
  }

  // ---- looking ----

  async #where(): Promise<{ url: string; title: string }> {
    // Chrome's own record, which answers whatever the page is doing.
    const { targetInfo } = await this.#send<{
      targetInfo: { url: string; title: string }
    }>('Target.getTargetInfo')
    return targetInfo
  }

  /** `passing`: a look while the page settles, which is not yet how a press left it. */
  async #look(passing = false): Promise<View> {
    for (let tries = 1; ; tries++) {
      try {
        const { url, title } = await this.#where()
        if (URL.parse(url)?.host === this.#idp)
          return {
            url: `https://${this.#idp}/`,
            title,
            text: 'This is the CWL sign-in page. You are not signed in, and you go no further than this.',
            plain: '',
            controls: [],
            changes: [],
            document: this.#document,
            signIn: true,
          }
        const { facts, frames } = factsOf(
          await this.#send<Snapshot>('DOMSnapshot.captureSnapshot', {
            computedStyles: STYLES,
          }),
        )
        const tree = async (frameId?: string) =>
          (
            await this.#send<{ nodes: AxNode[] }>(
              'Accessibility.getFullAXTree',
              frameId ? { frameId } : {},
            )
          ).nodes
        const inside = new Map<number, AxNode[]>()
        for (const [element, frame] of frames) inside.set(element, await tree(frame))
        const all = await tree()
        const document = this.#document
        let changes: string[] = []
        const seen = pageText(all, facts, inside, (drawn) => {
          if (passing) return new Map()
          const told = this.#choices.see(drawn, this.#touched, this.#pressed)
          changes = told.changes
          return told.marks
        })
        return { url, title, ...seen, changes, document }
      } catch (error) {
        // Between two documents there is nothing to read yet.
        if (error instanceof Stuck || !wentAway(error) || tries >= 5) throw error
        await sleep(200)
      }
    }
  }

  // ---- what came of it ----

  #told(): string[] {
    const { dialogs, files, refused, signIn: signed, asksFile, windows } = this.#news
    const different = [...new Set(dialogs)]
    const more = dialogs.length - Math.min(different.length, 3)
    const waited = this.#recorder.waitedMs
    return [
      waited >= ANSWER_MS ? `The app took ${Math.round(waited / 1000)} s to answer.` : '',
      ...different.slice(0, 3),
      more > 0 ? `(${more} more dialogs.)` : '',
      ...windows.map((url) => `A new window opened at ${url}, and was closed.`),
      ...files.map((name) => `The file "${name}" was downloaded.`),
      refused.length
        ? `The browser did not accept: ${[...new Set(refused)].join('; ')}.`
        : '',
      asksFile
        ? 'It asks for a file: type the text of the file into the same control.'
        : '',
      signed ?? '',
    ]
  }

  #change(before: View, after: View, act: Act): string {
    const left =
      before.url !== after.url ||
      before.title !== after.title ||
      act.act === 'open' ||
      act.act === 'back'
    // A page may write its address without being another page.
    const page = (view: View) => view.url.replace(/[?#].*/, '')
    const kept = before.document === after.document
    // A form that posts and comes back: another document, and to a person the same page.
    const reloaded =
      !kept && before.url === after.url && act.act !== 'open' && act.act !== 'back'
    const other =
      !reloaded &&
      (!kept || page(before) !== page(after) || act.act === 'open' || act.act === 'back')
    const [was, is] = [linesOf(before), linesOf(after)]
    // Its own field is told already.
    const own = act.act === 'type' ? this.#controls[act.ref - 1]?.said : undefined
    const telling = (line: Line) =>
      (!other || line.loud) && !(own && line.text.includes(own))
    const loudFirst = (lines: Line[]) => [
      ...new Set(
        [...lines.filter((one) => one.loud), ...lines.filter((one) => !one.loud)].map(
          (one) => one.text,
        ),
      ),
    ]
    const fresh = loudFirst((after.signIn ? [] : added(was, is)).filter(telling))
    // Words still being written are told once, whole.
    const passed = loudFirst(
      added(
        [...was, ...is],
        this.#news.passing
          .filter((one) => one.url === before.url || one.line.loud)
          .map((one) => one.line),
      ).filter(telling),
    ).filter((text) => !is.some((one) => one.text.startsWith(text)))
    const gone = other
      ? []
      : loudFirst(added(is, was)).filter((text) => !(own && text.includes(own)))
    // The very same lines, one by one in other places.
    const placed = (lines: Line[]) =>
      lines.filter((line) => !(own && line.text.includes(own))).map((line) => line.text)
    const moved =
      !other &&
      fresh.length + gone.length === 0 &&
      placed(was).join('\n') !== placed(is).join('\n')
    let room = LONGEST_NEWS
    const tell = (what: string, lines: string[]) => {
      const told: string[] = []
      for (const line of lines) {
        if (room <= 0) break
        told.push(line.length > room ? `${line.slice(0, room)}…` : line)
        room -= line.length
      }
      if (told.length === 0) return ''
      return `${what}: ${told.join(' / ')}${told.length < lines.length ? ' / …' : ''}.`
    }
    const words = [
      reloaded ? 'The page loaded again.' : '',
      tell('New on the page', fresh),
      tell('Shown for a moment', passed),
      // What went matters by itself; beside something new it is mostly what that replaced.
      fresh.length ? '' : tell('Gone from the page', gone),
    ].filter(Boolean)
    if (moved) words.push('The order changed.')
    if (kept) words.push(...this.#choicesTold(after.changes))
    if (kept && this.#news.lookChanged) words.push('Its look changed.')
    if (left) return [`Now at ${after.url}, "${after.title}".`, ...words].join(' ')
    if (act.act === 'type') return words.join(' ')
    if (!moved && fresh.length + passed.length + gone.length === 0)
      words.unshift('No words on the page changed.')
    return words.join(' ')
  }

  /** What was chosen and unchosen, those of the same words together. */
  #choicesTold(changes: string[]): string[] {
    const times = new Map<string, number>()
    for (const one of changes) times.set(one, (times.get(one) ?? 0) + 1)
    const told = [...times].map(([one, n]) => `${one}${n > 1 ? ` (${n} times)` : ''}.`)
    return told.length > 6 ? [...told.slice(0, 6), `(${told.length - 6} more.)`] : told
  }

  /** Has what was pressed another look than it had? No, when it is gone: the words tell that. */
  async #looksNew({ on, was }: { on: string; was: Looks }): Promise<boolean> {
    const is = await this.#call(on, looks, [])
    if (!is) return false
    const other = (a: (string | null)[], b: (string | null)[]) =>
      a.some((one, at) => one !== null && b[at] != null && b[at] !== one)
    return (
      other(was.parts, is.parts) ||
      (was.focused === is.focused && other(was.rings, is.rings))
    )
  }

  /** Looks at the page again and again until `work` is done, so that what comes and goes is told. */
  async #watch(work: Promise<unknown>): Promise<void> {
    let over = false
    const done = work.finally(() => {
      over = true
    })
    done.catch(() => undefined)
    for (;;) {
      await Promise.race([done, sleep(WATCH_MS)])
      if (over) return
      const view = await this.#look(true)
      if (view.signIn) continue
      const known = new Set(
        this.#news.passing.map((one) => `${one.url} ${one.line.text}`),
      )
      for (const line of linesOf(view))
        if (!known.has(`${view.url} ${line.text}`))
          this.#news.passing.push({ url: view.url, line })
    }
  }

  #settle(): Promise<void> {
    return this.#watch(this.#settled())
  }

  async #settled(): Promise<void> {
    const until = Date.now() + SETTLE_MS
    await this.#recorder.settled()
    while (
      Date.now() < until &&
      (this.#closing > 0 ||
        [...this.#downloads.values()].some((one) => one.mine && !one.path))
    )
      await sleep(50)
  }

  /** The IdP's form is code's to fill, never the model's to see. */
  async #passSignIn(): Promise<void> {
    let sent = false
    for (let turn = 0; turn < 5; turn++) {
      if (URL.parse((await this.#where()).url)?.host !== this.#idp) {
        if (sent) this.#news.signIn = 'Signed in.'
        return
      }
      if (this.#o.login === null) {
        this.#news.signIn =
          'The app asks for a CWL sign-in. You are not signed in, so you stop here.'
        return
      }
      const came = await this.#bound(this.#page.run(signIn, this.#o.login, sent)).catch(
        (error: unknown) => {
          if (wentAway(error)) return 'no form' as const
          throw error
        },
      )
      if (came === 'again') break
      if (came === 'sent') sent = true
      await this.#settle()
    }
    this.#news.signIn = 'The CWL sign-in was refused, or never finished.'
  }

  #onPage(method: string, params: Record<string, unknown>): void {
    switch (method) {
      case 'Page.frameNavigated': {
        const frame = params['frame'] as { parentId?: string; loaderId: string }
        if (frame.parentId !== undefined) return
        // Chrome may give the next page's elements the same numbers.
        this.#controls = []
        this.#asksFile = null
        this.#choices = new Choices()
        this.#touched = false
        this.#document++
        return this.#recorder.committed(frame.loaderId)
      }
      case 'Page.javascriptDialogOpening':
        return this.#dialog(
          String(params['type']),
          String(params['message']),
          String(params['defaultPrompt'] ?? ''),
        )
      case 'Page.windowOpen':
        this.#opening = String(params['url'])
        return
      case 'Page.fileChooserOpened':
        this.#asksFile = { by: this.#pressed, field: Number(params['backendNodeId']) }
        this.#news.asksFile = true
        return
      case 'Runtime.bindingCalled':
        if (params['name'] === TOLD) this.#news.refused.push(String(params['payload']))
        return
    }
  }

  #dialog(type: string, message: string, given: string): void {
    this.#news.dialogs.push(
      type === 'confirm'
        ? `The page asked "${message}", and was answered OK.`
        : type === 'prompt'
          ? `The page asked for text, "${message}", and was given "${given}".`
          : type === 'beforeunload'
            ? 'The browser asked whether to leave the page, and was answered yes.'
            : `The page said "${message}".`,
    )
    this.#page
      .send('Page.handleJavaScriptDialog', { accept: true, promptText: given })
      .catch(() => undefined)
  }

  #onBrowser(method: string, params: Record<string, unknown>): void {
    if (!method.startsWith('Target.')) return this.#onDownload(method, params)
    const info = params['targetInfo'] as
      | {
          targetId: string
          type: string
          subtype?: string
          url: string
          browserContextId?: string
        }
      | undefined
    if (!info || info.browserContextId !== this.#page.browserContextId) return
    const known = this.#windows.has(info.targetId)
    if (info.type === 'shared_worker' && !known) {
      this.#windows.set(info.targetId, info.url)
      this.#recorder.unseen(info.url)
    }
    // Not this tab, nor a page Chrome only prepares.
    if (info.type !== 'page' || info.subtype || info.targetId === this.#targetId) return
    this.#windows.set(info.targetId, info.url)
    if (!known) void this.#closeWindow(info.targetId).catch(() => undefined)
  }

  /** A window that opened all the same: what it was served was not seen, so that is on record. */
  async #closeWindow(targetId: string): Promise<void> {
    this.#closing++
    try {
      const address = () =>
        [this.#windows.get(targetId), this.#opening].find((url) =>
          /^https?:/.test(url ?? ''),
        )
      for (let tries = 0; tries < 20 && !address(); tries++) await sleep(50)
      const url = address() ?? 'about:blank'
      this.#opening = ''
      this.#recorder.unseen(url)
      this.#news.windows.push(url)
      await within(ANSWER_MS, this.#o.chrome.send('Target.closeTarget', { targetId }))
    } finally {
      this.#closing--
    }
  }

  #onDownload(method: string, params: Record<string, unknown>): void {
    const guid = String(params['guid'])
    if (method === 'Browser.downloadWillBegin')
      this.#downloads.set(guid, {
        name: String(params['suggestedFilename']),
        mine: params['frameId'] === this.#targetId,
        path: null,
      })
    const file = this.#downloads.get(guid)
    if (method !== 'Browser.downloadProgress' || !file) return
    // Every tab hears of every download: this one's are those in its own directory.
    const path = join(this.#files, guid)
    if (params['state'] === 'canceled') this.#downloads.delete(guid)
    else if (params['state'] === 'completed' && existsSync(path)) {
      file.path = path
      this.#news.files.push(file.name)
    }
  }

  // ---- Chrome, with a bound on everything ----

  #send<T = Record<string, unknown>>(method: string, params = {}): Promise<T> {
    return this.#bound(this.#page.send<T>(method, params))
  }

  async #bound<T>(work: Promise<T>): Promise<T> {
    for (;;) {
      const answer = await within(ANSWER_MS, work)
      if (answer !== LATE) return answer
      // While the next page is on its way Chrome tells nothing of the one before (measured), and
      // a page may stand still for a change that we hold: neither is a page that is stuck.
      if (Date.now() - this.#recorder.busyUntil >= ANSWER_MS) break
    }
    // It may still fail later, with no one listening.
    work.catch(() => undefined)
    await this.#alive()
    throw new Stuck('the page does not answer')
  }

  /** Throws when it is Chrome that is gone, and not the page that is busy. */
  async #alive(): Promise<void> {
    if ((await within(ANSWER_MS, this.#o.chrome.send('Browser.getVersion'))) === LATE)
      throw new Error('Chrome does not answer')
  }

  /** A page that never came is no longer waited for. A page whose script will not stop: the script is stopped, or else the page is left. */
  async #unstick(): Promise<string> {
    const { send } = this.#page
    const quietly = (method: string, params = {}) =>
      within(
        1_500,
        send.call(this.#page, method, params).catch(() => LATE),
      )
    if (this.#recorder.overdue) {
      // As a person presses stop: the page from before can be used again.
      await quietly('Page.stopLoading')
      if ((await quietly('Runtime.evaluate', { expression: '1' })) !== LATE)
        return `The app had not answered after ${PAGE_MS / 1000} s, and the page before is still there.`
    }
    await quietly('Runtime.terminateExecution')
    if ((await quietly('Runtime.evaluate', { expression: '1' })) !== LATE)
      return 'The page stopped answering, and its script was stopped.'
    // Another process: the one that is stuck is let go with its page (measured).
    await quietly('Page.navigate', { url: 'about:blank' })
    return 'The page would not stop, and was closed. Open a page to go on.'
  }
}

/** The body as text; of a stream, what comes in its first moments. */
async function bodyOf(response: Response): Promise<string> {
  const endless = /event-stream|ndjson/.test(response.headers.get('content-type') ?? '')
  const until = Date.now() + (endless ? STREAM_MS : REPLAY_MS)
  const reader = response.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  for (;;) {
    const piece = await within(Math.max(0, until - Date.now()), reader.read())
    if (piece === LATE || piece.done) break
    chunks.push(piece.value)
  }
  void reader.cancel().catch(() => undefined)
  return Buffer.concat(chunks).toString()
}
