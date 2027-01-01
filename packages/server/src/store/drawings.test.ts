import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Drawn } from '../draw/drawer.js'
import { openStore } from './db.js'
import { packed, type Drawing } from './drawings.js'
import { VERSION } from './migrate.js'
import { dumpAll, execOn, pragmaOf, scratchDir, tableOf } from './testing.js'

/** WHAT IS KEPT OF THE MOCK-UPS (version 18). */
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})
const ALICE = { id: 'alice', displayName: 'Alice Instructor', email: 'a@example.test' }
const APP = '22222222-2222-4222-8222-222222222222'

function fresh() {
  const { dir, remove } = scratchDir()
  const file = join(dir, 'app.sqlite')
  const store = openStore(file)
  cleanups.push(remove, () => store.close())
  store.rememberPerson(ALICE)
  const made = store.createConversation(ALICE.id, 'the words')
  store.setState(made.id, 'making', { projectId: APP })
  return { store, file, id: made.id }
}

const drawing = (conversationId: string, over: Partial<Drawing> = {}): Drawing => ({
  ...{ conversationId, work: 'drawing-1', status: 'drawing', ideas: null },
  ...{ sessions: { one: 's-1' }, agentSessions: { a: 1.25, b: null } },
  ...{ caps: { a: 8, b: 6.75 }, redraws: 1, begunAgain: true, planVersion: 2 },
  ...{ chosen: 'one', planChanged: true, goes: { two: 2 }, hasRoom: true },
  times: { asked: '2026-12-31T00:00:00.000Z', first: null, last: null },
  wishes: [{ id: 'redraw-1', from: 'one', words: 'bigger' }],
  ...{ lost: { three: 'it was not there' }, stuck: 3, failure: null },
  readyMade: false,
  ...over,
})
/** `html`: of every page, with its name in it. */
const design = (id: string, html = '<p>é — 器\u2028</p>\r\n\0'): Drawn => ({
  id,
  design: { name: `The ${id}`, say: 'What it is.', organised: 'By date.', look: 'Blue.' },
  is: [
    { key: 'welcome', title: 'Before you sign in', who: 'somebody new' },
    { key: 'front', title: 'The front page', who: 'everyone' },
  ],
  pages: (['welcome', 'front'] as const).flatMap((key) =>
    (['laptop', 'phone'] as const).map((size) => ({
      ...{ key, size },
      html: `${id} ${key} ${size} ${html}`,
    })),
  ),
  files: [
    { path: 'style.css', base64: Buffer.from('p { color: red }').toString('base64') },
    {
      path: 'front.laptop.png',
      base64: Buffer.from([0, 255, 254, 10, 13]).toString('base64'),
    },
  ],
})
const OF_NOBODY = { from: null, words: null, planVersion: null }

describe('a drawing and its mock-ups', () => {
  it('one kept before the stuck commands were counted has none', () => {
    const { store, file, id } = fresh()
    store.keepDrawing(drawing(id))
    execOn(file, "update drawings set rest = json_remove(rest, '$.stuck')")
    expect(store.drawing(id)).toEqual(drawing(id, { stuck: 0 }))
  })

  it('is kept whole, and read back as it was; a second keeping takes the first one’s place', () => {
    const { store, id } = fresh()
    expect(store.drawing(id)).toBeUndefined()
    const one = drawing(id)
    store.keepDrawing(one)
    expect(store.drawing(id)).toEqual(one)
    const two = drawing(id, {
      ...{ status: 'failed', redraws: 0, begunAgain: false, planVersion: null },
      ...{ chosen: null, planChanged: false, hasRoom: false, readyMade: true },
      ...{ wishes: [], goes: {}, lost: {} },
      times: { asked: 'a', first: 'b', last: 'c' },
      failure: { code: 'X', reference: 'AAAA-AAAA', allowance: null },
    })
    store.keepDrawing(two)
    expect(store.drawing(id)).toEqual(two)
    expect(store.drawingsIn(['failed', 'done'])).toEqual([two])
    expect(store.drawingsIn(['drawing'])).toEqual([])
    expect(() => store.keepDrawing(drawing(id, { status: 'odd' as never }))).toThrow()
  })

  it('a page comes back byte for byte, and a design whole, with its own pages and its files', async () => {
    const { store, id } = fresh()
    store.keepMockup(id, await packed(design('one')), OF_NOBODY)
    for (const { key, size, html } of design('one').pages)
      expect(store.mockupPage(id, 'one', key, size)).toBe(html)
    expect(store.drawnMockup(id, 'one')).toEqual(design('one'))
    expect(store.mockupPage(id, 'one', 'desk', 'laptop')).toBeUndefined()
    expect(store.mockupPage(id, 'one', 'front', 'watch')).toBeUndefined()
    expect(store.mockupPage('another', 'one', 'front', 'laptop')).toBeUndefined()
    expect(store.drawnMockup(id, 'two')).toBeUndefined()
  })

  it('the three stand in their order however they came, then the redraws; never what nobody may be shown', async () => {
    const { store, id } = fresh()
    const redrawn = { from: 'two', words: 'With more blue', planVersion: 3 }
    store.keepMockup(id, await packed(design('redraw-1')), redrawn)
    for (const one of ['three', 'one', 'two'])
      store.keepMockup(id, await packed(design(one)), OF_NOBODY)
    const all = store.mockups(id)
    expect(all.map((one) => one.id)).toEqual(['one', 'two', 'three', 'redraw-1'])
    expect(all[3]).toEqual({
      ...{ id: 'redraw-1', name: 'The redraw-1', say: 'What it is.' },
      ...{ pages: design('one').is, ...redrawn, at: expect.any(String) },
    })
  })

  it('others are served while a large design is packed', async () => {
    const { store, id } = fresh()
    const base64 = randomBytes(6 * 1024 * 1024).toString('base64')
    const large = { ...design('one'), files: [{ path: 'a.png', base64 }] }
    let served = 0
    const each = setInterval(() => (served += 1), 1)
    const ready = await packed(large)
    clearInterval(each)
    expect(served).toBeGreaterThan(5)
    store.keepMockup(id, ready, OF_NOBODY)
    expect(store.drawnMockup(id, 'one')).toEqual(large)
  })

  it('what a list of them reads stands before the files, which the database would else read through', () => {
    const { file } = fresh()
    const create = tableOf(file, 'mockups')
    const names = [...create.matchAll(/^ {2}(\w+) (?:text|integer|blob)/gm)].map(
      ([, n]) => n,
    )
    expect(names).toContain('at')
    expect(names.at(-1)).toBe('files')
  })

  it('all go, or all but one, each with its pages', async () => {
    const { store, file, id } = fresh()
    for (const one of ['one', 'two'])
      store.keepMockup(id, await packed(design(one)), OF_NOBODY)
    store.forgetMockups(id, 'two')
    expect(store.mockups(id).map((one) => one.id)).toEqual(['two'])
    expect(JSON.parse(dumpAll(file)['mockup_pages']!)).toHaveLength(4)
    store.forgetMockups(id)
    expect(dumpAll(file)['mockup_pages']).toBe('[]')
  })

  it('a deleted app leaves nothing of them', async () => {
    const { store, file, id } = fresh()
    store.keepDrawing(drawing(id))
    store.keepMockup(id, await packed(design('one')), OF_NOBODY)
    store.forgetApp(APP)
    const left = dumpAll(file)
    for (const table of ['drawings', 'mockups', 'mockup_pages', 'conversations'])
      expect(left[table]).toBe('[]')
  })
})

describe('the migration (version 18: the mock-ups)', () => {
  /** Version 17's file: today's tables without these three, and no conversation at its mock-ups. */
  function v17File(): string {
    const { dir, remove } = scratchDir()
    cleanups.push(remove)
    const file = join(dir, 'app.sqlite')
    const now = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
    const before = now
      .slice(0, now.indexOf('-- THE MOCK-UPS'))
      .replace(" 'choosing',", '')
    expect(before).not.toMatch(/choosing|mockup/)
    const states =
      'describing questions stories naming making planning plan-ready agreed building built paused failed waiting set-aside'
    const rows = states.split(' ').map(
      (state) =>
        `insert into conversations values ('${state}', 'alice', '${APP}', 'T', '${state}', 'd', 't', 't', ${state === 'waiting' ? "'since'" : 'null'});
         insert into messages values ('${state}', 1, 'we', '{}', 't');
         insert into plans values ('${state}', 1, '{}', 't', null);`,
    )
    execOn(
      file,
      `${before}
       insert into persons (id, display_name, seen_at) values ('alice', 'Alice', 't');
       ${rows.join('\n')}
       pragma user_version = 17;`,
    )
    return file
  }

  it('a store of version 17 opens with every row it had, and a conversation may then be at its mock-ups', async () => {
    expect(VERSION).toBe(18)
    const file = v17File()
    const before = dumpAll(file)
    expect(before['conversations']).toContain('since')
    const store = openStore(file)
    cleanups.push(() => store.close())
    expect(pragmaOf(file, 'user_version')).toBe(18)
    const after = dumpAll(file)
    for (const table of Object.keys(before)) expect(after[table]).toBe(before[table])
    expect(store.setState('plan-ready', 'choosing').state).toBe('choosing')
    store.keepDrawing(drawing('plan-ready'))
    store.keepMockup('plan-ready', await packed(design('one')), OF_NOBODY)
    expect(store.mockups('plan-ready')).toHaveLength(1)
  })

  it('no conversation from before has a drawing', () => {
    const store = openStore(v17File())
    cleanups.push(() => store.close())
    expect(store.drawing('plan-ready')).toBeUndefined()
    expect(store.drawingsIn(['drawing', 'waiting-for-plan', 'done'])).toEqual([])
  })
})
