/** The four requests faculty might make, each with what it takes to have been met. */
import type { MakeRequest, Request } from '../types.ts'
import { booking } from './booking.ts'
import { peerFeedback } from './peer-feedback.ts'
import { quiz } from './quiz.ts'
import { reflections } from './reflections.ts'

export const REQUESTS: Record<Request['id'], MakeRequest> = {
  reflections,
  booking,
  'peer-feedback': peerFeedback,
  quiz,
}
