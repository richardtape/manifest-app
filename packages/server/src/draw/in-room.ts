import { JOB, mustWait, SESSIONS, WORKSPACE, type Place } from '../builders/index.js'
import { isSession } from './asking.js'
import { changeAsked } from './brief.js'
import type { DrawOrders } from './drawer.js'
import { designFile, IDEAS_MOST } from './ideas.js'
import { drawKit, isDesign } from './kit.js'
import type { Asks, Programs } from './programs.js'

/** WHAT OUR SIDE PUTS IN A DRAWING'S ROOM, AND READS OF IT, but for the designs themselves (made.ts). */

/** An exact version, and nothing else that npm takes after an `@`. */
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/

/** Thrown before a room is opened, for what would be a path or a command in it. Each is a mistake of ours. */
export function mustBeOurs({ components, from }: DrawOrders) {
  if (!VERSION.test(components)) throw new Error('not a version of the components')
  if (from === undefined) return
  const ids = from.designs.map(({ id }) => id)
  if (!ids.every(isDesign) || !ids.includes(from.from) || ids.includes(from.id))
    throw new Error('not a design of ours')
  // The same of the new one's own.
  drawKit().redraw(from.from, from.id)
}

/** Our programs and the brief; and for a redraw every design there is, and what they ask to change. */
export function filesFor({ brief, from }: DrawOrders): { path: string; bytes: Buffer }[] {
  const text = (path: string, words: string) => ({ path, bytes: Buffer.from(words) })
  return [
    ...drawKit().files,
    text(`${JOB}/brief.md`, brief),
    ...(from === undefined ? [] : [text(`${JOB}/change.md`, changeAsked(from.words))]),
    ...(from?.designs ?? []).flatMap(({ id, design, is, files }) => [
      ...files.map(({ path, base64 }) => ({
        path: `${WORKSPACE}/${id}/${path}`,
        bytes: Buffer.from(base64, 'base64'),
      })),
      text(`${WORKSPACE}/${id}/design.json`, designFile(design, is)),
    ]),
  ]
}

/** As signs.mjs says it: the word of ours for a design's files, or that there are none. */
const SIGN = /^(?:"([0-9a-f]{64})"|null)$/

/** What INSTALL ends with for that, and for nothing else. */
const NO_SUCH_VERSION = 5
/**
 * `/workspace/ui`: what is in the package's `dist/`, with its three guides beside it. Made whole under another name, and
 * then given its own, so that one cut off is made again. Not with npm's own scripts: what it brings is only read. And a
 * `package.json` of the workspace's own, or the fonts that pi installs would have no place of their own.
 */
const INSTALL = `set -e
cd ${WORKSPACE}
[ -f package.json ] || echo '{"private":true}' > package.json
if [ "$(cat ui/.version 2>/dev/null)" = "$1" ]; then exit 0; fi
rm -rf .mfa-ui
mkdir .mfa-ui
echo '{"private":true}' > .mfa-ui/package.json
said=$(npm install --ignore-scripts --no-audit --no-fund --no-package-lock --prefix .mfa-ui "ubc-web-components@$1" 2>&1 >/dev/null) || case "$said" in
  *'code ETARGET'* | *'code E404'*) exit ${NO_SUCH_VERSION} ;;
  *) exit 1 ;;
esac
its=.mfa-ui/node_modules/ubc-web-components
cp "$its/SKILL.md" "$its/GUIDE.md" "$its/EXTRAS.md" "$its/dist/"
echo "$1" > "$its/dist/.version"
rm -rf ui
mv "$its/dist" ui
rm -rf .mfa-ui`

/** Each conversation's first line, and nothing else of them. */
const BEGINNINGS = `for one in ${SESSIONS}/*.jsonl; do
  if [ -f "$one" ]; then head -n 1 "$one" | head -c 4096; echo; fi
done`

/** What freezing makes, and a link by such a name, taken out of each folder: neither this nor `find` follows a link. */
const UNFREEZES = `for one in "$@"; do
  if [ -d "$one" ] && [ ! -L "$one" ]; then
    find "$one" ! -type d \\( -name '*.laptop.html' -o -name '*.phone.html' \\) -exec rm -f {} +
  fi
done`

const IS_NOT_THERE = 4
/** Any file of pi's, which may be anything: one that can be read is, and only so much of it. */
const READS = `[ -f "$1" ] && [ -r "$1" ] || exit ${IS_NOT_THERE}
head -c "$2" "$1" || exit
echo`
/** A letter takes four bytes at most. One more byte tells that it is too long. */
const READ_MOST = 4 * IDEAS_MOST + 1

export function inRoom(
  place: Place,
  programs: Programs,
  { stepMs, installMs }: { stepMs: number; installMs: number },
) {
  const sh = (script: string, args: string[], asks: Omit<Asks, 'ms'> & { ms?: number }) =>
    programs.ran(['sh', '-c', script, 'sh', ...args], { ms: stepMs, ...asks })
  return {
    /**
     * A version that npm has not is a fault of ours, and no later try would be better. Any other failure is nobody's here:
     * the mirror is away. So the wait for a room is thrown, and whoever asked tries again by itself, as it does then.
     */
    async install(version: string): Promise<void> {
      const { code } = await sh(INSTALL, [version], {
        ...{ most: 64 * 1024, ms: installMs, tries: 1 },
      })
      if (code === 0) return
      if (code === NO_SUCH_VERSION)
        throw new Error('npm has no such version of the components')
      console.warn(
        `The components could not be installed in a drawing’s room (${code ?? 'it said too much'}), so it waits and is tried again.`,
      )
      throw mustWait(place)
    },

    /** The ids of the conversations there are: pi ends at once when asked to go on with one that is not there. */
    async conversations(): Promise<Set<string>> {
      const { lines } = await sh(BEGINNINGS, [], { most: 1024 * 1024, answers: [0] })
      const ids = lines.flatMap((line) => {
        try {
          const { type, id } = JSON.parse(line) as { type?: unknown; id?: unknown }
          return type === 'session' && isSession(id) ? [id] : []
        } catch {
          return []
        }
      })
      return new Set(ids)
    },

    /**
     * Takes the frozen pages out of these designs' folders. A new one begins as a copy of one of them, and a page that came
     * with the copy would be taken for the new one's own. What cannot be taken out is left: the drawer also refuses a
     * design whose pages are all those of the one that it was drawn from.
     */
    async unfreeze(ids: string[]): Promise<void> {
      const folders = ids.map((id) => `${WORKSPACE}/${id}`)
      await sh(UNFREEZES, folders, { most: 64 * 1024 })
    },

    /** What there is of a design, as a word to compare; null when there is nothing, and undefined when that cannot be said. */
    async sign(id: string): Promise<string | null | undefined> {
      const command = ['node', `${JOB}/signs.mjs`, WORKSPACE, id]
      const { code, lines } = await programs.ran(command, { most: 1000, ms: stepMs })
      const its = code === 0 && lines.length === 1 ? SIGN.exec(lines[0]!) : null
      return its === null ? undefined : (its[1] ?? null)
    },

    /** A file of pi's in the workspace; null when it is not there, or cannot be read. */
    async file(path: string): Promise<string | null> {
      const its = [`${WORKSPACE}/${path}`, String(READ_MOST)]
      const { code, lines } = await sh(READS, its, {
        most: READ_MOST + 1,
        answers: [0, IS_NOT_THERE],
      })
      return code === 0 ? lines.join('\n') : null
    },
  }
}
