import { partsOf } from '../../agents/parts.js'
import type { BuildStep } from '../../api/progress.js'
import type { Changed, Fix } from '../../build/round/piece.js'
import type { Change } from '../../platform/source.js'
import type { Standing } from '../builder.js'
import { CHANGE_CAP, cut, LEAD_PROMPT, pieceOf, toldOf } from './prompt.js'

/**
 * THE LEAD (F3): builds the app from the agreed plan, one move a turn (Decisions 1–3), on the
 * blueprint's fixed stack. What it sees is rebuilt before every move and kept to VIEW_CAP: never
 * the conversation's history (on a first build, what they first wrote alone), and never a token or
 * a key.
 */
export interface LeadView {
  /** The app's address: manifest.yaml's `name`, which never changes. */
  slug: string
  /** docs/plan.md, as committed. */
  plan: string
  /** docs/stories.md, as committed: what the app must do, a line each; null for an app with none. */
  stories: string | null
  /** What they first wrote, in their words, on a first build; else null. */
  description: string | null
  /** The blueprint's knowledge pack, whole, then the guide of each piece this app has. */
  pack: string
  /** The packages its package.json has. */
  packages: string[]
  paths: readonly string[]
  /** The files it last read or wrote, as they are now, NEWEST FIRST: they fill the cap's rest. */
  files: { path: string; content: string }[]
  /**
   * Everything the lead is sent, for the model it is sent to: CAPABLE_VIEW_CAP for the capable
   * model, VIEW_CAP for any other (Rich, sitting 6).
   */
  cap: number
  step: BuildStep
  tries: Record<'build' | 'draft' | 'conflict', number>
  last: { kind: string; report: string } | null
  /**
   * W8: this round's landed commits, in order, kept with the run: `last` is one move's alone, and
   * a lead that read after a commit forgot it and made it again (office-hour-slots, 18 times).
   */
  committed: Standing['committed']
  /** W8 (the review's I1): what failed after those commits, until a commit lands; else null. */
  unfixed: string | null
  /** Unread words of the person's, verbatim. */
  messages: string[]
  /** On Try a different way: the three that failed. */
  failures: string[]
  /** The sign-in specialist's proposal, until each of its paths is committed. */
  proposal: { changes: Change[]; summary: string } | null
  /** Every path of the specialist's last proposal is committed, or already so. */
  settled: boolean
  /** This round's questions, and what we went on with: null while it waits for their answer. */
  asked: readonly { ask: string; wentWith: string | null }[]
  change: Changed | null
  fix: Fix | null
}

/**
 * DECISION 3's CAP: everything the lead is sent, instructions included, on any model but the
 * capable one. F3 M1: the fallback's context was 16k tokens and cut a longer prompt without a word;
 * at 3.7 characters a token, 48,000 is about 13,000, with room to answer (Rich: carry on).
 */
export const VIEW_CAP = 48_000
/**
 * THE CAPABLE MODEL'S CAP (Rich, F5 sitting 6): the real walk's first round read in a loop to the
 * move limit, its app's files (~65,000 characters) never fitting beside the plan and the pack at
 * once. 120,000 then. A live poll of 2026-12-23 did the same at 120,000: about 135,000 characters of
 * its own files, beside 45,000 of instructions, guides and plan. Rich, that day: 512,000 tokens, which
 * is about 1,840,000 characters at the 3.59 a token measured. The model takes 922,000: a
 * call of this size was answered rightly in 4 s, for 2.58 USD.
 * WHAT IT COSTS: only what is shown is paid for, so a small app pays nothing for the room. But this
 * view is rebuilt every move, and the model's cache keeps the system message and a conversation that
 * only grows (measured that day), so each move pays for all of it again; and beyond 272,000 tokens the
 * price doubles. Its fallback, when the provider fails, gets a cut
 * prompt and may stop the round (Rich accepted).
 */
export const CAPABLE_VIEW_CAP = 1_840_000
/**
 * THE ROOM THE AGREEMENT HAS IN EITHER VIEW, docs/plan.md and docs/stories.md together, in
 * characters. A plan has no working limit (Rich, 2026-12-22), so it can be far longer than this.
 * - **The capable model is always shown all of it**, and its view grows by what is over, so a long
 *   plan never takes the room of the app's own files. At the most a plan may be, that is about
 *   120,000 characters more, some 33,000 tokens, well within what the model takes. On a
 *   first build their first description (theirsOf), at most 40,000 characters, is over that too.
 * - **Any other model is shown the first part of each**, told that it is not all, and reads the rest
 *   a part at a time (`parts.ts`): its context is too small for a view that grows.
 */
const AGREED_ROOM = 8_000
const agreedLength = (view: LeadView) => view.plan.length + (view.stories?.length ?? 0)
const isCapable = (view: LeadView) => view.cap >= CAPABLE_VIEW_CAP

/** One of the two files, whole, or its first part and how to read the rest. */
function agreed(view: LeadView, path: string, text: string): string[] {
  const parts = partsOf(text)
  if (isCapable(view) || agreedLength(view) <= AGREED_ROOM || parts.length <= 1)
    return [text]
  return [
    parts[0]!,
    `That is part 1 of ${parts.length} of ${path}, which is too long to show whole here. Read the rest before you build what it covers: ${path}:2 to ${path}:${parts.length}, each a path you can read.`,
  ]
}

/**
 * WHAT THEY FIRST WROTE, ON A FIRST BUILD: theirs, to read beside the plan, never an instruction.
 * The capable model is shown all of it, and its view grows by it. Any other has at most THEIR_ROOM
 * characters for it, a twelfth of VIEW_CAP (one part of what we agreed), and only of what is left
 * under its cap (`spare`) once the rest and the file just read are in: longer than that, its first
 * part, and that it is not all; under THEIR_LEAST of it, nothing, for the plan holds what was
 * agreed. No file of the app's holds it, so no path to read the rest by.
 */
const THEIR_ROOM = 4_000
const THEIR_LEAST = 200

/** The characters lines take, each with the line end that joins it. */
const lengthOf = (lines: string[]) => lines.reduce((n, line) => n + line.length + 1, 0)

function theirsOf(view: LeadView, spare: number): string[] {
  const words = view.description
  if (!words?.trim() || view.change !== null || view.fix !== null) return []
  const heading = [
    '',
    'What they first wrote, in their words. Where the plan differs, the plan wins, and what the plan leaves out was left out on purpose:',
  ]
  const left = spare - lengthOf(heading) - 1
  if (isCapable(view) || words.length <= Math.min(THEIR_ROOM, left))
    return [...heading, words]
  const notAll =
    'That is not all of what they wrote: the rest is not shown here, and the plan holds what was agreed.'
  const room = Math.min(THEIR_ROOM, left - lengthOf([notAll]))
  if (room < THEIR_LEAST) return []
  // The last space within the room: a word that runs past it is left out whole. One word longer
  // than the room is cut in it, never between the two halves of a character.
  const at = words.slice(0, room + 1).search(/\s+\S*$/)
  const hard = /[\uD800-\uDBFF]/.test(words.charAt(room - 1)) ? room - 1 : room
  return [...heading, words.slice(0, at > 0 ? at : hard), notAll]
}

/** A move's report, cut: the specialist's proposal must reach the lead whole enough to commit. */
const LAST_CAP = 12_000
/** The specialist's proposal, whole: its four sign-in files come to about 22,000 at most (M6). */
const PROPOSAL_CAP = 24_000
/** W8 (the review's Minor 4): what this round committed, newest kept: never the files' room. */
const COMMITTED_CAP = 4_000

const STEPS: Record<BuildStep, string> = {
  pages: 'Writing the pages',
  holds: 'Checking it holds together',
  build: 'Building it',
  draft: 'Putting it on the draft address',
  answers: 'Checking it answers',
}

/** A read's report opens with one line; its files are below, in the view's own section. */
function lastMove(last: LeadView['last']): string {
  if (last === null) return 'Your last move: none yet.'
  const report =
    last.kind === 'read'
      ? `${last.report.split('\n')[0]} The files are below.`
      : last.report.length > LAST_CAP
        ? `${last.report.slice(0, LAST_CAP)}\n…(cut)`
        : last.report
  return `Your last move (${last.kind}): ${report}`
}

/**
 * THE SPECIALIST'S PROPOSAL, WHOLE, IN ITS OWN SECTION: before the files, so they give way first;
 * one line when it cannot fit beside the plan and the pack.
 */
function proposalOf(proposal: LeadView['proposal']): string[] {
  if (proposal === null) return []
  const whole = [
    '',
    "The sign-in specialist's proposal, not yet committed (it stays here until you commit it):",
    proposal.summary,
    ...proposal.changes.map((c) =>
      c.op === 'write' ? `--- ${c.path}\n${c.content}` : `--- delete ${c.path}`,
    ),
  ]
  return whole.join('\n').length <= PROPOSAL_CAP
    ? whole
    : [
        '',
        "The sign-in specialist's proposal is too large to show beside the rest: ask it for fewer changes.",
      ]
}

/**
 * W8: WHAT THIS ROUND COMMITTED, ONE LINE A COMMIT, in its own section, the newest kept within
 * COMMITTED_CAP and the oldest counted; none, nothing said. Then what failed since, if anything did.
 */
function committedOf(
  committed: LeadView['committed'],
  unfixed: LeadView['unfixed'],
): string[] {
  const lines = committed.map(
    (c) =>
      `- ${c.sha.slice(0, 7)}: ${c.account} (${c.changes
        .map((change) =>
          change.op === 'delete' ? `deleted ${change.path}` : change.path,
        )
        .join(', ')})`,
  )
  const kept: string[] = []
  let room = COMMITTED_CAP
  for (const line of [...lines].reverse()) {
    if (line.length + 1 > room) break
    kept.unshift(line)
    room -= line.length + 1
  }
  const earlier = lines.length - kept.length
  return [
    ...(lines.length === 0
      ? []
      : [
          '',
          'What you have committed this round:',
          ...(earlier === 0 ? [] : [`- and ${earlier} earlier commits`]),
          ...kept,
        ]),
    ...(unfixed === null
      ? []
      : [
          '',
          'Since your last commit, this failed, and nothing is committed after it:',
          cut(unfixed, CHANGE_CAP),
          'Fix it with a commit, then answer done.',
        ]),
  ]
}

/** Everything before the files. */
function headOf(view: LeadView, theirs: string[]): string {
  return [
    'The plan we agreed (docs/plan.md, committed):',
    ...agreed(view, 'docs/plan.md', view.plan),
    ...(view.stories === null
      ? []
      : [
          "What it must do, a line each (docs/stories.md). Before you answer done, check that the code does each one. Where the person's later words differ, the later words win.",
          ...agreed(view, 'docs/stories.md', view.stories),
        ]),
    ...theirs,
    '',
    'How an app on this blueprint is written (its knowledge pack):',
    view.pack,
    '',
    `The app's name in manifest.yaml is ${view.slug}. It is its address: never change it.`,
    '',
    "The app's files:",
    view.paths.join('\n'),
    ...pieceOf(view),
    '',
    `The step: ${STEPS[view.step]}. Tries so far: building ${view.tries.build}, the draft address ${view.tries.draft}, someone else's changes ${view.tries.conflict}.`,
    ...(view.failures.length > 0
      ? [
          'We are trying a different way. What failed before:',
          ...view.failures.map((f) => `- ${f}`),
        ]
      : []),
    ...(view.messages.length > 0
      ? [
          'Messages from the person you have not read yet:',
          ...view.messages.map((m) => `- "${m}"`),
        ]
      : []),
    lastMove(view.last),
    ...committedOf(view.committed, view.unfixed),
    ...proposalOf(view.proposal),
    ...(view.settled && view.proposal === null
      ? [
          '',
          "The sign-in specialist's proposal is committed. Ask it again only if who gets in or who is staff must change.",
        ]
      : []),
    ...(view.asked.length > 0
      ? [
          '',
          'What you have asked this round, and what we went on with (never ask these again: an answer arrives as their message):',
          ...view.asked.map((q) =>
            q.wentWith === null
              ? `- ${q.ask} (waiting for their answer)`
              : `- ${q.ask} We went on with: ${q.wentWith}`,
          ),
        ]
      : []),
    '',
    'Files you have read or written, as they are now, newest first:',
  ].join('\n')
}

export function brief(view: LeadView): { role: 'user'; content: string }[] {
  // Room for the line that names each file left out (sitting 6: never dropped without a word, and
  // never "read it alone", which sent the lead round its files in a loop).
  const leftOutRoom = 200 + view.files.reduce((n, file) => n + file.path.length + 2, 0)
  const over = isCapable(view) ? Math.max(0, agreedLength(view) - AGREED_ROOM) : 0
  const room = view.cap + over - toldOf(LEAD_PROMPT, view).length - 1 - leftOutRoom
  // Theirs is sized from what the rest leaves, and the newest file when that can be shown at all.
  const bare = headOf(view, [])
  const spare = room - bare.length
  const [newest] = view.files
  const justRead =
    newest === undefined ? 0 : `--- ${newest.path}\n${newest.content}\n`.length
  const theirs = theirsOf(view, justRead <= spare ? spare - justRead : spare)
  const head = headOf(view, theirs)
  // The capable model's view grows by all of theirs: never the files' room.
  let left = room - head.length + (isCapable(view) ? lengthOf(theirs) : 0)
  const shown: string[] = []
  const notShown: string[] = []
  for (const file of view.files) {
    const whole = `--- ${file.path}\n${file.content}`
    if (whole.length + 1 <= left) {
      shown.push(whole)
      left -= whole.length + 1
    } else notShown.push(file.path)
  }
  const leftOut =
    notShown.length === 0
      ? []
      : [
          `Read or written, and not shown for want of room: ${notShown.join(', ')}. The files above are the newest you read or wrote; one you read again comes to the front, and the oldest give way.`,
        ]
  return [{ role: 'user', content: [head, ...shown, ...leftOut].join('\n') }]
}
