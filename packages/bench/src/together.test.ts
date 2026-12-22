import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Together, WAIT_MS, type Change } from './together.ts'

const book: Change = { method: 'POST', url: 'https://app/slots/3/book', body: 'why=x' }
const draft: Change = { method: 'PUT', url: 'https://app/draft', body: 'why=x' }

/** Both sides' holds, and what was let go, in order. */
function race() {
  const together = new Together(['studentA', 'studentB'])
  const gone: string[] = []
  const send = (
    side: 0 | 1,
    change: Change,
    at = 0,
    signal = new AbortController().signal,
  ) =>
    together
      .hold(side)(change, signal)
      .then((left) => {
        gone.push(`${side} ${change.method}`)
        left(at)
      })
  return { together, gone, send }
}
const soon = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('Together', () => {
  it('holds one side’s change until the other has one, and lets both go', async () => {
    const { together, gone, send } = race()
    void send(0, book, 10)
    await vi.advanceTimersByTimeAsync(WAIT_MS - 1)
    expect(gone).toEqual([])
    void send(1, book, 10.4)
    await soon()
    expect(gone).toEqual(['0 POST', '1 POST'])
    expect(together.outcome()).toEqual({
      ran: true,
      said: 'both sent POST /slots/3/book, 0.4 ms apart',
      apartMs: [0.4],
    })
  })

  it('does it again for each further pair', async () => {
    const { together, gone, send } = race()
    void send(0, draft)
    void send(1, draft)
    await soon()
    void send(1, book)
    await soon()
    expect(gone).toHaveLength(2)
    void send(0, book, 3)
    await soon()
    expect(gone).toHaveLength(4)
    expect(together.outcome()).toMatchObject({ ran: true, apartMs: [0, 3] })
  })

  it('is not run when nobody sent anything', () => {
    expect(race().together.outcome()).toMatchObject({ ran: false, apartMs: [] })
  })

  it('lets one go when the other is done, or has not come in time, and is then not run', async () => {
    for (const end of ['done', 'late', 'done before', 'over'] as const) {
      const { together, gone, send } = race()
      if (end === 'done before') together.done(1)
      void send(0, book)
      await soon()
      if (end !== 'done before') expect(gone).toEqual([])
      if (end === 'done') together.done(1)
      if (end === 'over') together.over()
      await vi.advanceTimersByTimeAsync(end === 'late' ? WAIT_MS : 0)
      expect(gone).toEqual(['0 POST'])
      const { ran, said } = together.outcome()
      expect(ran).toBe(false)
      expect(said).toContain('studentA sent POST /slots/3/book alone')
    }
  })

  it('is not run when a second step was made by one alone, though the first was a race', async () => {
    const { together, send } = race()
    void send(0, draft)
    void send(1, draft)
    together.done(1)
    void send(0, book)
    await soon()
    expect(together.outcome().ran).toBe(false)
  })

  it('lets the loser try the very same again', async () => {
    const { together, gone, send } = race()
    void send(0, book)
    void send(1, book)
    together.done(0)
    void send(1, book)
    await soon()
    expect(gone).toHaveLength(3)
    expect(together.outcome().ran).toBe(true)
    // Another body is another change: a second step at the same address.
    void send(1, { ...book, body: 'confirm=yes' })
    await soon()
    expect(together.outcome().ran).toBe(false)
  })

  it('knows a form sent again by its fields, not by its boundary', async () => {
    const form = (mark: string) => ({
      ...book,
      body: `------WebKitFormBoundary${mark}\r\nname="slot"\r\n\r\n3\r\n`,
    })
    const { together, send } = race()
    void send(0, form('a1'))
    void send(1, form('b2'))
    together.done(0)
    void send(1, form('c3'))
    await soon()
    expect(together.outcome().ran).toBe(true)
  })

  it('does not take two different changes for a race', async () => {
    const { together, gone, send } = race()
    void send(0, draft)
    void send(1, book)
    await soon()
    expect(gone).toHaveLength(2)
    expect(together.outcome().ran).toBe(false)
  })

  it('takes one address with two ids for one kind of change', async () => {
    const { together, send } = race()
    void send(0, book)
    void send(1, { ...book, url: 'https://app/slots/4/book?x=1' })
    await soon()
    expect(together.outcome().ran).toBe(true)
  })

  it('forgets what the page gave up', async () => {
    const { together, gone, send } = race()
    const stop = new AbortController()
    void send(0, book, 0, stop.signal)
    stop.abort()
    await soon()
    void send(1, book)
    await soon()
    expect(gone).toEqual(['0 POST'])
    void send(0, book)
    await soon()
    expect(gone).toHaveLength(3)
    expect(together.outcome()).toMatchObject({ ran: true, apartMs: [0] })
  })

  it('is not run when the two left too far apart, or one never did', async () => {
    const { together, send } = race()
    void send(0, book, 0)
    void send(1, book, 21)
    await soon()
    expect(together.outcome()).toMatchObject({ ran: false, apartMs: [21] })
    const other = new Together(['studentA', 'studentB'])
    const signal = new AbortController().signal
    void other
      .hold(0)(book, signal)
      .then((left) => left(1))
    void other.hold(1)(book, signal)
    await soon()
    expect(other.outcome().ran).toBe(false)
  })
})
