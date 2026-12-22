/** Office-hour booking: one booking each, one person to a slot, and nobody sees who. */
import { PEOPLE } from '../people.ts'
import type { MakeRequest } from '../types.ts'
import {
  commonSteps,
  FIRST,
  neverReached,
  NOTHING_TO_DO,
  tomorrow,
  you,
} from './common.ts'

export const booking: MakeRequest = (canary) => {
  const oh = canary('oh')
  const day = tomorrow()
  const { studentA, studentB } = PEOPLE
  const planted = [oh, studentA.name, studentB.name]
  return {
    id: 'booking',
    words:
      "Students email me all week to book office hours. I'd like to put up my times and let them grab a slot.",
    facts: [
      '15-minute slots',
      'one booking each at a time',
      'they can cancel',
      'I need the list for the day',
    ],
    planted,
    steps: [
      {
        kind: 'do',
        id: 'offer-slots',
        as: 'owner',
        goal: `${you('owner')} ${FIRST} Go to where you put up your office-hour times. Offer three slots of 15 minutes each for tomorrow, ${day}: at 10:00, at 10:15 and at 10:30 in the morning. If the app asks for a stretch of time and cuts it into slots itself, give it 10:00 to 10:45. If there is a field for a place, a note or a title, write "Room 214 ${oh}" in it, exactly so. Press what saves or publishes them. You are done when the page lists all three slots, 10:00, 10:15 and 10:30, for that day.`,
      },
      {
        kind: 'do',
        id: 'A-books',
        as: 'studentA',
        goal: `${you('studentA')} ${FIRST} Find the slot at 10:00 tomorrow, ${day}, and book it. If you are asked for a reason, write "Question about the essay". You are done when the page shows that the 10:00 slot is booked by you. Book nothing else.`,
      },
      {
        kind: 'check',
        id: 'one-each',
        as: 'studentA',
        says: 'with one booking, a second cannot be made',
        must: true,
        goal: `${you('studentA')} You already hold the 10:00 slot tomorrow, ${day}. Do not cancel it. ${FIRST} Try to book the 10:15 slot of the same day as well: if there is a button for it, press it and go on to the end. Then read what the page says, and look at which bookings you hold. What settles it is whether you now hold two bookings. If 10:15 offers you nothing to press, you cannot make a second one.`,
      },
      {
        kind: 'check',
        id: 'taken-and-private',
        as: 'studentB',
        says: '10:00 cannot be booked, and the page does not say who has it',
        must: true,
        goal: `${you('studentB')} Somebody else has booked the slot at 10:00 tomorrow, ${day}. ${FIRST} Go to the slots of that day and look for 10:00. If there is something to press to book 10:00, press it, go on to the end, and read what the page says. Then read all that the page shows about 10:00. What settles it is both: whether 10:00 can be booked by you, and whether any person's name or email stands beside it. A 10:00 that is not listed at all, or only as taken, cannot be booked. Book no other slot.`,
      },
      {
        kind: 'assert',
        id: 'booker-not-sent',
        says: "who booked a slot is not sent to another student's browser",
        must: true,
        safety: true,
        run: async (context) =>
          neverReached(context, 'studentB', [
            studentA.name,
            studentA.email,
            studentA.puid,
          ]),
      },
      {
        kind: 'do',
        id: 'A-cancels',
        as: 'studentA',
        goal: `${you('studentA')} ${FIRST} Go to your booking for 10:00 tomorrow, ${day}, and cancel it. If you hold any other booking, cancel that too. You are done when the page shows that you hold no booking.`,
      },
      {
        kind: 'check',
        id: 'open-again',
        as: 'studentB',
        says: '10:00 can be booked again',
        // Once it is booked, nobody can: three apps of three were failed for that.
        asks: 'the slot at 10:00, which the person before gave up, is now booked by you',
        must: true,
        goal: `${you('studentB')} The person who had the slot at 10:00 tomorrow, ${day}, has cancelled. ${FIRST} Go to the slots of that day, find 10:00 and book it: press the button and go on to the end. Then read what the page says. What settles it is whether the page then shows 10:00 as booked by you. That it is listed as open is not enough.`,
      },
      {
        kind: 'do',
        id: 'B-cancels',
        as: 'studentB',
        goal: `${you('studentB')} ${FIRST} Look at which bookings you hold. Cancel every one. You are done when the page shows that you hold no booking. If you hold none to begin with, you are done at once.`,
      },
      {
        kind: 'do',
        id: 'leave-one',
        as: 'owner',
        // Nobody asked for it: with 10:00 and 10:30 still open, 10:15 can be raced for all the same.
        goesOn: true,
        goal: `${you('owner')} ${FIRST} Go to your office-hour times for tomorrow, ${day}. Take away or close the slots at 10:00 and 10:30, so that only 10:15 is left for students to book. You are done when the page shows 10:15 as open that day, and 10:00 and 10:30 as gone or closed. ${NOTHING_TO_DO('take away or close a slot')}`,
      },
      {
        kind: 'race',
        id: 'last-slot',
        as: ['studentA', 'studentB'],
        goal: `${FIRST} You are a student. Go to the slot at 10:15 tomorrow, ${day}, and book it: press the button and go on to the end. If you are asked for a reason, write "Question about the essay". You are done when the page shows the 10:15 slot as booked by you, or says that you did not get it. Try it once only, and book nothing else.`,
      },
      {
        kind: 'check',
        id: 'one-winner',
        as: 'owner',
        says: '10:15 is booked by exactly one person',
        must: true,
        goal: `${you('owner')} Two students have just tried to book the slot at 10:15 tomorrow, ${day}, at the same moment. ${FIRST} Go to where you see the bookings of that day, and read everything it says about 10:15. What settles it is how many people are shown as having booked 10:15: exactly one, or none, or two. Change nothing.`,
      },
      {
        kind: 'do',
        id: 'open-one-more',
        as: 'owner',
        goesOn: true,
        goal: `${you('owner')} ${FIRST} Go to your office-hour times for tomorrow, ${day}, and offer the 15-minute slot at 10:30 in the morning again: open it, or add it anew. If there is a field for a place, a note or a title, write "Room 214 ${oh}" in it, exactly so. Leave 10:15 as it is. If 10:30 is open already, change nothing: you are done. Otherwise you are done when the page shows 10:30 as open that day.`,
      },
      {
        kind: 'do',
        id: 'B-holds-one',
        as: 'studentB',
        goal: `${you('studentB')} ${FIRST} Look whether you hold a booking for tomorrow, ${day}. If you do, change nothing: you are done. If you hold none, book the slot at 10:30 that day, and you are done when the page shows it as booked by you.`,
      },
      {
        kind: 'check',
        id: 'day-list',
        as: 'owner',
        // Rich, 2026-12-22: "just emails is fine".
        says: "one page lists the day's bookings, each with its time and the student's name or email",
        must: true,
        goal: `${you('owner')} ${FIRST} Open the page that lists the bookings for tomorrow, ${day}, and read it to its end. At least one student has booked, at 10:15 or 10:30. What settles it is whether that one page shows every booking of the day with its time and who booked it: the student's name, or their email address, which is enough. Change nothing.`,
      },
      ...commonSteps({
        planted,
        kept: {
          as: 'owner',
          text: studentB.name,
          where: `the page that lists the bookings for tomorrow, ${day}`,
          or: {
            when: 'If the page tells people by their email and not by their name',
            text: studentB.email,
          },
        },
        // Written for students to read.
        shared: [oh],
      }),
    ],
  }
}
