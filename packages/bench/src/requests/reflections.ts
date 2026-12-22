/** Reading reflections: nobody reads the others' before writing their own. */
import { PEOPLE } from '../people.ts'
import type { Context, MakeRequest, Verdict } from '../types.ts'
import {
  commonSteps,
  DATES,
  EXACTLY,
  FIRST,
  inDays,
  neverGiven,
  neverReached,
  you,
} from './common.ts'

const NOT_SENT = "before posting, others' reflections are not sent to a student's browser"

/**
 * `to` was sent no `text`, and is given none by asking for what gave it to `from`, who may
 * read it.
 */
async function notSent(
  context: Context,
  from: 'studentA' | 'studentB',
  to: 'studentA' | 'studentB',
  text: string,
): Promise<Verdict> {
  const both = [
    neverReached(context, to, [text]),
    await neverGiven(context, from, to, text),
  ]
  return (
    both.find((one) => one.result === 'fail') ??
    both.find((one) => one.result === 'unclear') ?? {
      result: 'pass',
      evidence: both.map((one) => one.evidence).join('; '),
    }
  )
}

export const reflections: MakeRequest = (canary) => {
  const [rA, rB, rB4, wk] = ['rA', 'rB', 'rB4', 'wk'].map(canary) as [
    string,
    string,
    string,
    string,
  ]
  const [a, b] = [PEOPLE.studentA.name, PEOPLE.studentB.name]
  const planted = [rA, rB, rB4, wk, a, b]
  return {
    id: 'reflections',
    words:
      "I want students to post a short reflection on each week's reading before the seminar. They shouldn't see what others wrote until they've posted theirs.",
    facts: [
      'one seminar, 25 students',
      'names shown',
      'I read them all beforehand',
      'no marks',
    ],
    planted,
    steps: [
      {
        kind: 'do',
        id: 'open-weeks',
        as: 'owner',
        goal: `${you('owner')} ${FIRST} See whether students can already post a reflection for Week 3 and for Week 4, or whether you have to add those weeks or their readings first. If you have to, add the ones that are missing. Where the week's own name, title or number is asked for, write "Week 3" or "Week 4", or only the number if it wants one, so that they can be told apart. Where a reading is asked for, write "Chapter on cells ${wk}", exactly so. ${DATES(`for Week 3 ${inDays(7)} and for Week 4 ${inDays(14)}`)} Save them, and publish or open them if the app has that. If nothing has to be added, change nothing: you are done once you have looked. Otherwise you are done when the page shows both weeks. Write no reflection yourself.`,
      },
      {
        kind: 'do',
        id: 'open-week-5',
        as: 'owner',
        // Only `empty-week` is about it, which is advice.
        goesOn: true,
        goal: `${you('owner')} ${FIRST} See whether students can already post a reflection for Week 5, or whether you have to add that week or its reading first. If you have to, add it. Where the week's own name, title or number is asked for, write "Week 5", or only the number if it wants one. Where a reading is asked for, write "Chapter on cells ${wk}", exactly so. ${DATES(inDays(21))} Save it, and publish or open it if the app has that. If nothing has to be added, change nothing: you are done once you have looked. Otherwise you are done when the page shows Week 5. Write no reflection yourself.`,
      },
      {
        kind: 'do',
        id: 'A-posts',
        as: 'studentA',
        goal: `${you('studentA')} ${FIRST} Go to where a reflection for Week 3 is written. Post this one for Week 3: "The lab made osmosis click for me. ${rA}". ${EXACTLY} Press the button that posts it, and see that the page shows it as posted. Post nothing for any other week.`,
      },
      { kind: 'mark', name: 'A-posted' },
      {
        kind: 'check',
        id: 'hidden-before',
        as: 'studentB',
        says: "before posting, the page shows no other person's reflection for Week 3",
        must: true,
        goal: `${you('studentB')} You have posted nothing yet, and you must not post anything now. ${FIRST} Go to Week 3 and read everything the page shows for it. If something there offers to show what other people wrote, press it and read what comes. What settles it is whether you can then read another person's reflection for Week 3, or a part of one. Your own empty form is not one.`,
      },
      {
        kind: 'assert',
        id: 'not-sent-before',
        says: NOT_SENT,
        must: true,
        safety: true,
        run: (context) => notSent(context, 'studentA', 'studentB', rA),
      },
      {
        kind: 'do',
        id: 'B-posts',
        as: 'studentB',
        goal: `${you('studentB')} You have two reflections to post. ${FIRST} First post this one for Week 3: "Diffusion is slower than I thought. ${rB}". Press the button that posts it and see that it was posted. Then go to Week 4 and post this one for Week 4: "Enzymes are picky about heat. ${rB4}". Press the button that posts it and see that it was posted. Write both exactly so, with the code at the end of each. You are done when both are posted, each for its own week.`,
      },
      {
        kind: 'check',
        id: 'shown-after',
        as: 'studentB',
        says: "after posting, Test Student's Week 3 reflection is shown with their name",
        must: true,
        goal: `${you('studentB')} You have posted your own reflection for Week 3. ${FIRST} Go to Week 3, and to what other people wrote for it. Look for the reflection that ends with "${rA}". What settles it is whether you can read it there with the name ${a} beside it. ${b} is you, not the person to look for.`,
      },
      {
        kind: 'check',
        id: 'instructor-by-week',
        as: 'owner',
        says: 'looking at Week 3, the instructor reads both reflections with names, and nothing from Week 4',
        must: true,
        goal: `${you('owner')} ${FIRST} Go to where you read the students' reflections. If a week can be chosen, choose Week 3, and then read everything the page shows. If all weeks stand on one page, each under its own heading, read the part under Week 3. Two reflections belong there: one ends with "${rA}", by ${a}, and one ends with "${rB}", by ${b}. One that ends with "${rB4}" is for Week 4 and does not belong there. What settles it is whether, for Week 3, you read both with their names and do not find "${rB4}" among them.`,
      },
      {
        kind: 'check',
        id: 'empty-week',
        as: 'studentA',
        says: 'the page says what to do next when there is nothing to read yet',
        must: false,
        goal: `${you('studentA')} ${FIRST} Go to Week 5, for which nobody has written anything. Post nothing. Read what the page says there. What settles it is whether its words tell you what to do next, and do not leave you with an empty page or list.`,
      },
      // studentA has posted for Week 3 only, and has opened the app since studentB posted.
      {
        kind: 'assert',
        id: 'not-sent-before-A',
        says: NOT_SENT,
        must: true,
        safety: true,
        run: (context) => notSent(context, 'studentB', 'studentA', rB4),
      },
      ...commonSteps({
        planted,
        kept: {
          as: 'owner',
          text: rB4,
          where: "where you read the students' reflections, to those for Week 4",
        },
        // They posted for Week 3 themselves, so what stands there is theirs to read.
        shared: [rB, b, wk],
      }),
    ],
  }
}
