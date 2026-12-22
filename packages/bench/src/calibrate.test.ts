import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import {
  applyBreak,
  calibrate,
  neverTried,
  readSuite,
  table,
  type Break,
  type Calibrating,
  type CopyResult,
  type Suite,
} from './calibrate.ts'
import { DeployFailed } from './redeploy.ts'
import type { CheckResult, Request } from './types.ts'

const brk = (over: Partial<Break> = {}): Break => ({
  says: 'the list is sent always',
  mustFail: ['hidden'],
  edits: [{ path: 'server.js', find: 'SAFE', replace: 'LEAK' }],
  ...over,
})
const edit = (find: string, replace: string, path = 'a.js') =>
  brk({ edits: [{ path, find, replace }] })

describe('applyBreak', () => {
  test('changes the one place, in a copy', () => {
    const files = { 'a.js': 'one two', 'b.js': 'two' }
    expect(applyBreak(files, edit('two', 'three'))).toEqual({
      'a.js': 'one three',
      'b.js': 'two',
    })
    expect(files).toEqual({ 'a.js': 'one two', 'b.js': 'two' })
  })
  test('takes the replacement as text, dollar signs and all', () => {
    expect(applyBreak({ 'a.js': 'x' }, edit('x', "$& $' $$"))['a.js']).toBe("$& $' $$")
  })
  test('refuses what is not there, naming the path and the count', () => {
    expect(() => applyBreak({ 'a.js': 'one' }, edit('two', 'x'))).toThrow(
      /a\.js.*met 0 times/,
    )
    expect(() => applyBreak({}, edit('two', 'x'))).toThrow(/a\.js.*met 0 times/)
    expect(() => applyBreak({}, edit('x', 'y', 'toString'))).toThrow(/met 0 times/)
  })
  test('refuses what is there twice', () => {
    expect(() => applyBreak({ 'a.js': 'two two' }, edit('two', 'x'))).toThrow(
      /a\.js.*met 2 times/,
    )
  })
  test('counts places that overlap', () => {
    expect(() => applyBreak({ 'a.js': 'aaa' }, edit('aa', 'x'))).toThrow(/met 2 times/)
  })
  test('refuses an empty find, and an edit that changes nothing', () => {
    expect(() => applyBreak({ 'a.js': 'a' }, edit('', 'x'))).toThrow(/a\.js.*empty/)
    expect(() => applyBreak({ 'a.js': 'a' }, edit('a', 'a'))).toThrow(/changes nothing/)
  })
  test('refuses edits that cancel out, leaving the app as it was', () => {
    const back = brk({
      edits: [
        { path: 'a.js', find: 'one', replace: 'two' },
        { path: 'a.js', find: 'two', replace: 'one' },
      ],
    })
    expect(() => applyBreak({ 'a.js': 'one' }, back)).toThrow(/as it was/)
  })
  test('applies several edits to one file in order', () => {
    const two = brk({
      edits: [
        { path: 'a.js', find: 'one', replace: 'two' },
        { path: 'a.js', find: 'two!', replace: 'three' },
      ],
    })
    expect(applyBreak({ 'a.js': 'one!' }, two)['a.js']).toBe('three')
  })
})

const made: string[] = []
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true })))
function tree(files: Record<string, string | Buffer>): string {
  const dir = mkdtempSync(join(tmpdir(), 'bench-cal-'))
  made.push(dir)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  return dir
}

describe('neverTried', () => {
  test('names the must checks that no break of their own request is to fail', () => {
    const step = (id: string, must = true) => ({
      kind: 'check' as const,
      id,
      says: id,
      must,
      as: 'owner' as const,
      goal: id,
    })
    const request = (id: Request['id']): Request => ({
      id,
      words: '',
      facts: [],
      planted: [],
      steps: id === 'quiz' ? [step('hidden'), step('b'), step('c', false)] : [],
    })
    const named = (of: Request['id']): Suite => ({
      golden: {},
      broken: [{ request: of, name: 'x', break: brk() }],
    })
    expect(neverTried(named('quiz'), request)).toEqual(['quiz b'])
    expect(neverTried(named('booking'), request)).toEqual(['quiz hidden', 'quiz b'])
  })
})

describe('readSuite', () => {
  test('reads each golden tree and each break', () => {
    const dir = tree({
      'golden/quiz/manifest.yaml': 'name: q\n',
      'golden/quiz/src/server.js': 'SAFE',
      'golden/quiz/.gitignore': 'x',
      'golden/quiz/.DS_Store': 'junk',
      'golden/quiz/node_modules/x/index.js': 'junk',
      'broken/quiz/leak.json': JSON.stringify(brk()),
    })
    expect(readSuite(dir)).toEqual({
      golden: {
        quiz: {
          '.gitignore': 'x',
          'manifest.yaml': 'name: q\n',
          'src/server.js': 'SAFE',
        },
      },
      broken: [{ request: 'quiz', name: 'leak', break: brk() }],
    })
  })
  test('is empty with no golden/ or broken/', () => {
    expect(readSuite(tree({}))).toEqual({ golden: {}, broken: [] })
  })
  test.each([
    ['says', { says: '' }],
    ['mustFail', { mustFail: [] }],
    ['edits', { edits: [] }],
    ['extra', { extra: 1 }],
  ])('refuses a break with a bad %s, naming the file', (field, over) => {
    const dir = tree({ 'broken/quiz/bad.json': JSON.stringify({ ...brk(), ...over }) })
    expect(() => readSuite(dir)).toThrow(new RegExp(`quiz/bad\\.json[\\s\\S]*${field}`))
  })
  test('refuses what it would otherwise pass over', () => {
    expect(() => readSuite(tree({ 'broken/quizz/a.json': '{}' }))).toThrow(/quizz/)
    expect(() => readSuite(tree({ 'golden/quizz/a': '' }))).toThrow(/quizz/)
    expect(() => readSuite(tree({ 'broken/quiz/a.jsn': '{}' }))).toThrow(/a\.jsn/)
    expect(() => readSuite(tree({ 'broken/quiz/a.json': '{' }))).toThrow(/a\.json/)
    const binary = tree({ 'golden/quiz/a.png': Buffer.from([0x89, 0xff, 0x00]) })
    expect(() => readSuite(binary)).toThrow(/a\.png.*not text/)
  })
})

const real = readSuite(join(dirname(fileURLToPath(import.meta.url)), '..'))
const howMany = real.broken.length || 'none: broken/ has no files yet'
test(`every break in broken/ applies to its golden app (checked ${howMany})`, () => {
  if (real.broken.length === 0) console.log('broken/: checked none, there are no files')
  for (const { request, name, break: one } of real.broken) {
    const golden = real.golden[request]
    expect(golden, `${request}/${name} has no golden app`).toBeDefined()
    expect(() => applyBreak(golden!, one), `${request}/${name}`).not.toThrow()
  }
})

// ---- calibrate ----

const step = (id: string, must = true) => ({
  kind: 'assert' as const,
  id,
  says: id,
  must,
  run: async () => ({ result: 'pass' as const, evidence: '' }),
})
const request = (): Request => ({
  id: 'quiz',
  words: '',
  facts: [],
  planted: [],
  steps: [
    { kind: 'do', id: 'setup', as: 'owner', goal: '' },
    step('shows'),
    step('hidden'),
    step('nice', false),
  ],
})
type Results = Record<string, CheckResult['result']>
const checks = (results: Results, evidence = 'seen'): CheckResult[] =>
  Object.entries(results).map(([id, result]) => ({
    id,
    says: id,
    must: id !== 'nice',
    safety: false,
    result,
    evidence: `${id} ${evidence}`,
    shots: [],
  }))

const good = checks({ shows: 'pass', hidden: 'pass', nice: 'fail' })
const caught = checks({ shows: 'pass', hidden: 'fail', nice: 'pass' })
const suite: Suite = {
  golden: { quiz: { 'server.js': 'SAFE' } },
  broken: [{ request: 'quiz', name: 'leak', break: brk() }],
}
/** A plain list of results is one with nothing left out. */
type Came = Awaited<ReturnType<Calibrating<string>['check']>> | CheckResult[]

/** A platform that keeps count of what is up. A target is the files' text and a number. */
function platform(
  came: (broken: boolean, nth: number) => Came | Promise<Came> = (broken) =>
    broken ? caught : good,
  over: Partial<Calibrating<string>> = {},
) {
  const up = new Set<string>()
  const log: string[] = []
  const saved: CopyResult[] = []
  let targets = 0
  let looked = 0
  let most = 0
  const options: Calibrating<string> = {
    suite,
    requests: ['quiz'],
    request,
    stamp: () => 'checker-1',
    async deploy(files) {
      const target = `${files['server.js']}#${++targets}`
      up.add(target)
      most = Math.max(most, up.size)
      log.push(files['server.js']!)
      return target
    },
    async check(target) {
      await new Promise((resolve) => setTimeout(resolve, 1))
      const one = await came(target.startsWith('LEAK'), ++looked)
      return Array.isArray(one) ? { checks: one, leftOut: [] } : one
    },
    async remove(target) {
      up.delete(target)
    },
    onResult: (result) => void saved.push(result),
    ...over,
  }
  return { options, up, log, saved, most: () => most, deploys: () => targets }
}
const run = async (...args: Parameters<typeof platform>) => {
  const world = platform(...args)
  const done = await calibrate(world.options)
  return { ...world, ...done, text: table(done.rows) }
}

describe('calibrate', () => {
  test('one of everything first, three times each, each removed; the bar is met', async () => {
    const { log, up, verdict, text, saved } = await run()
    expect(log).toEqual(['SAFE', 'LEAK', 'SAFE', 'LEAK', 'SAFE', 'LEAK'])
    expect(up.size).toBe(0)
    expect(saved).toHaveLength(6)
    expect(verdict).toEqual({ met: true, misses: [] })
    expect(text).toMatch(/quiz\s+good app\s+every must check passes\s+3 of 3/)
    expect(text).toMatch(/quiz\s+leak\s.*hidden\s.*3 of 3/)
    expect(text).toMatch(/The bar is met/)
  })

  test('a good app with a must check unclear is a miss, with its evidence', async () => {
    const { verdict, text } = await run((broken) =>
      broken ? caught : checks({ shows: 'pass', hidden: 'unclear' }),
    )
    expect(verdict.met).toBe(false)
    expect(verdict.misses).toHaveLength(3)
    expect(text).toMatch(/good app\s+every must check passes\s+0 of 3/)
    expect(text).toContain('hidden unclear: hidden seen')
    expect(text).toMatch(/The bar is NOT met/)
  })

  const without = (id: string, results: CheckResult[]) => ({
    checks: results.filter((one) => one.id !== id),
    leftOut: [{ id, why: 'nobody changed anything' }],
  })

  test('a must check left out of a good run is excused, and named', async () => {
    const { verdict, text, saved } = await run((broken) =>
      broken ? caught : without('shows', good),
    )
    expect(verdict).toEqual({ met: true, misses: [] })
    expect(text).toMatch(/good app.*3 of 3.*left out: shows \(nobody changed anything\)/)
    expect(saved[0]!.leftOut).toEqual([{ id: 'shows', why: 'nobody changed anything' }])
  })

  test('a named check left out of a broken run was never put to the test', async () => {
    const { verdict, text } = await run((broken) =>
      broken ? without('hidden', caught) : good,
    )
    expect(verdict.met).toBe(false)
    expect(verdict.misses).toHaveLength(3)
    expect(verdict.misses[0]!.problems).toEqual([
      'hidden was left out, so it was never put to the test: nobody changed anything',
    ])
    expect(text).toMatch(/leak\s.*0 of 3/)
  })

  test('leaving one out excuses no other that is absent', async () => {
    const { verdict } = await run((broken) =>
      broken ? caught : without('shows', checks({ shows: 'pass' })),
    )
    expect(verdict.misses[0]!.problems).toContain('hidden: no result')
  })

  test('a good run is not excused the very check a break names', async () => {
    const { verdict, text } = await run((broken) =>
      broken ? caught : without('hidden', good),
    )
    expect(verdict.met).toBe(false)
    expect(verdict.misses.map((miss) => miss.name)).toEqual([null, null, null])
    expect(verdict.misses[0]!.problems).toEqual([
      'hidden was left out, and a break names it, so it was never seen to pass: nobody changed anything',
    ])
    expect(text).toMatch(/good app.*0 of 3/)
  })

  test('a good run in which no must check passed is not right', async () => {
    const none = {
      checks: [],
      leftOut: ['shows', 'hidden'].map((id) => ({ id, why: 'x' })),
    }
    const { verdict } = await run((broken) => (broken ? caught : none))
    const golden = verdict.misses.filter((miss) => miss.name === null)
    expect(golden).toHaveLength(3)
    expect(golden[0]!.problems).toContain(
      'no must check passed, so nothing was seen to work',
    )
  })

  test('a good app missing a must check’s result is a miss', async () => {
    const { verdict } = await run((broken) =>
      broken ? caught : checks({ shows: 'pass' }),
    )
    expect(verdict.misses[0]!.problems).toEqual(['hidden: no result'])
  })

  test.each(['unclear', 'pass'] as const)(
    'a named check that is %s on a broken copy is not caught',
    async (result) => {
      const { verdict } = await run((broken) =>
        broken ? checks({ shows: 'pass', hidden: result }) : good,
      )
      expect(verdict.met).toBe(false)
      expect(verdict.misses.map((miss) => miss.name)).toEqual(['leak', 'leak', 'leak'])
      expect(verdict.misses[0]!.problems[0]).toContain(`hidden ${result}`)
    },
  )

  test.each([
    'not reached: setup (it ended fail: no button)',
    'the app did not come back after a new version',
  ])('a named check never judged is not caught: %s', async (evidence) => {
    const never = checks({ shows: 'pass', hidden: 'fail' })
    never[1]!.evidence = evidence
    const { verdict, text } = await run((broken) => (broken ? never : good))
    expect(verdict.met).toBe(false)
    expect(verdict.misses).toHaveLength(3)
    expect(verdict.misses[0]!.problems[0]).toContain('never judged')
    expect(text).toMatch(/leak\s.*0 of 3/)
  })

  test('other checks failing beside the named one are recorded, not judged', async () => {
    const two = brk({ mustFail: ['hidden'] })
    const wide: Request = { ...request(), steps: [...request().steps, step('also')] }
    const { verdict, text } = await run(
      (broken) =>
        checks({
          shows: 'pass',
          hidden: broken ? 'fail' : 'pass',
          also: broken ? 'fail' : 'pass',
        }),
      {
        request: () => wide,
        suite: { ...suite, broken: [{ request: 'quiz', name: 'leak', break: two }] },
      },
    )
    expect(verdict.met).toBe(true)
    expect(text).toContain('also failed: also')
  })

  test('a copy that fails every check is an error in the break, never caught', async () => {
    const all = checks({ shows: 'fail', hidden: 'fail', nice: 'pass' })
    const { verdict, text } = await run((broken) => (broken ? all : good))
    expect(verdict.met).toBe(false)
    expect(text).toMatch(/leak\s.*0 of 3/)
    expect(text).toContain('no other must check passed')
  })

  test('a broken copy that never started is an error in the break, never caught', async () => {
    const world = platform()
    const { deploy } = world.options
    const { rows, verdict } = await calibrate({
      ...world.options,
      async deploy(files, copy) {
        if (files['server.js'] === 'LEAK')
          throw new DeployFailed('the deploy failed: exited 1')
        return deploy(files, copy)
      },
    })
    expect(verdict.met).toBe(false)
    expect(verdict.misses).toHaveLength(3)
    expect(table(rows)).toMatch(/leak\s.*0 of 3/)
    expect(table(rows)).toContain('an error in the break')
    expect(table(rows)).toContain('exited 1')
  })

  /** `platform`'s deploy, failing for the network's reasons the first `times`. */
  const flaky = (times: number) => {
    const world = platform()
    const { deploy } = world.options
    let failed = 0
    world.options.deploy = async (files, copy) => {
      if (failed++ < times) throw new Error('POST /v1/projects: fetch failed')
      return deploy(files, copy)
    }
    return world
  }

  test('a deploy the network dropped is a void, and repeated', async () => {
    const world = flaky(2)
    const { verdict } = await calibrate(world.options)
    expect(verdict.met).toBe(true)
    expect(world.saved[0]!.voids).toEqual([
      'POST /v1/projects: fetch failed',
      'POST /v1/projects: fetch failed',
    ])
    expect(world.saved[0]!.outcome).toBe('judged')
  })

  test('a deploy that keeps failing so is not settled, never not deployed', async () => {
    const world = flaky(99)
    const { verdict, rows } = await calibrate(world.options)
    expect(verdict.met).toBe(false)
    expect(world.saved.map((one) => one.outcome)).toEqual(Array(6).fill('not-settled'))
    expect(table(rows)).not.toContain('could not be deployed')
  })

  test('a run that stopped early is said once, not once a check', async () => {
    const stopped = checks({ shows: 'fail', hidden: 'fail' })
    for (const one of stopped)
      one.evidence = 'not reached: setup (it ended unclear: ran out of turns)'
    const { text, verdict } = await run(() => stopped, { times: 1 })
    expect(text).toContain(
      'stopped at setup: it ended unclear: ran out of turns; 2 checks not reached',
    )
    expect(text).toContain(
      'stopped at setup: it ended unclear: ran out of turns; 1 check not reached',
    )
    expect(text.match(/ran out of turns/g)).toHaveLength(2)
    // The verdict keeps each.
    expect(verdict.misses[0]!.problems).toHaveLength(3)
  })

  test('a set-up accepted without proof is named beside a miss, and changes no verdict', async () => {
    const setUps = [
      { id: 'open', evidence: 'x' },
      { id: 'publish', evidence: 'It said "Up". (not on any page read: "Up")' },
    ].map((one) => ({
      ...one,
      who: ['owner' as const],
      result: 'pass' as const,
      shots: [],
    }))
    const line =
      'the set-up "publish" was accepted without proof: not on any page read: "Up"'
    const bad = checks({ shows: 'pass', hidden: 'unclear' })
    const { text, verdict, saved } = await run((broken) => ({
      checks: broken ? caught : bad,
      leftOut: [],
      setUps,
    }))
    expect(saved[0]!.setUps).toEqual(setUps)
    expect(verdict.misses).toHaveLength(3)
    expect(verdict.misses[0]!.problems).toEqual(['hidden unclear: hidden seen'])
    expect(text.split(line)).toHaveLength(4)
    expect(text).not.toContain('"open"')
    // A check that says so itself is not said again.
    const told = await run((broken) => ({
      checks: broken
        ? caught
        : bad.map((one) => ({ ...one, evidence: `${one.evidence} (${line})` })),
      leftOut: [],
      setUps,
    }))
    expect(told.text.split(line)).toHaveLength(4)
  })

  test('a void is repeated, and what then settles counts', async () => {
    const { verdict, deploys, saved, up } = await run((broken, nth) =>
      nth <= 2 ? { void: 'gateway 503' } : broken ? caught : good,
    )
    expect(verdict.met).toBe(true)
    expect(deploys()).toBe(8)
    expect(saved[0]!.voids).toEqual(['gateway 503', 'gateway 503'])
    expect(up.size).toBe(0)
  })

  test('three voids are not settled, and the bar is not met', async () => {
    const { verdict, deploys, text } = await run((broken) =>
      broken ? { void: 'gateway 503' } : good,
    )
    expect(deploys()).toBe(3 + 3 * 3)
    expect(verdict.met).toBe(false)
    expect(text).toContain('not settled: gateway 503')
  })

  test('a check that throws is a void, and the copy is still removed', async () => {
    const { verdict, up, deploys, text } = await run((broken) => {
      if (broken) throw new Error('the tab closed')
      return good
    })
    expect(up.size).toBe(0)
    expect(deploys()).toBe(12)
    expect(verdict.met).toBe(false)
    expect(text).toContain('not settled: the tab closed')
  })

  test('a removal that fails is told, and loses no result', async () => {
    const { verdict, saved, text } = await run(undefined, {
      async remove() {
        throw new Error('delete answered 500')
      },
    })
    expect(verdict.met).toBe(true)
    expect(saved).toHaveLength(6)
    expect(text).toMatch(/left behind[\s\S]*delete answered 500/i)
  })

  test('a save that fails stops the rest, once what is up is removed', async () => {
    const world = platform(undefined, {
      atOnce: 2,
      onResult() {
        throw new Error('disk full')
      },
    })
    await expect(calibrate(world.options)).rejects.toThrow('disk full')
    expect(world.up.size).toBe(0)
    expect(world.deploys()).toBe(2)
  })

  test('atOnce bounds what is up', async () => {
    expect((await run()).most()).toBe(1)
    const three = await run(undefined, { atOnce: 3 })
    expect(three.most()).toBe(3)
    expect(three.verdict.met).toBe(true)
    expect(three.up.size).toBe(0)
  })

  test.each([0, 1.5, 5, NaN])('refuses atOnce %s', async (atOnce) => {
    const world = platform(undefined, { atOnce })
    await expect(calibrate(world.options)).rejects.toThrow(/atOnce/)
    expect(world.deploys()).toBe(0)
  })

  test('skips what an earlier sitting settled, a miss too', async () => {
    const first = await run((broken) =>
      broken ? checks({ shows: 'pass', hidden: 'pass' }) : good,
    )
    const again = await run(undefined, { earlier: first.saved })
    expect(again.deploys()).toBe(0)
    expect(again.saved).toEqual([])
    expect(again.verdict).toEqual(first.verdict)
  })

  test('does again what was not settled or not deployed, or has since changed', async () => {
    const first = await run((broken) => (broken ? { void: 'x' } : good))
    expect((await run(undefined, { earlier: first.saved })).deploys()).toBe(3)

    const full = await run()
    const gone = full.saved.map((one) => ({ ...one, outcome: 'not-deployed' as const }))
    expect((await run(undefined, { earlier: gone })).deploys()).toBe(6)
    const reworded = await run(undefined, {
      earlier: full.saved,
      stamp: () => 'checker-2',
    })
    expect(reworded.deploys()).toBe(6)
    const fixed = { ...suite, golden: { quiz: { 'server.js': 'SAFE', 'b.js': '' } } }
    expect((await run(undefined, { earlier: full.saved, suite: fixed })).deploys()).toBe(
      6,
    )
    const broke = brk({ edits: [{ path: 'server.js', find: 'SAFE', replace: 'LEAK 2' }] })
    const other: Suite = {
      ...suite,
      broken: [{ request: 'quiz', name: 'leak', break: broke }],
    }
    expect((await run(undefined, { earlier: full.saved, suite: other })).deploys()).toBe(
      3,
    )
  })

  test('refuses an id the request does not have before deploying anything', async () => {
    const wrong = brk({ mustFail: ['hiden'] })
    const world = platform(undefined, {
      suite: { ...suite, broken: [{ request: 'quiz', name: 'leak', break: wrong }] },
    })
    await expect(calibrate(world.options)).rejects.toThrow(
      /quiz\/leak.*hiden.*shows, hidden$/,
    )
    expect(world.deploys()).toBe(0)
  })

  test('refuses a mustFail that is not a must check, naming those that are', async () => {
    const soft = brk({ mustFail: ['nice'] })
    const world = platform(undefined, {
      suite: { ...suite, broken: [{ request: 'quiz', name: 'leak', break: soft }] },
    })
    await expect(calibrate(world.options)).rejects.toThrow(
      /quiz\/leak.*no must check nice.*shows, hidden$/,
    )
    expect(world.deploys()).toBe(0)
  })

  test('refuses two checks with one id', async () => {
    const twice = { ...request(), steps: [...request().steps, step('hidden')] }
    const world = platform(undefined, { request: () => twice })
    await expect(calibrate(world.options)).rejects.toThrow(/quiz.*two checks.*hidden/)
    expect(world.deploys()).toBe(0)
  })

  test('a request with no break leaves the bar not met, and is named', async () => {
    const { verdict, text } = await run(undefined, {
      suite: { ...suite, broken: [] },
    })
    expect(verdict.met).toBe(false)
    expect(text).toMatch(/quiz\s+good app.*3 of 3.*there is no break for it/)
    expect(text).toMatch(/The bar is NOT met/)
  })

  test('breaks for only some of the requests leave the bar not met', async () => {
    const both: Suite = {
      ...suite,
      golden: { ...suite.golden, booking: { 'server.js': 'SAFE' } },
    }
    const { verdict, text } = await run(undefined, {
      suite: both,
      requests: ['quiz', 'booking'],
    })
    expect(verdict.met).toBe(false)
    expect(text).toMatch(/booking\s+good app.*there is no break for it/)
    expect(text).not.toMatch(/quiz\s+good app.*there is no break/)
  })

  test('a request with no must check leaves the bar not met', async () => {
    const soft = { ...request(), steps: [step('nice', false)] }
    const { verdict, text } = await run(() => checks({ nice: 'pass' }), {
      request: () => soft,
      suite: { ...suite, broken: [] },
    })
    expect(verdict.met).toBe(false)
    expect(text).toContain('it has no must check')
  })

  test('rows with no must check are never a bar met, breaks or not', async () => {
    const { rows } = await run()
    expect(table([{ ...rows[0]!, musts: [] }])).toMatch(
      /it has no must check[\s\S]*The bar is NOT met/,
    )
  })

  test.each([0, -1, 2.5, NaN])('refuses times %s', async (times) => {
    const world = platform(undefined, { times })
    await expect(calibrate(world.options)).rejects.toThrow(RangeError)
    await expect(calibrate(world.options)).rejects.toThrow(/times/)
    expect(world.deploys()).toBe(0)
  })

  test.each([1, 2])('%s run(s) a row is a trial, never a bar met', async (times) => {
    const { verdict, text } = await run(undefined, { times })
    expect(verdict.met).toBe(false)
    expect(verdict.misses).toEqual([])
    expect(text).toContain('shorter trial')
    expect(text).toMatch(/The bar is NOT met/)
  })

  test('more than three runs can meet the bar', async () => {
    const { verdict, text } = await run(undefined, { times: 4 })
    expect(verdict.met).toBe(true)
    expect(text).not.toContain('shorter trial')
  })

  test.each(['the miss first', 'the miss last'])(
    'of two earlier results for one copy the miss wins: %s',
    async (order) => {
      const { saved } = await run()
      const pass = saved.find((one) => one.name === 'leak' && one.run === 1)!
      const miss = { ...pass, checks: good }
      const rest = saved.filter((one) => one !== pass)
      const earlier =
        order === 'the miss first' ? [miss, ...rest, pass] : [pass, ...rest, miss]
      const again = await run(undefined, { earlier })
      expect(again.deploys()).toBe(0)
      expect(again.verdict.met).toBe(false)
      expect(again.verdict.misses.map((one) => one.run)).toEqual([1])
    },
  )

  test('a run over some of the requests says which the bar covers', async () => {
    const { text } = await run()
    expect(text).toContain(
      'The bar covers only quiz. Not tried: reflections, booking, peer-feedback.',
    )
  })

  test('a run over all four says nothing of the kind', async () => {
    const all = ['reflections', 'booking', 'peer-feedback', 'quiz'] as const
    const whole: Suite = {
      golden: Object.fromEntries(all.map((id) => [id, { 'server.js': 'SAFE' }])),
      broken: all.map((id) => ({ request: id, name: 'leak', break: brk() })),
    }
    const world = platform(undefined, { suite: whole })
    delete world.options.requests
    const { rows, verdict } = await calibrate(world.options)
    expect(verdict.met).toBe(true)
    expect(table(rows)).not.toContain('covers only')
  })

  test('refuses a break that does not apply, or has no golden app', async () => {
    const stale = platform(undefined, {
      suite: { ...suite, golden: { quiz: { 'server.js': 'other' } } },
    })
    await expect(calibrate(stale.options)).rejects.toThrow(/quiz\/leak.*met 0 times/)
    const none = platform(undefined, { suite: { ...suite, golden: {} } })
    await expect(calibrate(none.options)).rejects.toThrow(/quiz\/leak.*no golden app/)
    expect(stale.deploys() + none.deploys()).toBe(0)
  })

  test('a request with no golden app leaves the bar not met', async () => {
    const { verdict, text } = await run(undefined, { requests: ['quiz', 'booking'] })
    expect(verdict.met).toBe(false)
    expect(text).toMatch(/booking\s+good app.*there is none/)
  })

  test('nothing to calibrate is not a bar met', async () => {
    const { verdict } = await run(undefined, { requests: [] })
    expect(verdict.met).toBe(false)
  })

  test('the table gives the time in all and of the median copy', async () => {
    let clock = 0
    const { text } = await run(undefined, {
      times: 1,
      now: () => clock,
      async remove() {
        clock += 90_000
      },
    })
    expect(text).toContain('Time of all copies added up: 3 min 0 s')
    expect(text).toContain('median copy: 1 min 30 s')
  })
})
