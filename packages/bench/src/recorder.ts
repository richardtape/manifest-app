/**
 * Everything one person's browser is served, into `Traffic`, and whether anything is still
 * on its way.
 *
 * Bodies are read by `Fetch` at the RESPONSE stage, before the page has them: read later
 * (`Network.getResponseBody`), a body is lost when the page moves on at once (measured: 20
 * of 20). It is a DevTools session of its own, because the walk library's `Page` continues
 * every `requestPaused` of its session itself. `Fetch` there also sees workers, frames of
 * other sites and downloads (measured); event streams and sockets come from `Network`.
 *
 * ACCEPTED LIMITS, each with a record or plain to see, none a silent miss:
 * - a long poll that starts afresh each time costs the full settling time at every step;
 * - an answer in plain text still coming after 15 s is failed, and the page sees it fail;
 * - a service worker's own fetches are recorded unread;
 * - a shared worker's own requests are not seen: its script is recorded again, unread;
 * - a frame from another site is recorded, and cannot be read as part of the page.
 *
 * NEVER RECORDED: anything to or from the IdP, and the request body of its post back to the
 * app. They hold the password and the signed assertion.
 */
import type { CdpEvent, Chrome } from '../../../scripts/walk/chrome.ts'
import type { Hold } from './together.ts'
import type { Traffic } from './traffic.ts'
import type { Received, Who } from './types.ts'

/** A body that takes longer is not coming (an endless answer of no known kind). */
const BODY_MS = 15_000
/** Still this long means settled; and the longest a page is waited for. */
const QUIET_MS = 500
export const SETTLE_MS = 8_000
/**
 * The longest the next page itself is waited for: a form that asks a model first is slow, and
 * a person sees the browser load. After this long most would have given up.
 */
export const PAGE_MS = 30_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * A response's body as text. Pictures and fonts are empty: nothing is looked for in them.
 * Anything else that is not text is null, unread. The bytes decide more than the declared
 * type, which is often `application/octet-stream` for a CSV.
 */
export function bodyText(bytes: Uint8Array, type: string, kind = ''): string | null {
  const declared = type.toLowerCase()
  if (/^(image\/(?!svg)|font\/)|^application\/(x-)?font/.test(declared)) return ''
  if (kind === 'Image' || kind === 'Font') return declared.includes('svg') ? decode() : ''
  if (/pdf|zip|officedocument/.test(declared)) return null
  return decode()

  function decode(): string | null {
    const charset = /charset="?([^;"\s]+)/.exec(declared)?.[1]
    if (!charset || /^utf-?8$/.test(charset))
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        return text.includes('\0') ? null : text
      } catch {
        // Not UTF-8. Said to be text, it is read as browsers read text with no charset.
        return /^text\/|json|xml|javascript/.test(declared)
          ? new TextDecoder('windows-1252').decode(bytes)
          : null
      }
    try {
      return new TextDecoder(charset).decode(bytes)
    } catch {
      return null
    }
  }
}

/** A message without its library's framing (socket.io's `42`, SockJS's `a`), when what is left is JSON. */
export function unframed(message: string): string | null {
  const framing = /^[\w/,:-]{1,64}?(?=[[{])/.exec(message)?.[0]
  if (!framing) return null
  const rest = message.slice(framing.length)
  try {
    JSON.parse(rest)
    return rest
  } catch {
    return null
  }
}

type Headers = { name: string; value: string }[]
const header = (headers: Headers, name: string) =>
  headers.find((one) => one.name.toLowerCase() === name)?.value ?? ''
const fromObject = (headers: Record<string, string> = {}): Headers =>
  Object.entries(headers).map(([name, value]) => ({ name, value }))
const lines = (headers: Headers) =>
  headers.map((one) => `${one.name}: ${one.value}`).join('\n')

/** The names, and never a value, of request headers that may hold a form token or a sign-in. */
export const tokenHeadersIn = (headers: Record<string, string>): string[] =>
  Object.keys(headers)
    .map((name) => name.toLowerCase())
    .filter((name) => /csrf|xsrf|token|nonce|^authorization$/.test(name))

/** CWL's post back to the app: it holds the signed assertion. */
const isSignIn = ({ postData }: Paused['request']) =>
  postData?.includes('SAMLResponse') ?? false

/** An answer that is sent bit by bit and may never end: waiting for its body would hang the page. */
const streams = (headers: Headers) =>
  /event-stream|ndjson|jsonl|stream\+json|json-seq|x-mixed-replace/i.test(
    header(headers, 'content-type'),
  ) || /^no$/i.test(header(headers, 'x-accel-buffering'))

/** Every answer, before the page has it. */
const EVERY_ANSWER = { urlPattern: '*', requestStage: 'Response' }

interface Paused {
  requestId: string
  networkId?: string
  resourceType: string
  request: {
    url: string
    method: string
    headers: Record<string, string>
    postData?: string
  }
  responseErrorReason?: string
  responseStatusCode?: number
  responseHeaders?: Headers
}

/** A stream or a socket that is open: where it is, and what came that is not yet a message. */
interface Open {
  url: string
  events: boolean
  rest: string
  decoder: TextDecoder
  /** Its record is unread until its messages are sure to be seen. */
  followed: () => void
  /** Chrome is being asked for what has come: its end waits for the answer. */
  asking: boolean
  ended: boolean
}

export interface RecorderOptions {
  chrome: Chrome
  targetId: string
  who: Who
  traffic: Traffic
  /** The IdP's host, port and all. */
  idp: string
}

export class Recorder {
  #o: RecorderOptions
  /** Our session on the page, and those of its workers and frames of other sites. */
  #sessions = new Set<string>()
  /** Requests on their way, and the document each belongs to. */
  #inFlight = new Map<string, string>()
  /** Waited for once in full: a long poll does not cost that at every step. */
  #background = new Set<string>()
  /** What `Fetch` has shown us, so that what it has not is told apart. */
  #met = new Set<string>()
  #open = new Map<string, Open>()
  /** Bodies being read, by request, and the document that waits for each. */
  #reading = new Map<string, string>()
  #moved = Date.now()
  #page = ''
  /** What a change waits for before it is sent; and those that wait, to be told when given up. */
  #hold: Hold | null = null
  #held = new Map<string, AbortController>()
  /** The next page, asked for and not yet come. */
  #next: { id: string; since: number } | null = null
  #busyUntil = 0
  /** The longest a page took to come since whoever reads this set it to 0. */
  waitedMs = 0

  private constructor(options: RecorderOptions) {
    this.#o = options
  }

  static async attach(options: RecorderOptions): Promise<Recorder> {
    const recorder = new Recorder(options)
    const { sessionId } = await options.chrome.send<{ sessionId: string }>(
      'Target.attachToTarget',
      { targetId: options.targetId, flatten: true },
    )
    recorder.#sessions.add(sessionId)
    recorder.#page = sessionId
    // A page that moved on takes its requests with it: a command on one then fails, harmlessly.
    options.chrome.on((event) => void recorder.#on(event).catch(() => undefined))
    const send = (method: string, params = {}) =>
      options.chrome.send(method, params, sessionId)
    await send('Network.enable', { maxPostDataSize: 10_000_000 })
    // So that what is served is seen.
    await send('Network.setCacheDisabled', { cacheDisabled: true })
    await send('Network.setBypassServiceWorker', { bypass: true })
    await send('Fetch.enable', { patterns: [EVERY_ANSWER] })
    await send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: true,
      flatten: true,
    })
    return recorder
  }

  /** The next page has been waited for as long as any is. */
  get overdue(): boolean {
    return this.#next !== null && Date.now() - this.#next.since >= PAGE_MS
  }

  /** A change is held, or the next page is on its way and not overdue. */
  get #busy(): boolean {
    return this.#held.size > 0 || (this.#next !== null && !this.overdue)
  }

  /** When there was last such a reason for a page to stand still: now, if there is one. */
  get busyUntil(): number {
    return this.#busy ? Date.now() : this.#busyUntil
  }

  /** The next page is on its way no more: it is here, or it never will be. */
  #over(): void {
    if (this.#next) this.#busyUntil = Date.now()
    this.#next = null
  }

  /** Each POST, PUT, PATCH or DELETE to `origin` waits for `hold`, all else goes at once. */
  async holdChanges(hold: Hold | null, origin: string): Promise<void> {
    this.#hold = hold
    const asked = { urlPattern: `${origin}/*`, requestStage: 'Request' }
    await this.#o.chrome.send(
      'Fetch.enable',
      { patterns: hold ? [EVERY_ANSWER, asked] : [EVERY_ANSWER] },
      this.#page,
    )
  }

  /**
   * Waits until nothing has been on its way for 500 ms; false when it gave up after `ms`, the
   * time a change was held or the next page was on its way not counted: each has its own bound.
   */
  async settled(ms = SETTLE_MS): Promise<boolean> {
    let from = Date.now()
    this.#moved = from
    while (Date.now() - from < ms) {
      await sleep(25)
      if (this.#busy) from = this.#moved = Date.now()
      const waiting = [...this.#inFlight.keys(), ...this.#reading.keys()].some(
        (id) => !this.#background.has(id),
      )
      if (waiting) this.#moved = Date.now()
      else if (Date.now() - this.#moved >= QUIET_MS) return true
    }
    for (const waits of [this.#inFlight, this.#reading])
      for (const id of waits.keys()) this.#background.add(id)
    return false
  }

  /** Something reached this person where we cannot see it: on record, unread. */
  unseen(url: string): void {
    this.#add({ url, status: 200, headers: '', body: null })
  }

  /** The page is now this document: nothing asked for by the one before will be waited for. */
  committed(document: string): void {
    if (this.#next) this.waitedMs = Math.max(this.waitedMs, Date.now() - this.#next.since)
    this.#over()
    for (const waits of [this.#inFlight, this.#reading])
      for (const [id, of] of waits) if (of !== document) waits.delete(id)
    for (const open of this.#open.values()) this.#rest(open)
  }

  async #on({ method, params, sessionId }: CdpEvent): Promise<void> {
    if (sessionId === undefined || !this.#sessions.has(sessionId)) return
    const send = <T>(name: string, args = {}) =>
      this.#o.chrome.send<T>(name, args, sessionId)
    const id = String(params['requestId'] ?? '')
    const open = this.#open.get(id)
    switch (method) {
      case 'Target.attachedToTarget': {
        const child = params['sessionId'] as string
        this.#sessions.add(child)
        const tell = (name: string) =>
          this.#o.chrome.send(name, {}, child).catch(() => undefined)
        void tell('Network.enable')
        return void tell('Runtime.runIfWaitingForDebugger')
      }
      case 'Fetch.requestPaused':
        return this.#paused(params as unknown as Paused, send)
      case 'Network.requestWillBeSent': {
        const { url } = params['request'] as { url: string }
        if (!/^https?:/.test(url)) return
        this.#moved = Date.now()
        // The tab's own page, not a frame's: its frame has the target's id. A redirect is no new one.
        if (params['type'] === 'Document' && params['frameId'] === this.#o.targetId)
          if (this.#next?.id !== id) this.#next = { id, since: Date.now() }
        if (params['type'] !== 'EventSource')
          this.#inFlight.set(id, String(params['loaderId'] ?? ''))
        return
      }
      case 'Network.requestServedFromCache':
        // The page's own memory of an answer it was served before, and we recorded then.
        return void this.#met.add(id)
      case 'Network.responseReceived': {
        const response = params['response'] as {
          url: string
          status: number
          headers: Record<string, string>
        }
        if (open && params['type'] === 'EventSource') return open.followed()
        if (open) return this.#stream(id, open, send)
        if (this.#met.has(id) || !/^https?:/.test(response.url)) return
        // It reached the page and `Fetch` never showed it.
        const empty = /^(Image|Font|Preflight)$/.test(String(params['type']))
        return void this.#add({
          url: response.url,
          status: response.status,
          headers: lines(fromObject(response.headers)),
          body: empty ? '' : null,
        })
      }
      case 'Network.dataReceived': {
        const data = params['data'] as string | undefined
        if (open && data) this.#pieces(open, Buffer.from(data, 'base64'))
        return
      }
      case 'Network.loadingFinished':
      case 'Network.loadingFailed':
        this.#done(id)
        this.#held.get(id)?.abort()
        if (this.#next?.id === id) this.#over()
        // The page has given up on it, or has it: whatever is still being read, nobody waits for.
        this.#reading.delete(id)
        if (open) {
          open.ended = true
          if (!open.asking) this.#rest(open)
        }
        return void this.#open.delete(id)
      case 'Network.eventSourceMessageReceived': {
        const named = `event: ${String(params['eventName'])}\nid: ${String(params['eventId'])}`
        return this.#said(open?.url ?? '', String(params['data']), named)
      }
      case 'Network.webSocketCreated':
        return void this.#open.set(id, opened(String(params['url'])))
      case 'Network.webSocketHandshakeResponseReceived': {
        const { status, headers } = params['response'] as {
          status: number
          headers: Record<string, string>
        }
        const said = lines(fromObject(headers))
        return void this.#add({ url: open?.url ?? '', status, headers: said, body: '' })
      }
      case 'Network.webSocketFrameReceived': {
        const { opcode, payloadData } = params['response'] as {
          opcode: number
          payloadData: string
        }
        if (opcode === 1) return this.#said(open?.url ?? '', payloadData)
        if (opcode === 2)
          return this.#said(
            open?.url ?? '',
            bodyText(Buffer.from(payloadData, 'base64'), ''),
          )
        return
      }
      case 'Network.webSocketClosed':
        return void this.#open.delete(id)
    }
  }

  async #paused(
    paused: Paused,
    send: <T>(name: string, args?: object) => Promise<T>,
  ): Promise<void> {
    const { requestId, networkId, request, responseStatusCode: status } = paused
    if (status === undefined && paused.responseErrorReason === undefined)
      return this.#leaves(paused, send)
    const at = Date.now()
    if (networkId) this.#met.add(networkId)
    const reading = networkId ?? requestId
    this.#reading.set(reading, this.#inFlight.get(reading) ?? '')
    let ended = true
    try {
      if (status === undefined || this.#isIdp(request.url)) return
      const headers = paused.responseHeaders ?? []
      const type = header(headers, 'content-type')
      const record = (body: string | null) =>
        this.#add({
          url: request.url,
          method: request.method,
          status,
          at,
          requestBody: isSignIn(request) ? null : (request.postData ?? null),
          requestType: header(fromObject(request.headers), 'content-type') || null,
          tokenHeaders: tokenHeadersIn(request.headers),
          headers: lines(headers),
          body,
        })
      const redirect = status >= 300 && status < 400 && header(headers, 'location') !== ''
      if (
        redirect ||
        [204, 205, 304].includes(status) ||
        /^(HEAD|OPTIONS)$/.test(request.method)
      )
        return void record('')
      // From here on it is on record, unread until its body is all here.
      const complete = record(null)
      if (streams(headers)) {
        // Its messages are recorded as they come, each its own.
        if (networkId)
          this.#open.set(
            networkId,
            opened(request.url, /event-stream/i.test(type), () => complete?.('')),
          )
        return
      }
      const read = send<{ body: string; base64Encoded: boolean }>(
        'Fetch.getResponseBody',
        {
          requestId,
        },
      ).then(
        ({ body, base64Encoded }) =>
          // Not in base64, Chrome has already made it a string: no charset is left to undo.
          base64Encoded
            ? bodyText(Buffer.from(body, 'base64'), type, paused.resourceType)
            : bodyText(
                Buffer.from(body),
                type.replace(/charset=[^;]*/i, ''),
                paused.resourceType,
              ),
        () => null,
      )
      const late = Symbol()
      const body = await Promise.race([read, sleep(BODY_MS).then(() => late)])
      ended = body !== late
      if (typeof body === 'string') complete?.(body)
    } finally {
      this.#reading.delete(reading)
      if (networkId) this.#done(networkId)
      // Always: a request left paused hangs the page. One whose body never ended can only be
      // failed (measured: continuing waits for the body too).
      await (ended
        ? send('Fetch.continueRequest', { requestId })
        : send('Fetch.failRequest', { requestId, errorReason: 'TimedOut' }))
    }
  }

  /** A request that is about to leave: only asked of us while changes are held. */
  async #leaves(
    { requestId, networkId = requestId, request }: Paused,
    send: <T>(name: string, args?: object) => Promise<T>,
  ): Promise<void> {
    const { method, url, postData = null } = request
    let left: Awaited<ReturnType<Hold>> | undefined
    if (this.#hold && /^(POST|PUT|PATCH|DELETE)$/.test(method) && !isSignIn(request)) {
      const gone = new AbortController()
      this.#held.set(networkId, gone)
      left = await this.#hold({ method, url, body: postData }, gone.signal)
      this.#held.delete(networkId)
      this.#busyUntil = Date.now()
      // The app is asked only now.
      if (this.#next?.id === networkId) this.#next.since = Date.now()
    }
    await send('Fetch.continueRequest', { requestId })
    left?.(performance.now())
  }

  /** A stream read by `fetch`: Chrome hands over what has come, then each piece as it comes. */
  async #stream(
    requestId: string,
    open: Open,
    send: <T>(name: string, args?: object) => Promise<T>,
  ): Promise<void> {
    open.asking = true
    this.#reading.set(requestId, '')
    try {
      const { bufferedData } = await send<{ bufferedData: string }>(
        'Network.streamResourceContent',
        { requestId },
      )
      this.#pieces(open, Buffer.from(bufferedData, 'base64'))
      open.followed()
    } catch {
      // It ended before it could be followed: then all of it is here.
      const { body, base64Encoded } = await send<{
        body: string
        base64Encoded: boolean
      }>('Network.getResponseBody', { requestId })
      this.#pieces(open, Buffer.from(body, base64Encoded ? 'base64' : 'utf8'))
      open.ended = true
      open.followed()
    } finally {
      open.asking = false
      if (open.ended) this.#rest(open)
      this.#reading.delete(requestId)
      this.#moved = Date.now()
    }
  }

  #pieces(open: Open, bytes: Uint8Array): void {
    const pieces = (open.rest + open.decoder.decode(bytes, { stream: true })).split(
      open.events ? /\r?\n\r?\n/ : /\r?\n/,
    )
    open.rest = pieces.pop() ?? ''
    for (const piece of pieces)
      if (piece.trim()) this.#message(open.url, piece, open.events)
  }

  /** What came of a message whose end never will. */
  #rest(open: Open): void {
    if (open.rest.trim()) this.#message(open.url, open.rest, open.events)
    open.rest = ''
  }

  /** One message of a stream: an event's `data` is its body, and its other lines its headers. */
  #message(url: string, text: string, event: boolean): void {
    if (!event) return this.#said(url, text)
    const [data, others] = [[] as string[], [] as string[]]
    for (const line of text.split(/\r?\n/))
      if (/^data:/.test(line)) data.push(line.replace(/^data: ?/, ''))
      else others.push(line)
    this.#said(url, data.join('\n'), others.join('\n'))
  }

  /** One message of a stream or a socket, and again without its framing, for rules that read JSON. */
  #said(url: string, body: string | null, headers = ''): void {
    const one = { url, method: 'MESSAGE', status: 200, headers }
    this.#add({ ...one, body })
    const bare = body === null ? null : unframed(body)
    if (bare !== null) this.#add({ ...one, body: bare })
  }

  #add(
    received: Omit<Received, 'who' | 'method' | 'at' | 'requestBody' | 'requestType'> &
      Partial<Received>,
  ): ((body: string) => void) | undefined {
    if (this.#isIdp(received.url)) return undefined
    return this.#o.traffic.add({
      method: 'GET',
      at: Date.now(),
      requestBody: null,
      requestType: null,
      ...received,
      who: this.#o.who,
    })
  }

  #isIdp(url: string): boolean {
    return URL.parse(url)?.host === this.#o.idp
  }

  #done(id: string): void {
    if (this.#inFlight.delete(id)) this.#moved = Date.now()
    this.#background.delete(id)
  }
}

const opened = (url: string, events = false, followed = () => {}): Open => ({
  url,
  events,
  rest: '',
  decoder: new TextDecoder(),
  followed,
  asking: false,
  ended: false,
})
