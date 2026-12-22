import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from '../store/db.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import type { Mailer } from './mail.js'
import { createModelWatch } from './model-watch.js'

/**
 * THE SLOWER MODEL, TASK 4: the Manifest team hears, once a day, that the usual model is not
 * answering. It begins at the third fallback in ten minutes with no usual answer between, and ends
 * at the first usual answer after; the store keeps it, so a restart sends no other.
 */
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** 3:49pm in Vancouver, on daylight time all year since 2026. */
const START = Date.parse('2026-12-21T22:49:00.000Z')
const TEAM = 'manifest-team@example.test'
const CAPABLE = 'default-chat-large'
const SUBJECT = 'Manifest is running on its smaller model'
const BODY =
  "Since 3:49pm, calls to our usual model have been answered by the smaller one. People can still make apps, more slowly and less well. `make doctor` says why. We'll write again tomorrow if it is still so."

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})

type Mail = { to: string; subject: string; text: string }

function setUp(options: { to?: string | undefined; failing?: () => boolean } = {}) {
  const { dir, remove } = scratchDir()
  cleanups.push(remove)
  const file = join(dir, 'app.sqlite')
  const sent: Mail[] = []
  const lines: string[] = []
  let at = START
  let tries = 0
  const mailer: Mailer = {
    async send(message) {
      tries++
      if (options.failing?.() === true) throw new Error('connection refused')
      sent.push(message)
    },
  }
  let store!: Store
  let wait: (ms: number) => Promise<void> = async () => undefined
  const boot = () => {
    store = openStore(file)
    const opened = store
    cleanups.push(() => {
      try {
        opened.close()
      } catch {
        // Closed by the restart.
      }
    })
    return createModelWatch({
      store,
      mailer,
      to: 'to' in options ? options.to : TEAM,
      now: () => new Date(at),
      wait: (ms) => wait(ms),
      write: (line) => lines.push(line),
    })
  }
  let watch = boot()
  watch.start()
  /** Let the sends under way settle. */
  const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
  return {
    file,
    sent,
    lines,
    tries: () => tries,
    hear: async (fallback: boolean | null, asked = CAPABLE) => {
      watch.heard(asked, fallback)
      await settled()
    },
    pass: (ms: number) => void (at += ms),
    waiting: (next: (ms: number) => Promise<void>) => void (wait = next),
    restart: async () => {
      store.close()
      watch = boot()
      watch.start()
      await settled()
    },
  }
}

async function begun(options: Parameters<typeof setUp>[0] = {}) {
  const s = setUp(options)
  for (let i = 0; i < 3; i++) {
    await s.hear(true)
    s.pass(MINUTE)
  }
  return s
}

describe('the model watch: when it begins and ends', () => {
  it('two fallbacks send nothing; the third sends one, in Rich’s words, from when the first came; fifty more send none', async () => {
    const s = setUp()
    await s.hear(true)
    s.pass(MINUTE)
    await s.hear(true)
    expect([s.sent, s.lines]).toEqual([[], []])
    s.pass(MINUTE)
    await s.hear(true)
    expect(s.sent).toEqual([{ to: TEAM, subject: SUBJECT, text: BODY }])
    for (let i = 0; i < 50; i++) await s.hear(true)
    expect(s.sent).toHaveLength(1)
    expect(s.lines).toHaveLength(1)
  })

  it('three fallbacks over more than ten minutes, or with a usual answer between, are not one', async () => {
    const slow = setUp()
    for (let i = 0; i < 6; i++) {
      await slow.hear(true)
      slow.pass(6 * MINUTE)
    }
    expect([slow.sent, slow.lines]).toEqual([[], []])
    const mixed = setUp()
    for (const fallback of [true, true, false, true, true, false, true])
      await mixed.hear(fallback)
    expect([mixed.sent, mixed.lines]).toEqual([[], []])
  })

  it('a day later, while it lasts: one more, and not a minute sooner', async () => {
    const s = await begun()
    s.pass(DAY - 4 * MINUTE)
    await s.hear(true)
    expect(s.sent).toHaveLength(1)
    s.pass(4 * MINUTE)
    await s.hear(true)
    await s.hear(true)
    expect(s.sent).toHaveLength(2)
  })

  it('a usual answer ends it, with a line; three more begin another', async () => {
    const s = await begun()
    await s.hear(false)
    await s.hear(false)
    expect(s.lines).toHaveLength(2)
    await s.hear(true)
    await s.hear(true)
    expect(s.sent).toHaveLength(1)
    await s.hear(true)
    expect(s.sent).toHaveLength(2)
    expect(s.lines).toHaveLength(3)
  })

  it('an app answered by the on-campus model it asked for says nothing of the usual one: it neither ends it nor begins it', async () => {
    const s = setUp()
    for (let i = 0; i < 3; i++) {
      await s.hear(true)
      await s.hear(false, 'default-chat-onprem')
    }
    expect(s.sent).toHaveLength(1)
    await s.hear(false, 'default-chat-onprem')
    await s.hear(true)
    expect([s.sent.length, s.lines.length]).toEqual([1, 1])
  })
})

describe('the model watch: nobody answering, the usual model or the smaller (Rich, 2026-12-21: we pause)', () => {
  it('counts as the usual model failing: a line at the third, and at the end; never the email, which would say a smaller one answers', async () => {
    const s = setUp()
    for (let i = 0; i < 3; i++) await s.hear(null)
    expect(s.lines).toHaveLength(1)
    expect(s.lines[0]).toMatch(/nothing answers for it/)
    s.pass(DAY)
    await s.hear(null)
    expect([s.sent, s.tries()]).toEqual([[], 0])
    await s.hear(false)
    expect(s.lines).toHaveLength(2)
  })

  it('then the smaller one answers: the email, from when it began to', async () => {
    const s = setUp()
    for (let i = 0; i < 3; i++) await s.hear(null)
    s.pass(60 * MINUTE)
    await s.hear(true)
    expect(s.sent.map((mail) => mail.text)).toEqual([BODY.replace('3:49pm', '4:49pm')])
    expect(s.lines).toHaveLength(1)
  })

  it('an unanswered call between fallbacks: the email never claims the time before it', async () => {
    const s = setUp()
    await s.hear(true)
    await s.hear(null)
    s.pass(MINUTE)
    await s.hear(true)
    expect(s.sent.map((mail) => mail.text)).toEqual([BODY.replace('3:49pm', '3:50pm')])
  })

  it('nobody answering while that email still tries to go: it is not sent, and the next fallback sends its own', async () => {
    let down = true
    let again!: () => void
    const s = setUp({ failing: () => down })
    s.waiting(() => new Promise((resolve) => (again = resolve)))
    for (let i = 0; i < 3; i++) await s.hear(true)
    await s.hear(null)
    down = false
    again()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(s.sent).toEqual([])
    s.pass(MINUTE)
    await s.hear(true)
    expect(s.sent.map((mail) => mail.text)).toEqual([BODY.replace('3:49pm', '3:50pm')])
  })
})

describe('the model watch: a restart, and a mail server that is down', () => {
  it('a restart in between sends no other, and the day is counted from the one sent', async () => {
    const s = await begun()
    await s.restart()
    await s.hear(true)
    expect(s.sent).toHaveLength(1)
    s.pass(DAY)
    await s.hear(true)
    expect(s.sent).toHaveLength(2)
    await s.restart()
    await s.hear(false)
    expect(s.lines.at(-1)).toMatch(/again/)
  })

  it('a restart while it was still being sent: that one is sent', async () => {
    let down = true
    const s = setUp({ failing: () => down })
    s.waiting(() => new Promise(() => undefined))
    for (let i = 0; i < 3; i++) await s.hear(true)
    expect(s.sent).toEqual([])
    down = false
    await s.restart()
    expect(s.sent).toHaveLength(1)
    await s.restart()
    expect(s.sent).toHaveLength(1)
  })

  it('never sent in an hour of trying: said to the operator, and tried again at the next fallback', async () => {
    let down = true
    const s = setUp({ failing: () => down })
    for (let i = 0; i < 3; i++) await s.hear(true)
    expect(s.tries()).toBeGreaterThan(3)
    expect(s.lines).toHaveLength(2)
    down = false
    await s.hear(true)
    expect(s.sent).toHaveLength(1)
  })

  it('over before it could be sent: not sent', async () => {
    let down = true
    let again!: () => void
    const s = setUp({ failing: () => down })
    s.waiting(() => new Promise((resolve) => (again = resolve)))
    for (let i = 0; i < 3; i++) await s.hear(true)
    await s.hear(false)
    down = false
    again()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(s.sent).toEqual([])
  })
})

describe('the model watch: whom it tells, and what', () => {
  it('no address set: no email, and still a line at the start and at the end', async () => {
    const s = await begun({ to: undefined })
    s.pass(DAY)
    await s.hear(true)
    await s.hear(false)
    expect([s.sent, s.tries()]).toEqual([[], 0])
    expect(s.lines).toHaveLength(2)
  })

  it('the email and what is kept hold a time and a model’s name, and nothing of anyone’s', async () => {
    const s = await begun()
    const [{ subject, text }] = s.sent as [Mail]
    expect(`${subject}\n${text}`).toBe(`${SUBJECT}\n${BODY}`)
    expect(JSON.parse(dumpAll(s.file)['model_outage']!)).toEqual([
      {
        id: 1,
        model: CAPABLE,
        since: new Date(START).toISOString(),
        smaller_since: new Date(START).toISOString(),
        emailed_at: new Date(START + 2 * MINUTE).toISOString(),
        sending: 0,
      },
    ])
    // The operator's log never holds the team's address.
    expect(s.lines.join('\n')).not.toContain(TEAM)
  })

  it('never throws into the call it hears', async () => {
    const s = setUp()
    const { store, watch } = (() => {
      const store = openStore(':memory:')
      return {
        store,
        watch: createModelWatch({
          store,
          mailer: { send: async () => undefined },
          to: TEAM,
          now: () => new Date(START),
          write: (line) => s.lines.push(line),
        }),
      }
    })()
    store.close()
    expect(() => watch.heard(CAPABLE, true)).not.toThrow()
    expect(s.lines).toHaveLength(1)
  })
})
