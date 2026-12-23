import type { BuildStep } from '../api/progress.js'
import { leadMoves } from '../build/moves.js'
import { LIVE_PACKAGE, SIGNIN_PACKAGE } from '../platform/optional.js'
import type { Change } from '../platform/source.js'
import { defineAgent } from '../runtime/agent.js'
import { movesOf } from '../runtime/tool.js'
import { partsOf } from './parts.js'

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
  paths: string[]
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
  committed: {
    sha: string
    account: string
    changes: { op: 'write' | 'delete'; path: string }[]
  }[]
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
  asked: { ask: string; wentWith: string | null }[]
  /**
   * F4: the agreed change: their words, and the plan's parts that changed, as they now read; m167:
   * from *[Take it out]*, the attribute it stops asking UBC for, by its name (else null). `lines`:
   * the lines of docs/stories.md it altered, as they now read, and those it took out.
   */
  change: {
    asked: string[]
    parts: string[]
    lines: string[]
    attribute: string | null
  } | null
  /**
   * F4: a fix of ours, when the app did not start on the trying-out address, or (F5 Decision 13)
   * on the live address: what the platform recorded there, or none, and why (`high`: the record of
   * an app whose data is `high` or `very-high` is the person's alone).
   */
  fix: {
    environment: 'staging' | 'production'
    incident: {
      exitReason: string
      failedCheck: string
      logTail: string
      prompt: string
      diffSinceHealthy: string
    } | null
    unread: 'high' | 'missing' | null
    /**
     * F5 Task 7: a dry run on the live setup that signed nobody in, as the page read it: what the
     * app answered at its sign-in address (null when no sign-in completed), and the details asked
     * for and carried. No incident: it left none. Null for an incident's fix.
     */
    dryRun: {
      signInStatus: number | null
      attributesReleased: string[]
      attributesAsked: string[]
    } | null
    /**
     * F6 Decision 9: the live address stopped answering between these two moments, by our own
     * watch. No incident: the platform did not see it (FE-4). Null for any other fix.
     */
    outage: { from: string; to: string } | null
    /**
     * M280: a test with everyone at once on the trying-out address that didn't keep up: the platform's reason, in its
     * words. No incident: it left none. Null for any other fix.
     */
    loadRehearsal: { reason: string } | null
  } | null
}

export type LeadMove =
  | { kind: 'read'; paths: string[] }
  | { kind: 'commit'; message: string; changes: Change[]; line: string; account: string }
  | {
      kind: 'ask_cwl'
      brief: {
        whoGetsIn: string
        youSee: string
        studentsSee: string
        namedEmails: string[]
      }
    }
  | { kind: 'ask_person'; ask: string; default: string | null; secret: string | null }
  | { kind: 'done'; line: string; cannot: string | null; account: string }

/**
 * DECISION 3's CAP: everything the lead is sent, instructions included, on any model but the
 * capable one. F3 M1: the fallback's context was 16k tokens and cut a longer prompt without a word;
 * at 3.7 characters a token, 48,000 is about 13,000, with room to answer (Rich: carry on).
 */
export const VIEW_CAP = 48_000
/**
 * THE CAPABLE MODEL'S CAP (Rich, F5 sitting 6): the real walk's first round read in a loop to the
 * move limit, its app's files (~65,000 characters) never fitting beside the plan and the pack at
 * once. ~32,000 tokens: F3 M1 measured the capable model answering 108,000 in 16 s. Its fallback,
 * when the provider fails, gets a cut prompt and may stop the round (Rich accepted).
 */
export const CAPABLE_VIEW_CAP = 120_000
/**
 * THE ROOM THE AGREEMENT HAS IN EITHER VIEW, docs/plan.md and docs/stories.md together, in
 * characters. A plan has no working limit (Rich, 2026-12-22), so it can be far longer than this.
 * - **The capable model is always shown all of it**, and its view grows by what is over, so a long
 *   plan never takes the room of the app's own files. At the most a plan may be, that is about
 *   240,000 characters, some 65,000 tokens: that it takes as many is reasoned, not measured. On a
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
/** A change's words and parts, and each thing a fix's record says: whole enough, never the view. */
const CHANGE_CAP = 4_000
/** W8 (the review's Minor 4): what this round committed, newest kept: never the files' room. */
const COMMITTED_CAP = 4_000
const FIX_FIELD_CAP = 2_000

/**
 * F4 DECISION 9: WHAT A ROUND ON AN APP THAT ALREADY WORKS IS TOLD, beside the change or the fix.
 * M5 measured it on the capable model: the lead read the files it would change first, 5 of 5.
 */
export const CHANGE_PARAGRAPH = [
  'You are changing an app that already works, and people use it.',
  'Read each file before you rewrite it, and write it whole on what is there.',
  'Change only what the agreed change needs: keep everything else as it is.',
  'Once what it asks for is committed, answer done.',
].join(' ')

export const LEAD_PROMPT = [
  'You are the lead builder of a small web app a university instructor described. We build it together with them, and you always speak as "we".',
  "You write the app from the plan we agreed, on its blueprint. The stack is fixed: never add a package or a dependency, and never change package.json's dependencies or package-lock.json. If what they asked for needs a package the app does not have, say so plainly in your line, and build the rest.",
  'Never write a Dockerfile or an .npmrc, and never a build block in manifest.yaml: the blueprint owns how the app is built.',
  "The app is JavaScript, as ES modules, and server.js is its entry. A relative import names its file exactly, with its extension: './routes/posts.js'. Never put a secret in a file or a message.",
  'Read a file before you rewrite it: a write to a file already in the app that you have not read as it is now is sent back. A file you committed this round stays in your view as you wrote it: you need not read it again.',
  "In manifest.yaml, declare data.classification every time, from UBC's four levels: low (public information), medium (internal, not personal), high (any personal information: students' names, ID numbers, grades) or very-high (health, government ID, financial records, passwords).",
  "An app at high or very-high asks only default-chat-onprem when it uses AI itself (ai.models in manifest.yaml), and has no embedding model: default-chat and default-embed are approved only to medium, and the platform refuses a model approved below the app's level. If what they asked for needs one, say so plainly in your line, and build the rest.",
  'Each turn you answer with exactly one move:',
  ...leadMoves.map((move) => `- ${move.describe}`),
  "Write whole files: each write is the file's complete new content, on the files as they are now. Commit small steps that hold together.",
  'In "line" and "account", describe what the person will see, in their words, never code: no file names, no paths, no technical words. "line" is what we are doing now, one short sentence, under 100 characters ("Writing the page students post on."); "account" is what changed ("Two pages, and the rule about who sees what"). Never say "it works".',
  'Ask the person only what only they can answer, and give a default whenever there is a sensible one, so the work goes on while they decide.',
  'For who may sign in and who is staff, ask the sign-in specialist (ask_cwl), then commit what it proposes. Its proposal stays in your view until you commit it: never ask it again for the same thing.',
  'When what we agreed is committed (the pages of a new app, or what a change or a fix asks for), answer done: never commit the same change again.',
].join('\n')

/** WHAT THE LEAD IS TOLD OF WHAT ITS APP HAS INSTALLED, after its prompt: a line a package (Task 8). */
const INSTALLED: [string, string][] = [
  [
    SIGNIN_PACKAGE,
    'Sign-in and roles are installed: use them, and never write your own staff check.',
  ],
  [
    LIVE_PACKAGE,
    'Use live updates: never write a page that asks again every few seconds.',
  ],
]
const toldOf = (prompt: string, { packages }: LeadView) =>
  [
    prompt,
    ...INSTALLED.flatMap(([name, line]) => (packages.includes(name) ? [line] : [])),
  ].join('\n')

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

/** A changed part or line; one too long to say a second time is named, and read where it is. */
const changed = (said: string, path: string) => {
  if (said.length <= CHANGE_CAP) return said
  const name = /^(?:S\d+\.|[^:.]{1,40}:)/.exec(said)?.[0] ?? ''
  return `${name} it is long, and is in ${path} as it now reads`.trim()
}

const cut = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max)}\n…(cut)`

/** F4: the agreed change, or the fix, and the paragraph for an app that already works. */
function pieceOf(view: LeadView): string[] {
  if (view.change !== null)
    return [
      '',
      'The change we agreed with them, in their words:',
      ...view.change.asked.map((words) => `- "${cut(words, CHANGE_CAP)}"`),
      // m167: their words name the detail in ours, which two attributes share.
      ...(view.change.attribute === null
        ? []
        : [
            `The detail it stops asking UBC for, by its name in manifest.yaml's auth.attributes: ${view.change.attribute}`,
          ]),
      'The parts of the plan it changed, as they now read:',
      ...view.change.parts.map((part) => `- ${changed(part, 'docs/plan.md')}`),
      ...(view.change.lines.length === 0
        ? []
        : [
            'The lines of docs/stories.md it changed, as they now read:',
            ...view.change.lines.map((line) => `- ${changed(line, 'docs/stories.md')}`),
          ]),
      CHANGE_PARAGRAPH,
    ]
  if (view.fix?.dryRun != null) {
    const d = view.fix.dryRun
    const listed = (details: string[]) =>
      details.length === 0 ? 'none' : details.map((a) => cut(a, FIX_FIELD_CAP)).join(', ')
    const missing = d.attributesAsked.filter((a) => !d.attributesReleased.includes(a))
    // And the other way (minors m40): a detail carried that its registration never asked for.
    const unasked = d.attributesReleased.filter((a) => !d.attributesAsked.includes(a))
    return [
      '',
      'The dry run on the live setup did not sign anyone in, and we are fixing that. It put the app up on its live address with nobody watching, tried one CWL sign-in, and took it down again.',
      d.signInStatus === null
        ? 'No sign-in was completed: no signed-in person reached the app at its sign-in address. It may not have started, or its sign-in may have failed.'
        : `What the app answered at its sign-in address: ${d.signInStatus}`,
      `The details its registration asks for: ${listed(d.attributesAsked)}`,
      `The details the sign-in carried: ${listed(d.attributesReleased)}`,
      ...(missing.length === 0
        ? []
        : [`Asked for and never carried: ${listed(missing)}`]),
      ...(unasked.length === 0
        ? []
        : [`Carried and never asked for: ${listed(unasked)}`]),
      // The review's I-A: with no sign-in at all, never assume the sign-in is at fault.
      d.signInStatus === null
        ? 'Look for what would stop it starting or signing someone in, and change only that.'
        : "Look for what in the app's sign-in would cause that, and change only that.",
      CHANGE_PARAGRAPH,
    ]
  }
  if (view.fix?.loadRehearsal != null) {
    return [
      '',
      'The test with everyone at once did not keep up, and we are fixing that. Manifest gave the app on its trying-out address the capacity it would have live, had as many people arrive at once as the app is for, for a few minutes, and measured how it answered.',
      `What Manifest measured, in its words: ${cut(view.fix.loadRehearsal.reason, FIX_FIELD_CAP)}`,
      'Look for what in the app would make it slow or fail when many people arrive at once: work repeated on every request, a query that reads everything, memory or connections that grow without limit, a page that waits on something slow. Change only what explains it. If nothing in the code does, change nothing, and say so plainly in your account.',
      CHANGE_PARAGRAPH,
    ]
  }
  if (view.fix?.outage != null) {
    const { from, to } = view.fix.outage
    const incident = view.fix.incident
    return [
      '',
      `The app stopped answering on its live address between ${from} and ${to} (UTC), and we are looking for why. It started answering again by itself, or when it was started again.`,
      // Minors m198: since A1 a live member that stops has a record, read as an incident's fix's.
      ...(incident !== null
        ? [
            'Manifest saw it stop, and recorded this:',
            `How it ended: ${cut(incident.exitReason, FIX_FIELD_CAP)}`,
            `The check it failed: ${cut(incident.failedCheck, FIX_FIELD_CAP)}`,
            `Its last lines:\n${cut(incident.logTail, FIX_FIELD_CAP)}`,
            `What the platform wrote for an agent to work from: ${cut(incident.prompt, FIX_FIELD_CAP)}`,
            `What changed since it last started there: ${cut(incident.diffSinceHealthy, FIX_FIELD_CAP)}`,
          ]
        : view.fix.unread === 'high'
          ? [
              'Manifest saw it stop, but we cannot read its record: the platform keeps that to the person, for an app whose data is high or very-high. Nothing else it wrote while it ran can be read.',
            ]
          : [
              'We have no record of why it stopped answering, and nothing it wrote while it ran can be read.',
            ]),
      'Look in the code for what could stop it answering or hang it: an error nothing catches, a request that never ends, memory or connections that grow without limit. Change only what explains it. If nothing in the code does, change nothing, and say so plainly in your account.',
      CHANGE_PARAGRAPH,
    ]
  }
  if (view.fix !== null) {
    const incident = view.fix.incident
    const where = view.fix.environment === 'production' ? 'live' : 'trying-out'
    return [
      '',
      `The app did not start on the ${where} address, and we are fixing that.`,
      ...(incident !== null
        ? [
            `How it ended: ${cut(incident.exitReason, FIX_FIELD_CAP)}`,
            `The check it failed: ${cut(incident.failedCheck, FIX_FIELD_CAP)}`,
            `Its last lines:\n${cut(incident.logTail, FIX_FIELD_CAP)}`,
            `What the platform wrote for an agent to work from: ${cut(incident.prompt, FIX_FIELD_CAP)}`,
            `What changed since it last started there: ${cut(incident.diffSinceHealthy, FIX_FIELD_CAP)}`,
          ]
        : view.fix.unread === 'high'
          ? [
              'We cannot read why there: the platform keeps that record to the person, for an app whose data is high or very-high. Look for what would stop it starting, and change only that.',
            ]
          : [
              'We cannot read why there: its record was not found. Look for what would stop it starting, and change only that.',
            ]),
      CHANGE_PARAGRAPH,
    ]
  }
  return []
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

function brief(view: LeadView): { role: 'user'; content: string }[] {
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

export const lead = defineAgent({
  name: 'lead',
  instructions: LEAD_PROMPT,
  told: (view) => toldOf(LEAD_PROMPT, view),
  brief,
  answer: movesOf(leadMoves),
})
