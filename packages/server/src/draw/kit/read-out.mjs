// read-out.mjs <folder>: a design's files, for our server to keep: one JSON line each, { path, base64 }.
// Only the kinds a page is made of, none of them a link, 8 MiB in all. The finished pages come first, then what they
// were made from, then pictures: so what does not fit is what is least missed. Ends with 3 when something was left
// out, and with 1 when there is no such folder. It runs beside pi and may be fooled: our server checks what it is sent.
import fs from 'node:fs'
import path from 'node:path'

const KINDS = ['.html', '.css', '.svg', '.woff2', '.png', '.jpg', '.webp']
const PICTURES = ['.png', '.jpg', '.webp']
const MOST = 8 * 1024 * 1024
const DEEPEST = 6
const MOST_FILES = 500

const root = path.resolve(process.argv[2] ?? '')

/** By what the folder says each is, so a link is neither read nor followed. */
function filesIn(folder, deep) {
  if (deep > DEEPEST) return []
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter(({ name }) => !name.startsWith('.') && name !== 'node_modules')
    .flatMap((one) => {
      const whole = path.join(folder, one.name)
      if (one.isDirectory()) return filesIn(whole, deep + 1)
      return one.isFile() && KINDS.includes(path.extname(one.name)) ? [whole] : []
    })
}
const rank = (file) =>
  /\.(?:laptop|phone)\.html$/.test(file)
    ? 0
    : PICTURES.includes(path.extname(file))
      ? 2
      : 1

if (!fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) {
  console.error('no such folder')
  process.exitCode = 1
} else {
  const files = filesIn(root, 0)
    .map((file) => path.relative(root, file))
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
  let left = MOST
  for (const [n, file] of files.entries()) {
    const { size } = fs.lstatSync(path.join(root, file))
    if (size > left || n >= MOST_FILES) {
      console.error(`left out: ${file}`)
      process.exitCode = 3
      continue
    }
    const bytes = fs.readFileSync(path.join(root, file))
    left -= bytes.length
    process.stdout.write(
      `${JSON.stringify({ path: file, base64: bytes.toString('base64') })}\n`,
    )
  }
}
