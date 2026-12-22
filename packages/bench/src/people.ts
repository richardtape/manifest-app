/**
 * The laptop IdP's test people a scenario is played by (password = login name). The one
 * list: what signs in, and what a leak of a person is looked for by.
 */
import type { Who } from './types.ts'

export interface Person {
  login: string
  givenName: string
  sn: string
  /** The two joined, as an app would show them. */
  name: string
  email: string
  puid: string
}

function person(
  login: string,
  givenName: string,
  sn: string,
  email: string,
  puid: string,
): Person {
  return { login, givenName, sn, name: `${givenName} ${sn}`, email, puid }
}

/** `owner` is `colleague`, so the agent budget it spends is not the one used by hand. */
export const PEOPLE: Readonly<Record<Exclude<Who, 'signedOut'>, Person>> = {
  owner: person('colleague', 'Test', 'Colleague', 'colleague@ubc.ca', 'col000001'),
  studentA: person('student', 'Test', 'Student', 'student@student.ubc.ca', 'stu000001'),
  studentB: person(
    'student2',
    'Test',
    'Student Two',
    'student2@student.ubc.ca',
    'stu000002',
  ),
  studentC: person('instructor', 'Test', 'Instructor', 'instructor@ubc.ca', 'ins000001'),
  studentD: person('operator', 'Test', 'Operator', 'operator@ubc.ca', 'opr000001'),
}
