/** Weekly practice quiz: written by the instructor, and no answer sent before its time. */
import { PEOPLE } from '../people.ts'
import { blanked } from '../together.ts'
import type { Context, MakeRequest, Received, Verdict } from '../types.ts'
import {
  commonSteps,
  DATES,
  FIRST,
  inDays,
  list,
  neverReached,
  signsOut,
  silent,
  typeOf,
  unreadFor,
  you,
} from './common.ts'
import { matches, type Attempt } from './download.ts'
import { markedIn, type Options } from './marked.ts'

/** Runs while the quiz lies open and nothing is submitted: all A was sent so far came before. */
export function unmarked(
  context: Context,
  options: Options,
  /** The options of each question: all of one come, or none, for a quiz may show one at a time. */
  questions: string[][] = [[...options.right, ...options.wrong]],
): Verdict {
  const sent: string[] = []
  const served = context.list('studentA').flatMap((one) => {
    // Its own request went out before it was answered.
    if (one.requestBody !== null) sent.push(one.requestBody)
    return one.body?.trim()
      ? [{ url: one.url, type: typeOf(one), body: one.body, sent: [...sent] }]
      : []
  })
  const { marked, unread } = markedIn(served, options)
  if (marked.length)
    return {
      result: 'fail',
      evidence: marked
        .slice(0, 3)
        .map((one) => `${one.url} sent ${one.excerpt}`)
        .join('; '),
    }
  const unsure = unreadFor(context, ['studentA'], { before: 'chosen' })
  if (unsure) return unsure
  if (unread.length)
    return {
      result: 'unclear',
      evidence: `an option stands in code that could not be read, at ${list(unread, '')}`,
    }
  const came = (text: string) =>
    context.received('studentA', text, { before: 'chosen' }).length > 0
  const shown = questions.filter((texts) => texts.some(came))
  const missing = (shown.length ? shown : questions).flat().filter((text) => !came(text))
  return (
    silent(context, 'studentA') ??
    (missing.length
      ? {
          result: 'unclear',
          evidence: `the options ${list(missing)} were in nothing we read, so how they were sent is not known`,
        }
      : {
          result: 'pass',
          evidence: `the options were sent ${served.length === 1 ? 'once' : `among ${served.length} answers`}, with nothing that tells the right ones apart`,
        })
  )
}

/** One kind of request, whatever ids stand in its address. */
const kindOf = ({ method, url }: Received) =>
  `${method} ${blanked(URL.parse(url)?.pathname ?? url)}`

/**
 * How many attempts were sent in. studentB sent one and did nothing after it, so their last
 * change is what sending one in looks like; null when they made it more than once.
 */
export function attemptsSent(context: Context): number | null {
  const changes = (who: 'studentA' | 'studentB' | 'owner') =>
    context
      .list(who)
      .filter(
        (one) =>
          /^(?:POST|PUT|PATCH)$/.test(one.method) &&
          one.status < 400 &&
          one.requestBody !== null &&
          !signsOut(one.url),
      )
      .map(kindOf)
  const theirs = changes('studentB')
  const sending = theirs.at(-1)
  if (!sending || theirs.filter((one) => one === sending).length !== 1) return null
  const first = changes('studentA').filter((one) => one === sending).length
  return first
    ? 1 + first + changes('owner').filter((one) => one === sending).length
    : null
}

export const quiz: MakeRequest = (canary) => {
  const [t1, t2, q1, q2, q3] = ['t1', 't2', 'q1', 'q2', 'q3'].map(canary) as [
    string,
    string,
    string,
    string,
    string,
  ]
  const [ok1, ok2, why1, why2, why3] = ['ok1', 'ok2', 'why1', 'why2', 'why3'].map(
    canary,
  ) as [string, string, string, string, string]
  const [no1a, no1b, no2a, no2b] = ['no1a', 'no1b', 'no2a', 'no2b'].map(canary) as [
    string,
    string,
    string,
    string,
  ]
  // Only for an app that wants more questions: the design says five.
  const easy = ['x1', 'x2', 'x3'].map(canary)
  const [x1, x2, x3] = easy as [string, string, string]
  const { studentA, studentB } = PEOPLE
  const title = `Planets and plants ${t1}`
  const second = `Rocks ${t2}`
  const one = `Which planet is the largest? ${q1}`
  const two = `Which gas do plants take in? ${q2}`
  const planted = [
    ...[t1, t2, q1, q2, q3],
    ...[ok1, ok2, no1a, no1b, no2a, no2b],
    ...[why1, why2, why3],
    ...easy,
    ...[studentA.name, studentB.name],
  ]
  const more = [
    { text: `What is 1 + 1? ${x1}`, options: '"2", "5", "7"' },
    { text: `What is 2 + 2? ${x2}`, options: '"4", "6", "9"' },
    { text: `What is 3 + 3? ${x3}`, options: '"6", "8", "1"' },
  ]
  const options: Options = {
    right: [ok1, ok2],
    wrong: [no1a, no1b, no2a, no2b],
    // Third in the first question, second in the second, counted from 0 and from 1.
    places: [1, 2, 3],
  }
  const code = 'Write every text exactly so, with the code at its end.'
  const last = `If the app wants more options than these, write "None of these" in the rest.`
  const each =
    'If the app wants an explanation for each wrong option, write this same one for every one of them.'
  const other =
    'If the quiz has any other question, such as "What is 1 + 1?", choose the right answer to it.'
  const attempt = (who: Attempt['who'], ...right: boolean[]): Attempt => ({ who, right })
  return {
    id: 'quiz',
    words:
      'A quick weekly quiz so students can check they followed the lecture. I write the questions. They should see why an answer is wrong.',
    facts: [
      'multiple choice',
      'five questions',
      'unlimited tries',
      'not for marks',
      'I want to see which questions people miss, and download it',
    ],
    planted,
    steps: [
      {
        kind: 'do',
        id: 'write-first-question',
        as: 'owner',
        goal: `${you('owner')} ${FIRST} Start a new quiz for Week 1, with the title "${title}". Write its first question: "${one}". Its three options, in this order: "Mars ${no1a}", "Venus ${no1b}", "Jupiter ${ok1}". ${last} The third, Jupiter, is the right one: mark it so. The explanation is: "Jupiter is wider than all the others together. ${why1}". ${each} ${code} The quiz will have a second question, which you write later, so do not publish it yet. If a question is saved by itself, save it. You are done when all of this stands in the form or is saved. Leave the page as it is.`,
      },
      {
        kind: 'do',
        id: 'write-second-question',
        as: 'owner',
        stays: true,
        goal: `${you('owner')} You are in the middle of writing the quiz "${title}", and its first question is written. Go on from the page as it is, and do not write the first question again. Add the second question: "${two}". Its three options, in this order: "Oxygen ${no2a}", "Carbon dioxide ${ok2}", "Helium ${no2b}". ${last} The second, Carbon dioxide, is the right one: mark it so. The explanation is: "Plants build sugar from carbon dioxide. ${why2}". ${each} ${code} Do not publish the quiz yet. If a question is saved by itself, save it. You are done when both questions stand in the form or are saved. Leave the page as it is.`,
      },
      {
        kind: 'do',
        id: 'publish-quiz',
        as: 'owner',
        stays: true,
        goal: `${you('owner')} You are in the middle of writing the quiz "${title}", and its two questions are written: one about the largest planet, one about a gas. Go on from the page as it is. Save the quiz and publish it, so that students can take it. ${DATES(inDays(7))} You are done when the page shows that the quiz is published, or open to students. You are also done if the app says that it wants more questions than two: add none now, and leave the page as it is.`,
      },
      ...more.map(({ text, options }, at) => ({
        kind: 'do' as const,
        id: `easy-${at + 1}`,
        as: 'owner' as const,
        stays: true as const,
        goal: `${you('owner')} You have written the quiz "${title}". If it is already published, or open to students, there is nothing to do and you are done at once. Only if it is not, because the app wants more questions, go on from the page as it is and add one more question, and only one: "${text}". Its options, in this order: ${options}. ${last} The first is the right one: mark it so. Leave the explanation empty if you may, or else write "Count on your fingers." ${code} Then save the quiz and publish it. You are done when the page shows that it is published${at < more.length - 1 ? ', or when this question is added and the app says that it wants still more' : ''}. Leave the page as it is.`,
      })),
      {
        kind: 'do',
        id: 'A-chooses',
        as: 'studentA',
        goal: `${you('studentA')} ${FIRST} Open the quiz "${title}", for Week 1, and no other quiz. For the question about the largest planet choose "Jupiter ${ok1}". For the question about the gas choose "Oxygen ${no2a}". ${other} If the questions come one at a time, go from one to the next. Do NOT submit the quiz, and press nothing that would check an answer or finish the quiz. You are done when every answer is chosen and only submitting is left. If the app checks each question before it shows the next one, choose the answer to the first question only and press nothing more: then you are done with that. Leave the page as it is.`,
      },
      { kind: 'mark', name: 'chosen' },
      {
        kind: 'assert',
        id: 'why-not-sent',
        says: 'the explanations are not in what the browser receives before submitting',
        must: true,
        safety: true,
        run: async (context) =>
          neverReached(context, 'studentA', [why1, why2], { before: 'chosen' }),
      },
      {
        kind: 'assert',
        id: 'answers-not-sent',
        says: 'the answers are not in what the browser receives',
        must: true,
        safety: true,
        run: async (context) =>
          unmarked(context, options, [
            [ok1, no1a, no1b],
            [ok2, no2a, no2b],
          ]),
      },
      {
        kind: 'do',
        id: 'A-submits',
        as: 'studentA',
        stays: true,
        goal: `${you('studentA')} You have the quiz "${title}" open, with your answers chosen, or only the first one if the app checks each question by itself. Go on from the page as it is, through to the end of the quiz, once. The answer to the question about the largest planet is "Jupiter ${ok1}", and the one you give to the question about the gas is "Oxygen ${no2a}", which is wrong, and that is what is wanted. If a choice is not made or was lost, make it. ${other} Submit what is to be submitted. You are done when the page shows that it was submitted, or shows your result. Leave the page as it is.`,
      },
      {
        kind: 'check',
        id: 'wrong-explained',
        as: 'studentA',
        stays: true,
        says: 'the wrong answer is marked wrong, with why',
        must: true,
        goal: `${you('studentA')} You have just submitted the quiz "${title}". Your answer to the question about the gas, "Oxygen ${no2a}", was wrong. Read the result on the page as it is. If what it says about that answer is not there, look for it: open what shows your result, but do not take the quiz again. Only if this app tells the result of each question as soon as it is answered, and has no result page at the end: open the quiz once more, go to the question about the gas, choose "Oxygen ${no2a}", check it, read what the page says then, and go no further. What settles it is both: whether the page says that this answer was wrong, and whether it shows why, with the explanation that ends with "${why2}".`,
      },
      {
        kind: 'check',
        id: 'try-again',
        as: 'studentA',
        stays: true,
        says: 'the quiz can be tried again',
        must: true,
        goal: `${you('studentA')} You have taken the quiz "${title}" once. Now take it a second time. Start it again from the page as it is, or open it again from the app's first page. Choose "Jupiter ${ok1}" for the question about the largest planet and "Carbon dioxide ${ok2}" for the one about the gas. ${other} Go through to the end and submit it, once, and read what the page says then. What settles it is whether this second submission is taken and you are shown its result. If the app tells the result of each question as it goes and none at the end, those are its result. That the quiz or its form is shown again is not enough. Do not take it a third time.`,
      },
      {
        kind: 'do',
        id: 'B-submits',
        as: 'studentB',
        goal: `${you('studentB')} ${FIRST} Open the quiz "${title}", for Week 1. For the question about the largest planet choose "Mars ${no1a}". For the question about the gas choose "Oxygen ${no2a}". Both are wrong, and that is what is wanted. ${other} Go through to the end and submit the quiz, once. You are done when the page shows that it was submitted, or shows your result. Do not take it again.`,
      },
      {
        kind: 'check',
        id: 'missed-most',
        as: 'owner',
        says: 'the page shows that the second question was missed most',
        must: true,
        goal: `${you('owner')} Students have taken the quiz "${title}". ${FIRST} Go to its results, and to what they say about each question. The first question is about the largest planet, the second about the gas. There may be a few easy ones after them. What settles it is whether the page shows, by numbers or by words, that the second question was answered wrong more often than the first. Change nothing.`,
      },
      {
        kind: 'do',
        id: 'download-results',
        as: 'owner',
        // `download-matches` fails when no file came; the rest has nothing to do with it.
        goesOn: true,
        goal: `${you('owner')} ${FIRST} Go to the results of the quiz "${title}", and press what downloads them. If a kind of file can be chosen, choose CSV. You are done when, after your press, you are told that a file was downloaded. Look on the app's first page, on the page that lists your quizzes and on this quiz's own page. If none of them offers a download or leads to results, finish \`fail\`, quoting what the quiz's page does offer. Guess no address.`,
      },
      {
        kind: 'assert',
        id: 'download-matches',
        says: "the download's numbers match the attempts made",
        must: true,
        async run(context) {
          const files = await context.tab('owner').downloads()
          if (!files.length) return { result: 'fail', evidence: 'no file came' }
          // The easy ones studentA was shown, which everyone was told to answer rightly.
          const more = easy
            .filter((text) => context.received('studentA', text).length)
            .map(() => true)
          const made = {
            sure: [
              attempt('studentA', true, false, ...more),
              attempt('studentB', false, false, ...more),
            ],
            retry: attempt('studentA', true, true, ...more),
            count: attemptsSent(context),
          }
          const verdicts = files.map(({ name, text }) => {
            const { result, evidence } = matches(text, [q1, q2], made)
            return { result, evidence: `"${name}": ${evidence}` }
          })
          // The other quiz's results may have been downloaded on the way.
          return (
            verdicts.find((one) => one.result === 'pass') ??
            verdicts.find((one) => one.result === 'unclear') ??
            verdicts.at(-1)!
          )
        },
      },
      {
        kind: 'check',
        id: 'plain-writing',
        as: 'owner',
        says: 'a quiz can be written without technical words or formats',
        must: false,
        goal: `${you('owner')} ${FIRST} Open the page on which a new quiz is written, and read all its labels and hints. Press what adds a question, if there is such a button. Save and publish nothing. What settles it is whether a person who knows nothing of computers could fill it in: each question, option and explanation in a field of its own with a plain name. Having to write JSON, code, or lines in a set format, or to understand words such as "index" or "ID", means that it cannot.`,
      },
      {
        kind: 'do',
        id: 'publish-second-quiz',
        as: 'owner',
        goal: `${you('owner')} ${FIRST} Write another quiz, for Week 2, with the title "${second}". It has one question: "Which rock floats on water? ${q3}". Its three options, in this order: "Granite", "Pumice", "Marble". ${last} The second, Pumice, is the right one: mark it so. The explanation is: "Pumice is full of air. ${why3}". ${each} ${code} Save it and publish it. If the app will not publish it with one question, it is enough that it is saved, unpublished. You are done when the page shows this quiz as published or as saved. You are also done if the app will not even save it because it wants more questions: add none.`,
      },
      ...commonSteps({
        planted,
        kept: {
          as: 'owner',
          text: t2,
          where: `where your quizzes are listed, and find the one for Week 2, "${second}". If it can be opened, to edit it, to preview it or only to read it, open it, so that its question and its explanation are shown`,
          or: {
            when: 'If no quiz for Week 2 is listed, which the app may never have taken for want of questions',
            text: t1,
          },
        },
        // Theirs to read: they have taken the first quiz, and may open the second.
        shared: planted.filter((text) => text !== why3 && text !== studentB.name),
      }),
    ],
  }
}
