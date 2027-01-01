import type { Story } from '../agents/stories.js'
import type { Asked } from '../agents/understanding.js'

/**
 * WHAT ANYBODY ELSE WROTE, SET IN A BRIEF OF OURS, for whichever agent reads it: the build's (pi/briefing.ts) and the
 * drawing's (draw/brief.ts). It cannot pass for ours: it stands in a quotation, every line of it, or is made one line.
 */

/** Every way a line may end, U+2028 and U+2029 from a pasted document too. */
const LINE_END = /\r\n|[\n\r\u2028\u2029]/
export const quoted = (text: string) =>
  text
    .trim()
    .split(LINE_END)
    .map((line) => `> ${line}`.trimEnd())
    .join('\n')
export const oneLine = (text: string) => text.trim().replace(/\s+/g, ' ')

/** Beside their words on how it looks: a site is one of the things the box asks for, and no room reaches one. */
export const NO_SITES = 'You cannot open a site they name: go by their words about it.'

/** What an answer was picked from, where it was: "Use any of these" says nothing alone. */
const choicesOf = (one: Asked): string[] =>
  'choices' in one && Array.isArray(one.choices)
    ? one.choices.filter((choice): choice is string => typeof choice === 'string')
    : []

/** Our questions and what they said: a part of a brief, with its heading. None when nothing was asked. */
export const asked = (answers: Asked[]): string[] =>
  answers.length === 0
    ? []
    : [
        '## What we asked, and what they said',
        ...answers.flatMap((one) => {
          const { ask, answer, usual } = one
          const choices = choicesOf(one)
          return [
            `We asked: ${oneLine(ask)}`,
            ...(answer !== null && answer.trim() !== ''
              ? [
                  quoted(answer),
                  ...(choices.length === 0
                    ? []
                    : ['Chosen from:', ...choices.map(quoted)]),
                ]
              : [
                  usual.trim() === ''
                    ? 'They left it to us. Choose what serves the app best.'
                    : `They left it to us, and we go on with this: ${oneLine(usual)}`,
                ]),
          ]
        }),
      ]

/** The list's own headings speak to the instructor as "you", and here that would be the agent. */
const ABOUT: [Story['about'], string][] = [
  ['students', 'What students can do:'],
  ['you', 'What the instructor can do:'],
  ['edges', 'When things do not go to plan:'],
]
/** The list they agreed, by who does what. */
export const linesOfList = (list: Story[]): string[] =>
  ABOUT.flatMap(([about, title]) => {
    const lines = list.filter((story) => story.about === about)
    return lines.length === 0
      ? []
      : [title, lines.map(({ id, text }) => `- ${id}. ${oneLine(text)}`).join('\n')]
  })
