import type { Desk } from '../builder.js'

/** So many files are asked of the platform at once: an app has hundreds. */
const AT_ONCE = 6

/**
 * THE WHOLE APP AT `desk.base()`, for the workspace. `unread`: those that could not be read whole, as one over 2 MiB.
 * They are not in the workspace, so are never missed there; pi is told to leave their names alone.
 * `look` throws once they press Stop.
 */
export async function wholeApp(
  desk: Pick<Desk, 'paths' | 'bytes'>,
  look: () => void,
): Promise<{ files: { path: string; bytes: Buffer }[]; unread: string[] }> {
  const paths = [...desk.paths()]
  const found = new Map<string, Buffer>()
  const left = [...paths]
  const reader = async () => {
    for (let path = left.shift(); path !== undefined; path = left.shift()) {
      look()
      const file = await desk.bytes(path)
      if ('bytes' in file) found.set(path, Buffer.from(file.bytes))
    }
  }
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, reader))
  } finally {
    // One failed: the others ask for nothing more.
    left.length = 0
  }
  return {
    files: paths.flatMap((path) => {
      const bytes = found.get(path)
      return bytes === undefined ? [] : [{ path, bytes }]
    }),
    unread: paths.filter((path) => !found.has(path)),
  }
}
