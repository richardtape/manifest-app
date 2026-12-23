import { z } from 'zod/v4'
import type { Stop } from './loop.js'
import { defineTool } from './tool.js'

export interface Ctx {
  token: string
  key: string
  files: Record<string, string>
  did: string[]
  stop: boolean
}

export const context = (): Ctx => ({
  token: 'mft_test_x',
  key: 'sk-test-y',
  files: { 'a.js': 'SECRET-CONTENT in a', 'b.js': 'SECRET-CONTENT in b' },
  did: [],
  stop: false,
})

export const DOCKERFILE = 'we never write a Dockerfile: the blueprint owns the build'

export const tools = [
  defineTool({
    kind: 'read',
    describe: 'read files',
    input: z.object({ paths: z.array(z.string()) }),
    run: async ({ paths }, ctx: Ctx) => {
      ctx.did.push(`read ${paths.join(',')}`)
      return {
        report: `read ${paths.join(',')}: ${paths.map((p) => ctx.files[p]).join(' | ')}`,
      }
    },
  }),
  defineTool({
    kind: 'commit',
    describe: 'commit files',
    input: z.object({ message: z.string() }),
    guard: ({ message }) =>
      message.includes('Dockerfile')
        ? DOCKERFILE
        : message.startsWith('public/')
          ? // As the real guards do, the reason names the path (m27).
            `${message} is not a file we write`
          : null,
    run: async ({ message }, ctx: Ctx) => {
      ctx.did.push(`commit ${message}`)
      if (message === 'and stop') ctx.stop = true
      return { report: `committed ${message}` }
    },
  }),
  defineTool({
    kind: 'dry',
    describe: 'a dry run the platform refuses',
    input: z.object({}),
    run: async (_input, ctx: Ctx) => {
      ctx.did.push('dry')
      return { report: 'the manifest is not valid', refused: 'SPEC_INVALID' }
    },
  }),
  defineTool({
    kind: 'ask',
    describe: 'ask the person',
    input: z.object({ ask: z.string() }),
    run: async () => ({
      report: 'asked',
      stop: { kind: 'paused', questionId: 'q-1' } satisfies Stop,
    }),
  }),
  defineTool({
    kind: 'done',
    describe: 'the pages are written',
    input: z.object({ line: z.string() }),
    run: async ({ line }) => ({ report: 'done', stop: { kind: 'done', line } }),
  }),
]
