import { readFileSync } from 'node:fs'
import { DESIGNS } from './ideas.js'

/**
 * WHAT THE ROOM IS GIVEN OF OURS, for every app alike: the instructions pi is started with, the prompts, and the small
 * programs it runs, or is run by. They go in with the job and are no part of pi's image, so a change to one makes no new image. Our
 * server runs from its source, so they are read from beside this file, once, as it starts.
 *
 * What it does not give, and whoever draws must put there: `/job/brief.md`, and `/workspace/ui`, the components. For a
 * redraw also `/job/change.md` (`changeAsked`), and every design there is in `/workspace/<its id>/`: the files it was
 * kept with, and its `design.json` (`designFile`). pi then writes the new one's own, which `redrawnIn` reads.
 */
const read = (file: string) => readFileSync(new URL(`./kit/${file}`, import.meta.url))
const SYSTEM = read('SYSTEM.md').toString()
const IDEAS = read('ideas.md').toString()
const DRAW = read('draw.md').toString()
const REDRAW = read('redraw.md').toString()

/** By whole path, as a room's files are given (builders/pi/goes-to.ts, which only a builder may import). */
type Files = { path: string; bytes: Buffer }[]
const FILES = [
  ...['bash.mjs', 'freeze.mjs', 'hides.mjs', 'in-page.mjs', 'moves.mjs', 'pi.mjs'],
  ...['read-out.mjs', 'signs.mjs', 'written.mjs'],
].map((file) => ({
  path: `/job/${file}`,
  bytes: read(file),
}))

/** A design drawn again: `redraw-1`, `redraw-2`. An id is a folder's name, and stands in a prompt. */
const REDRAWN = /^redraw-[1-9]$/
const isFirst = (id: string) => DESIGNS.some((one) => one === id)
const isRedrawn = (id: string) => REDRAWN.test(id)
/** Whether it is the id of a design of ours, and so a folder's name that may stand in a path. */
export const isDesign = (id: string): boolean => isFirst(id) || isRedrawn(id)
function must(ours: boolean) {
  if (!ours) throw new Error('not a design of ours')
}

export interface DrawKit {
  system: string
  ideas: string
  /** `one`, `two` or `three`. */
  draw(id: string): string
  /** `from`: any design; `id`: `redraw-1` to `redraw-9`, and another than `from`. */
  redraw(from: string, id: string): string
  files: Files
}

export function drawKit(): DrawKit {
  return {
    system: SYSTEM,
    ideas: IDEAS,
    draw(id) {
      must(isFirst(id))
      return DRAW.replaceAll('@ID@', id)
    },
    redraw(from, id) {
      must(isDesign(from) && isRedrawn(id) && from !== id)
      return REDRAW.replaceAll('@FROM@', from).replaceAll('@ID@', id)
    },
    files: FILES.map((file) => ({ ...file })),
  }
}
