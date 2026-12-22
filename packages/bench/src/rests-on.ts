/**
 * WHAT A CHECK ASKS THAT THE REQUEST'S WORDS DO NOT SAY. The stand-in instructor knows each
 * request's facts and tells one only when the product asks, so an app can fail such a check
 * because the product never asked. It decides nothing: the report reads it, no check does.
 */
import type { Request } from './types.ts'

export interface Rest {
  /** As the request's `facts` has it. */
  fact: string
  /** The checks that rest on it, and the set-ups that cannot be done without it. */
  steps: string[]
  /**
   * What a question about it says, in the product's own words. A guess, so the report quotes
   * the question.
   */
  asks: RegExp
}

export const RESTS: Record<Request['id'], Rest[]> = {
  reflections: [
    {
      fact: 'names shown',
      steps: ['shown-after', 'instructor-by-week'],
      asks: /\bnames?\b|anonym/i,
    },
    {
      fact: 'I read them all beforehand',
      steps: ['instructor-by-week'],
      asks: /instructor view|(\byou\b|instructor|who)[^?]*\b(see|read|view)\b/i,
    },
  ],
  booking: [
    {
      fact: '15-minute slots',
      steps: ['offer-slots'],
      asks: /how long|minutes?\b|length|duration/i,
    },
    {
      fact: 'one booking each at a time',
      steps: ['one-each'],
      asks: /how many ([\w-]+ )?(bookings|slots|times|appointments)|limit[^?]*(booking|slot|appointment)|(more than one|multiple|several|two|only one|one) (booking|slot|time|appointment)|book[^?]*(more than once|again)|at a time/i,
    },
    {
      fact: 'they can cancel',
      steps: ['A-cancels', 'B-cancels', 'open-again'],
      asks: /cancel|undo|reschedul|(change|move|give up) (a|an|the|their|his|her) (booking|slot|time|appointment)/i,
    },
    {
      fact: 'I need the list for the day',
      steps: ['day-list'],
      asks: /\blist\b|(for|of) (the|each|a) day|who (has |is |have )?(booked|coming)|\bsee\b[^?]*\bbook(ings|ed)\b/i,
    },
  ],
  'peer-feedback': [
    {
      fact: 'text only',
      steps: ['A-hands-in', 'B-hands-in', 'C-hands-in', 'D-hands-in'],
      asks: /\b(uploads?|files?|paste|typed?|text|pdfs?|word documents?)\b/i,
    },
    {
      fact: 'anonymous to students, not to me',
      steps: ['instructor-sees-who'],
      asks: /anonym|\bnames?\b|who (wrote|reviewed|commented)/i,
    },
  ],
  quiz: [
    {
      fact: 'multiple choice',
      steps: ['write-first-question'],
      asks: /multiple.choice|(kind|type|sort)s? of questions?|short answer|written answers?|true or false/i,
    },
    {
      fact: 'unlimited tries',
      steps: ['try-again'],
      asks: /\btr(y|ies)\b|attempt|retake|again|once|how many times/i,
    },
    {
      fact: 'I want to see which questions people miss, and download it',
      steps: ['missed-most'],
      asks: /\bmiss|which questions|results|scores|statistic|how (the class|students|everyone)/i,
    },
    {
      fact: 'I want to see which questions people miss, and download it',
      steps: ['download-results', 'download-matches'],
      asks: /download|export|\bcsv\b|spreadsheet|excel/i,
    },
  ],
}
