import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { leadMoves } from '../ours/moves/index.js'
import { filesRefused } from '../../build/checks/files.js'
import { ownersRefused } from '../../build/checks/staff.js'
import { forTheRecord, inPisTerms } from './reports.js'

/** Everything that may word a report or a refusal that a builder is given. */
const SOURCES = [
  'build/failures.ts',
  'build/desk.ts',
  'build/steps/holds.ts',
  'build/checks/files.ts',
  'build/checks/lockfile.ts',
  'build/checks/packages.ts',
  'build/checks/staff.ts',
  'build/checks/words.ts',
]
/** Each text in a source file, comments left out; a template's holes stay as they are written. */
function textsIn(file: string): string[] {
  const code = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/^import .*$/gm, '')
  return [
    ...code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g),
  ]
    .map(([, one, two, three]) => (one ?? two ?? three)!.replace(/\\(['"`])/g, '$1'))
    .filter((text) => text.includes(' '))
}
const texts = SOURCES.flatMap((file) =>
  textsIn(file).map((text) => [file, text] as const),
)

/** What only our lead can do or say. `we cannot` is no tool: `cannot` as a field of its answer is. */
const LEADS =
  /ask_(?:cwl|person)|specialist|answer done|\bin cannot\b|\byour (?:line|account|message)\b|\bcommits?\b|\bbase64\b|\bmoves?\b/i

describe('no word of the lead’s tools reaches pi', () => {
  it('finds the sentences it is meant to read', () => {
    expect(texts.length).toBeGreaterThan(60)
    expect(texts.filter(([, text]) => LEADS.test(text)).length).toBeGreaterThan(8)
  })

  it.each(texts)('%s: %s', (_, text) => {
    expect(inPisTerms(text)).not.toMatch(LEADS)
  })

  it('nor the name of any tool the lead has that is no plain word', () => {
    const names = leadMoves.map(({ kind }) => kind).filter((kind) => kind.includes('_'))
    expect(names).toContain('ask_cwl')
    for (const name of names)
      for (const [, text] of texts) expect(inPisTerms(text)).not.toContain(name)
  })
})

describe('what is said instead', () => {
  it('a build that failed: what failed, and the platform’s own words', () => {
    expect(
      inPisTerms(
        "Building it failed. Fix it with a commit, then answer done.\nThe platform's own words:\nnpm error x",
      ),
    ).toBe("Building it failed.\nThe platform's own words:\nnpm error x")
  })

  it('a PUID nobody named: the guide, and the file', async () => {
    const refused = await ownersRefused(
      [
        {
          op: 'write',
          path: 'config/staff.json',
          content: '{"puids":["someone"],"emails":[]}',
        },
      ],
      {
        packageJson: {},
        staffFile: async () => ({ content: '{"puids":[],"emails":[]}' }),
        instructor: async () => ({ puid: 'ins000001' }),
      },
    )
    expect(inPisTerms(refused!)).toMatch(/sign-in guide.*config\/staff\.json/)
  })

  it('too much at once is something pi can make smaller', () => {
    const many = Array.from({ length: 501 }, (_, n) => ({
      op: 'write' as const,
      path: `a/${n}.js`,
      content: '',
    }))
    expect(inPisTerms(filesRefused(many, { paths: [] }, {}, true)!)).toBe(
      '501 files are too many to save at once, which is at most 500: take out what the app does not need',
    )
  })

  it('what is recorded is one short line, with nothing shaped like a credential', () => {
    const said = forTheRecord(`public/sk-1.js\nis   wrong ${'x'.repeat(900)}`)
    expect(said).toMatch(/^public\/sk-\[redacted\]\.js is wrong x+$/)
    expect(said).toHaveLength(500)
  })
})
