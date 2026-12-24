/**
 * WHAT OUR CHECKS SAY, IN pi's TERMS. They were worded for our own lead, who commits by itself, says when it is
 * done, and can ask a specialist who is staff. pi does none of these: it leaves its files in the workspace, and
 * we save them. So what names a tool of the lead's is said as what pi can do; the rest is passed on as it is.
 * reports.test.ts reads every sentence the checks have, so that a new one is noticed.
 */
const IN_PIS_TERMS: [RegExp, string][] = [
  // build/failures.ts, build/steps/writing.ts
  [/ Fix it with a commit, then answer done\./g, ''],
  [/, and commit again on them/g, ', and go on with them'],
  [/, and nothing of that commit was written/g, ', and nothing of ours was saved'],
  // build/checks/staff.ts
  [
    /Ask the sign-in specialist \(ask_cwl\) who is staff/g,
    'Follow the sign-in guide, and have in config/staff.json only the instructor by their PUID, and the emails of the people they named to help',
  ],
  [/: do not ask the sign-in specialist who is staff/g, ''],
  [
    /say so plainly in your line and your account, never in cannot, which is for a piece we cannot install/g,
    'say so plainly at the end',
  ],
  // build/checks/files.ts and packages.ts
  [/, say so plainly to the person in your line/g, ', say so plainly at the end'],
  [
    / and ask the person for its value/g,
    ' and ask the instructor for its value, with ask_instructor and its name as secret',
  ],
  [/: send them in several commits/g, ': take out what the app does not need'],
  [
    /: send it in several commits \(the largest/g,
    ': make its files smaller, or take out what the app does not need (the largest',
  ],
  [/too much in one commit: split it/g, 'too much at once: make it smaller'],
  [/are too many for one commit, which takes/g, 'are too many to save at once, which is'],
  [/this commit is (\d+|\$\{\w+\}) bytes/g, 'what changed is $1 bytes'],
  [
    /must come in the same commit: run npm install, and send both whole/g,
    'change together: run npm install',
  ],
  [
    /must change in the same commit: run npm install, and send both/g,
    'must change with it: run npm install',
  ],
  [/ Keep (\S+), and send it with (\S+)/g, ' Take it away, and keep $1 and $2'],
  [
    /: send it as text, without base64/g,
    ', under the name of a picture, PDF or font: give it a name for text',
  ],
  [
    /is not sent as standard base64, padded and with no line breaks/g,
    'cannot be read whole: write it again',
  ],
  [/ we can commit: no other/g, ' we can save: no other'],
  // build/desk.ts
  [/The platform refused this commit/g, 'Manifest refused this'],
  [/ is in a file or the message/g, ' is in a file'],
  [/these changes leave every file as it was/g, 'every file is as it was'],
]

/** A report or a refusal, for pi. */
export const inPisTerms = (report: string): string =>
  IN_PIS_TERMS.reduce((text, [theirs, ours]) => text.replace(theirs, ours), report).trim()

/**
 * Why a limit was reached, for the record of the problem: short, on one line, and with nothing shaped like a
 * credential, as a path in it may be. The record refuses one.
 */
export const forTheRecord = (report: string): string =>
  report
    .replace(/\b(mft_|sk-)[A-Za-z0-9_-]*/g, '$1[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500)
