/**
 * The laptop IdP's test people a scenario is played by (password = login name). The one
 * list: what signs in, and what a leak of a person is looked for by.
 */
import type { Who } from './types.ts'

export interface Person {
  login: string
  name: string
  email: string
  puid: string
}

/** `owner` is `colleague`, so the agent budget it spends is not the one used by hand. */
export const PEOPLE: Readonly<Record<Exclude<Who, 'signedOut'>, Person>> = {
  owner: {
    login: 'colleague',
    name: 'Test Colleague',
    email: 'colleague@ubc.ca',
    puid: 'col000001',
  },
  studentA: {
    login: 'student',
    name: 'Test Student',
    email: 'student@student.ubc.ca',
    puid: 'stu000001',
  },
  studentB: {
    login: 'student2',
    name: 'Test Student Two',
    email: 'student2@student.ubc.ca',
    puid: 'stu000002',
  },
  studentC: {
    login: 'instructor',
    name: 'Test Instructor',
    email: 'instructor@ubc.ca',
    puid: 'ins000001',
  },
  studentD: {
    login: 'operator',
    name: 'Test Operator',
    email: 'operator@ubc.ca',
    puid: 'opr000001',
  },
}
