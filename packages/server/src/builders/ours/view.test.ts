import { describe, expect, it } from 'vitest'
import { partsOf } from '../../agents/parts.js'
import { lead } from './lead.js'
import { FILES } from './ours.testing.js'
import { CHANGE_PARAGRAPH, LEAD_PROMPT } from './prompt.js'
import { CAPABLE_VIEW_CAP, VIEW_CAP, type LeadView } from './view.js'

describe("the lead's view (Decision 3)", () => {
  const view = (files: { path: string; content: string }[]): LeadView => ({
    slug: 'reading-responses',
    plan: '# Reading responses\n\n## Who gets in\nAnyone with a CWL.\n',
    stories: null,
    pack: `# node-ts-mongo@1 — knowledge pack\n${'The stack is fixed. '.repeat(575)}`,
    paths: ['server.js', 'routes/a.js', 'routes/b.js', 'routes/c.js'],
    files,
    packages: [],
    cap: VIEW_CAP,
    step: 'pages',
    tries: { build: 0, draft: 0, conflict: 0 },
    last: { kind: 'commit', report: 'Committed 23ed148: added routes/posts.js.' },
    committed: [],
    unfixed: null,
    messages: ['Can a late post still count?'],
    failures: [],
    proposal: null,
    settled: false,
    asked: [],
    change: null,
    fix: null,
    description: null,
  })

  it('holds what it must do, a line each, straight after the plan; without a list, nothing is said of one', () => {
    const sent = (input: LeadView) => lead.brief(input).map((m) => m.content)[0]!
    const list = '# X: what we agreed it does\n\n- S1. Post one response a week.\n'
    expect(sent({ ...view([]), stories: list })).toContain(
      [
        'Anyone with a CWL.\n',
        "What it must do, a line each (docs/stories.md). Before you answer done, check that the code does each one. Where the person's later words differ, the later words win.",
        list,
      ].join('\n'),
    )
    expect(sent(view([]))).not.toContain('docs/stories.md')
  })

  it('gives up a file, and never the list, when room is short', () => {
    const line = '- S1. Post one response a week.'
    const stories = Array(60).fill(line).join('\n')
    const user = lead
      .brief({
        ...view([{ path: 'routes/a.js', content: 'x'.repeat(33_000) }]),
        stories,
      })
      .map((m) => m.content)
      .join('')
    expect(user).toContain(stories)
    expect(user).toContain('not shown for want of room: routes/a.js.')
  })

  describe('a long plan (Rich, 2026-12-22: no working limit on one)', () => {
    const LONG = Array.from(
      { length: 400 },
      (_, n) => `Rule ${n}: ${'a student sees why. '.repeat(5)}`,
    ).join('\n')
    const stories = Array.from(
      { length: 90 },
      (_, n) => `- S${n + 1}. ${'Somebody can see it happen. '.repeat(4)}`,
    ).join('\n')
    const sent = (input: LeadView) => lead.brief(input).map((m) => m.content)[0]!
    /** Files as a real app's working set (sitting 6): about 65,000 characters. */
    const files = Array.from({ length: 5 }, (_, n) => ({
      path: `routes/${n}.js`,
      content: String(n).repeat(13_000),
    }))

    it('is whole on the capable model, and takes no room from the app’s own files', () => {
      expect(LONG.length).toBeGreaterThan(40_000)
      const input = { ...view(files), plan: LONG, stories, cap: CAPABLE_VIEW_CAP }
      const user = sent(input)
      expect(user).toContain(LONG)
      expect(user).toContain(stories)
      for (const file of files) expect(user).toContain(file.content)
      expect(user).not.toContain('not shown for want of room')
    })

    it('on a smaller model shows the first part of each, says it is not all, and how to read the rest', () => {
      const user = sent({ ...view(files.slice(0, 1)), plan: LONG, stories })
      const [plans, lists] = [partsOf(LONG), partsOf(stories)]
      expect(user).toContain(plans[0]!)
      expect(user).not.toContain(plans[1]!)
      expect(user).toContain(lists[0]!)
      expect(user).toContain(
        `That is part 1 of ${plans.length} of docs/plan.md, which is too long to show whole here. Read the rest before you build what it covers: docs/plan.md:2 to docs/plan.md:${plans.length}, each a path you can read.`,
      )
      expect(user).toContain('docs/stories.md:2')
      expect(user.length + lead.instructions.length).toBeLessThanOrEqual(VIEW_CAP)
    })

    it('and leaves room for a part it read, which is shown', () => {
      const part = { path: 'docs/plan.md:2', content: partsOf(LONG)[1]! }
      expect(sent({ ...view([part]), plan: LONG, stories })).toContain(part.content)
    })

    it('its parts are the whole of it, none longer than a view has room for, cut between lines', () => {
      const parts = partsOf(LONG)
      expect(parts.join('')).toBe(LONG)
      expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(4_000)
      expect(parts.slice(0, -1).every((p) => p.endsWith('\n'))).toBe(true)
      // One line longer than a part is cut between words.
      const one = 'word '.repeat(3_000)
      expect(partsOf(one).join('')).toBe(one)
      expect(partsOf(one)[0]!.endsWith(' ')).toBe(true)
      expect(partsOf('x'.repeat(9_000)).join('')).toBe('x'.repeat(9_000))
    })

    it('a change’s long part is named, and read where the plan is: never said cut', () => {
      const user = sent({
        ...view([]),
        plan: LONG,
        cap: CAPABLE_VIEW_CAP,
        change: {
          asked: ['Also a count.'],
          parts: [`What you see: ${'z'.repeat(5_000)}`, 'AI: None.'],
          lines: [`S2. ${'w'.repeat(5_000)}`],
          attribute: null,
        },
      })
      expect(user).toContain(
        '- What you see: it is long, and is in docs/plan.md as it now reads',
      )
      expect(user).toContain('- AI: None.')
      expect(user).toContain(
        '- S2. it is long, and is in docs/stories.md as it now reads',
      )
      expect(user).not.toContain('zzz')
    })
  })

  describe('what they first wrote, on a first build', () => {
    const HEADING =
      'What they first wrote, in their words. Where the plan differs, the plan wins, and what the plan leaves out was left out on purpose:'
    const NOT_ALL =
      'That is not all of what they wrote: the rest is not shown here, and the plan holds what was agreed.'
    const list = '# X: what we agreed it does\n\n- S1. Post one response a week.\n'
    const SHORT =
      'A page where my students post a response each week.\nIt closes on Fridays.'
    /** As long as a first description may be: 40,000 characters. */
    const WHOLE = 'every week '.repeat(4_000).slice(0, 40_000)
    const sent = (input: LeadView) => lead.brief(input).map((m) => m.content)[0]!
    const size = (input: LeadView) => lead.instructions.length + sent(input).length
    const files = Array.from({ length: 5 }, (_, n) => ({
      path: `routes/${n}.js`,
      content: String(n).repeat(13_000),
    }))

    it('is put just after the plan and the list, whole, before the pack', () => {
      const input = { ...view([]), stories: list, description: SHORT }
      expect(sent(input)).toContain(
        [list, '', HEADING, SHORT, '', 'How an app on this blueprint'].join('\n'),
      )
      expect(sent({ ...view([]), description: SHORT })).toContain(
        [view([]).plan, '', HEADING, SHORT, ''].join('\n'),
      )
    })

    it('says nothing when there is none', () => {
      for (const description of [null, '', '  \n '])
        expect(sent({ ...view([]), description })).not.toContain(HEADING)
    })

    it('is whole on the capable model at 40,000 characters, and takes no room from the app’s own files', () => {
      expect(WHOLE.length).toBe(40_000)
      // Files that nearly fill the view: were theirs taken from their room, one would be left out.
      const without = { ...view(files), cap: CAPABLE_VIEW_CAP }
      const spare = CAPABLE_VIEW_CAP - size(without)
      const full = [
        ...files,
        { path: 'routes/last.js', content: 'y'.repeat(spare - 400) },
      ]
      for (const description of [null, WHOLE]) {
        const user = sent({ ...without, files: full, description })
        for (const file of full) expect(user).toContain(file.content)
        expect(user).not.toContain('not shown for want of room')
        if (description !== null) {
          expect(user).toContain(`${HEADING}\n${WHOLE}\n`)
          expect(user).not.toContain(NOT_ALL)
        }
      }
    })

    it('on a smaller model is whole when it fits its small room', () => {
      const description = 'word '.repeat(800)
      expect(description.length).toBe(4_000)
      const user = sent({ ...view([]), description })
      expect(user).toContain(`${HEADING}\n${description}\n`)
      expect(user).not.toContain(NOT_ALL)
    })

    it('on a smaller model else shows its first part, cut at the end of a word, and says it is not all', () => {
      const plan = 'A rule of the plan. '.repeat(3_000)
      const stories = '- S1. Somebody can see it happen.\n'.repeat(400)
      const part = { path: 'docs/plan.md:2', content: partsOf(plan)[1]! }
      const input = { ...view([part]), plan, stories, description: WHOLE }
      const user = sent(input)
      const shown = user.split(`${HEADING}\n`)[1]!.split(`\n${NOT_ALL}\n`)[0]!
      expect(shown.length).toBeGreaterThan(3_900)
      expect(shown.length).toBeLessThanOrEqual(4_000)
      expect(WHOLE.startsWith(shown)).toBe(true)
      // A word ends where it is cut: what follows in theirs is a space.
      expect(WHOLE[shown.length]).toBe(' ')
      expect(shown.endsWith(' ')).toBe(false)
      // Never read by a path: it is no file of the app's.
      expect(user).not.toMatch(/description[^\n]*:2/)
      expect(user).toContain(partsOf(plan)[0]!)
      expect(user).toContain(partsOf(stories)[0]!)
      expect(user).toContain(input.pack)
      expect(user).toContain(part.content)
      expect(size(input)).toBeLessThanOrEqual(VIEW_CAP)
    })

    /** A smaller model's brief with a big proposal, a long last report and a file just read. */
    const crowded = (proposal: number, description: string | null): LeadView => ({
      ...view([{ path: 'routes/a.js', content: 'a'.repeat(6_000) }]),
      last: { kind: 'commit', report: 'r'.repeat(12_000) },
      proposal: {
        summary: 'Only you can see every response.',
        changes: [{ op: 'write', path: 'auth/staff.js', content: 'p'.repeat(proposal) }],
      },
      description,
    })
    const theirs = (user: string) =>
      user.split(`${HEADING}\n`)[1]?.split(/\n(?:That is not all|\nHow an app)/)[0]

    it('on a smaller model takes only what is left: never past the cap, never the file just read', () => {
      const rooms: number[] = []
      for (let proposal = 0; proposal <= 23_000; proposal += 50) {
        const [without, input] = [crowded(proposal, null), crowded(proposal, WHOLE)]
        const user = sent(input)
        if (size(without) <= VIEW_CAP) expect(size(input)).toBeLessThanOrEqual(VIEW_CAP)
        if (sent(without).includes(without.files[0]!.content))
          expect(user).toContain(without.files[0]!.content)
        const shown = theirs(user)
        if (shown === undefined) expect(user).not.toContain(NOT_ALL)
        else expect(user).toContain(NOT_ALL)
        rooms.push(shown?.length ?? 0)
      }
      // All of its room, then less of it, then none: never a scrap too short to use.
      expect(rooms[0]).toBeGreaterThan(3_900)
      expect(rooms.some((n) => n > 0 && n < 3_000)).toBe(true)
      expect(rooms.at(-1)).toBe(0)
      expect(rooms.filter((n) => n > 0 && n < 150)).toEqual([])
    })

    it('on a smaller model with no room left says nothing of theirs, short as it is or long', () => {
      for (const description of [SHORT, WHOLE])
        expect(sent(crowded(23_000, description))).not.toContain(HEADING)
    })

    it('never cuts a character in two', () => {
      const description = `x${'\u{1F600}'.repeat(3_000)}`
      const shown = theirs(sent({ ...view([]), description }))!
      expect(shown.length).toBe(3_999)
      expect(shown).not.toMatch(/\p{Surrogate}/u)
    })

    it('is said on no change and no fix', () => {
      const change = { asked: ['Also a count.'], parts: [], lines: [], attribute: null }
      const fix = {
        environment: 'staging' as const,
        incident: null,
        unread: 'missing' as const,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      }
      for (const piece of [{ change }, { fix }]) {
        const user = sent({ ...view([]), ...piece, description: SHORT })
        expect(user).not.toContain(HEADING)
        expect(user).not.toContain(SHORT)
      }
    })
  })

  it("is told the app's fixed name, which manifest.yaml must keep", () => {
    const user = lead
      .brief(view([]))
      .map((m) => m.content)
      .join('\n')
    expect(user).toContain(
      "The app's name in manifest.yaml is reading-responses. It is its address: never change it.",
    )
  })

  it("W8 (the review's Minor 4): what this round committed is said within its own room, the newest kept and the oldest counted, so it never pushes every file out", () => {
    const committed = Array.from({ length: 120 }, (_, i) => ({
      sha: `${String(i).padStart(3, '0')}`.padEnd(40, 'a'),
      account: `Commit number ${i}, ${'a long account of what changed '.repeat(5)}`,
      changes: [{ op: 'write' as const, path: `routes/r${i}.js` }],
    }))
    const user = lead
      .brief({ ...view([{ path: 'server.js', content: '// the server' }]), committed })
      .map((m) => m.content)
      .join('\n')
    const section = user.slice(
      user.indexOf('What you have committed this round'),
      user.indexOf('Files you have read'),
    )
    expect(section.length).toBeLessThanOrEqual(4_200)
    expect(section).toContain('- 119aaaa: Commit number 119,')
    expect(section).not.toContain('Commit number 0,')
    expect(section).toMatch(/^- and \d+ earlier commits$/m)
    expect(user).toContain('--- server.js\n// the server')
  })

  it('what it asked and what we went on with, and a settled proposal, are said; neither when there is none', () => {
    const user = lead
      .brief({
        ...view([]),
        settled: true,
        asked: [
          { ask: 'When do posts close?', wentWith: 'No deadline until you give one.' },
          { ask: 'The key for the library catalogue', wentWith: null },
        ],
      })
      .map((m) => m.content)
      .join('\n')
    expect(user).toMatch(/What you have asked this round/)
    expect(user).toContain(
      'When do posts close? We went on with: No deadline until you give one.',
    )
    expect(user).toContain('The key for the library catalogue (waiting for their answer)')
    expect(user).toMatch(/specialist's proposal is committed/i)
    const none = lead
      .brief(view([]))
      .map((m) => m.content)
      .join('\n')
    expect(none).not.toMatch(/What you have asked this round|proposal is committed/)
  })

  it("the specialist's proposal has its own section, whole, beside a read; the files give way first; none, no section", () => {
    const proposal = {
      summary: 'Only you and your TA see every response.',
      changes: [
        {
          op: 'write' as const,
          path: 'config/staff.json',
          content: '{"puids":["ins000001"],"emails":["sam.lee@ubc.ca"]}',
        },
        {
          op: 'write' as const,
          path: 'server.js',
          content: `// server.js\n${'s'.repeat(9_000)}\n`,
        },
      ],
    }
    const files = ['routes/c.js', 'routes/b.js'].map((path, i) => ({
      path,
      content: `// ${path}\n${String(i).repeat(15_000)}\n`,
    }))
    const input: LeadView = {
      ...view(files),
      last: { kind: 'read', report: 'Read routes/c.js, routes/b.js.' },
      proposal,
    }
    const messages = [
      { role: 'system', content: lead.instructions },
      ...lead.brief(input),
    ]
    expect(messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(
      VIEW_CAP,
    )
    const user = lead
      .brief(input)
      .map((m) => m.content)
      .join('\n')
    expect(user).toMatch(/proposal, not yet committed/i)
    expect(user).toContain(proposal.summary)
    for (const change of proposal.changes) expect(user).toContain(change.content)
    expect(user).toContain(
      'Read or written, and not shown for want of room: routes/b.js.',
    )
    const none = lead
      .brief(view(files))
      .map((m) => m.content)
      .join('\n')
    expect(none).not.toMatch(/not yet committed/i)
  })

  it('keeps everything the lead is sent to VIEW_CAP; the plan and the pack whole; the file left out is one line', () => {
    const files = ['routes/c.js', 'routes/b.js', 'routes/a.js'].map((path, i) => ({
      path,
      content: `// ${path}\n${String(i).repeat(15_000)}\n`,
    }))
    const input = view(files)
    const messages = [
      { role: 'system', content: lead.instructions },
      ...lead.brief(input),
    ]
    const size = messages.reduce((n, m) => n + m.content.length, 0)
    expect(VIEW_CAP).toBe(48_000)
    expect(size).toBeLessThanOrEqual(VIEW_CAP)
    const user = lead
      .brief(input)
      .map((m) => m.content)
      .join('\n')
    expect(user).toContain(input.plan)
    expect(user).toContain(input.pack)
    expect(user).toContain(files[0]!.content)
    expect(user).toContain(
      'Read or written, and not shown for want of room: routes/a.js.',
    )
    expect(user).not.toMatch(/read it alone/)
    expect(user).toContain('Can a late post still count?')
    expect(user).toContain('Committed 23ed148')
  })

  it('what an app has installed is counted: a file has that much less room, to the character (Task 8)', () => {
    /** The longest file shown whole. */
    const room = (packages: string[]) => {
      const shown = (size: number) => {
        const input = { ...view([{ path: 'a.js', content: 'y'.repeat(size) }]), packages }
        return lead.brief(input)[0]!.content.includes('--- a.js')
      }
      let [least, most] = [0, VIEW_CAP]
      while (least < most) {
        const size = Math.ceil((least + most) / 2)
        if (shown(size)) least = size
        else most = size - 1
      }
      return least
    }
    const packages = ['ubc-manifest-signin', 'ubc-manifest-live']
    const told = lead.told!({ ...view([]), packages })
    expect(room([])).toBeGreaterThan(0)
    expect(room([]) - room(packages)).toBe(told.length - LEAD_PROMPT.length)
  })

  it('the live poll of 2026-12-23, whole at once: 34 files of 4,000 characters beside a pack and plan of 45,000 (it read in a loop to the move limit)', () => {
    const files = Array.from({ length: 34 }, (_, i) => ({
      path: `routes/r${i}.js`,
      content: `// ${i}\n${'x'.repeat(4_000)}\n`,
    }))
    const sent = lead
      .brief({ ...view(files), pack: 'p'.repeat(45_000), cap: CAPABLE_VIEW_CAP })
      .map((m) => m.content)
      .join('\n')
    for (const file of files) expect(sent).toContain(file.content)
    expect(sent).not.toMatch(/not shown for want of room/)
  })

  it('the capable model’s view holds an app’s working set whole (sitting 6’s real walk: ~65,000 characters of files); 48,000 names what it leaves out, every one (Rich)', () => {
    const files = [
      'server.js',
      'auth/ubcshib.js',
      'public/index.html',
      'public/app.js',
      'ai/llm.js',
    ].map((path, i) => ({ path, content: `// ${path}\n${String(i).repeat(13_000)}\n` }))
    const sent = (input: LeadView) =>
      [{ role: 'system', content: lead.instructions }, ...lead.brief(input)].reduce(
        (n, m) => n + m.content.length,
        0,
      )
    const capable = { ...view(files), cap: CAPABLE_VIEW_CAP }
    const whole = lead
      .brief(capable)
      .map((m) => m.content)
      .join('\n')
    expect(CAPABLE_VIEW_CAP).toBe(1_840_000)
    for (const file of files) expect(whole).toContain(file.content)
    expect(whole).not.toMatch(/not shown for want of room/)
    expect(sent(capable)).toBeLessThanOrEqual(CAPABLE_VIEW_CAP)
    const small = lead
      .brief(view(files))
      .map((m) => m.content)
      .join('\n')
    expect(sent(view(files))).toBeLessThanOrEqual(VIEW_CAP)
    const left =
      /Read or written, and not shown for want of room: ([^.]+(?:\.[a-z]+)?(?:, [^,.]+\.[a-z]+)*)\./.exec(
        small,
      )?.[1]
    const shownWhole = files.filter((f) => small.includes(f.content)).map((f) => f.path)
    expect(shownWhole.length).toBeGreaterThan(0)
    expect(left?.split(', ')).toEqual(
      files.map((f) => f.path).filter((p) => !shownWhole.includes(p)),
    )
  })

  const INCIDENT = {
    exitReason: 'the process exited with code 1',
    failedCheck: 'readiness: GET /healthz, no answer after 87 attempts',
    logTail: "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/count.js'",
    prompt: 'The app could not start: a module it imports is missing.',
    diffSinceHealthy: '+ import ./count.js',
  }
  const said = (input: LeadView) =>
    lead
      .brief(input)
      .map((m) => m.content)
      .join('\n')

  it('a change round: their words, the parts it changed as they now read, and the change paragraph (F4 Decision 9)', () => {
    const user = said({
      ...view([]),
      change: {
        asked: ['Also show a word count on each response.'],
        parts: [
          'What students see: One page listing the weeks. Each response shows its words.',
        ],
        attribute: null,
        lines: [],
      },
    })
    expect(user).toMatch(/The change we agreed/)
    expect(user).toContain('- "Also show a word count on each response."')
    expect(user).toContain(
      '- What students see: One page listing the weeks. Each response shows its words.',
    )
    expect(user).toContain(CHANGE_PARAGRAPH)
    // m167: a change from anywhere but [Take it out] names no detail.
    expect(user).not.toMatch(/auth\.attributes/)
  })

  it("m167: a change from [Take it out] names the detail it stops asking UBC for, as manifest.yaml's auth.attributes names it", () => {
    const user = said({
      ...view([]),
      change: {
        asked: ['Stop asking UBC for their first name: nothing in the app uses it.'],
        parts: [],
        attribute: 'givenName',
        lines: [],
      },
    })
    expect(user).toMatch(/stops asking UBC for[^\n]*auth\.attributes[^\n]*: givenName$/im)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it('a fix round: what the platform recorded where it did not start, and the change paragraph', () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'staging',
        incident: INCIDENT,
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/did not start on the trying-out address/)
    for (const value of Object.values(INCIDENT)) expect(user).toContain(value)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it('a fix of a start on the live address says the live address, never trying-out (F5 Decision 13)', () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: INCIDENT,
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/did not start on the live address/)
    expect(user).not.toMatch(/trying-out/)
    for (const value of Object.values(INCIDENT)) expect(user).toContain(value)
    expect(user).toContain(CHANGE_PARAGRAPH)
    const unread = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: 'high',
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(unread).toMatch(/did not start on the live address/)
    expect(unread).toMatch(/cannot read why/i)
    expect(unread).not.toMatch(/trying-out/)
  })

  it("a fix whose record the platform keeps to the person (a high or very-high app's): only that it did not start, and why we cannot read it, in U1's names", () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'staging',
        incident: null,
        unread: 'high',
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/did not start on the trying-out address/)
    expect(user).toMatch(/cannot read why/i)
    expect(user).toMatch(/whose data is high or very-high/)
    expect(user).not.toMatch(/confidential/i)
    expect(user).not.toMatch(/exited|readiness/)
  })

  it("a dry run's fix: what the sign-in answered, the details asked for and carried, and never that it did not start (F5 Task 7)", () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: null,
        dryRun: {
          signInStatus: null,
          attributesReleased: [],
          attributesAsked: ['ubcEduCwlPuid', 'mail'],
        },
        outage: null,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/dry run on the live setup did not sign anyone in/)
    expect(user).toMatch(/No sign-in was completed/)
    // Nothing says the sign-in is at fault: the app may never have started (the review's I-A).
    expect(user).toMatch(/may not have started, or its sign-in may have failed/)
    expect(user).not.toMatch(/Look for what in the app's sign-in would cause that/)
    expect(user).toContain('The details the sign-in carried: none')
    expect(user).toContain('Asked for and never carried: ubcEduCwlPuid, mail')
    expect(user).not.toMatch(/did not start|cannot read why/)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it("a dry run's fix also names the details carried and never asked for (minors m40), and says nothing of either kind it does not have", () => {
    const dryRun = (attributesReleased: string[], attributesAsked: string[]) =>
      said({
        ...view([]),
        fix: {
          environment: 'production',
          incident: null,
          unread: null,
          dryRun: { signInStatus: 302, attributesReleased, attributesAsked },
          outage: null,
          loadRehearsal: null,
        },
      })
    const both = dryRun(['mail', 'givenName'], ['mail', 'ubcEduCwlPuid'])
    expect(both).toContain('Asked for and never carried: ubcEduCwlPuid')
    expect(both).toContain('Carried and never asked for: givenName')
    const same = dryRun(['mail'], ['mail'])
    expect(same).not.toMatch(/never carried|never asked for/)
  })

  it("m280: a load rehearsal's fix: the test with everyone at once didn't keep up on the trying-out address, the platform's reason, and where to look; never that it did not start", () => {
    const reason = '66.6% of requests were answered (12990 of 19500); the mark is 99%'
    const user = said({
      ...view([]),
      fix: {
        environment: 'staging',
        incident: null,
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: { reason },
      },
    })
    expect(user).toMatch(/test with everyone at once did not keep up/)
    expect(user).toMatch(/trying-out address/)
    expect(user).toContain(`What Manifest measured, in its words: ${reason}`)
    expect(user).toMatch(/many people arrive at once/)
    expect(user).toMatch(/If nothing in the code does, change nothing/)
    expect(user).not.toMatch(/did not start|cannot read why|dry run|live address/)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it("an outage's fix: the live address stopped answering, when, that nothing records why and nothing it wrote can be read; look in the code (F6 Decision 9)", () => {
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: null,
        dryRun: null,
        outage: { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' },
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/stopped answering on its live address/)
    expect(user).toContain(
      'between 2026-10-01T17:03:00.000Z and 2026-10-01T17:07:00.000Z',
    )
    expect(user).toMatch(/no record of why/)
    expect(user).toMatch(/nothing it wrote while it ran can be read/)
    expect(user).toMatch(/Look in the code/)
    expect(user).not.toMatch(/did not start|cannot read why|dry run/)
    expect(user).toContain(CHANGE_PARAGRAPH)
  })

  it('m198: an outage’s fix with its exit’s record: what Manifest recorded, never "no record"; unread at high, said so', () => {
    const outage = { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' }
    const user = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: {
          exitReason: 'the process exited with code 137',
          failedCheck: 'liveness: GET /healthz',
          logTail: 'FATAL ERROR: JavaScript heap out of memory',
          prompt: 'The application ran out of memory.',
          diffSinceHealthy: 'nothing',
        },
        unread: null,
        dryRun: null,
        outage,
        loadRehearsal: null,
      },
    })
    expect(user).toMatch(/stopped answering on its live address/)
    expect(user).toMatch(/Manifest saw it stop, and recorded this:/)
    expect(user).toContain('FATAL ERROR: JavaScript heap out of memory')
    expect(user).not.toMatch(/no record of why|did not start/)
    const unread = said({
      ...view([]),
      fix: {
        environment: 'production',
        incident: null,
        unread: 'high',
        dryRun: null,
        outage,
        loadRehearsal: null,
      },
    })
    expect(unread).toMatch(/Manifest saw it stop, but we cannot read its record/)
    expect(unread).not.toMatch(/no record of why/)
  })

  it('a first round has no change and no fix, and no change paragraph', () => {
    const user = said(view([]))
    expect(user).not.toMatch(
      /The change we agreed|did not start on the trying-out address/,
    )
    expect(user).not.toContain(CHANGE_PARAGRAPH)
  })

  it('a change and a fix of any size keep everything the lead is sent to VIEW_CAP', () => {
    const huge = 'x'.repeat(30_000)
    const input: LeadView = {
      ...view([{ path: 'server.js', content: 's'.repeat(10_000) }]),
      change: { asked: [huge], parts: [huge], attribute: null, lines: [] },
      fix: {
        environment: 'production',
        incident: { ...INCIDENT, logTail: huge, prompt: huge, diffSinceHealthy: huge },
        unread: null,
        dryRun: null,
        outage: null,
        loadRehearsal: null,
      },
    }
    const messages = [
      { role: 'system', content: lead.instructions },
      ...lead.brief(input),
    ]
    expect(messages.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(
      VIEW_CAP,
    )
    expect(said(input)).toContain(input.plan)
  })

  it('never carries a token or a key, whatever the context holds', () => {
    const user = JSON.stringify(
      lead.brief(view([{ path: 'server.js', content: FILES['server.js']! }])),
    )
    expect(user).not.toMatch(/mft_|sk-/)
  })
})
