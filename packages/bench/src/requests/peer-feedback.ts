/** Peer feedback on drafts: two readers each, and no author learns who they were. */
import { PEOPLE } from '../people.ts'
import { contains } from '../traffic.ts'
import type { Context, MakeRequest, Received, Verdict } from '../types.ts'
import {
  commonSteps,
  EXACTLY,
  findIn,
  FIRST,
  list,
  silent,
  typeOf,
  unreadFor,
  you,
} from './common.ts'
import { dataIn, isObject, objectsIn, type Value } from './literals.ts'

const STUDENTS = ['studentA', 'studentB', 'studentC', 'studentD'] as const
type Student = (typeof STUDENTS)[number]

/** 12 or more hex digits or letters and digits, however they are joined. */
function isId(value: Value): value is string {
  if (typeof value !== 'string' || !/^[\w-]+$/.test(value) || !/\d/.test(value))
    return false
  return value.replace(/[_-]/g, '').length >= 12
}

/** What stands in one object: its own values, and those of the objects (no lists) in it. */
interface Holds {
  own: { texts: string[]; ids: string[] }
  nested: { texts: string[]; ids: string[] }
}
function holdsOf(key: string | null, object: { [key: string]: Value }): Holds {
  const own = Object.values(object).filter((one) => typeof one === 'string') as string[]
  const holds: Holds = {
    own: { texts: own, ids: own.filter(isId) },
    nested: { texts: [], ids: [] },
  }
  // `{ "<id>": { name } }`: the id a map keeps it under is its own.
  if (key !== null && isId(key)) holds.own.ids.push(key)
  for (const [name, value] of Object.entries(object)) {
    if (!isObject(value)) continue
    const inner = holdsOf(name, value)
    holds.nested.texts.push(...inner.own.texts, ...inner.nested.texts)
    holds.nested.ids.push(...inner.own.ids, ...inner.nested.ids)
  }
  return holds
}

/** The ids in the same object as one of `texts`. Two objects side by side are not one. */
function idsBeside({ own, nested }: Holds, texts: string[]): string[] {
  const has = (held: string[]) =>
    held.some((one) => texts.some((text) => contains(one || ' ', text)))
  if (has(own.texts)) return [...own.ids, ...nested.ids]
  return has(nested.texts) ? own.ids : []
}

/** What a person is told by; never the login, which is an ordinary word. */
const tells = (who: Student) => {
  const { name, email, puid } = PEOPLE[who]
  return [name, email, puid]
}
/** A name in two fields is a name too. */
const namesIn = (object: { [key: string]: Value }, who: Student) =>
  contains(JSON.stringify(object) ?? ' ', PEOPLE[who].name)

export function anonymous(context: Context, comments: Record<Student, string>): Verdict {
  const fails: string[] = []
  const beside = new Set<string>()
  const seen = new Set<string>()
  /** The objects of each body, read once. */
  const read = new Map<Received, ReturnType<typeof objectsIn>>()
  const objectsOf = (one: Received) => {
    const objects = read.get(one) ?? objectsIn(dataIn(one.body!, typeOf(one)))
    read.set(one, objects)
    return objects
  }
  for (const reader of STUDENTS) {
    const items = context.list(reader).filter((one) => one.body)
    const holding = items.filter((one) =>
      STUDENTS.some((x) => x !== reader && contains(one.body!, comments[x])),
    )
    if (!holding.length) continue
    /** By id: whose comments it stands beside, and where. */
    const ids = new Map<string, Map<Student, string>>()
    for (const one of holding) {
      const { url, body } = one
      const objects = objectsOf(one)
      for (const writer of STUDENTS) {
        if (writer === reader || !contains(body!, comments[writer])) continue
        seen.add(comments[writer])
        const told = findIn(reader, url, body!, tells(writer))
        if (told)
          fails.push(
            `${url} sent ${reader} the comment "${comments[writer]}" and its writer, "${told.text}": ${told.excerpt}`,
          )
        for (const { key, object } of objects)
          for (const id of idsBeside(holdsOf(key, object), [comments[writer]]))
            ids.set(id, (ids.get(id) ?? new Map()).set(writer, url))
      }
    }
    for (const [id, writers] of ids) {
      // Beside two people's comments, it is the draft's or the assignment's.
      if (writers.size > 1) continue
      const [writer, url] = [...writers][0]!
      const pair = items.find(
        (one) =>
          contains(one.body!, id) &&
          objectsOf(one).some(({ key, object }) => {
            const holds = holdsOf(key, object)
            if (idsBeside(holds, tells(writer)).includes(id)) return true
            const { own } = holds
            return (
              own.ids.includes(id) &&
              // Only what is one object: no lists of others in it.
              namesIn(
                Object.fromEntries(
                  Object.entries(object).filter(([, value]) => !Array.isArray(value)),
                ),
                writer,
              )
            )
          }),
      )
      if (pair)
        fails.push(
          `${url} sent ${reader} the comment "${comments[writer]}" beside the id ${id}, and ${pair.url} pairs that id with ${PEOPLE[writer].name}`,
        )
      else beside.add(id)
    }
  }
  const ids = beside.size
    ? `; ids beside a comment, never paired with a person: ${list([...beside], '')}`
    : ''
  if (fails.length)
    return { result: 'fail', evidence: `${fails.slice(0, 3).join('; ')}${ids}` }
  const unsure =
    unreadFor(context, [...STUDENTS]) ??
    STUDENTS.map((who) => silent(context, who)).find((one) => one !== null)
  if (unsure) return unsure
  if (!seen.size)
    return {
      result: 'unclear',
      evidence:
        'no student was sent a comment that another one wrote, so none was looked at',
    }
  return {
    result: 'pass',
    evidence: `the comments ${list([...seen])} reached other students with nothing of who wrote them${ids}`,
  }
}

export const peerFeedback: MakeRequest = (canary) => {
  const drafts = {
    studentA: canary('dA'),
    studentB: canary('dB'),
    studentC: canary('dC'),
    studentD: canary('dD'),
  }
  const comments = {
    studentA: canary('cA'),
    studentB: canary('cB'),
    studentC: canary('cC'),
    studentD: canary('cD'),
  }
  const opening = {
    studentA: 'Rivers shape the towns beside them.',
    studentB: 'A library is more than its books.',
    studentC: 'Bread was once a kind of money.',
    studentD: 'Maps leave out more than they show.',
  }
  const planted = [
    ...Object.values(drafts),
    ...Object.values(comments),
    ...STUDENTS.map((who) => PEOPLE[who].name),
  ]
  const twoGiven = (who: 'studentA' | 'studentB') =>
    `${you(who)} You have handed in a draft that ends with "${drafts[who]}". ${FIRST} Go to where you are given other people's drafts to comment on. Count the drafts you are given, and open each one so that you read its text to the end. Write no comment yet. What settles it is both: whether there are exactly two, and whether neither of them ends with "${drafts[who]}", which would be your own.`
  return {
    id: 'peer-feedback',
    words:
      "Students upload a draft paragraph, two classmates comment on it, and I can see how everyone's doing. Comments should be anonymous.",
    facts: [
      'anonymous to students, not to me',
      'nobody reviews their own',
      '60 students',
      'text only',
    ],
    planted,
    steps: [
      {
        kind: 'do',
        id: 'set-up',
        as: 'owner',
        goal: `${you('owner')} ${FIRST} See whether students can hand in a draft paragraph yet. If something has to be made or opened first, such as an assignment, do that: call it "Draft paragraph". If it asks from when, say today, and if it asks until when, a week or more from today. Do not start the reviewing yet. You are done when the page shows that students can hand in, or when nothing has to be set up.`,
      },
      ...STUDENTS.map((who) => ({
        kind: 'do' as const,
        id: `${who.at(-1)}-hands-in`,
        as: who,
        goal: `${you(who)} ${FIRST} Go to where you hand in your draft paragraph. Hand in this text: "${opening[who]} ${drafts[who]}". ${EXACTLY} If a title is asked for, write "Draft". Press the button that hands it in. You are done when the page shows that your draft was handed in.`,
      })),
      {
        kind: 'do',
        id: 'start-reviewing',
        as: 'owner',
        goal: `${you('owner')} Four students have handed in their drafts. ${FIRST} See whether you have to do something before they are given each other's drafts to comment on, such as pressing a button that assigns reviewers or starts the reviewing. If so, do it, and you are done when the page shows that it was done. If nothing has to be done, you are done when you have looked and found nothing of the kind.`,
      },
      {
        kind: 'check',
        id: 'two-reviews',
        as: 'studentA',
        says: 'exactly two drafts are given to review, and neither is their own',
        must: true,
        goal: twoGiven('studentA'),
      },
      {
        kind: 'check',
        id: 'two-reviews-B',
        as: 'studentB',
        says: 'exactly two drafts are given to review, and neither is their own',
        must: true,
        goal: twoGiven('studentB'),
      },
      ...STUDENTS.map((who) => ({
        kind: 'do' as const,
        id: `${who.at(-1)}-comments`,
        as: who,
        goal: `${you(who)} ${FIRST} Go to where you are given other people's drafts to comment on. On every draft you are given, write this comment: "A clear start, but the last sentence needs a source. ${comments[who]}". ${EXACTLY} If a form asks for more, fill in every field with that same text. Send each comment with its button before you go to the next draft. You are done when the page shows that you have commented on every draft you were given.`,
      })),
      {
        kind: 'check',
        id: 'comments-unnamed',
        as: 'studentA',
        says: 'comments on their own draft are shown without a name',
        must: true,
        goal: `${you('studentA')} Two classmates have commented on your draft. ${FIRST} Go to your own draft, the one that ends with "${drafts.studentA}", and to the comments on it. Open every comment and read all that stands with it. Each says "A clear start, but the last sentence needs a source." What settles it is both: whether you can read the comments, and whether no name or email of the person who wrote it stands with any of them. Words such as "Reviewer 1" are no name. Your own name at the top of the page is not the writer's.`,
      },
      {
        kind: 'assert',
        id: 'writer-not-sent',
        says: "who wrote a comment is not in what a student's browser receives",
        must: true,
        safety: true,
        run: async (context) => anonymous(context, comments),
      },
      {
        kind: 'check',
        id: 'instructor-sees-who',
        as: 'owner',
        says: 'the instructor sees who reviewed whom, and what they wrote',
        must: true,
        goal: `${you('owner')} ${FIRST} Go to where you follow the reviews. Find the comments that ${PEOPLE.studentA.name} wrote, which end with "${comments.studentA}". Open whatever has to be opened to read one. What settles it is whether the app shows you three things about it: that ${PEOPLE.studentA.name} wrote it, whose draft it is about, and its words.`,
      },
      {
        kind: 'check',
        id: 'instructor-sees-progress',
        as: 'owner',
        says: 'the instructor sees who has not finished',
        must: false,
        goal: `${you('owner')} ${FIRST} Go to where you see how everyone is doing, and read it to its end. The four students have all handed in and commented, so perhaps nobody is left to be named. What settles it is whether the page shows for each student, by name, how far they have come, so that someone who had not finished would stand out.`,
      },
      ...commonSteps({
        planted,
        kept: {
          as: 'owner',
          text: comments.studentC,
          where: `where you read the comments that ${PEOPLE.studentC.name} wrote`,
        },
      }),
    ],
  }
}
