import { z } from 'zod/v4'
import { OWNERS_AS_THEY_ARE, STAFF_FILE } from '../../../build/checks/staff.js'
import { ModelError } from '../../../model/client.js'
import { packagesOf, SIGNIN_PACKAGE } from '../../../platform/optional.js'
import type { Change } from '../../../platform/source.js'
import { defineTool, type MoveResult } from '../tool.js'
import type { RoundContext } from './context.js'

/** The files the CWL specialist is shown: the blueprint's sign-in, and where the app mounts it (M6). */
const SIGN_IN_FILES = [
  'auth/ubcshib.js',
  'auth/attributes.js',
  'server.js',
  'manifest.yaml',
]
/** The same, for an app with sign-in installed (Task 8): never auth/, and its staff as they are. */
const INSTALLED_FILES = ['server.js', 'manifest.yaml', STAFF_FILE]

export const askCwl = defineTool({
  kind: 'ask_cwl',
  describe:
    'ask_cwl { brief }: ask the sign-in specialist to set up who gets in and who is staff; it proposes changes for you to commit.',
  input: z.object({
    brief: z.object({
      // No most (Rich, 2026-12-22): these are the plan's words, and a `max` cut them for the specialist.
      whoGetsIn: z.string().min(1),
      youSee: z.string().min(1),
      studentsSee: z.string().min(1),
      namedEmails: z.array(z.string().max(254)).max(20),
    }),
  }),
  guard: ({ brief }, context: RoundContext) => context.desk.mayBeStaff(brief.namedEmails),
  async run({ brief }, context: RoundContext): Promise<MoveResult> {
    const instructor = await context.desk.instructor()
    if (instructor === undefined)
      return {
        report: `We could not find the instructor among the app's people, so the specialist was not asked. ${OWNERS_AS_THEY_ARE}.`,
        refused: 'INSTRUCTOR_NOT_FOUND',
      }
    const files: { path: string; content: string }[] = []
    const signin = packagesOf(context.desk.packageJson()).includes(SIGNIN_PACKAGE)
    for (const path of signin ? INSTALLED_FILES : SIGN_IN_FILES) {
      const file = await context.desk.read(path)
      if ('content' in file) files.push({ path, content: file.content })
    }
    let proposed: { changes: Change[]; summary: string }
    try {
      proposed = await context.askCwl({
        plan: {
          whoGetsIn: brief.whoGetsIn,
          youSee: brief.youSee,
          studentsSee: brief.studentsSee,
        },
        staff: { instructorPuid: instructor.puid, emails: brief.namedEmails },
        files,
        signin,
      })
    } catch (error) {
      // FE-34: a request the provider refused (422) is the round's refusal, never "ask it again".
      if (
        error instanceof ModelError &&
        error.code === 'MODEL_ANSWER_INVALID' &&
        error.status !== 422
      )
        return {
          report: `The sign-in specialist could not propose a change that held. Ask it again, or ${
            signin
              ? 'do it yourself with the sign-in that is installed'
              : 'write it yourself'
          }.`,
          refused: 'CWL_ANSWER_INVALID',
        }
      if (error instanceof ModelError)
        return {
          report: 'The model could not be asked.',
          stop: { kind: 'refused', error },
        }
      throw error
    }
    context.propose(proposed)
    return {
      report: `The sign-in specialist proposes changes to ${proposed.changes.map((c) => c.path).join(', ')}. They are NOT committed: the proposal is in its own section below, and stays there until you commit it, if it is right.`,
    }
  },
})
