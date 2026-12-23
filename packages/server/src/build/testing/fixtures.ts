import { afterEach } from 'vitest'
import {
  answered,
  ModelError,
  type Answered,
  type Message,
  type Model,
} from '../../model/client.js'
import type { Change } from '../../platform/source.js'

export const TOKEN = 'mft_test_x_the_conversations_token'
export const NEW_TOKEN = 'mft_test_z_a_token_handed_over_again'
export const GATEWAY = 'http://127.0.0.1:7106/v1'
export const ALICE = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  displayName: 'Alice Instructor',
  email: 'alice@example.test',
}
export const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Reading responses',
  slug: 'reading-responses',
  blueprint: 'node-ts-mongo@1',
}
export const ENV = '33333333-3333-4333-8333-333333333333'
export const SANDBOX = {
  environmentId: ENV,
  hostname: 'reading-responses.sandbox.manifest.internal',
  url: 'https://reading-responses.sandbox.manifest.internal',
}
export const BASE = 'c2ac2119'.padEnd(40, '0')
export const WORDS =
  "A page where students post a response to the week's reading. My TA, sam.lee@ubc.ca, sees everything."
export const PLAN = {
  studentsSee: 'One page listing the weeks.',
  youSee: 'Every response for a week on one page.',
  itKeeps: 'The text students write, their name, and when they posted it.',
  whoGetsIn: 'Anyone with a CWL can sign in.',
  ai: 'None.',
  assumed: ['Twelve weeks, matching a standard term'],
  onlyYouKnow: [{ id: 'late', ask: 'Is a late post still a post?' }],
  changed: [],
}
export const PACKAGE = JSON.stringify({
  name: 'app',
  type: 'module',
  dependencies: { express: '4.22.2' },
})
export const FILES: Record<string, string> = {
  'server.js':
    "import express from 'express'\nimport { weeks } from './routes/weeks.js'\nconst app = express()\n",
  'routes/weeks.js': 'export const weeks = []\n',
  'package.json': PACKAGE,
  'package-lock.json': '{}',
  'manifest.yaml': 'manifest: 1\n',
}
export const PAGE = '<!doctype html>\n<h1>This week’s reading</h1>\n'
export const LOG = [
  'npm error `npm ci` can only install packages when your package.json and package-lock.json or npm-shrinkwrap.json are in sync.',
  'npm error Missing: marked@14.1.0 from lock file',
]
export const EXPLAINED = {
  note: 'A piece it depends on was missing',
  sentence:
    'We asked for a piece the app does not have yet, so it could not be put together.',
}

export const write = (path: string, content: string): Change => ({
  op: 'write',
  path,
  content,
})
export const read = (...paths: string[]) => ({ move: { kind: 'read', paths } })
export const commit = (
  changes: Change[] = [write('public/weeks.html', PAGE)],
  over = {},
) => ({
  move: {
    kind: 'commit',
    message: 'The page students post on',
    changes,
    line: 'Writing the page students post on.',
    account: 'One page listing the weeks',
    ...over,
  },
})
/** The round's one sentence (Rich): What changed. */
export const ACCOUNT = 'One page listing the weeks, where students post.'
export const done = (
  line = 'The pages are written.',
  cannot: string | null = null,
  account = ACCOUNT,
) => ({
  move: { kind: 'done', line, cannot, account },
})
export const ask = (
  question: string,
  fallback: string | null,
  secret: string | null = null,
) => ({
  move: { kind: 'ask_person', ask: question, default: fallback, secret },
})

export const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** A deferred: a platform call held open until the test says. */
export function held<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

/** Waits for a condition the round reaches on its own time, or fails with what it saw. */
export async function until(check: () => boolean, what: () => unknown, ms = 1500) {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline)
      throw new Error(`never reached; saw ${JSON.stringify(what(), null, 1)}`)
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
}

export type Script = Record<string, unknown[]>

/**
 * THE MODEL, SCRIPTED, over every session: an answer that is an Error is thrown (the gateway's
 * refusal), anything else goes through the same parse, check and retry as a real answer. Each
 * answer is heard by the session's `onHeaders`, then its `onAnswer`, as the gateway's would be.
 */
export function scriptedModel(
  script: Script,
  fallback: (agent: string, n: number) => boolean,
) {
  const next = new Map<string, number>()
  const calls: { agent: string; messages: Message[] }[] = []
  const bound = (
    onAnswer: (a: Answered) => void,
    onHeaders: (heard: { fallback: boolean }) => void = () => undefined,
  ): Model => ({
    complete(agent, schema, messages, check) {
      calls.push({ agent, messages })
      return answered(
        async () => {
          const index = next.get(agent) ?? 0
          next.set(agent, index + 1)
          const scriptedAnswer = (script[agent] ?? [])[index]
          // The gateway's headers come before the first word, as they do from LiteLLM.
          // Nobody answering, or silence from the start, has none (`ModelError.fallback` null).
          const none =
            scriptedAnswer instanceof ModelError && scriptedAnswer.fallback === null
          if (!none) onHeaders({ fallback: fallback(agent, index) })
          if (scriptedAnswer === undefined) return new Promise(() => undefined)
          // A function is an answer the test holds until it says.
          const answer =
            typeof scriptedAnswer === 'function'
              ? await (scriptedAnswer as () => Promise<unknown>)()
              : scriptedAnswer
          if (answer instanceof Error) throw answer
          onAnswer({
            model: fallback(agent, index)
              ? 'ollama_chat/qwen3.5:4b'
              : 'default-chat-large',
            fallback: fallback(agent, index),
            usage: { in: 100, out: 10 },
            received: {
              chars: JSON.stringify(answer).length,
              firstWordMs: 5,
              ms: 10,
              longestQuietMs: 0,
            },
          })
          return answer
        },
        schema,
        check,
      )
    },
  })
  return { calls, bound }
}
