import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Config } from '../config.js'
import type { Drawer, Drawn } from './drawer.js'
import { DESIGNS, ideasIn, type Ideas } from './ideas.js'

/**
 * MOCK MODE'S DRAWER: no pi, no room and no money, but three real designs of the trial's, of a booking app, whatever was
 * asked for. One comes every 4 seconds, with its pages counted up to that, and a redraw is the second again, by another name. In any other mode this throws
 * as our server starts: an instructor must never be shown a mock-up of an app that is not theirs.
 *
 * `ready-made/` was made once, by hand: each page as it was frozen in the trial, through `cleanPage`. The pages before
 * sign-in of the second and third were written for this, from each design's own front page and styles.
 */
const EVERY_MS = 4_000
const AT = new URL('./ready-made/', import.meta.url)
const SIZES = ['laptop', 'phone'] as const

const read = (file: string) => readFileSync(new URL(file, AT))

export function readyMade(mode: Config['mode'], everyMs = EVERY_MS): Drawer {
  if (mode !== 'mock') throw new Error('the ready-made mock-ups are mock mode’s alone')
  return {
    async draw(orders, on) {
      const ideas = ideasIn(read('ideas.json').toString()) as Ideas
      const { from, done } = orders
      if (from === undefined) on.ideas(ideas)
      const ids =
        from === undefined ? DESIGNS.filter((id) => !done.includes(id)) : [from.id]
      const of = ideas.pages.length
      for (const [n, id] of ids.entries()) {
        for (let step = 1; step <= of; step += 1) {
          if (await isStopped(on.stopped, everyMs / of)) return 'stopped'
          // As if all were drawn at once, each to its own end.
          on.written(
            ids.slice(n).map((one, more) => ({
              ...{ id: one, of },
              ready: Math.floor((n * of + step) / (n + more + 1)),
            })),
          )
        }
        on.drawn(from === undefined ? designOf(ideas, id, id) : again(ideas, id))
      }
      return 'done'
    },
  }
}

/** Looked at often: whoever presses Stop waits for it. */
async function isStopped(stopped: () => boolean, ms: number): Promise<boolean> {
  for (let left = ms; left > 0 && !stopped(); left -= 100)
    await new Promise((done) => setTimeout(done, Math.min(left, 100)))
  return stopped()
}

/** One of the three, under an id. */
function designOf({ pages, designs }: Ideas, which: string, id: string): Drawn {
  const { name, say, organised, look } = designs.find((one) => one.id === which)!
  return {
    ...{ id, design: { name, say, organised, look }, is: pages, files: [] },
    pages: pages.flatMap(({ key }) =>
      SIZES.map((size) => ({
        ...{ key, size },
        html: gunzipSync(read(`${which}.${key}.${size}.html.gz`)).toString(),
      })),
    ),
  }
}

function again(ideas: Ideas, id: string): Drawn {
  const second = designOf(ideas, 'two', id)
  const { name } = second.design
  return {
    ...second,
    design: { ...second.design, name: `${name}, drawn again ${id.slice(-1)}` },
  }
}
