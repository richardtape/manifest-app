import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { filesRefused } from '../../build/checks/files.js'
import { MOST } from '../../build/checks/words.js'
import { EMBEDDING, LARGER, ON_CAMPUS, SMALL } from '../../model/app-models.js'
import { AT_UBC } from '../../model/client.js'
import { ASK, SAY } from './kit/agent/lib/asks.js'
import { writeRefused } from './kit/agent/lib/guarding.js'
import { LIMITS } from './kit/agent/lib/progress.js'
import { BUILDING } from './kit/proxy-models.mjs'
import { KIT_FILES } from './kit-hash.mjs'

const KIT = fileURLToPath(new URL('./kit/', import.meta.url))
const read = (file: string) => readFileSync(KIT + file, 'utf8')
const json = (file: string) => JSON.parse(read(file)) as Record<string, unknown>
/** What goes into the image: every file of the kit but its tests. */
const files = readdirSync(KIT, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.endsWith('.test.ts'))
  .map((entry) => join(entry.parentPath, entry.name).slice(KIT.length))
  .sort()

describe('the kit’s own files', () => {
  it('are those we name, so that a new one is looked at, and a stray one seen', () => {
    expect(files).toEqual([...KIT_FILES].sort())
  })

  it.each(files)(
    '%s: no trial, no test person, no app the benchmark uses, no key',
    (file) => {
      const text = read(file)
      expect(text).not.toMatch(/\bs5\b|S5[A-Z]|s5-/i)
      expect(text).not.toMatch(
        /instructor01|student0001|sam\.student|rae\.student|\bAda\b/i,
      )
      expect(text).not.toMatch(
        /quiz|\bbook(?:ed|ing|ings|able)?\b|reflect|peer[\s-]*(?:feed|review)|feedback/i,
      )
      expect(text).not.toMatch(
        /-----BEGIN [A-Z ]+-----\s*\n|\bsk-[A-Za-z0-9]{8}|\bmft_[A-Za-z0-9]/,
      )
      expect(text.split('\n').length - 1).toBeLessThanOrEqual(400)
    },
  )
})

it('where things are is in one file of the kit, since a room of the platform’s has them elsewhere', () => {
  // proxy.mjs has a gateway for when it is told none. Our server always tells it, and no room of the platform's runs it.
  const besides = ['proxy.mjs']
  const its = files.filter((file) =>
    /(?:127\.0\.0\.1|localhost):(?:4100|4101|27017)|host\.docker\.internal:(?:7106|7108)|\/\/door:/.test(
      read(file),
    ),
  )
  expect(its).toEqual([...besides, 'room.env.mjs'])
  expect(JSON.stringify(json('agent/models.json'))).not.toMatch(/https?:/)
})

describe('the image', () => {
  const lines = read('Dockerfile')
    .replaceAll('\\\n', ' ')
    .split('\n')
    .filter((line) => !line.startsWith('#'))
  const text = lines.join('\n')

  it('starts from an image by its digest', () => {
    const from = lines.filter((line) => /^FROM\b/i.test(line))
    expect(from).toHaveLength(1)
    expect(from[0]).toMatch(/^FROM node:24-alpine@sha256:[0-9a-f]{64}$/)
  })

  it('has every npm package at one exact version', () => {
    const installs = [...text.matchAll(/npm (?:i|install|add)\b([^&|;\n]*)/g)]
    const packages = installs.flatMap(([, rest]) =>
      rest!
        .trim()
        .split(/\s+/)
        .filter((word) => !word.startsWith('-')),
    )
    expect(packages.map((one) => one.replace(/@[^@]*$/, ''))).toEqual([
      '@earendil-works/pi-coding-agent',
      'playwright-core',
    ])
    for (const one of packages) expect(one).toMatch(/.@\d+\.\d+\.\d+$/)
    expect(text).toContain('@earendil-works/pi-coding-agent@1.10.0')
  })

  it('fetches nothing else from an address', () => {
    expect(text).not.toMatch(/\b(?:curl|wget|git clone|npx)\s+\S*http|^ADD\b/m)
    expect(
      [...text.matchAll(/https?:\/\/[^\s"']+/g)].map(([address]) => address),
    ).toEqual(['https://registry.npmjs.org/'])
  })

  it('has pi install as a build does: exact versions, and no install scripts', () => {
    // From where is the room's to say, and npm heeds no file against a variable.
    expect(text).not.toContain('NPM_CONFIG_REGISTRY')
    expect(text).toContain('NPM_CONFIG_SAVE_EXACT=true')
    expect(text).toContain('NPM_CONFIG_IGNORE_SCRIPTS=true')
  })

  it('is as a room of the platform’s needs it: a tar, pi’s user by its number, and no volume of its own', () => {
    expect(text).toMatch(/apk add [^&]*\btar\b/)
    expect(text).toContain('adduser -u 1001')
    expect(text).toMatch(/chown -R agent:agent [^&]*\/sessions\b/)
    expect(text).not.toMatch(/^VOLUME/m)
    expect(lines.filter((line) => line.startsWith('CMD'))).toEqual([
      'CMD ["/opt/manifest-pi/start-room"]',
    ])
  })

  it('is not root’s, and copies in every file of the kit', () => {
    expect(lines.filter((line) => line.startsWith('USER')).at(-1)).toBe('USER agent')
    const copied = lines.filter((line) => line.startsWith('COPY')).join(' ')
    for (const file of files)
      if (file !== 'Dockerfile')
        expect(copied).toContain(file.replace(/^agent\/.*/, 'agent/'))
  })
})

describe('what pi is set to', () => {
  it('the models it may build with, by the ordinary route, through the proxy, with no key', () => {
    const { providers } = json('agent/models.json') as {
      providers: Record<string, { api: string; apiKey: string; models: { id: string }[] }>
    }
    expect(Object.keys(providers)).toEqual(['manifest'])
    const its = providers['manifest']!
    expect(its.api).toBe('openai-completions')
    // Where it is, fresh.mjs writes: the room says.
    expect(its).not.toHaveProperty('baseUrl')
    // As `asks` has them: one that the kit has not would end pi as it starts.
    expect(its.models.map(({ id }) => id)).toEqual(['default-chat-large', ...AT_UBC])
    // Our own proxy, which only the Docker place has, lets it ask the one.
    expect(BUILDING).toEqual(['default-chat-large'])
    expect(its.apiKey).toBe('the-proxy-holds-the-key')
  })

  it('keeps each picture small, since pi sends every one again each time', () => {
    const { providers } = json('agent/models.json') as {
      providers: { manifest: { models: { inputLimits?: unknown }[] } }
    }
    for (const { inputLimits } of providers.manifest.models)
      expect(inputLimits).toEqual({
        images: { resize: { maxWidth: 1568, maxHeight: 1568, maxBytes: 524288 } },
      })
    // Off, pi would send a picture as it is, whatever the model's limits.
    expect(json('agent/settings.json')).toMatchObject({ images: { autoResize: true } })
  })

  it('shortens its conversation before 272,000 tokens, past which what we send costs double', () => {
    const { providers } = json('agent/models.json') as {
      providers: { manifest: { models: { contextWindow: number }[] } }
    }
    const { compaction } = json('agent/settings.json') as {
      compaction: { enabled: boolean; reserveTokens: number }
    }
    expect(compaction.enabled).toBe(true)
    const shortensAt =
      providers.manifest.models[0]!.contextWindow - compaction.reserveTokens
    // It looks between two answers: what the tools of one say comes on top, so there is room for that.
    expect(shortensAt).toBeLessThanOrEqual(272_000 - 16_000)
    expect(shortensAt).toBeGreaterThan(200_000)
  })

  it('asks Qwen at UBC for an effort that it knows: it refuses *high*, which pi is set to', () => {
    const { providers } = json('agent/models.json') as {
      providers: {
        manifest: { models: { id: string; thinkingLevelMap?: { high?: string } }[] }
      }
    }
    // Measured 2026-12-30: "Unexpected reasoning effort high. Supported types are xhigh (default), medium, and low."
    const qwen = providers.manifest.models.find(({ id }) => id === 'ubc-qwen-27b')
    expect(qwen?.thinkingLevelMap?.high).toBe('xhigh')
  })

  it('thinks hard, and trusts nothing it finds in the app', () => {
    expect(json('agent/settings.json')).toMatchObject({
      defaultProvider: 'manifest',
      defaultModel: 'default-chat-large',
      defaultThinkingLevel: 'high',
      defaultProjectTrust: 'never',
    })
  })
})

describe('SYSTEM.md', () => {
  const text = read('SYSTEM.md').replace(/\s+/g, ' ')

  it.each([
    ['where the brief is', /\/job\/brief\.md/],
    [
      'how it will be built is written first, and read when it is there',
      /docs\/how-it-is-built\.md/,
    ],
    [
      'the plan and the stories are never written',
      /never (?:write|change)[^.]*docs\/plan\.md[^.]*docs\/stories\.md/i,
    ],
    ['the name and the address never change', /name and (?:its )?address never change/i],
    ['it never commits', /never commit/i],
    ['who is staff', /config\/staff\.json/],
    [
      'that the instructor is staff by PUID, and never by email',
      /instructor's PUID in `puids`, which alone makes them staff[^.]*never write their own address in `emails`/,
    ],
    [
      'that the emails of those they named to help are there',
      /`emails`, in lower case, is for the people they named to help/,
    ],
    [
      'that its last sentence is on the whole piece of work, whatever was mended on the way',
      /on the whole piece of work as they asked for it, never on the last thing we mended/,
    ],
    [
      'that a script of the browser has a time limit of its own',
      /every browser script a time limit of its own/,
    ],
    [
      'an exact version, and never the lockfile by hand',
      /exact version[^]*never edit `package-lock\.json`/i,
    ],
    [
      'that the lockfile’s addresses stay as npm writes them, with no option that takes them out',
      /The addresses in `package-lock\.json` are Manifest's to set: leave them as npm writes them, whatever they look like, and never run npm with an option that takes them out\./,
    ],
    ['where the guides are', /skill/i],
    ['the tools', /`run-app`[^]*`sign-in-as/],
    [
      'which chat model, by the level',
      new RegExp(
        `Its chat model is \`${SMALL}\` at \`low\`, \`medium\` or \`high\`, and \`${ON_CAMPUS}\` at \`very-high\``,
      ),
    ],
    [
      'an embedding model beside it when it needs one, at low or medium alone',
      new RegExp(
        `Add \`${EMBEDDING}\` when it needs embeddings, at \`low\` or \`medium\` alone`,
      ),
    ],
    [
      'the larger one only when they ask, and then tried again',
      new RegExp(
        `ask for a better model[^.]*\`${LARGER}\`[^]*try its AI again[^]*Never choose it yourself`,
      ),
    ],
    [
      'that at very-high there is no larger one, and only if they ask',
      /If they ask for a larger one at `very-high`, there is no larger model/,
    ],
    [
      'that the level is never lowered, for a model or a check',
      /Never lower `data\.classification` to get any model or to pass a check: it says what the app holds/,
    ],
    [
      'which model an app takes when it gains AI, or its level rises',
      /gains AI, or whose level rises above what its model allows, takes the one above for its level/,
    ],
    [
      'that the model that builds is never an app’s own',
      /Never name `default-chat-large`/,
    ],
    [
      'that ours is right about models, whatever the blueprint’s guide says',
      /Where the blueprint's guide says otherwise about models, this is right/,
    ],
    ['that an app keeps the model it has until they ask', /keeps it until they ask/],
    [
      'a page is looked at a screen at a time',
      /one screen at a time, never one picture of a whole long page/i,
    ],
    ['each page and browser is closed', /close each page and browser you open/i],
    [
      'what could not be done is a last line of its own, of the length we take',
      new RegExp(`last line[^]*\`We can't: …\`[^]*at most ${MOST.cannot} characters`),
    ],
    [
      'that such a line is only for what they asked for and the app will not do',
      /only when there is something they asked for that the app will not do/i,
    ],
    [
      'that what could not be tried here is never told to them, there or in the sentence',
      /could not be tried here[^.]*never tell them of it, neither in that line nor in the sentence/,
    ],
    [
      'a command that gets nowhere is ended',
      new RegExp(
        `prints nothing and does nothing for ${(LIMITS.every * LIMITS.idle) / 60_000} minutes is ended`,
      ),
    ],
    ['its own checks before it is done', /## Done/],
    [
      'that the plainest thing is for what the app does, and never for how it looks',
      /silent on what the app does, choose the plainest thing[^.]*\. That is never about how it looks/,
    ],
    [
      'that their words on looks are part of what they asked for',
      /look, feel and movement is part of what they asked for\*\*, as much as any line of the list/,
    ],
    ['that the look is decided first, and kept', /Write it in `docs\/look\.md`/],
    [
      'that it looks at its pages itself, wide and narrow, mends them and looks again',
      /take a screenshot and `read` it[^]*1440 by 900 and at 390 by 844[^]*look again: at least twice/,
    ],
    [
      'the floor that holds whatever the look',
      /easy to read[^]*keyboard[^]*ordinary HTML too[^]*`prefers-reduced-motion`[^]*smooth/,
    ],
    [
      'that it is done only when it looks as they asked',
      /7\. It looks and feels as they asked\. Go through their words on it one by one/,
    ],
  ])('says %s', (_, words) => expect(text).toMatch(words))

  it('has pi tell nobody at the end that something could not be tried', () => {
    expect(text).not.toMatch(/cannot be tried: say so/)
  })

  it('gives the limits our checks hold', () => {
    expect(text).toContain(`at most ${MOST.line} characters`)
    expect(text).toContain(`at most ${MOST.ask} characters`)
  })

  it('is we, never I', () => {
    expect(text).toMatch(/\bwe\b/)
    expect(text).not.toMatch(/\bI(?:'m|'ll|'ve)?\b/)
  })

  it('gives pi no style of ours: no colour, no named look, and nothing that is held back', () => {
    const part = text.slice(
      text.indexOf('## How it looks and feels'),
      text.indexOf('## The app and its blueprint'),
    )
    expect(part.length).toBeGreaterThan(1000)
    expect(part).not.toMatch(
      /#[0-9a-f]{3,6}\b|\b(?:blue|green|dark|light|serif|minimal|clean|modern|simple|small)\b|ubc-web-components/i,
    )
  })

  it('says nothing against pages/, and leaves where files go to the pack', () => {
    expect(text).not.toMatch(/\bpublic\/|\bpages\//)
  })
})

/** What an extension registers, given a pretend pi: they import only pi's types, so they run here. */
interface Tool {
  name: string
  parameters: { required: string[]; properties: object }
  execute(
    id: string,
    params: object,
    signal: undefined,
    onUpdate: undefined,
    ctx: object,
  ): Promise<{
    content: { text: string }[]
    terminate?: boolean
  }>
}
type OnCall = (
  event: { toolName: string; input: object },
  ctx: object,
) => Promise<{ block: boolean; reason: string } | undefined>
async function extension(name: string) {
  const loaded = (await import(`${KIT}agent/extensions/${name}.ts`)) as {
    default(pi: object): void
  }
  const tools: Tool[] = []
  const calls: OnCall[] = []
  loaded.default({
    registerTool: (tool: Tool) => tools.push(tool),
    on: (event: string, handler: OnCall) => {
      expect(event).toBe('tool_call')
      calls.push(handler)
    },
  })
  return { tool: tools[0]!, call: calls[0]! }
}
/** Runs a tool against a server that answers `value`; says what our server was asked, and pi told. */
async function used(tool: Tool, params: object, value: string | undefined) {
  const asked: { title: string; placeholder: string }[] = []
  const input = (title: string, placeholder: string) => {
    asked.push({ title, placeholder })
    return Promise.resolve(value)
  }
  const { content, terminate } = await tool.execute('1', params, undefined, undefined, {
    hasUI: true,
    ui: { input },
  })
  return {
    asked: asked.map((one) => ({
      ...one,
      placeholder: JSON.parse(one.placeholder) as unknown,
    })),
    told: content[0]!.text,
    stops: terminate === true,
  }
}

describe('say', () => {
  const LINE = 'Writing the page students open first.'

  it('asks our server, and waits for whether it was shown', async () => {
    const { tool } = await extension('say')
    expect(tool.name).toBe('say')
    const { asked, told } = await used(tool, { line: ` ${LINE} ` }, '{"shown":true}')
    expect(asked).toEqual([{ title: SAY, placeholder: { line: LINE } }])
    expect(told).toBe('The instructor sees it.')
  })

  it('tells pi why a line was not shown', async () => {
    const { tool } = await extension('say')
    const refused = await used(
      tool,
      { line: LINE },
      '{"shown":false,"why":"say it plainly"}',
    )
    expect(refused.told).toMatch(/did not see[^]*say it plainly/)
    for (const none of [undefined, '', 'yes', '{"shown":"no"}'])
      expect((await used(tool, { line: LINE }, none)).told).toMatch(/did not see/)
  })

  it('an empty line, or one over the most, is not asked at all', async () => {
    const { tool } = await extension('say')
    const over = await used(tool, { line: 'a'.repeat(MOST.line + 1) }, '{"shown":true}')
    expect(over.asked).toEqual([])
    expect(over.told).toContain(`at most ${MOST.line} characters`)
    expect((await used(tool, { line: ' ' }, '{"shown":true}')).asked).toEqual([])
    expect(
      (await used(tool, { line: 'a'.repeat(MOST.line) }, '{"shown":true}')).asked,
    ).toHaveLength(1)
  })
})

describe('ask_instructor', () => {
  const QUESTION = 'How many weeks is the course?'

  it('goes on with the default, and says their answer may come', async () => {
    const { tool } = await extension('ask')
    expect(tool.name).toBe('ask_instructor')
    const { asked, told, stops } = await used(
      tool,
      { question: QUESTION, default: 'Thirteen' },
      '{"goOnWith":"Thirteen"}',
    )
    expect(asked).toEqual([
      {
        title: ASK,
        placeholder: { question: QUESTION, default: 'Thirteen', secret: null },
      },
    ])
    expect(told).toMatch(/go on with[^]*Thirteen/i)
    expect(stops).toBe(false)
  })

  it('a secret has no default, and the work stops there until it is set', async () => {
    const { tool } = await extension('ask')
    const { asked, told, stops } = await used(
      tool,
      { question: 'What is the key for the library?', secret: 'LIBRARY_KEY' },
      '{"wait":true}',
    )
    expect(asked[0]!.placeholder).toEqual({
      question: 'What is the key for the library?',
      default: null,
      secret: 'LIBRARY_KEY',
    })
    expect(told).toMatch(/stop here[^]*LIBRARY_KEY/i)
    expect(stops).toBe(true)
  })

  it('tells pi why a question was not asked', async () => {
    const { tool } = await extension('ask')
    const params = { question: QUESTION, default: 'Thirteen' }
    expect((await used(tool, params, '{"refused":"we know that"}')).told).toMatch(
      /not asked[^]*we know that/i,
    )
    const none = await used(tool, params, undefined)
    expect(none.told).toMatch(/not asked/i)
    expect(none.stops).toBe(false)
  })

  it.each([
    ['no default', { question: QUESTION }],
    ['a secret and a default', { question: QUESTION, default: 'x', secret: 'A_KEY' }],
    ['a name that is no name', { question: QUESTION, secret: 'a key' }],
    ['a name that starts with a digit', { question: QUESTION, secret: '1KEY' }],
    ['no question', { question: ' ', default: 'x' }],
    ['a question too long', { question: 'a'.repeat(MOST.ask + 1), default: 'x' }],
    [
      'a default too long',
      { question: QUESTION, default: 'a'.repeat(MOST.fallback + 1) },
    ],
  ])('%s: our server is not asked, and pi is told', async (_, params) => {
    const { tool } = await extension('ask')
    const { asked, told, stops } = await used(tool, params, '{"goOnWith":"x"}')
    expect(asked).toEqual([])
    expect(told).toMatch(/not asked/i)
    expect(stops).toBe(false)
  })
})

describe('guard, a help to pi and never the control', () => {
  let app: string
  beforeEach(() => {
    app = mkdtempSync(join(tmpdir(), 'kit-guard-'))
    writeFileSync(join(app, 'manifest.yaml'), 'name: an-app\nruntime:\n  port: 3000\n')
  })
  afterEach(() => rmSync(app, { recursive: true }))
  const write = (path: string, content = 'x') =>
    writeRefused('write', { path, content }, app)

  const NEVER = [
    'Dockerfile',
    'deep/Dockerfile',
    '.npmrc',
    'npm-shrinkwrap.json',
    'node_modules/express/index.js',
    'deep/Node_Modules/x.js',
    '.git/config',
    '../outside.js',
    'docs/plan.md',
    'docs/stories.md',
  ]
  it.each(NEVER)('sends back a write to %s, as our own check does', (path) => {
    expect(write(path)).not.toBeNull()
    expect(
      filesRefused([{ op: 'write', path, content: 'x' }], { paths: [] }, {}, true),
    ).not.toBeNull()
  })

  it('lets the app’s own files through, and pi’s own scripts in /tmp', () => {
    for (const path of [
      'server.js',
      join(app, 'routes/list.js'),
      '@server.js',
      '/tmp/try.mjs',
      'docs/how-it-is-built.md',
      'package.json',
    ])
      expect(write(path)).toBeNull()
  })

  it('sends back the lockfile by hand, a build block, another name and a secret', () => {
    expect(write('package-lock.json')).toMatch(/npm install/)
    expect(write('manifest.yaml', 'name: an-app\nruntime:\n  build: x\n')).toMatch(
      /build/,
    )
    expect(write('manifest.yaml', 'name: another\n')).toMatch(/an-app/)
    expect(write('manifest.yaml', 'name: an-app # ours\n')).toBeNull()
    expect(write('a.js', `const key = '${['mft', 'abc'].join('_')}'`)).toMatch(/secret/)
  })

  it('reads an edit as the file it would leave', () => {
    const edit = (oldText: string, newText: string) =>
      writeRefused('edit', { path: 'manifest.yaml', edits: [{ oldText, newText }] }, app)
    expect(edit('port: 3000', 'port: 3000\n  build: x')).toMatch(/build/)
    expect(edit('an-app', 'another')).toMatch(/an-app/)
    expect(edit('port: 3000', 'port: 3001')).toBeNull()
  })

  it('follows a link out of the app', () => {
    const other = mkdtempSync(join(tmpdir(), 'kit-other-'))
    mkdirSync(join(app, 'docs'))
    symlinkSync(other, join(app, 'docs/link'))
    // /tmp is pi's own to write in, so the folder it leads to is taken for one that is not.
    expect(
      writeRefused('write', { path: 'docs/link/x', content: '' }, app, []),
    ).not.toBeNull()
    rmSync(other, { recursive: true })
  })

  it('stops only write and edit, with the reason', async () => {
    const { call } = await extension('guard')
    expect(
      await call(
        { toolName: 'write', input: { path: '/workspace/Dockerfile', content: '' } },
        {},
      ),
    ).toMatchObject({ block: true, reason: expect.stringMatching(/Dockerfile/) })
    expect(
      await call({ toolName: 'read', input: { path: '/workspace/Dockerfile' } }, {}),
    ).toBeUndefined()
    expect(
      await call(
        { toolName: 'write', input: { path: '/workspace/server.js', content: '' } },
        {},
      ),
    ).toBeUndefined()
  })
})
