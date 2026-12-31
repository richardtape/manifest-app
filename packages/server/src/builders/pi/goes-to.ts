import { posix } from 'node:path'
import { JOB, PI, WORKSPACE } from './paths.js'

export type Files = { path: string; bytes: Buffer }[]
/** Where a file of ours may go, in the order they are written. */
const FOLDERS = [JOB, WORKSPACE, PI] as const
type Folder = (typeof FOLDERS)[number]

/** The folder a file goes in, and its whole path; null when it is no place for one. */
function goesTo(path: string): { folder: Folder; path: string } | null {
  const whole = path.startsWith('/') ? path : `${WORKSPACE}/${path}`
  if (whole !== posix.normalize(whole) || /[\x00-\x1f\x7f]/.test(whole)) return null
  const folder = FOLDERS.find((one) => whole.startsWith(`${one}/`))
  return folder === undefined || whole.endsWith('/') ? null : { folder, path: whole }
}

/**
 * WHERE THE FILES OF `Place.put` GO, for either place: by folder, each by its whole path and in the order they were given.
 * One that has no place is thrown before any is written.
 */
export function inFolders(files: Files): { folder: Folder; files: Files }[] {
  const going = files.map(({ path, bytes }) => {
    const to = goesTo(path)
    if (to === null) throw new Error('not a place for a file of ours')
    return { ...to, bytes }
  })
  return FOLDERS.map((folder) => ({
    folder,
    files: going
      .filter((one) => one.folder === folder)
      .map(({ path, bytes }) => ({ path, bytes })),
  })).filter((one) => one.files.length > 0)
}
