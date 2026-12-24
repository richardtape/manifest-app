import type { Job } from '../builder.js'
import { inPisTerms } from './reports.js'

/**
 * WHAT WE SAY TO pi AS IT WORKS: each a prompt in its own conversation. What the work is stands in /job/brief.md, and
 * how we work in SYSTEM.md, neither of which is said again. Nothing here holds a secret or a key.
 */
const quoted = (text: string) =>
  text
    .trim()
    .split(/\r\n|[\n\r\u2028\u2029]/)
    .map((line) => `> ${line}`.trimEnd())
    .join('\n')
const listed = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n')
const named = (paths: string[]) => listed(paths.map((path) => JSON.stringify(path)))
export const together = (parts: string[]) => parts.join('\n\n')

const FINISH = 'finish as SYSTEM.md defines done'
/** pi once ended with "We can't: complete a live sign-in here", and they were told that something could not be done. */
const UNTRIED = 'What could not be tried here is never told to them.'
/** It is all that the instructor reads of the work, and pi's own way is to tell the last thing it did. */
const ITS_SENTENCE = `Our last message is then still one sentence on the whole piece of work, as they asked for it, and never on this correction. ${UNTRIED}`

/** How a conversation that has the brief begins, and no other. */
export const HAS_THE_BRIEF = 'Read /job/brief.md, whole'
export const BEGIN = `${HAS_THE_BRIEF}, and begin. Go on until we are done, as SYSTEM.md defines done.`
/** Some of the work is there, and the conversation it was made in has gone. */
export const BEGIN_AGAIN = `${HAS_THE_BRIEF}. We have worked on this before: look first at what the app in /workspace has already, and go on from there. Then ${FINISH}.`
/** After a Stop, a pause or a wait of ours. */
export const CARRY_ON = `The work had stopped, and now it goes on. Go on from where we were, on the app as it is now, and ${FINISH}.`
/** In the middle of a prompt that broke off for a reason of ours. */
export const GO_ON = `Something of ours broke off. Go on from where we were, and ${FINISH}.`
export const UNREAD = `What we last said to the instructor or asked them did not arrive. Say it or ask it once more, go on from where we were, and ${FINISH}.`
export const NOTHING = `Nothing in the app has changed, so there is nothing to save. Do what is still to be done, in the app’s own files, and ${FINISH}. ${ITS_SENTENCE}`

export const reportOf = (report: string) =>
  `Manifest could not take it as it is. Fix this, then ${FINISH}:\n\n${inPisTerms(report)}\n\n${ITS_SENTENCE}`
export const triedBefore = (failures: string[]) =>
  `They ask us to try a different way. This is what happened before:\n${listed(failures.map((one) => inPisTerms(one).replace(/\s+/g, ' ')))}`

/** What they wrote, word for word. */
export const theyWrote = (words: string[]) =>
  together(['They have written to us:', ...words.map(quoted)])
/** Only that it is set, by its name: never its value, which we never have. */
export const isSet = (name: string) =>
  `The secret ${name} is now set where the app reads it. Go on.`

export const theyMet = (paths: string[]) =>
  `Somebody else changed the app while we worked, and their work is now in /workspace with ours. Both changed these, so settle each, and keep what both meant:\n${named(paths)}\nIn a text, both are between git's markers: leave none of them. For anything else, ours is there, and \`git show HEAD:<path>\` has theirs; one that a side deleted is there as the other left it. See that the app still does all it should, then ${FINISH}.`
export const leaveAlone = (paths: string[]) =>
  `The app has these files too, and they are too large to be here. Never make, change or delete one of these names:\n${named(paths)}`
export const isNotHere = (path: string) =>
  `${JSON.stringify(path)} is a file the app already has, and it is too large to be here: take away what we made there, and leave that name alone. ${ITS_SENTENCE}`
export const stillMarked = (paths: string[]) =>
  `These still have the marks of where the two met, as \`<<<<<<< ours, not saved yet\`:\n${named(paths)}\nKeep what both sides meant, and leave none of the marks.`
export const PLAN_IS_THEIRS =
  'What we changed in docs/plan.md is gone: it is what we agreed with them, and only they change it.'

/** A sentence for the instructor, once more; `why` is our check's. */
export const sayAgain = (why: string, most: number) =>
  `The instructor could not be shown our last sentence: ${why}. Answer with one plain sentence alone, of at most ${most} characters, that says what changed in the whole piece of work, as they asked for it, and never on the last correction, in words they would use: no code, no file, no path. ${UNTRIED} Change no file, and use no tool.`
export const sayCannotAgain = (why: string, most: number) =>
  `The instructor could not be shown what we can't do: ${why}. Answer with that line alone, as \`We can't: …\`, of at most ${most} characters after the colon, in words they would use: no code, no file, no path. It is only for something they asked for that the app will not do. ${UNTRIED} If there is no such thing, answer with the one word None. Change no file, and use no tool.`

/** Ours, for when none of pi's may be shown: true of any piece of work that was saved. */
export const OUR_OWN: Record<Job['kind'], string> = {
  first: 'We made what we agreed.',
  change: 'We made the change you asked for.',
  fix: 'We changed what we found to be wrong.',
}
