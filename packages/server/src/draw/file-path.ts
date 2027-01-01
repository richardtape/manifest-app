const PATH_MOST = 200
/** One name of a path. It begins with no dot, so none is `..` or hidden. */
const PART = /^[\w@+](?:[\w@+.\- ]*[\w@+\-])?$/
const KIND = /\.(?:html|css|svg|woff2|png|jpg|webp)$/
/**
 * A FILE'S PATH WITHIN A DESIGN'S FOLDER, which is a stranger's: of a kind that a page is made of, and in no folder that could
 * also be a file. Asked as it comes out of a room (made.ts), and again as it goes into the build's (builders/pi/design.ts).
 */
export function isPath(path: string): boolean {
  const parts = path.split('/')
  return (
    path.length <= PATH_MOST &&
    parts.every(
      (part, n) => PART.test(part) && KIND.test(part) === (n === parts.length - 1),
    )
  )
}
