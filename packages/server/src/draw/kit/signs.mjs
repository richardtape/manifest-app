// signs.mjs <workspace> <design>: what there is of the design's own files, as one line: a word that is another once anything
// in them is (moves.mjs), in quotes; or null. Our server compares it with the last, to tell a design that is stuck from one
// that is slow (draw/heard.ts), and takes it for a stranger's.
import { wordOf } from './moves.mjs'

const [workspace, design] = process.argv.slice(2)
process.stdout.write(`${JSON.stringify(wordOf(design, workspace))}\n`)
