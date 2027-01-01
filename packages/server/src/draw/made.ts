import { cleanPage, PAGE_MOST } from './clean.js'
import type { Drawn } from './drawer.js'
import type { PageIs } from './ideas.js'

/**
 * WHAT A ROOM PRINTS OF A DESIGN (kit/read-out.mjs), READ AS A STRANGER'S: that program runs beside pi, and may have been
 * fooled. A line that is not as we expect is as a file that is not there, and nothing of one is ever said again.
 */
export interface Made {
  pages: Drawn['pages']
  /** All but the frozen pages, which are in `pages` as we send them: what they were made from, and their pictures. */
  files: Drawn['files']
  /** What is missing before it is a design, in our words, for pi. */
  lacks: string[]
}

/** All the files of one, together (kit/read-out.mjs). */
const TOO_LARGE =
  'the design’s files are too large together: all of them, with the pictures, may be 8 MiB at most'
/** Of all that one design prints: 8 MiB of files, in base64, and their names. */
export const PRINTED_MOST = 12 * 1024 * 1024
const FILES_MOST = 500
const SIZES = ['laptop', 'phone'] as const

const PATH_MOST = 200
/** One name of a path. It begins with no dot, so none is `..` or hidden. */
const PART = /^[\w@+](?:[\w@+.\- ]*[\w@+\-])?$/
const KIND = /\.(?:html|css|svg|woff2|png|jpg|webp)$/
/** Within its own folder, of a kind that a page is made of, and in no folder that could also be a file. */
function isPath(path: string): boolean {
  const parts = path.split('/')
  return (
    path.length <= PATH_MOST &&
    parts.every(
      (part, n) => PART.test(part) && KIND.test(part) === (n === parts.length - 1),
    )
  )
}

/** A whole number of bytes, written as base64 is written: null for anything else. */
function bytesIn(base64: string): Buffer | null {
  const bytes = Buffer.from(base64, 'base64')
  return bytes.toString('base64') === base64 ? bytes : null
}

/** `base64` null: it is there, and there was no room for it. */
function fileIn(line: string): { path: string; base64: string | null } | null {
  let said: unknown
  try {
    said = JSON.parse(line)
  } catch {
    return null
  }
  const { path, base64, size } = (said ?? {}) as Record<string, unknown>
  if (typeof path !== 'string' || !isPath(path)) return null
  if (typeof base64 === 'string') return { path, base64 }
  return typeof size === 'number' ? { path, base64: null } : null
}

/** Base64 has four characters for three bytes. */
const isLarge = (base64: string) => base64.length > (PAGE_MOST / 3) * 4 + 4

/** Reading and cleaning one page takes a while, and our server has others to answer in between. */
const breath = () => new Promise<void>((done) => setImmediate(done))

export async function madeOf(lines: string[], pages: PageIs[]): Promise<Made> {
  const frozen = new Map<string, string | null>()
  const files = new Map<string, string>()
  for (const line of lines.slice(0, FILES_MOST)) {
    const file = fileIn(line)
    if (file === null) continue
    const into = /^[^/]+\.(?:laptop|phone)\.html$/.test(file.path) ? frozen : files
    // The first of two: read-out prints none twice.
    if (into.has(file.path)) continue
    if (into === frozen) frozen.set(file.path, file.base64)
    else if (file.base64 !== null && bytesIn(file.base64) !== null)
      files.set(file.path, file.base64)
  }

  const made: Made = {
    pages: [],
    files: [...files].map(([path, base64]) => ({ path, base64 })),
    lacks: [],
  }
  let isTooLarge = false
  for (const { key } of pages)
    for (const size of SIZES) {
      await breath()
      const base64 = frozen.get(`${key}.${size}.html`)
      const page = pageIn(base64)
      isTooLarge ||= base64 === null
      if ('html' in page) made.pages.push({ key, size, html: page.html })
      else made.lacks.push(`${key}.html, frozen for a ${size}: ${page.refused}`)
    }
  if (isTooLarge) made.lacks.unshift(TOO_LARGE)
  return made
}

function pageIn(base64: string | null | undefined): ReturnType<typeof cleanPage> {
  if (base64 === undefined) return { refused: 'it is not there' }
  if (base64 === null) return { refused: 'there was no room for it' }
  // Before a byte of it is read.
  if (isLarge(base64)) return { refused: 'it is too large' }
  const bytes = bytesIn(base64)
  if (bytes === null) return { refused: 'it cannot be read' }
  const page = cleanPage(bytes)
  return 'html' in page
    ? page
    : { refused: `it cannot be shown, for it is ${page.refused}` }
}
