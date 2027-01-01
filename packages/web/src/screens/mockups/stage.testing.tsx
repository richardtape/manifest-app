import type { Schemas } from '@manifest/contract'
import type {
  Conversation,
  Intake,
  MockupPage,
  MockupsView,
  MockupView,
  PlanView,
  Progress,
} from '@manifest-app/server/progress'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { App } from '../../app.js'
import type { Ours, StreamSource } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'

/** FOR THE TESTS OF THE MOCK-UPS: the whole App on one conversation, with our API and the stream stood in for. */
export const ME: Schemas['Me'] = {
  id: '11111111-1111-4111-8111-111111111111',
  puid: 'ins000001',
  displayName: 'Instructor One',
  email: 'instructor@example.test',
  role: 'member',
  mayBuild: true,
}
export const SOMEBODY = '99999999-9999-4999-8999-999999999999'
export const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  ...{ name: 'Gear', slug: 'gear', blueprint: 'node-ts-mongo@1' },
}
export const CONVERSATION: Conversation = {
  ...{ id: 'c-1', personId: ME.id, projectId: PROJECT.id, title: 'First build' },
  ...{ state: 'plan-ready', description: 'Somewhere to book film gear.' },
  createdAt: '2026-12-31T20:00:00.000Z',
  updatedAt: '2026-12-31T20:00:00.000Z',
}
export const INTAKE: Intake = {
  ...{ round: 1, understood: null, answers: {}, skipped: [], asked: [], stories: null },
  ...{ names: null, namesAsked: 0, blueprint: null, project: PROJECT },
  ...{ looks: null, asksLooks: false },
}
export const PLAN: PlanView = {
  ...{ studentsSee: 'The gear.', youSee: 'Who has it.', itKeeps: 'Loans.' },
  ...{ whoGetsIn: 'Anyone with a CWL.', ai: 'None.', assumed: [], changed: [] },
  onlyYouKnow: [{ id: 'late', ask: 'May a loan be late?' }],
}
export const DRAWING: MockupsView = {
  ...{ status: 'drawing', pages: [], designs: [], expected: 3, drawing: [] },
  ...{ coming: ['one', 'two', 'three'], redrawsLeft: 2, pick: null, failure: null },
  ...{ change: null, undrawn: null, corrected: null, chosen: null },
}
/** As pi answers them: the key, the title, and whom it is for. */
export const PAGES: MockupPage[] = [
  { key: 'welcome', title: 'Before you sign in', who: 'somebody new' },
  { key: 'front', title: 'The front page', who: 'everybody' },
  { key: 'student', title: 'What students see', who: 'students' },
  { key: 'desk', title: 'What you see', who: 'you' },
]
export const design = (id: string): MockupView => ({
  ...{ id, name: `The ${id}`, say: `What the ${id} is like.`, pages: PAGES },
  ...{ from: null, words: null, planVersion: 1, at: '', old: false },
})
export const ready = (...ids: string[]): MockupsView => ({
  ...DRAWING,
  status: ids.length === 3 ? 'done' : 'drawing',
  designs: ids.map(design),
  coming: DRAWING.coming.filter((id) => !ids.includes(id)),
})

class FakeSource implements StreamSource {
  readyState = 1
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  close() {
    this.readyState = 2
  }
}
const never = () => new Promise<never>(() => undefined)
/** Whatever this page never asks for waits for ever. */
const quiet = <T extends object>(its: Partial<T>): T =>
  new Proxy(its, { get: (of, key) => Reflect.get(of, key) ?? never }) as T

export const asked = ({ design, page, size }: PageOf) => `${design}/${page}/${size}`

/** What it fails with, maybe later; undefined when it does not. */
export type Answer = (n: number) => unknown
type PageOf = Parameters<Ours['mockupPage']>[1]
export function stage(
  { mint, ...answers }: Record<string, Answer | undefined> = {},
  /** A page of a mock-up, as our server answers it. */
  page: (of: PageOf) => Promise<string> = async (of) => `<p>${asked(of)}</p>`,
) {
  /** Every page that was asked for, in order: `one/front/laptop`. */
  const pages: string[] = []
  let source = new FakeSource()
  let streams = 0
  const calls: [string, ...unknown[]][] = []
  const counts: Record<string, number> = {}
  const record = (name: string) =>
    (async (...args: unknown[]) => {
      calls.push([name, ...args])
      counts[name] = (counts[name] ?? 0) + 1
      const trouble = await answers[name]?.(counts[name])
      if (trouble !== undefined) throw trouble
    }) as never
  const platform = quiet<Platform>({
    getMe: async () => ME,
    listProjects: async () => [],
    async mintToken(projectId) {
      calls.push(['mintToken', projectId])
      counts['mint'] = (counts['mint'] ?? 0) + 1
      const trouble = mint?.(counts['mint'])
      if (trouble !== undefined) throw trouble
      const n = counts['mint']
      return { token: { id: `t-${n}` }, secret: `mft_${n}` } as Schemas['MintedToken']
    },
  })
  const names = ['plan', 'correct', 'agree', 'handProject', 'stop'] as const
  const mockups = [
    ...(['showMockups', 'chooseMockup', 'skipMockups'] as const),
    ...(['resumeMockups', 'changeMockup'] as const),
  ]
  const ours = quiet<Ours>({
    ...Object.fromEntries([...names, ...mockups].map((name) => [name, record(name)])),
    mockupPage: (_id, of) => {
      pages.push(asked(of))
      return page(of)
    },
    events: () => {
      streams += 1
      return (source = new FakeSource())
    },
  })
  const say = (frame: Progress) =>
    act(async () => {
      const data = JSON.stringify(frame)
      source.onmessage?.(new MessageEvent('message', { data }))
    })
  return {
    say,
    state: (
      mockups: MockupsView | null,
      over: Partial<Conversation> = {},
      plan: Partial<PlanView> = {},
      version = 1,
    ) =>
      say({
        ...{ kind: 'state', round: null, thread: [], piece: null, line: null, mockups },
        conversation: { ...CONVERSATION, byName: 'Sam', ...over },
        intake: INTAKE,
        plan: { version, plan: { ...PLAN, ...plan }, smaller: false },
      }),
    calls,
    pages,
    called: (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)),
    /** The stream is lost: 1, and the browser opens it again by itself; 2, and it has given up. */
    drops: (readyState: number) =>
      act(async () => {
        source.readyState = readyState
        source.onerror?.(new Event('error'))
      }),
    streams: () => streams,
    open: async () => {
      render(
        <App
          {...{ platform, ours, timeZone: 'America/Vancouver' }}
          now={() => new Date('2026-12-31T20:00:00Z')}
        />,
      )
      await act(async () => undefined)
    },
  }
}
export type Stage = ReturnType<typeof stage>

export const button = (name: string) => screen.queryByRole('button', { name })
export const buttons = () =>
  [...document.querySelectorAll('main button')].map((one) => one.textContent)
export const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
/** One of several of that name: of the nth mock-up, from 0. */
export const pressOf = (name: string, n: number) =>
  act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name })[n]!)
  })
export const text = () => document.querySelector('main')!.textContent ?? ''
export const has = (words: string) => text().includes(words)

export async function opened(s: Stage, ...state: Parameters<Stage['state']>) {
  await s.open()
  await s.state(...state)
}
