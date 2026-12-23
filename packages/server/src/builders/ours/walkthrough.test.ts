import { describe, expect, it } from 'vitest'
import { explaining } from '../../agents/explaining.js'
import { wordsRefused } from '../../build/checks/words.js'
import { walkthroughModel } from '../../model/walkthrough.js'
import { askAgent } from '../../runtime/agent.js'
import { storeTrace } from '../../runtime/trace.js'
import { openStore } from '../../store/db.js'
import { cwl, type CwlBrief } from './cwl.js'
import { lead } from './lead.js'
import { run, type RunState } from './loop.js'
import { leadMoves } from './moves/index.js'
import { roundContext } from './ours.testing.js'
import { VIEW_CAP } from './view.js'

describe('mock mode: the walk-through answers the three (F2 Decision 7)', () => {
  it('its lead reads, commits and is done, through the same schema and guards, in one run', async () => {
    const r = roundContext()
    const saved: RunState[] = []
    const stop = await run({
      agent: lead,
      tools: leadMoves,
      context: r.context,
      view: (state) => ({
        slug: 'reading-responses',
        plan: '# Reading responses\n',
        stories: null,
        pack: '# pack\n',
        paths: r.context.desk.paths(),
        files: r.kept,
        packages: [],
        cap: VIEW_CAP,
        step: 'pages' as const,
        tries: { build: 0, draft: 0, conflict: 0 },
        last: state.last,
        committed: [],
        unfixed: null,
        messages: [],
        failures: [],
        proposal: null,
        settled: false,
        asked: [],
        change: null,
        fix: null,
        description: null,
      }),
      state: {
        runId: 'run-walk',
        step: 'pages',
        moves: 0,
        last: null,
        sameRefusal: null,
      },
      model: walkthroughModel(),
      maxMoves: 40,
      stopped: () => false,
      save: (s) => saved.push(s),
      trace: storeTrace(openStore(':memory:')),
    })
    expect(stop).toMatchObject({ kind: 'done' })
    expect(saved.map((s) => s.last?.kind)).toEqual(['read', 'commit', 'done'])
    expect(r.commits).toHaveLength(1)
    // Its done carries the round's one account, as the real lead's must.
    expect(r.accounts).toHaveLength(1)
  })

  it('on an app that already has its page (a change), its lead reads the page before it rewrites it (F4 Task 8)', async () => {
    const kept: { path: string; content: string }[] = []
    const r = roundContext({
      paths: ['server.js', 'public/weeks.html', 'package.json'],
      keep: (files) => void kept.push(...files),
      known: (change) => kept.some((file) => file.path === change.path),
    })
    const saved: RunState[] = []
    await run({
      agent: lead,
      tools: leadMoves,
      context: r.context,
      view: (state) => ({
        slug: 'reading-responses',
        plan: '# Reading responses\n',
        stories: null,
        pack: '# pack\n',
        paths: r.context.desk.paths(),
        files: kept,
        packages: [],
        cap: VIEW_CAP,
        step: 'pages' as const,
        tries: { build: 0, draft: 0, conflict: 0 },
        last: state.last,
        committed: [],
        unfixed: null,
        messages: [],
        failures: [],
        proposal: null,
        settled: false,
        asked: [],
        change: {
          asked: ['Also show a word count.'],
          parts: [],
          attribute: null,
          lines: [],
        },
        fix: null,
        description: null,
      }),
      state: {
        runId: 'run-walk',
        step: 'pages',
        moves: 0,
        last: null,
        sameRefusal: null,
      },
      model: walkthroughModel(),
      maxMoves: 40,
      stopped: () => false,
      save: (s) => saved.push(s),
      trace: storeTrace(openStore(':memory:')),
    })
    expect(kept.map((f) => f.path)).toContain('public/weeks.html')
    expect(r.commits).toHaveLength(1)
    expect(saved.map((s) => s.last?.kind)).toEqual(['read', 'commit', 'done'])
  })

  it('its CWL specialist writes the brief’s own staff, and its explaining agent is plain', async () => {
    const brief: CwlBrief = {
      plan: { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c' },
      staff: { instructorPuid: 'ins000001', emails: ['sam.lee@ubc.ca'] },
      files: [],
      signin: false,
    }
    const proposed = await askAgent(cwl, walkthroughModel(), brief)
    const staff = proposed.changes.find((c) => c.path === 'config/staff.json')
    expect(JSON.parse((staff as { content: string }).content)).toEqual({
      puids: ['ins000001'],
      emails: ['sam.lee@ubc.ca'],
    })
    // And for an app with sign-in installed, the staff alone (Task 8).
    const installed = await askAgent(cwl, walkthroughModel(), { ...brief, signin: true })
    expect(installed.changes).toEqual([staff])
    // With every owner already there kept, as its check asks.
    const owned = await askAgent(cwl, walkthroughModel(), {
      ...brief,
      signin: true,
      files: [
        {
          path: 'config/staff.json',
          content: '{\n  "puids": ["ins000009"],\n  "emails": []\n}\n',
        },
        { path: 'manifest.yaml', content: 'manifest: 1\n' },
      ],
    })
    expect(JSON.parse((owned.changes[0] as { content: string }).content).puids).toEqual([
      'ins000009',
      'ins000001',
    ])
    const said = await askAgent(explaining, walkthroughModel(), {
      what: 'build',
      words: ['x'],
    })
    expect(wordsRefused(`${said.note} ${said.sentence}`)).toBeNull()
  })
})
