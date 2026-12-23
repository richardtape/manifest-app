import { z } from 'zod/v4'
import { emailsIn, puidsIn, STAFF_FILE } from '../../build/checks/staff.js'
import type { Change } from '../../platform/source.js'
import { defineAgent } from '../../runtime/agent.js'
import { CHANGE } from './moves/commit.js'

/**
 * THE CWL SPECIALIST (F3; agents.md rule 2): proposes, never acts. It is given the plan's who
 * gets in, the instructor's PUID (from `listMembers`, never the session, FE-2), the emails the
 * person named, and the app's sign-in files. It answers the changes that make staff inside the
 * app (Decision 13, Rich's B). The lead commits them.
 */
export interface CwlBrief {
  plan: { whoGetsIn: string; youSee: string; studentsSee: string }
  staff: { instructorPuid: string; emails: string[] }
  files: { path: string; content: string }[]
  /** Whether the app has sign-in installed (Task 8), or signs people in with files of its own. */
  signin: boolean
}

export const Proposal = z.object({
  changes: z.array(CHANGE).min(1).max(10),
  summary: z.string().min(1).max(400),
})

export const CWL_PROMPT = [
  'You are the sign-in specialist on a team building a small web app for a university instructor. You propose changes; you never commit them: the lead does. You always speak as "we".',
  "The app is JavaScript, as ES modules, on the node-ts-mongo blueprint, which signs people in with CWL. A signed-in request has req.user.user: the person's attributes by friendly name, from the blueprint's bridge(profile). ubcEduCwlPuid is the only stable identifier; mail is their email.",
  'Staff are the instructor and the people they named. Write config/staff.json as {"puids": [...], "emails": [...]}, with exactly the instructor\'s PUID and the emails you are given, lower-case, and nobody else.',
  "Add the check as Express middleware after passport.session(), in front of the instructor's routes only: never in front of /healthz or the sign-in routes. A person is staff when their ubcEduCwlPuid is in puids, or their mail, lower-cased, is in emails. Read config/staff.json with readFileSync, or import it with { type: 'json' }.",
  "manifest.yaml's auth.attributes must include ubcEduCwlPuid and mail.",
  'Never add a package, a Dockerfile or an .npmrc. Write whole files. A relative import names its file exactly, with its extension.',
  'The summary tells the lead what you changed and why, in two or three sentences.',
].join('\n')

/** THE SAME, FOR AN APP WITH SIGN-IN INSTALLED (better apps, Task 8): it uses it, and writes none. */
const INSTALLED_PROMPT = [
  'You are the sign-in specialist on a team building a small web app for a university instructor. You propose changes; you never commit them: the lead does. You always speak as "we".',
  'The app is JavaScript, as ES modules, on the node-ts-mongo blueprint. Sign-in and roles are installed: server.js makes signin with createSignin, from ubc-manifest-signin, and signin.mount(app) signs people in with CWL. signin.person(req) is who is signed in, { puid, email, name }, or null.',
  'Staff are the instructor and the people they named. Write config/staff.json as {"puids": [...], "emails": [...]}: in puids, the instructor\'s PUID and every one already there, since a change never takes an owner off; in emails, lower-case, every email you are given, and those already there unless what we agreed takes them off, and nobody else. Everyone in puids is an owner; the people they named are helpers.',
  'Taking an email out of the file ends the access of somebody named only there: somebody the owner added in the app stays. Putting one in lets nobody back in whom the owner removed in the app. Whenever you take somebody off or put them back, the summary also says that the owner must remove or add them in the app too, if that is where it was done.',
  "Guard the instructor's routes, and only those, with signin.requireStaff, which lets owners and helpers through, or signin.requireOwner, for what is the owners' alone. Never guard /healthz. Routes in another file are given signin by server.js.",
  'Only where the plan asks that the instructor manage who helps, add routes for it, each behind signin.requireOwner, on signin.helpers: list() answers { email, joined } for each, add(email) and remove(email). All three are async.',
  'Never write a staff check, a session or a sign-in route, never compare emails, and never change a file in auth/. Keep signin.mount(app) in server.js, on its own line, before every route.',
  "manifest.yaml's auth.attributes must include ubcEduCwlPuid and mail.",
  'Never add a package, a Dockerfile or an .npmrc. Write whole files. A relative import names its file exactly, with its extension.',
  'The summary tells the lead what you changed and why, in two or three sentences.',
].join('\n')

/** Whether a line mounts sign-in: one commented out is not one. A block comment begins its line, never in a string. */
const mounts = (code: string) =>
  /^[ \t]*signin\.mount\(/m.test(code.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, ''))

/** What an app with sign-in installed must keep, by form alone: what a route does is not read. */
function signInKept(brief: CwlBrief, changes: Change[]): string | null {
  if (changes.some(({ path }) => path.startsWith('auth/')))
    return 'a change in auth/: sign-in and roles are installed, so use signin, and leave auth/ as it is'
  const server = changes.find(({ path }) => path === 'server.js')
  const was = brief.files.find(({ path }) => path === 'server.js')
  if (server === undefined || was === undefined || !mounts(was.content)) return null
  return server.op === 'write' && mounts(server.content)
    ? null
    : 'server.js without signin.mount(app): keep it, on its own line, before every route'
}

/**
 * Decision 13: config/staff.json holds exactly the instructor's PUID and the named emails. With
 * sign-in installed, whose specialist sees the file (Task 8), also every PUID already there, for a
 * change never drops an owner, and those of its emails it keeps.
 */
function staffAsBriefed(brief: CwlBrief) {
  const want = [...new Set(brief.staff.emails.map((e) => e.trim().toLowerCase()))].sort()
  const file = brief.files.find(({ path }) => path === STAFF_FILE)?.content ?? null
  const present = emailsIn(file)
  const owners = file === null ? [] : (puidsIn(file) ?? [])
  return ({ changes }: { changes: Change[] }): string | null => {
    const staff = changes.find((c) => c.op === 'write' && c.path === STAFF_FILE)
    if (staff === undefined || staff.op !== 'write') return 'no config/staff.json'
    let written: { emails?: unknown }
    try {
      written = JSON.parse(staff.content) as typeof written
    } catch {
      return 'config/staff.json is not JSON'
    }
    // As the commit's own guard reads them, so what passes here is never refused there.
    const now = puidsIn(staff.content)
    if (now === null) return 'puids is not a list of strings'
    const emails = Array.isArray(written.emails)
      ? [...new Set(written.emails.map((e) => String(e).trim().toLowerCase()))].sort()
      : null
    if (brief.signin) {
      const own = brief.staff.instructorPuid
      if (owners.some((puid) => !now.includes(puid)))
        return 'an owner already in config/staff.json is left out: a change never takes an owner off'
      if (!now.includes(own)) return "the instructor's PUID is left out"
      if (now.some((puid) => puid !== own && !owners.includes(puid)))
        return "staff PUIDs other than the instructor's and those already there"
      if (emails === null || want.some((email) => !emails.includes(email)))
        return 'a named email left out of config/staff.json'
      return emails.every((email) => want.includes(email) || present.includes(email))
        ? null
        : 'staff emails neither named nor already in config/staff.json'
    }
    if (now.length !== 1 || now[0] !== brief.staff.instructorPuid)
      return "staff PUIDs other than the instructor's alone"
    if (emails === null || JSON.stringify(emails) !== JSON.stringify(want))
      return 'staff emails other than the ones named'
    return null
  }
}

export const cwl = defineAgent({
  name: 'cwl',
  instructions: CWL_PROMPT,
  told: ({ signin }) => (signin ? INSTALLED_PROMPT : CWL_PROMPT),
  brief: (brief: CwlBrief) => [
    {
      role: 'user' as const,
      content: [
        'The plan says:',
        `Who gets in: ${brief.plan.whoGetsIn}`,
        `What the instructor sees: ${brief.plan.youSee}`,
        `What students see: ${brief.plan.studentsSee}`,
        '',
        `Staff: ${JSON.stringify(brief.staff)}`,
        '',
        "The app's sign-in files as they are:",
        ...brief.files.map((f) => `--- ${f.path}\n${f.content}`),
      ].join('\n'),
    },
  ],
  answer: Proposal,
  check: (brief) => {
    const staff = staffAsBriefed(brief)
    return (answer) => {
      const kept = brief.signin ? signInKept(brief, answer.changes) : null
      return (
        [staff(answer), kept].filter((reason) => reason !== null).join('; and ') || null
      )
    }
  },
})
