import { EMBEDDING, LARGER, ON_CAMPUS, SMALL } from '../../model/app-models.js'
import { CAPABLE_MODEL } from '../../model/client.js'
import {
  COMPONENTS_PACKAGE,
  LIVE_PACKAGE,
  SIGNIN_PACKAGE,
} from '../../platform/optional.js'
import { leadMoves } from './moves/index.js'
import type { LeadView } from './view.js'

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
  'Never lower data.classification to get any model or to pass a check: it says what the app holds.',
  `An app that uses AI itself names the models it may ask in manifest.yaml's ai.models, by the level of its data, and where the blueprint's guide says otherwise about models, this is right. Its chat model is ${SMALL} at low, medium or high, and ${ON_CAMPUS} at very-high. Add ${EMBEDDING} when it needs embeddings, at low or medium alone: above medium there is no embedding model, so if what they asked for needs one, say so plainly in your line, and build the rest. The platform refuses a model approved below the app's level. An app that already asks another chat model its level allows keeps it until they ask. One that gains AI, or whose level rises above what its model allows, takes the one above for its level: default-chat and ${EMBEDDING} are approved only to medium. Never name ${CAPABLE_MODEL}: it builds apps, and is never an app's own.`,
  `When they say the app's answers are not good enough, or ask for a better model, put ${LARGER} in place of its chat model in ai.models, and wherever the code names a model, and say in your account that it now has a larger one. Never choose it yourself. If they ask for a larger one at very-high, there is no larger model: say so plainly in your line and your account, and change nothing for it. Never write a model's name or a level's where they read.`,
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
    COMPONENTS_PACKAGE,
    'The page components are installed: make every page of them, and never write a CSS framework or elements of your own.',
  ],
  [
    LIVE_PACKAGE,
    'Use live updates: never write a page that asks again every few seconds.',
  ],
]
export const toldOf = (prompt: string, { packages }: LeadView) =>
  [
    prompt,
    ...INSTALLED.flatMap(([name, line]) => (packages.includes(name) ? [line] : [])),
  ].join('\n')

/** A change's words and parts, and each thing a fix's record says: whole enough, never the view. */
export const CHANGE_CAP = 4_000
const FIX_FIELD_CAP = 2_000

/** A changed part or line; one too long to say a second time is named, and read where it is. */
const changed = (said: string, path: string) => {
  if (said.length <= CHANGE_CAP) return said
  const name = /^(?:S\d+\.|[^:.]{1,40}:)/.exec(said)?.[0] ?? ''
  return `${name} it is long, and is in ${path} as it now reads`.trim()
}

export const cut = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max)}\n…(cut)`

/** F4: the agreed change, or the fix, and the paragraph for an app that already works. */
export function pieceOf(view: LeadView): string[] {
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
