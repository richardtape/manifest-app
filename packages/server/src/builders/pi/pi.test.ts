import { describe, expect, it } from 'vitest'
import { TREE_PLAN } from '../../build/testing/changes.js'
import {
  ACCOUNT,
  EXPLAINED,
  said,
  until,
  viewOf,
  WORDS,
} from '../../build/testing/harness.js'
import { buildersOf } from '../index.js'
import { asks, DONE_WORDS, LINE, made, piRound, say, works } from './pi-round.testing.js'
import { OUR_OWN } from './telling.js'

const builderNamed = buildersOf('tests', 'rooms')

describe('pi, as one of our builders', () => {
  it('is found by its name, with Rich’s limits; and may add a package', () => {
    expect(builderNamed('pi')).toMatchObject({
      name: 'pi',
      limits: { capUsd: 10, durationMinutes: 240 },
      wantsDetail: false,
      mayAddPackages: true,
    })
  })

  it('asks one model alone, and says whether it has begun in a place by what it kept of it', () => {
    const { asksOnly, places } = builderNamed('pi')
    expect(asksOnly).toBe('default-chat-large')
    expect(builderNamed('ours').asksOnly).toBeUndefined()
    // Kept as pi starts, before anything is asked: no model has answered it.
    expect(places!.begun('{"session":"/sessions/a.jsonl","saving":null}')).toBe(false)
    expect(places!.begun('{"answered":true,"saving":null}')).toBe(true)
    // Nobody can say what was in it.
    expect(places!.begun('not to be read')).toBe(true)
  })

  it('works in Docker or in the platform’s rooms, as it is told: in a room the round is to know', () => {
    expect(buildersOf('tests', 'docker')('pi').inRooms).toBe(false)
    expect(buildersOf('tests', 'rooms')('pi').inRooms).toBe(true)
    expect(buildersOf('tests', 'rooms')('ours').inRooms).toBeUndefined()
  })

  it('makes a piece of work: told to read its brief, and all it changed is saved at once', async () => {
    const { h, id, its, reaches, run } = await piRound([
      [
        say(LINE),
        { write: 'public/weeks.html', text: '<h1>Weeks</h1>\n' },
        { write: 'server.js', text: 'export default 1\n' },
        { remove: 'routes/weeks.js' },
        { say: DONE_WORDS },
      ],
    ])
    await reaches('done')
    expect(its.prompts()).toEqual([expect.stringContaining('/job/brief.md')])
    expect(h.commits).toHaveLength(1)
    expect(h.commits[0]!.changes).toEqual([
      { op: 'write', path: 'public/weeks.html', content: '<h1>Weeks</h1>\n' },
      { op: 'delete', path: 'routes/weeks.js' },
      { op: 'write', path: 'server.js', content: 'export default 1\n' },
    ])
    expect(viewOf(h, id)).toMatchObject({ line: LINE, needs: null })
    expect(viewOf(h, id)?.steps[0]?.changed).toBe(DONE_WORDS)
    await until(
      () => its.did.at(-1) === `down ${run()}`,
      () => its.did,
    )
    expect(its.alive()).toBe(0)
  })

  it('has the brief, with their words and who they are; and the guides as its skills', async () => {
    const { its, reaches } = await piRound([[{ say: 'x' }]], {
      installed: [
        { name: 'signin', path: 'pieces/signin/SKILL.md', guide: 'Sign in like so.' },
      ],
    })
    await reaches('needs-you')
    const brief = its.given[its.given.indexOf('/job/brief.md') + 1]!
    expect(brief).toContain(WORDS)
    expect(brief).toContain('ins000001')
    const skills = its.given.filter((one) => one.endsWith('/SKILL.md'))
    // The app has no sign-in package, so only the blueprint's.
    expect(skills).toEqual(['/home/agent/.pi/agent/skills/blueprint/SKILL.md'])
  })

  it('a report goes into the same conversation, in the brief’s own words, and the next save fixes it', async () => {
    const { h, its, reaches } = await piRound([made(), made('<h1>Two</h1>\n')], {
      autoBuild: false,
      script: { explaining: [EXPLAINED] },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.emit('build.failed', { buildId: 'build-1', reason: 'npm ci failed' })
    await until(
      () => h.started.length === 2,
      () => its.did,
      30_000,
    )
    h.emit('build.succeeded', { buildId: 'build-2' })
    await reaches('done')
    const [, report] = its.prompts()
    expect(report).toMatch(
      /^Manifest could not take it as it is\. Fix this, then finish as SYSTEM\.md defines done:\n\nBuilding it failed\./,
    )
    expect(report).not.toContain('Fix it with a commit')
    expect(its.started()).toBe(2)
  })

  it('its place is given back as soon as it is done, while the app is built; and the next go brings it up again', async () => {
    const { h, its, reaches, run, conversation } = await piRound(
      [made(), made('<h1>Two</h1>\n')],
      { autoBuild: false, files: { 'docs/plan.md': TREE_PLAN } },
    )
    await until(
      () => h.started.length === 1,
      () => h.did,
      30_000,
    )
    expect(its.did.filter((one) => /^(up|rest|down)/.test(one))).toEqual([
      `up ${run()}`,
      `rest ${run()}`,
    ])
    h.rounds.message(conversation, 'And a word count.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => its.did,
      30_000,
    )
    h.emit('build.succeeded', { buildId: 'build-2' })
    await reaches('done')
    await until(
      () => its.did.at(-1) === `down ${run()}`,
      () => its.did,
    )
    // Once for each go: what rests already is not stopped again as the leg closes.
    expect(its.did.filter((one) => /^(up|rest|down)/.test(one))).toEqual([
      ...[`up ${run()}`, `rest ${run()}`, `up ${run()}`, `rest ${run()}`],
      `down ${run()}`,
    ])
  })

  it('goes on in one conversation from one go to the next', async () => {
    const { h, id, its, reaches, run, conversation } = await piRound(
      [made(), made('<h1>Two</h1>\n')],
      { autoBuild: false, files: { 'docs/plan.md': TREE_PLAN } },
    )
    await until(
      () => h.started.length === 1,
      () => h.did,
      30_000,
    )
    expect(its.conversations(run())).toHaveLength(1)
    h.rounds.message(conversation, 'And a word count.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => its.did,
      30_000,
    )
    expect(its.conversations(run())).toHaveLength(1)
    expect(its.prompts()[1]).toBe('They have written to us:\n\n> And a word count.')
    h.emit('build.succeeded', { buildId: 'build-2' })
    await reaches('done')
    expect(h.store.latestRun(id)?.detail?.heard).toBe(1)
    // Our own commit of their words is the base of the next: it is no overlap, and nobody else's work.
    expect(h.commits.map(({ message }) => message)).toContain(
      'What they asked for while we worked',
    )
  })
})

describe('what they write as pi works', () => {
  it('is given to pi as it works, counted once it has it, and saved with the count', async () => {
    const { h, id, its, reaches, told, conversation } = await piRound([
      [works, { deliver: true }, ...made()],
    ])
    await told(1)
    h.rounds.message(conversation, 'Show the newest first.')
    await reaches('done')
    expect(its.heard().find(({ type }) => type === 'steer')?.['message']).toBe(
      'They have written to us:\n\n> Show the newest first.',
    )
    expect(its.prompts()).toHaveLength(1)
    expect(h.store.latestRun(id)?.detail?.heard).toBe(1)
  })

  it('one that arrives as it finishes starts another prompt before it is done, and is counted only then', async () => {
    const { h, id, its, reaches, told, conversation } = await piRound([
      [...made(), { gap: true }],
      made('<h1>Newest first</h1>\n'),
    ])
    await told(1)
    h.rounds.message(conversation, 'Show the newest first.')
    await reaches('done')
    expect(its.prompts()[1]).toContain('> Show the newest first.')
    expect(h.commits).toHaveLength(1)
    expect(h.commits[0]!.changes).toMatchObject([{ content: '<h1>Newest first</h1>\n' }])
    expect(h.store.latestRun(id)?.detail?.heard).toBe(1)
  })
})

describe('what pi says to them, and asks', () => {
  it('a line shows as it works; one that is refused is dropped, and pi is told why', async () => {
    const { h, id, its, reaches, told } = await piRound([
      [say(LINE), say('Editing server.js now.'), works],
    ])
    await told(1)
    await until(
      () =>
        its.heard().filter(({ type }) => type === 'extension_ui_response').length === 2,
      () => its.heard(),
      30_000,
    )
    expect(viewOf(h, id)?.line).toBe(LINE)
    const [shown, refused] = its
      .heard()
      .filter(({ type }) => type === 'extension_ui_response')
      .map(({ value }) => JSON.parse(value as string) as { shown: boolean; why?: string })
    expect(shown).toEqual({ shown: true })
    expect(refused).toMatchObject({ shown: false, why: expect.stringContaining('file') })
    h.rounds.stop(h.store.conversationById(id)!)
    await reaches('stopped')
  })

  it('a question with a default never stops pi, and is not asked twice', async () => {
    const question = 'Is a late post still a post?'
    const { h, id, its, reaches } = await piRound([
      [asks(question, 'Yes.'), asks(question, 'Yes.'), ...made()],
    ])
    await reaches('done')
    expect(viewOf(h, id)?.questions).toHaveLength(1)
    expect(
      its
        .heard()
        .filter(({ type }) => type === 'extension_ui_response')
        .map(({ value }) => value),
    ).toEqual(['{"goOnWith":"Yes."}', '{"goOnWith":"Yes."}', '{"shown":true}'])
  })

  it.each([
    ['its last message', DONE_WORDS, [], DONE_WORDS],
    [
      'asked for once more',
      'We changed server.js.',
      ['Each week has a page.'],
      'Each week has a page.',
    ],
    ['the last line that was shown', 'npm.', ['We ran npm.'], LINE],
  ])('what changed is %s', async (_, first, then, account) => {
    const { h, id, its, reaches } = await piRound([
      made('<h1>Weeks</h1>\n', first),
      ...then.map((words) => [{ say: words }]),
    ])
    await reaches('done')
    expect(viewOf(h, id)?.steps[0]?.changed).toBe(account)
    expect(h.commits[0]!.message).toBe(account)
    expect(its.prompts()).toHaveLength(1 + then.length)
    if (then.length > 0) {
      expect(its.prompts()[1]).toContain('at most 200 characters')
      expect(its.prompts()[1]).toContain('Change no file')
    }
  })

  it('with no line shown and no sentence we can show, it is one of ours: the work is saved all the same', async () => {
    const { h, id, reaches } = await piRound([
      [{ write: 'public/weeks.html', text: 'x' }, { say: 'npm.' }],
      [{ fail: '500 the model broke off' }],
    ])
    await reaches('done')
    expect(viewOf(h, id)?.steps[0]?.changed).toBe(OUR_OWN.first)
    expect(viewOf(h, id)?.line).toBe(OUR_OWN.first)
    expect(h.commits).toHaveLength(1)
    expect(ACCOUNT).not.toBe(OUR_OWN.first)
  })

  it('what cannot be done is told apart from what changed', async () => {
    const { h, id, reaches } = await piRound([
      made('x', `${DONE_WORDS}\nWe can't: send a text message to each student`),
    ])
    await reaches('done')
    expect(viewOf(h, id)?.steps[0]?.changed).toBe(DONE_WORDS)
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'cannot',
      what: 'send a text message to each student',
    })
    expect(said(h, id).at(-1)).toMatchObject({
      kind: 'built',
      cannot: 'send a text message to each student',
    })
  })
})
