// written.mjs <workspace> <from, or -> <designs, with a comma between> <page...>: how many of these pages each design has by now, as
// one line, [2,0,1]. For a design drawn from another: how many are no longer as they are in that one, for it begins as a
// copy. Our server asks now and then, to say how far the drawing is (draw/looking.ts). It reads no more than that needs,
// follows no link, changes nothing, and starts nothing: so it always ends by itself. What it says is taken for a stranger's.
import fs from 'node:fs'
import path from 'node:path'

/** A page that we compare. A larger one is not read: it counts only once its size is another. */
const MOST = 2 * 1024 * 1024
const { O_NOFOLLOW, O_NONBLOCK, O_RDONLY } = fs.constants

const [workspace, from, designs, ...pages] = process.argv.slice(2)

/** What `read` makes of a page that is there and has something in it; null for any other, and for what only leads to one. */
function orNull(design, page, read) {
  const folder = path.join(workspace, design)
  let file
  try {
    if (!fs.lstatSync(folder).isDirectory()) return null
    // Without waiting: a pipe by that name would hold us for ever.
    file = fs.openSync(
      path.join(folder, `${page}.html`),
      O_RDONLY | O_NOFOLLOW | O_NONBLOCK,
    )
    const its = fs.fstatSync(file)
    return its.isFile() && its.size > 0 ? read(file, its.size) : null
  } catch {
    return null
  } finally {
    if (file !== undefined) fs.closeSync(file)
  }
}
const sizeOf = (design, page) => orNull(design, page, (_file, size) => size)
const bytesOf = (design, page) =>
  orNull(design, page, (file, size) => {
    const bytes = Buffer.alloc(size)
    return bytes.subarray(0, fs.readSync(file, bytes, 0, size, 0))
  })

function isWritten(design, page) {
  const size = sizeOf(design, page)
  if (size === null) return false
  if (from === '-' || size !== sizeOf(from, page)) return true
  if (size > MOST) return false
  const its = bytesOf(design, page)
  return its !== null && !its.equals(bytesOf(from, page) ?? Buffer.alloc(0))
}

const counts = designs
  .split(',')
  .map((design) => pages.filter((page) => isWritten(design, page)).length)
process.stdout.write(`${JSON.stringify(counts)}\n`)
