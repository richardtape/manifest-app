import { TOPICS } from '../agents/asking.js'
import { slugOf } from '../agents/naming.js'
import { puidsIn } from '../build/checks/staff.js'
import { wordsRefused } from '../build/checks/words.js'
import { answered, type Message, type Model } from './client.js'

/**
 * MOCK MODE'S MODEL (F2 Decision 7): the mock has none, so every agent is answered
 * from the walk-through's example, through the same parse, checks and single retry as a real
 * answer. It reads only what a prompt must carry: whether answers came back (round 2, then the list), which
 * addresses are taken, and which blueprints were offered. A mock, and simpler than it looks:
 * every description gets the walk-through's questions and names.
 */
const QUESTIONS = [
  {
    id: 'q1',
    topic: 'edges',
    ask: 'Can a student change a response after posting it?',
    choices: ['Yes', 'No'],
    usual: 'students can change it until the deadline',
  },
  {
    id: 'q2',
    topic: 'sees',
    ask: 'Should a TA see everything you see?',
    choices: ['Yes', 'No'],
    usual: 'only you see everything',
  },
  {
    id: 'q3',
    topic: 'amounts',
    ask: 'Does each week open on a set date, or all at once?',
    choices: ['On a set date', 'All at once'],
    usual: 'every week is open from the start',
  },
]
/** Round 2's one question, because of what they answered. */
const ANOTHER = {
  id: 'q4',
  topic: 'edges',
  ask: 'Is a late response still accepted?',
  choices: ['Yes', 'No'],
  usual: 'it is accepted, and marked late',
}
/** The list, whatever they said: the walk-through's example. Two lines are our guess. */
const LINES = [
  { about: 'students', text: "Post one response to each week's reading." },
  {
    about: 'students',
    text: "Read everyone else's for a week, once they have posted their own.",
  },
  { about: 'you', text: "Read everyone's for a week on one page, sorted by name." },
  { about: 'you', text: "See who hasn't posted yet." },
  { about: 'edges', text: 'A late response is still accepted, and marked late.' },
  {
    about: 'edges',
    text: "Someone who hasn't posted is told to post first, and sees nothing else.",
  },
]
/** Names only, as the real model writes them: our code makes each address (F4 Task 4). */
const NAMES = [
  { name: 'Reading responses' },
  { name: 'Weekly responses' },
  { name: 'Seminar reading log' },
]
const MORE_NAMES = [
  { name: 'Response board' },
  { name: 'Reading circle' },
  { name: 'Week by week' },
]
const WALKTHROUGH_RESTATEMENT =
  "A page where your students post a response to the week's reading and see everyone else's once they have posted, and you can skim them all at once."

function understanding(user: string): unknown {
  const words = user.replace(/^What they wrote:\n/, '').split('\n\n')[0] ?? ''
  const about = /about \d+ students/i.exec(words)?.[0]
  const firstWords = words.split(/\s+/).slice(0, 4).join(' ')
  return {
    topics: TOPICS.map((topic) => ({ topic, state: 'open' })),
    questions: user.includes('They read what we understood and said it is wrong')
      ? []
      : !user.includes('Their answers to our questions')
        ? QUESTIONS
        : user.includes(ANOTHER.ask)
          ? []
          : [ANOTHER],
    restatement:
      about === undefined
        ? `An app for what you described: ${words.split(/(?<=[.!?])\s/)[0] ?? words}`.slice(
            0,
            400,
          )
        : WALKTHROUGH_RESTATEMENT,
    audience: { scale: 'class', burst: 'synchronised', from: about ?? firstWords },
    cannot: [],
    // The sentence of theirs that speaks of it. Left out of an answer that was not asked for it.
    looks:
      words
        .split(/(?<=[.!?])\s/)
        .find((one) => /\b(looks?|feels?|colou?rs?|styled?)\b/i.test(one)) ?? null,
  }
}

/** The second reader in mock mode: every question is worth asking. */
function worthAsking(user: string): unknown {
  return {
    verdicts: [...user.matchAll(/^- (q\d+): /gm)].map((match) => ({
      id: match[1],
      verdict: 'ask',
    })),
  }
}

/** The list: a line is theirs when their words, first or since, hold its quotation; else our guess. */
function stories(user: string): unknown {
  const words = user.replace(/^What they wrote:\n/, '').split('\n\n')[0] ?? ''
  const theirs = words.split(/\s+/).slice(0, 4).join(' ')
  return {
    stories: LINES.map((line, n) => ({
      ...line,
      from: n < 4 ? theirs : null,
      instead: null,
    })),
  }
}

/** An edit in mock mode changes nothing else, and asks for nothing we cannot do. */
const revising = () => ({ changes: [], cannot: [] })

function naming(user: string): unknown {
  const taken =
    /taken, so suggest none of them: (.*)$/m.exec(user)?.[1]?.split(', ') ?? []
  return {
    names: NAMES.some((n) => taken.includes(slugOf(n.name) ?? '')) ? MORE_NAMES : NAMES,
  }
}

function blueprint(user: string): unknown {
  return {
    blueprint: /"ref": "([^"]+)"/.exec(user)?.[1] ?? 'node-ts-mongo@1',
    starter: null,
    why: 'Your students write and read, and you read them all: this is made for that.',
  }
}

/** The prototype's worked example (moment 5), in our voice, and honest about who gets in (FE-20). */
const PLAN = {
  studentsSee:
    "One page listing the weeks. Click a week and you get a box to write in. Once you've posted, the same page fills up with everyone else's, and not before.",
  youSee:
    "Every response for a week on one page, sorted by name, printable. A count of who hasn't posted.",
  itKeeps:
    'The text students write, their name, and when they posted it. Nothing else. No email, no student number.',
  whoGetsIn:
    "Anyone with a CWL can sign in. We can't limit it to your class yet, so it only shows each student their own work until they post.",
  studentsSignIn: true,
  ai: "None. You didn't ask for it, and it needs a budget and a chosen model. Easy to add later.",
  assumed: [
    'Twelve weeks, matching a standard term',
    'No word limit, but a warning past 500',
    "Students can't delete a response once posted",
  ],
  onlyYouKnow: [
    { id: 'late', ask: 'Is a late post still a post, or does it close at the deadline?' },
    { id: 'ta', ask: 'Should a TA see everything you see?' },
  ],
  detail: [
    '### The list of weeks',
    '',
    '- Students see the weeks, and open one to write.',
    '- You see the weeks, each with a count of who has posted.',
    '',
    '### One week',
    '',
    "- A student who has not posted sees only their own box. After posting, they see everyone's.",
    '- A response cannot be empty: we say so, and keep what they typed.',
    '- If saving fails, we say so, and what they typed stays in the box.',
    '',
    '### What is kept',
    '',
    'Each response, the name of whoever wrote it, and when. Keeping it for one term is our own choice.',
  ].join('\n'),
}

/** The plan; corrected, "What you see" changes, and its line of the list, whatever the correction said. A mock. */
function plan(user: string): unknown {
  if (!user.includes('Their correction:')) return { ...PLAN, storyChanges: [] }
  return {
    ...PLAN,
    youSee: `${PLAN.youSee} We changed this as you asked.`,
    storyChanges: user.includes('- S3 (you)')
      ? [
          {
            id: 'S3',
            about: 'you',
            text: "Read everyone's for a week on one page, as you asked.",
          },
        ]
      : [],
  }
}

/** What they say of a mock-up, sorted by a word or two in it, so that each way it may go can be seen. A mock. */
function wish(user: string): unknown {
  const words = (user.split('What they say:\n').at(-1) ?? '').replace(/^> ?/gm, '').trim()
  const none = { looks: null, does: null, cannot: [], redraw: false }
  if (/\bcanvas\b/i.test(words)) return { ...none, cannot: ['send marks to Canvas'] }
  const does = /\b(?:see|do|add|cancel|keep|who|students?)\b/i.test(words) ? words : null
  if (does !== null) return { ...none, does, redraw: !/\bkeep\b/i.test(words) }
  const isLooks =
    /\b(?:colou?rs?|big|bigger|small|smaller|dark|darker|light|lighter|blue|green|red)\b/i
  return isLooks.test(words) ? { ...none, looks: words, redraw: true } : none
}

/**
 * F4's CHANGE PLANNER, as mock mode plays it (Task 7): the agreement it was given, with what they
 * asked added to "What students see" and "What you see", titled by their words, and no new
 * question; a correction narrows it to "What you see", as the capable model did (M5).
 */
function change(user: string): unknown {
  const agreed = /The plan we agreed:\n([\s\S]*?)(?:\n\n|$)/.exec(user)?.[1]
  const current = (agreed === undefined ? PLAN : JSON.parse(agreed)) as typeof PLAN
  const asked = (/What they asked for now:\n([\s\S]*?)(?:\n\n|$)/.exec(user)?.[1] ?? '')
    .split('\n')
    .map((line) => line.replace(/^- /, '').trim())
    .filter((line) => line !== '')
  const words = asked.join(' ') || 'The change you asked for.'
  const plain = words.replace(/[.!?]+$/, '')
  const cut = plain.length <= 60 ? plain : plain.slice(0, plain.lastIndexOf(' ', 60))
  // The first of the instructor's own lines, when the app has a list.
  const line = /^- (S\d+) \(you\): (.+?)\.?$/m.exec(user)
  const title = wordsRefused(cut) === null && !/^\S+-\S+$/.test(cut) ? cut : 'Your change'
  return {
    storyChanges:
      line === null
        ? []
        : [{ id: line[1], about: 'you', text: `${line[2]}, changed as you asked.` }],
    studentsSee: user.includes('Their correction:')
      ? current.studentsSee
      : `${current.studentsSee} We changed this as you asked.`,
    youSee: `${current.youSee} ${words}`,
    itKeeps: current.itKeeps,
    whoGetsIn: current.whoGetsIn,
    // As last agreed, when it is told.
    studentsSignIn: !user.includes('"studentsSignIn" is false'),
    ai: current.ai,
    assumed: current.assumed,
    onlyYouKnow: [],
    // Of an app whose plan has none, only what they asked for.
    detail: [current.detail, `### What you asked for\n\n${words}`]
      .filter((part) => part !== undefined)
      .join('\n\n'),
    title,
    nothing: null,
  }
}

/**
 * F3's LEAD, as mock mode plays it (F3 Task 7): it reads the entry, writes one page, and is done.
 * It follows its own last move, which the view says ("Your last move (read): …"); in any step
 * but the pages, it is done at once.
 */
const WEEKS_PAGE = [
  '<!doctype html>',
  '<meta charset="utf-8" />',
  '<title>Reading responses</title>',
  '<h1>This week’s reading</h1>',
  '<p>Post your response, then read everyone else’s.</p>',
  '',
].join('\n')

function lead(user: string): unknown {
  const last = /Your last move \((\w+)\)/.exec(user)?.[1]
  if (!/The step: Writing the pages/.test(user) || last === 'commit' || last === 'done')
    return {
      move: {
        kind: 'done',
        line: 'The pages are written.',
        cannot: null,
        account: 'Students have a page listing the weeks, where they post.',
      },
    }
  if (last === 'read')
    return {
      move: {
        kind: 'commit',
        message: 'The page students post on',
        changes: [{ op: 'write', path: 'public/weeks.html', content: WEEKS_PAGE }],
        line: 'Writing the page students post on.',
        account: 'One page listing the weeks',
      },
    }
  // On an app that already has its page (a change), it reads the page too: never rewritten unread.
  const files = /The app's files:\n([\s\S]*?)\n\n/.exec(user)?.[1]?.split('\n') ?? []
  return {
    move: {
      kind: 'read',
      paths: files.includes('public/weeks.html')
        ? ['server.js', 'public/weeks.html']
        : ['server.js'],
    },
  }
}

/**
 * F3's CWL specialist in mock mode: staff exactly as briefed, and the check in front of the
 * instructor's pages; for an app with sign-in installed (Task 8), the staff alone.
 */
function cwl(user: string, system: string): unknown {
  const staff = JSON.parse(/^Staff: (\{.*\})$/m.exec(user)?.[1] ?? '{}') as {
    instructorPuid?: string
    emails?: string[]
  }
  // With sign-in installed, no owner already there is taken off.
  const present = user
    .split('\n--- ')
    .find((file) => file.startsWith('config/staff.json\n'))
    ?.slice('config/staff.json\n'.length)
  const puids = [...new Set([...(puidsIn(present ?? '') ?? []), staff.instructorPuid])]
  const staffFile = {
    op: 'write',
    path: 'config/staff.json',
    content: `${JSON.stringify({ puids, emails: staff.emails ?? [] }, null, 2)}\n`,
  }
  if (system.includes('createSignin'))
    return {
      changes: [staffFile],
      summary:
        'Staff are the instructor and the people they named, kept in config/staff.json.',
    }
  return {
    changes: [
      staffFile,
      {
        op: 'write',
        path: 'auth/staff.js',
        content: [
          "import { readFileSync } from 'node:fs'",
          '',
          "const staff = JSON.parse(readFileSync(new URL('../config/staff.json', import.meta.url), 'utf8'))",
          '',
          'export function staffOnly(req, res, next) {',
          '  const user = req.user?.user',
          '  const isStaff =',
          '    staff.puids.includes(user?.ubcEduCwlPuid) ||',
          "    staff.emails.includes(String(user?.mail ?? '').toLowerCase())",
          "  return isStaff ? next() : res.status(403).send('Only the instructor can see this page.')",
          '}',
          '',
        ].join('\n'),
      },
    ],
    summary:
      "Staff are the instructor and the people they named, kept in config/staff.json; auth/staff.js lets only them reach the instructor's pages.",
  }
}

/**
 * F5b's Privacy answers in mock mode: what it keeps, for the first question (the assessment's first
 * gap is what the app collects, when there is one), and nothing it could tell for the rest.
 */
function privacy(user: string): unknown {
  const numbers = [...user.matchAll(/^(\d+)\. \(/gm)].map((match) => Number(match[1]))
  return {
    answers: numbers.map((gap, i) => ({
      gap,
      answer: i === 0 ? 'Each student’s name and the responses they post.' : null,
    })),
  }
}

/** F3's explaining agent in mock mode: one plain sentence, whatever failed. */
function explaining(): unknown {
  return {
    note: 'A piece it depends on was missing',
    sentence:
      'We asked for a piece the app does not have yet, so it could not be put together.',
  }
}

export function walkthroughModel(): Model {
  const answers: Record<string, (user: string, system: string) => unknown> = {
    understanding,
    'worth-asking': worthAsking,
    stories,
    'stories-revise': revising,
    naming,
    blueprint,
    plan,
    wish,
    change,
    lead,
    cwl,
    explaining,
    privacy,
  }
  return {
    complete(agent, schema, messages: Message[], check) {
      const user = messages.find((m) => m.role === 'user')?.content ?? ''
      const system = messages.find((m) => m.role === 'system')?.content ?? ''
      return answered(async () => answers[agent]?.(user, system), schema, check)
    },
  }
}
