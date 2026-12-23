/** The longest line kept, in bytes. pi's own may carry pictures; `agent_end` carries a whole run. */
const MOST_BYTES = 32 * 1024 * 1024
/** What `linesOf` gives in the place of a line it dropped. It is no JSON: whoever reads it knows one is lost. */
export const DROPPED = 'a line too long to keep'
const SMALL = 64 * 1024

/**
 * WHOLE LINES, CUT AT A LINE FEED ALONE, from the bytes of a pipe: never by readline, which cuts at
 * U+2028 too, and that may stand inside a JSON string. The bytes are cut before they are read as text,
 * so a character that came in two pieces is whole. A line over `most` is dropped as it comes, and not
 * held, and `DROPPED` is given in its place; what is left with no line feed at the end was never a whole line, and is dropped too.
 */
export async function* linesOf(
  chunks: AsyncIterable<Uint8Array>,
  most: number = MOST_BYTES,
): AsyncGenerator<string> {
  // One block that doubles, not a list of pieces: a stranger may write a byte at a time.
  let block = Buffer.allocUnsafe(SMALL)
  let held = 0
  let dropping = false
  const forget = () => {
    held = 0
    if (block.length > SMALL) block = Buffer.allocUnsafe(SMALL)
  }
  const hold = (piece: Uint8Array) => {
    if (dropping) return
    if (held + piece.length > most) {
      dropping = true
      return forget()
    }
    if (held + piece.length > block.length) {
      const larger = Buffer.allocUnsafe(Math.max(block.length * 2, held + piece.length))
      block.copy(larger, 0, 0, held)
      block = larger
    }
    block.set(piece, held)
    held += piece.length
  }
  for await (const chunk of chunks) {
    let from = 0
    for (let at = chunk.indexOf(10); at !== -1; at = chunk.indexOf(10, from)) {
      hold(chunk.subarray(from, at))
      from = at + 1
      const line = dropping ? DROPPED : block.toString('utf8', 0, held)
      dropping = false
      forget()
      yield line.endsWith('\r') ? line.slice(0, -1) : line
    }
    hold(chunk.subarray(from))
  }
}
