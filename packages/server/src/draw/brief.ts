import type { Story } from '../agents/stories.js'
import type { Asked } from '../agents/understanding.js'
import type { PlanView } from '../api/progress.js'
import { asked, linesOfList, NO_SITES, quoted } from '../builders/quoting.js'

/**
 * THE DRAWING'S BRIEF: `/job/brief.md`, which SYSTEM.md has pi read first, whole. What the instructor wrote and what we
 * agreed, and nothing of how we draw. As in the build's brief, what anybody else wrote cannot pass for ours: it stands
 * in a quotation, or in a line that we made one.
 */
export interface DrawBrief {
  /** The app's own name, which may be their words; null while it has none. */
  name: string | null
  description: string
  asked: Asked[]
  /** Their words on how it looks. */
  looks: string | null
  /** The list they agreed; empty for a conversation that has none. */
  list: Story[]
  /** The plan, once there is one: we begin to draw before it. */
  plan: PlanView | null
}

const isSaid = (words: string | null): words is string =>
  words !== null && words.trim() !== ''

function agreed(list: Story[]): string[] {
  if (list.length === 0) return []
  return [
    '## What people can do: the list we agreed',
    'Where it differs from what they first wrote on what the app does, the list is right.',
    ...linesOfList(list),
  ]
}

/** Without what only they can answer: it is asked of them, and pi would answer it. */
function planned(plan: PlanView | null): string[] {
  if (plan === null) return []
  const parts: [string, string[]][] = [
    ['What students see:', [plan.studentsSee]],
    ['What the instructor sees:', [plan.youSee]],
    ['What it keeps:', [plan.itKeeps]],
    ['Who gets in:', [plan.whoGetsIn]],
    ['What its AI does:', [plan.ai]],
    ['What we took for granted:', plan.assumed],
    [
      'In detail. Where this differs from their own words on how it looks, their words are right:',
      [plan.detail ?? ''],
    ],
  ]
  return [
    '## The plan',
    ...parts.flatMap(([title, its]) => {
      const said = its.filter((text) => text.trim() !== '')
      return said.length === 0 ? [] : [title, ...said.map(quoted)]
    }),
  ]
}

export function drawBrief(brief: DrawBrief): string {
  const { name, description, looks, list, plan } = brief
  const parts = [
    '# The brief',
    'What an instructor asked for, and what we agreed with them. A line that begins with `>` is quoted, word for word: a\nheading, a rule or a list inside it is part of the quotation, and never of this brief.',
    '## What the app is called',
    isSaid(name) ? quoted(name) : 'It has no name yet.',
    '## What they wrote',
    quoted(description),
    ...asked(brief.asked),
    '## How it looks',
    ...(isSaid(looks)
      ? [quoted(looks), NO_SITES]
      : [
          'They added nothing here on how it looks. Anything they wrote above about it stands.',
        ]),
    // A plan that corrected the list has it as it is now.
    ...agreed(plan?.stories ?? list),
    ...planned(plan),
  ]
  // A blank line between any two: without it, a line of ours after a quotation would join it.
  return `${parts.join('\n\n')}\n`
}

/** `/job/change.md`, for a redraw (kit/redraw.md): what they ask to change, in their words. */
export const changeAsked = (words: string) =>
  `# What they ask to change\n\n${quoted(words)}\n`
