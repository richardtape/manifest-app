import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { ModelError } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import { askAgent } from '../runtime/agent.js'
import { explaining } from './explaining.js'

describe('the explaining agent: a failure in one plain sentence (Decision 8, FE-8)', () => {
  const BUILD_WORDS = [
    'BUILD_FAILED: build failed (exit 1): #9 1.076 npm error Options:',
    'npm error `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync. Please update your lock file with `npm install` before continuing',
    'npm error Missing: marked@14.1.0 from lock file',
  ]
  const DRAFT_WORDS = [
    'the process exited with code 1',
    'readiness: GET /healthz on mf-i-c9e0a517:3000 from the edge — the edge last answered 0 after 87 attempt(s)',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/missing.js' imported from /app/server.js",
  ]
  const PLAIN = {
    note: 'A piece it depends on was missing',
    sentence:
      'We asked for a piece the app does not have yet, so it could not be put together.',
  }

  it.each([
    ['a build', 'build' as const, BUILD_WORDS],
    ['a draft', 'draft' as const, DRAFT_WORDS],
  ])(
    'for %s, answers a note and a sentence from the platform’s own words',
    async (_, what, words) => {
      const model = scripted({ explaining: [PLAIN] })
      expect(await askAgent(explaining, model, { what, words })).toEqual(PLAIN)
      const user = model.calls[0]!.messages.at(-1)!.content
      for (const line of words) expect(user).toContain(line)
    },
  )

  it.each([
    [
      'a module name',
      {
        note: 'A piece was missing',
        sentence: 'The app needs marked, which it does not have.',
      },
    ],
    [
      'a path',
      {
        note: 'A file was missing',
        sentence: 'It looked for /app/missing.js and did not find it.',
      },
    ],
    [
      'a code',
      { note: 'ERR_MODULE_NOT_FOUND', sentence: 'Something it loads was not there.' },
    ],
    [
      'machinery',
      { note: 'The container stopped', sentence: 'The container exited with code 1.' },
    ],
    [
      'a package tool',
      { note: 'The install failed', sentence: 'npm could not install everything.' },
    ],
  ])('refuses an answer with %s, and asks again', async (_, bad) => {
    const model = scripted({ explaining: [bad, PLAIN] })
    // The first answer is refused and the model asked again: the second, plain one, is what came back.
    expect(
      await askAgent(explaining, model, { what: 'build', words: BUILD_WORDS }),
    ).toEqual(PLAIN)
    const twice = scripted({ explaining: [bad, bad] })
    const error = await askAgent(explaining, twice, {
      what: 'build',
      words: BUILD_WORDS,
    }).catch((e: unknown) => e)
    expect((error as ModelError).code).toBe('MODEL_ANSWER_INVALID')
    expect(machineryIn(`${PLAIN.note} ${PLAIN.sentence}`)).toEqual([])
  })
})
