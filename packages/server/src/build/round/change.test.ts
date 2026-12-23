import { describe, expect, it } from 'vitest'
import { planMarkdown, readPlanMarkdown } from '../../agents/plan.js'
import { shownPlanOf } from '../../api/intake-state.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import {
  PROJECT,
  BASE,
  WORDS,
  PLAN,
  FILES,
  EXPLAINED,
  write,
  read,
  commit,
  done,
  held,
  until,
  agreed,
  viewOf,
  leadPrompts,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'
import {
  TREE_PLAN,
  WORD_COUNT,
  agreedChange,
  fixing,
  fixingDryRun,
  fixingOutage,
  fixingLoad,
  started,
  firstPrompt,
  THEIRS,
} from '../testing/changes.js'

describe('the lead on an app that exists (F4 Task 8)', () => {
  it('a first build shows the lead what they first wrote, at every move', async () => {
    const { h } = started({ script: STRAIGHT })
    await until(
      () => leadPrompts(h).length === 3,
      () => h.did,
    )
    const prompts = leadPrompts(h)
    for (const prompt of prompts) expect(prompt).toContain(`${THEIRS}\n${WORDS}\n`)
  })

  it.each([
    ['a change', agreedChange],
    ['a fix of a start', fixing],
    ['a fix of a dry run', fixingDryRun],
    ['a fix of an outage', fixingOutage],
    ['a fix of a load test', fixingLoad],
  ])('%s is never shown it', async (_, make) => {
    const { h } = started({ script: STRAIGHT }, (made) => make(made))
    expect(await firstPrompt(h)).not.toContain(THEIRS)
  })

  it('reads docs/plan.md from the tree for its round, never the store’s', async () => {
    const { h } = started({
      script: STRAIGHT,
      files: { 'docs/plan.md': `${TREE_PLAN}\nEdited in the tree since.\n` },
    })
    expect(await firstPrompt(h)).toContain('Edited in the tree since.')
  })

  it("round 1 of a first conversation reads the very text the store's plan makes: F2 committed it", async () => {
    const { h } = started({ script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } })
    const prompt = await firstPrompt(h)
    expect(prompt).toContain(
      `The plan we agreed (docs/plan.md, committed):\n${TREE_PLAN}`,
    )
    // The same text it read before F4, from the store.
    const { h: before } = started({ script: STRAIGHT })
    expect(await firstPrompt(before)).toContain(TREE_PLAN)
  })

  it('reads the list they agreed to from the tree, and gives it to the lead after the plan', async () => {
    const list =
      '# Reading responses: what we agreed it does\n\n- S1. Post once a week.\n'
    const { h } = started({
      script: STRAIGHT,
      files: { 'docs/plan.md': TREE_PLAN, 'docs/stories.md': list },
    })
    const prompt = await firstPrompt(h)
    expect(prompt.indexOf(list)).toBeGreaterThan(prompt.indexOf(TREE_PLAN))
    expect(prompt).toContain('check that the code does each one')
  })

  it('someone they named only in a line of the list, or in what they said was wrong, may be staff: those are their words', async () => {
    const line = 'My TA (sam@ubc.ca) sees them all.'
    const staff = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: ['sam@ubc.ca', 'lee@ubc.ca'] }),
    )
    const edits = { changed: {}, removed: [], added: [] }
    const { h, id } = started(
      { script: { lead: [read('server.js'), commit([staff]), done()] }, autoBuild: true },
      (h) => {
        const conversation = agreed(h)
        h.store.addMessage(conversation.id, 'we', {
          kind: 'stories',
          version: 1,
          stories: [{ id: 'S1', about: 'you', text: line, from: line, instead: null }],
          changed: [],
          removed: [],
          cannot: [],
        })
        h.store.addMessage(conversation.id, 'person', {
          kind: 'stories-wrong',
          version: 1,
          words: 'And lee@ubc.ca marks them.',
          edits,
        })
        return conversation
      },
    )
    await untilStatus(h, id, 'done')
    expect(h.commits.flatMap((c) => c.changes)).toContainEqual(staff)
  })

  it('a change’s round names the lines of the list it alters, and takes out', async () => {
    const line = 'See a word count beside each response.'
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      (h) => {
        const change = agreedChange(h)
        h.store.savePlan(change.id, {
          ...PLAN,
          onlyYouKnow: [],
          changed: ['youSee'],
          stories: [{ id: 'S2', about: 'you', text: line, from: line, instead: null }],
          storyMarks: { changed: ['S2'], removed: ['Read them as a list.'] },
        })
        return change
      },
    )
    expect(await firstPrompt(h)).toContain(
      [
        'The lines of docs/stories.md it changed, as they now read:',
        `- S2. ${line}`,
        '- Taken out: Read them as a list.',
      ].join('\n'),
    )
  })

  it('a change of the detail alone is told to the lead, and never the page', async () => {
    const { h, id } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      (h) => {
        const change = agreedChange(h)
        h.store.savePlan(change.id, {
          ...PLAN,
          onlyYouKnow: [],
          detail: '### Words',
          detailChanged: true,
        })
        return change
      },
    )
    expect(await firstPrompt(h)).toContain(
      'The parts of the plan it changed, as they now read:\n- In detail: read it in docs/plan.md, under that heading\n',
    )
    expect(JSON.stringify(shownPlanOf(h.store, id))).not.toContain('detailChanged')
  })

  it("a docs/plan.md it cannot read falls back to the store's plan", async () => {
    const { h } = started({ script: STRAIGHT })
    expect(await firstPrompt(h)).toContain(TREE_PLAN)
  })

  it('a change’s round carries what they asked and the parts that changed, as they now read; a first round neither', async () => {
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      agreedChange,
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toContain(`- "${WORD_COUNT}"`)
    expect(prompt).toContain(
      `- What you see: ${PLAN.youSee} Each response shows its word count.`,
    )
    expect(prompt).not.toContain('- What students see:')
    expect(prompt).toMatch(/already works/)
    const { h: first } = started({ script: STRAIGHT })
    expect(await firstPrompt(first)).not.toMatch(
      /The change we agreed|trying-out address/,
    )
  })

  it("m167: a change from [Take it out] carries the attribute's name into the lead's view, beside their words", async () => {
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      (h) => agreedChange(h, 'givenName'),
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toContain(`- "${WORD_COUNT}"`)
    expect(prompt).toMatch(/auth\.attributes[^\n]*: givenName$/m)
  })

  /** W8: the fix, as office-hour-slots' first commit wrote it (467d4bc), and the commit that made it. */
  const FIXED =
    "import express from 'express'\nconst app = express()\n// any time this week\n"
  const FIX_ACCOUNT = 'Times on any day of this week are taken'
  const commitFix = () =>
    commit([write('server.js', FIXED)], {
      line: 'Taking times on any day of this week.',
      account: FIX_ACCOUNT,
    })

  it("W8: a change's commit stays in the lead's view after the read that follows it, with its account and its file, so it is never made again (office-hour-slots' loop, 7329-495E)", async () => {
    const { h, id } = started(
      {
        script: {
          lead: [read('server.js'), commitFix(), read('routes/weeks.js'), done()],
        },
        files: { 'docs/plan.md': TREE_PLAN },
        autoBuild: true,
      },
      agreedChange,
    )
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    expect(prompts).toHaveLength(4)
    for (const prompt of prompts.slice(0, 2))
      expect(prompt).not.toMatch(/What you have committed this round/)
    // After the read that follows the commit, the run's last move is that read: the commit is
    // still said, in its own section.
    for (const prompt of prompts.slice(2)) {
      expect(prompt).toMatch(/What you have committed this round/)
      expect(prompt).toMatch(
        new RegExp(`^- c100000: ${FIX_ACCOUNT} \\(server\\.js\\)$`, 'm'),
      )
    }
  })

  it('W8: a file the lead committed stays in its view as it wrote it, never to be read again to be seen; a read after it comes first', async () => {
    const { h, id } = started(
      {
        script: {
          lead: [read('server.js'), commitFix(), read('routes/weeks.js'), done()],
        },
        files: { 'docs/plan.md': TREE_PLAN },
        autoBuild: true,
      },
      agreedChange,
    )
    await untilStatus(h, id, 'done')
    const prompts = leadPrompts(h)
    // Straight after the commit, with no read between: the file as committed, never as it was.
    expect(prompts[2]).toContain(`--- server.js\n${FIXED}`)
    expect(prompts[2]).not.toContain(FILES['server.js'])
    // A read after it: both shown, the newest first.
    const after = prompts[3]!
    expect(after).toContain(`--- server.js\n${FIXED}`)
    expect(after.indexOf('--- routes/weeks.js')).toBeLessThan(
      after.indexOf('--- server.js'),
    )
  })

  it('W8: a change ends once what it asks is committed: its paragraph and the rules say so, and never to commit the same change again', async () => {
    const { h } = started(
      { script: STRAIGHT, files: { 'docs/plan.md': TREE_PLAN } },
      agreedChange,
    )
    const prompt = await firstPrompt(h)
    expect(prompt).toContain('Once what it asks for is committed, answer done.')
    expect(prompt).toMatch(/never commit the same change again/i)
    const { h: fix } = started({ script: STRAIGHT }, fixing)
    expect(await firstPrompt(fix)).toContain(
      'Once what it asks for is committed, answer done.',
    )
    // A first round has the rules, not the change's paragraph.
    const { h: first } = started({ script: STRAIGHT })
    const firstRound = await firstPrompt(first)
    expect(firstRound).toMatch(/never commit the same change again/i)
    expect(firstRound).not.toContain('Once what it asks for is committed, answer done.')
  })

  it('unread (Review Focus 3): a first move that writes server.js whole is sent back, read it first; read, the same commit is taken', async () => {
    const WHOLE = [
      write('server.js', "import express from 'express'\n// with a word count\n"),
    ]
    const { h, id } = started({
      script: { lead: [commit(WHOLE), read('server.js'), commit(WHOLE), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.attempts).toHaveLength(1)
    expect(h.attempts[0]!.changes).toEqual(WHOLE)
    expect(leadPrompts(h)[1]).toMatch(
      /server\.js is already in the app[^\n]*read it first/,
    )
  })

  it('a read at an older tree does not count: after someone else’s commit, the write is sent back until it reads again', async () => {
    const WHOLE = [write('server.js', "import express from 'express'\n// ours\n")]
    const { h, id } = started({
      script: {
        lead: [
          read('server.js'),
          commit(WHOLE),
          commit(WHOLE),
          read('server.js'),
          commit(WHOLE),
          done(),
        ],
      },
      commit: (n) => {
        if (n === 1) throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
      tree: (n) => ({ commitSha: n === 1 ? BASE : 'e'.repeat(40) }),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    // The conflict's attempt, then only the one after the second read.
    expect(h.attempts).toHaveLength(2)
    expect(leadPrompts(h)[3]).toMatch(/read it first/)
  })

  it("the specialist's proposal committed as proposed is taken unread; changed by the lead, it is sent back", async () => {
    const STAFF = write(
      'config/staff.json',
      JSON.stringify({ puids: ['ins000001'], emails: [] }),
    )
    const WIRED = write('server.js', "import express from 'express'\n// staff only\n")
    const ASK_CWL = {
      move: {
        kind: 'ask_cwl',
        brief: {
          whoGetsIn: 'Anyone with a CWL.',
          youSee: 'Every response.',
          studentsSee: 'Their own.',
          namedEmails: [],
        },
      },
    }
    const { h, id } = started({
      script: {
        lead: [
          ASK_CWL,
          commit([STAFF, write('server.js', 'our own guess\n')]),
          commit([STAFF, WIRED]),
          done(),
        ],
        cwl: [{ changes: [STAFF, WIRED], summary: 'Only you see every response.' }],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.attempts.map((a) => a.changes)).toEqual([[STAFF, WIRED]])
    expect(leadPrompts(h)[2]).toMatch(/read it first/)
  })

  it('their words join a docs/plan.md with a detail: the detail stays, whole and last', async () => {
    const detail = '### One week\n\n```\n## In detail\n```\n'
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done()] },
      files: {
        'docs/plan.md': planMarkdown(PROJECT.name, { ...PLAN, detail }, {}),
      },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    const [plan] = h.commits[1]!.changes as [
      { op: 'write'; path: string; content: string },
    ]
    const after = readPlanMarkdown(plan.content)
    expect(after?.plan.detail).toBe(detail)
    expect(after?.changes.map((c) => c.words)).toEqual([
      'Show the count beside each name, please.',
    ])
  })

  it('a message the lead read during the round joins docs/plan.md’s Changes after done, in one commit of ours, dry run first, before the build', async () => {
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done()] },
      files: { 'docs/plan.md': TREE_PLAN },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(2)
    const ours = h.commits[1]!
    expect(ours.baseCommit).toBe('c1'.padEnd(40, '0'))
    expect(ours.changes).toHaveLength(1)
    const [plan] = ours.changes as [{ op: 'write'; path: string; content: string }]
    expect(plan.path).toBe('docs/plan.md')
    expect(plan.content.startsWith(TREE_PLAN)).toBe(true)
    expect(plan.content).toMatch(
      /## Changes since we first agreed\n\n- \d{1,2} [A-Z][a-z]+ \d{4}: Show the count beside each name, please\.\n$/,
    )
    // Ours, then the build: the build holds the agreement as it now stands.
    const order = h.did.filter(
      (d) => d.startsWith('createCommit') || d.startsWith('startBuild'),
    )
    expect(order).toEqual([
      'createCommit c2ac211',
      'createCommit c100000',
      'startBuild c200000',
    ])
  })

  it('their words would make docs/plan.md longer than a plan may be: left as it is, not cut, and the round goes on', async () => {
    const plan = planMarkdown(
      PROJECT.name,
      { ...PLAN, changed: [], youSee: 'y'.repeat(127_900) },
      {},
    )
    const heldCommit = held<unknown>()
    const { h, conversation, id } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done(), done()] },
      files: { 'docs/plan.md': plan },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits.flatMap((c) => c.changes).map((c) => c.path)).not.toContain(
      'docs/plan.md',
    )
  })

  it("W8 (the review's Minor 2): after our own commit of their words, a docs/plan.md the lead read is no longer shown as it was", async () => {
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: {
        lead: [read('docs/plan.md'), () => heldCommit.promise, done(), done()],
        explaining: [EXPLAINED],
      },
      files: { 'docs/plan.md': TREE_PLAN },
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    expect(leadPrompts(h)[1]).toContain(`--- docs/plan.md\n${TREE_PLAN}`)
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    h.emit('build.failed', { buildId: 'build-1', reason: 'npm ci failed' })
    await until(
      () => leadPrompts(h).length >= 4,
      () => viewOf(h, id),
    )
    expect(leadPrompts(h)[3]).not.toContain('--- docs/plan.md')
  })

  it('a docs/plan.md that no longer reads back as ours (minors m28): left as it is, and their words not marked noted, so a later round can still add them', async () => {
    const heldCommit = held<unknown>()
    const { h, id, conversation } = started({
      script: { lead: [read('server.js'), () => heldCommit.promise, done()] },
      files: { 'docs/plan.md': '# Ours no more\n\nSomeone wrote this by hand.\n' },
      autoBuild: true,
    })
    await until(
      () => leadPrompts(h).length === 2,
      () => h.did,
    )
    h.rounds.message(conversation, 'Show the count beside each name, please.')
    heldCommit.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
    expect(h.store.latestRun(id)?.detail?.noted ?? 0).toBe(0)
  })

  it('no message read, no commit of ours', async () => {
    const { h, id } = started({
      script: STRAIGHT,
      files: { 'docs/plan.md': TREE_PLAN },
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
  })
})
