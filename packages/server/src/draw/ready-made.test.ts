import { readdirSync, readFileSync, statSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { drawerFor } from '../app.js'
import { cleanPage } from './clean.js'
import type { DrawEvents, DrawOrders, Drawn } from './drawer.js'
import type { Ideas } from './ideas.js'
import { readyMade } from './ready-made.js'

const AT = new URL('./ready-made/', import.meta.url)
const PAGES = readdirSync(AT).filter((file) => file.endsWith('.gz'))

function hearing() {
  const drawn: Drawn[] = []
  const ideas: Ideas[] = []
  const wants = { stop: false }
  const on = {
    ideas: (its: Ideas) => void ideas.push(its),
    written: () => undefined,
    drawn: (its: Drawn) => void drawn.push(its),
    stopped: () => wants.stop,
  } as unknown as DrawEvents
  return { drawn, ideas, wants, on }
}
const orders = (over: Partial<DrawOrders> = {}) =>
  ({ ideas: null, done: [], sessions: {}, ...over }) as unknown as DrawOrders

describe('the ready-made mock-ups', () => {
  it('are mock mode’s alone: any other is thrown, before anything is drawn', async () => {
    expect(() => readyMade('edge')).toThrow('mock mode')
    // The room's own drawer refuses this before it asks for a room.
    const ill = orders({ components: 'x' })
    const { on } = hearing()
    await expect(drawerFor({ mode: 'edge' }).draw(ill, on)).rejects.toThrow(
      'not a version',
    )
  })

  it('are small, each as cleanPage leaves it, and name nobody we know', () => {
    const all = readdirSync(AT).reduce(
      (sum, file) => sum + statSync(new URL(file, AT)).size,
      0,
    )
    expect(all).toBeLessThan(1.5 * 1024 * 1024)
    expect(PAGES).toHaveLength(3 * 4 * 2)
    for (const file of PAGES) {
      const html = gunzipSync(readFileSync(new URL(file, AT))).toString()
      expect(cleanPage(Buffer.from(html)), file).toEqual({ html })
      expect(html, file).not.toMatch(/\b(Rich|Tape|instructor@)\b/)
    }
  }, 30_000)

  it('say why we would pick one by the reason alone', () => {
    const { pick } = JSON.parse(readFileSync(new URL('ideas.json', AT), 'utf8')) as Ideas
    expect(pick.why).toMatch(/^Students can find a free stretch/)
  })

  it('come one at a time, each whole, and the second again for a redraw, by another name', async () => {
    const { drawn, ideas, on } = hearing()
    const drawer = readyMade('mock', 1)
    expect(await drawer.draw(orders({ done: ['two'] }), on)).toBe('done')
    expect(drawn.map(({ id }) => id)).toEqual(['one', 'three'])
    for (const design of drawn) {
      expect(design.is.map(({ key }) => key)).toEqual([
        'welcome',
        'front',
        'student',
        'desk',
      ])
      expect(design.pages).toHaveLength(8)
      expect(design.design.name).toBe(
        ideas[0]!.designs.find(({ id }) => id === design.id)!.name,
      )
    }
    const from = { designs: [], from: 'one', id: 'redraw-1', words: 'w' }
    await drawer.draw(orders({ from }), on)
    const two = ideas[0]!.designs[1]!
    expect(drawn[2]).toMatchObject({ id: 'redraw-1', design: { look: two.look } })
    expect(drawn[2]!.design.name).not.toBe(two.name)
    expect(ideas).toHaveLength(1)
  })

  it('end at a stop', async () => {
    const { drawn, wants, on } = hearing()
    const drawing = readyMade('mock', 60_000).draw(orders(), on)
    wants.stop = true
    expect(await drawing).toBe('stopped')
    expect(drawn).toEqual([])
  })
})
