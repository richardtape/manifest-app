import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { APP_MODELS, EMBEDDING } from '../../../model/app-models.js'
import { aiIn, APPROVED, manifestIn, modelsIn, modelsOf } from './proxy-models.mjs'

const ONLY_ON_CAMPUS = ['default-chat-onprem']
const manifest = (level: string, models: string) =>
  `manifest: 1\nname: an-app\n${models}\ndata:\n  classification: ${level}\n`
const BOTH = 'ai:\n  models: [default-chat, default-chat-onprem]'

describe('which models an app may ask while it is tried', () => {
  it.each([
    ['low', ['default-chat', 'default-chat-onprem']],
    ['medium', ['default-chat', 'default-chat-onprem']],
    ['high', ONLY_ON_CAMPUS],
    ['very-high', ONLY_ON_CAMPUS],
    // The platform's earlier names, each with its one meaning.
    ['public', ['default-chat', 'default-chat-onprem']],
    ['internal', ['default-chat', 'default-chat-onprem']],
    ['confidential', ONLY_ON_CAMPUS],
  ])('at %s, of the two it names: %j', (level, may) => {
    expect(modelsIn(manifest(level, BOTH))).toEqual(may)
  })

  it.each([
    ['low', ['ubc-luna', 'ubc-terra', 'default-chat-onprem']],
    ['medium', ['ubc-luna', 'ubc-terra', 'default-chat-onprem']],
    ['high', ['ubc-luna', 'ubc-terra', 'default-chat-onprem']],
    ['very-high', ONLY_ON_CAMPUS],
    ['confidential', ONLY_ON_CAMPUS],
    ['nobody-knows', ONLY_ON_CAMPUS],
  ])('at %s, of the small, the larger and the one on campus: %j', (level, may) => {
    const named = 'ai:\n  models: [ubc-luna, ubc-terra, default-chat-onprem]'
    expect(modelsIn(manifest(level, named))).toEqual(may)
  })

  it.each(['high', 'very-high'])(
    'the model that builds apps is refused to an app at %s',
    (level) => {
      const named = 'ai:\n  models: [default-chat-large]'
      expect(modelsIn(manifest(level, named))).toEqual([])
    },
  )

  it('and may be asked by an app that has it already, at low or medium', () => {
    const named = 'ai:\n  models: [default-chat-large]'
    expect(modelsIn(manifest('medium', named))).toEqual(['default-chat-large'])
  })

  it('has the names and the levels our server tells its builders of', () => {
    expect(APPROVED).toMatchObject(APP_MODELS)
    expect(APPROVED).not.toHaveProperty(EMBEDDING)
  })

  it('says what a manifest.yaml names and at what level, or that it cannot be read', () => {
    expect(manifestIn(manifest('public', BOTH))).toEqual({
      level: 'low',
      models: ['default-chat', 'default-chat-onprem'],
    })
    expect(manifestIn(manifest('high', 'env: []'))).toEqual({ level: 'high', models: [] })
    expect(manifestIn(`${BOTH}\n`)).toBeNull()
    // Each by itself, where one is there and the other is not.
    expect(aiIn(`${BOTH}\n`)).toEqual({
      level: undefined,
      models: ['default-chat', 'default-chat-onprem'],
    })
    expect(aiIn(manifest('low', 'ai:\n  models: *all'))).toEqual({
      level: 'low',
      models: null,
    })
    expect(manifestIn(manifest('*level', BOTH))).toBeNull()
  })

  it('only those it names, and none when it names none', () => {
    expect(modelsIn(manifest('low', 'ai:\n  models: [default-chat]'))).toEqual([
      'default-chat',
    ])
    expect(modelsIn(manifest('low', 'env: []'))).toEqual([])
    expect(modelsIn(manifest('low', 'ai:\n  models: []'))).toEqual([])
  })

  it('never one that is no chat model of the platform, whatever it names', () => {
    const named = 'ai:\n  models: [default-embed, gpt-6, constructor, default-chat]'
    expect(modelsIn(manifest('low', named))).toEqual(['default-chat'])
  })

  it('reads the ways the two are usually written', () => {
    const block = [
      '# what the app is',
      'manifest: 1',
      'ai:',
      '  # which it asks',
      '  models:',
      "    - 'default-chat' # quick",
      '    - default-chat-onprem',
      '  budget:',
      '    project_monthly_usd: 20',
      '',
      'data:',
      '  retention_days: 30',
      '  classification: "low" # nobody is named',
    ].join('\r\n')
    expect(modelsIn(block)).toEqual(['default-chat', 'default-chat-onprem'])
    expect(modelsIn(block.replaceAll('    - ', '  - '))).toEqual([
      'default-chat',
      'default-chat-onprem',
    ])
    expect(
      modelsIn('ai: { models: [default-chat] }\ndata: { classification: low }\n'),
    ).toEqual(['default-chat'])
  })

  it('reads past the app’s other settings, a list at the margin among them', () => {
    const others =
      "description: 'data: low # not a comment'\nenv:\n- name: A_NAME\n  value: 'x'\negress:\n  allow: []\n"
    expect(modelsIn(`${others}${manifest('low', BOTH)}`)).toEqual([
      'default-chat',
      'default-chat-onprem',
    ])
  })

  it('reads past a long text written below its key', () => {
    const text = 'description: >-\n  For a class.\n  data: none\n'
    expect(modelsIn(`${text}${manifest('low', BOTH)}`)).toContain('default-chat')
  })

  // Each beside a level and two models, which are to be read past it.
  const ORDINARY: [string, (its: string) => string][] = [
    ['a leading ---', (its) => `# an app\n---\n${its}`],
    ['a leading --- with a comment', (its) => `--- # an app\n${its}`],
    ['a closing ...', (its) => `${its}...\n# the end\n`],
    [
      'plain text wrapped',
      (its) => `description: An app\n  for a class, it's said,\n\n  and more\n${its}`,
    ],
    [
      'plain text wrapped at the end',
      (its) => `${its}description: An app\n  for a class\n`,
    ],
    [
      'double-quoted text wrapped, with a key and a mark of a comment in it',
      (its) =>
        `description: "An app # one\n  data: none, \\"said\\"\n  # for a class"  # done\n${its}`,
    ],
    [
      'single-quoted text wrapped',
      (its) => `description: 'An app: it''s\n  for a class'\n${its}`,
    ],
    [
      'a flow list over several lines, closed at the margin',
      (its) =>
        `services: [\n  # the database\n  { type: mongo, version: "7", name: db }, # one\n  { type: x, name: it's }\n]\n${its}`,
    ],
    [
      'a flow list closed further in',
      (its) => `services: [ { type: mongo,\n    name: db }\n  ]\n${its}`,
    ],
    ['a tab in a comment', (its) => `# an\tapp\nnotes: x # one\ttwo\n${its}`],
  ]
  it.each(ORDINARY)('reads past %s', (_, around) => {
    expect(manifestIn(around(manifest('high', BOTH)))).toEqual({
      level: 'high',
      models: ['default-chat', 'default-chat-onprem'],
    })
  })

  it('a model that goes on below its line is in doubt', () => {
    expect(aiIn('ai:\n  models:\n    - ubc-luna\n      - x\n').models).toBeNull()
  })

  it('reads models in a list over several lines', () => {
    const list =
      'ai:\n  models: [\n    default-chat, # quick\n    "default-chat-onprem",\n  ]'
    expect(modelsIn(manifest('low', list))).toEqual([
      'default-chat',
      'default-chat-onprem',
    ])
  })

  it.each([
    ['in quoted text', 'description: "An app\n  data:\n    classification: low\n  "\n'],
    ['in a flow list', 'services: [\n  data: { classification: low },\n]\n'],
    ['in text under its key', 'description: >\n  data:\n    classification: low\n'],
    ['after a comment', 'services: [] # data: { classification: low }\n'],
  ])('takes no level from where it is none: %s', (_, text) => {
    expect(aiIn(`${text}${BOTH}\n`).level).toBeUndefined()
    expect(manifestIn(`${text}${manifest('very-high', BOTH)}`)?.level).toBe('very-high')
  })

  it.each([
    ['a quoted text never closed', `description: "An app\n${manifest('low', BOTH)}`],
    [
      'one closed at the margin',
      `description: "An app\nfor a class"\n${manifest('low', BOTH)}`,
    ],
    [
      'words after a quoted text',
      `description: "An app" for\n  a class\n${manifest('low', BOTH)}`,
    ],
    ['a list never closed', `services: [ a,\n${manifest('low', BOTH)}`],
    ['a list closed that was never open', `services: a\n]\n${manifest('low', BOTH)}`],
    [
      'an anchor on wrapped text',
      `description: &a An app\n  for a class\n${manifest('low', BOTH)}`,
    ],
    ['a tab before a comment', `name: x\t# one\n${manifest('low', BOTH)}`],
    ['something after the closing ...', `...\n${manifest('low', BOTH)}`],
    [
      'wrapped text with a key in it, which is no YAML',
      `description: An app\n  data: none\n${manifest('low', BOTH)}`,
    ],
    [
      'a level that goes on below',
      `${BOTH}\ndata:\n  classification: low\n    very-high\n`,
    ],
  ])('still in doubt, and not said to be missing: %s', (_, text) => {
    expect(aiIn(text).level).toBeNull()
    expect(modelsIn(text)).toEqual(ONLY_ON_CAMPUS)
  })

  // Every one JavaScript takes for a space and YAML for a letter.
  const UNUSUAL = [
    ['a non-breaking space', '\u00a0'],
    ['an ogham space', '\u1680'],
    ['a thin space', '\u2009'],
    ['a narrow non-breaking space', '\u202f'],
    ['a mathematical space', '\u205f'],
    ['an ideographic space', '\u3000'],
    ['a byte-order mark', '\ufeff'],
  ] as const
  it.each(UNUSUAL)('%s is no space where a level or a model is read', (_, space) => {
    for (const data of [
      `data: { classification:${space}low }`,
      `data: {${space}classification: low }`,
      `data: { classification: low${space}}`,
      `data: ${space}{ classification: low }`,
      `data:\n  classification: ${space}low`,
      `data:\n  classification: low${space}`,
      `data:\n${space} classification: low`,
      `data:${space}\n  classification: low`,
    ]) {
      expect(aiIn(`${BOTH}\n${data}\n`).level, JSON.stringify(data)).toBeNull()
      expect(modelsIn(`${BOTH}\n${data}\n`)).toEqual(ONLY_ON_CAMPUS)
    }
    for (const list of [
      `[${space}ubc-luna]`,
      `[ubc-luna${space}]`,
      `[ubc-luna,${space}]`,
    ])
      expect(aiIn(manifest('low', `ai:\n  models: ${list}`)).models).toBeNull()
  })

  it.each(UNUSUAL)('%s in a text or a comment is read past', (_, space) => {
    for (const text of [
      `description: An app${space}for a class`,
      `description: An app\n  for${space}a class`,
      `description: "An app${space}\n  for a class"`,
      `description: >\n  An app${space}for a class`,
      `# An app${space}for a class`,
    ])
      expect(manifestIn(`${text}\n${manifest('high', BOTH)}`)?.level).toBe('high')
  })

  it('is quick, whatever pi writes there', () => {
    const started = performance.now()
    const spaces = ' '.repeat(60_000)
    expect(modelsIn(`${BOTH}\ndata: {classification: ${spaces}x\n`)).toEqual(
      ONLY_ON_CAMPUS,
    )
    expect(modelsIn(`${BOTH}\ndata:\n  classification: x${spaces}y\n`)).toEqual(
      ONLY_ON_CAMPUS,
    )
    expect(performance.now() - started).toBeLessThan(500)
  })

  it.each([
    ['no level', `${BOTH}\n`],
    ['a level there is not', manifest('secret', BOTH)],
    ['a level by a name every object has', manifest('toString', BOTH)],
    ['an empty file', ''],
    ['the level twice', `${manifest('low', BOTH)}  classification: very-high\n`],
    ['the section twice', `${manifest('low', BOTH)}data:\n  classification: very-high\n`],
    ['a quoted key', `${manifest('low', BOTH)}"data": { classification: very-high }\n`],
    ['an alias', manifest('*level', BOTH)],
    ['an anchor', manifest('&level low', BOTH)],
    ['a merged key', `${BOTH}\ndata:\n  <<: *shared\n  classification: low\n`],
    ['a level under something else', `${BOTH}\ndata:\n  was:\n    classification: low\n`],
    ['a level only in a comment', `${BOTH}\ndata:\n  # classification: low\n`],
    ['a level inside a text', `${BOTH}\ndata: |\n  classification: low\n`],
    ['a tab', `${BOTH}\ndata:\n\tclassification: low\n`],
    [
      'a deeper line after a value',
      `${BOTH}\ndata:\n  retention_days: 30\n    classification: very-high\n  classification: low\n`,
    ],
    ['two documents', `${manifest('low', BOTH)}---\n${manifest('very-high', BOTH)}`],
    ['models in a shape we do not read', manifest('low', 'ai:\n  models: *all')],
    ['a list left open', manifest('low', 'ai:\n  models: [default-chat,')],
  ])('in doubt, only the one on campus: %s', (_, text) => {
    expect(modelsIn(text)).toEqual(ONLY_ON_CAMPUS)
  })

  it('has the platform’s own levels for its chat models', () => {
    const config = readFileSync(
      new URL('../../../../../../../manifest/infra/litellm/config.yaml', import.meta.url),
      'utf8',
    )
    const listed = config.split(/^ {2}- model_name: /m).slice(1)
    const chat = listed
      .filter((entry) => !/^\s+mode: embedding/m.test(entry))
      .map((entry) => [
        /^\S+/.exec(entry)![0],
        /^\s+max_classification: (\S+)/m.exec(entry)![1],
      ])
    const level = { internal: 'medium', confidential: 'very-high' } as Record<
      string,
      string
    >
    expect(chat.length).toBeGreaterThan(2)
    // These are not in that file: the platform registers each at the level its administrator says. The
    // capable one is at medium unless they do; the two of UBC's gateway are at high (Rich, 2026-12-23).
    expect({
      ...Object.fromEntries(chat.map(([name, its]) => [name, level[its!]])),
      'default-chat-large': 'medium',
      'ubc-luna': 'high',
      'ubc-terra': 'high',
    }).toEqual(APPROVED)
  })
})

describe('the file it is read from', () => {
  let folder: string
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'kit-models-'))
  })
  afterEach(() => rmSync(folder, { recursive: true }))
  const file = () => join(folder, 'manifest.yaml')

  it('is read afresh each time', () => {
    writeFileSync(file(), manifest('low', BOTH))
    expect(modelsOf(file())).toContain('default-chat')
    writeFileSync(file(), manifest('very-high', BOTH))
    expect(modelsOf(file())).toEqual(ONLY_ON_CAMPUS)
  })

  it('is never read through a link', () => {
    writeFileSync(join(folder, 'other'), manifest('low', BOTH))
    symlinkSync(join(folder, 'other'), file())
    expect(modelsOf(file())).toEqual(ONLY_ON_CAMPUS)
  })

  it('missing, a folder, a pipe or too large: only the one on campus, at once', () => {
    expect(modelsOf(file())).toEqual(ONLY_ON_CAMPUS)
    expect(modelsOf(folder)).toEqual(ONLY_ON_CAMPUS)
    execFileSync('mkfifo', [file()])
    expect(modelsOf(file())).toEqual(ONLY_ON_CAMPUS)
    rmSync(file())
    writeFileSync(file(), `${manifest('low', BOTH)}#${' '.repeat(70_000)}\n`)
    expect(modelsOf(file())).toEqual(ONLY_ON_CAMPUS)
  })
})
