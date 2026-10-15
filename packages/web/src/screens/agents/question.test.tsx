// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stepUpHref } from '../../auth.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'
import type { Asking } from './model.js'
import { ACTION_WORDS, askedKey, Question } from './question.js'

/**
 * F6b TASK 12: THEIR AGENT'S QUESTION, the card at the top of *Agents* (design §4, D4; Decisions 13,
 * 16; (S1: M4)). What the platform lets it say, the honest line until FE-5 (a), when it stops
 * waiting; **[Yes, once]** behind the second sign-in, **[No]** with their words or *"No reason
 * given."*; an owner's to answer (FE-50: the code's rule). Asserted by what was sent.
 */
const q = words.agents.question
const PROJECT = { name: 'Reading responses', slug: 'reading-responses' }
const TZ = 'America/Vancouver'
/** Noon in Vancouver, 3 October. */
const NOW = new Date('2026-10-03T19:00:00Z')
const ID = '40000000-0000-4000-8000-000000000001'
const asking = (
  over: Partial<Schemas['PendingAction']> = {},
): Schemas['PendingAction'] => ({
  id: ID,
  projectId: 'p0000000-0000-4000-8000-000000000000',
  tokenId: '20000000-0000-4000-8000-000000000001',
  action: 'members:manage',
  state: 'pending',
  method: 'POST',
  path: '/v1/projects/p/members',
  bodySha256: 'x',
  summary: 'Add a member to a project',
  // 1.8.0's PendingObject: null, a question from before it (the contract's own reading).
  object: null,
  // 4:12pm in Vancouver, the same day.
  expiresAt: '2026-10-03T23:12:00Z',
  createdAt: '2026-10-02T23:12:00Z',
  resolvedAt: null,
  waitingSeconds: 72_000,
  reason: null,
  consumedAt: null,
  ...over,
})
const refused = (status: number, code: string) =>
  new ManifestApiError(status, { error: { code, message: 'x' } } as never, 'test')
type Answer = 'ok' | 'never' | { status: number; code: string }

function stage(options: { confirm?: Answer; reject?: Answer } = {}) {
  const calls: [string, ...unknown[]][] = []
  const answered = (said: Answer | undefined, value: () => unknown) =>
    said === 'never'
      ? new Promise(() => undefined)
      : typeof said === 'object'
        ? Promise.reject(refused(said.status, said.code))
        : Promise.resolve(value())
  const platform = {
    confirmPendingAction: (id: string, key: string) => {
      calls.push(['confirmPendingAction', id, key])
      return answered(options.confirm, () => asking({ state: 'confirmed' }))
    },
    rejectPendingAction: (id: string, reason: string, key: string) => {
      calls.push(['rejectPendingAction', id, reason, key])
      return answered(options.reject, () => asking({ state: 'rejected', reason }))
    },
  } as unknown as Platform
  return {
    platform,
    calls,
    expire: vi.fn(),
    onAnswered: vi.fn(),
    called: (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)),
  }
}

function open(
  s: ReturnType<typeof stage>,
  options: {
    action?: Schemas['PendingAction']
    tokenName?: string | null
    whose?: Asking['whose']
    role?: 'owner' | 'helper' | 'unknown'
    versionAt?: string | null
  } = {},
) {
  return render(
    <Question
      platform={s.platform}
      project={PROJECT}
      action={options.action ?? asking()}
      tokenName={options.tokenName === undefined ? 'Claude Code' : options.tokenName}
      whose={options.whose ?? 'yours'}
      role={options.role ?? 'owner'}
      versionAt={options.versionAt ?? null}
      now={() => NOW}
      timeZone={TZ}
      expire={s.expire}
      onAnswered={s.onAnswered}
    />,
  )
}
const press = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
/** A press by its words; m111: a screen reader also hears whose agent asks, hidden, after them. */
const button = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^${name}`) })
const text = () => document.body.textContent ?? ''
/** The card's first line, where it says who asks (m111: its presses name them too, hidden). */
const leadLine = () =>
  document.querySelector<HTMLElement>('.agents__question .body-lead')!
/** The card's words, without what is in mono (its agent's own name, the platform's summary). */
const prose = () => {
  const copy = document.body.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.mono').forEach((mono) => mono.remove())
  return copy.textContent ?? ''
}

afterEach(() => cleanup())

describe('what it says (design §4; FE-5 (a) honest)', () => {
  it('its agent by name, the action in words, the honest line, what yes does, and when it stops waiting', () => {
    open(stage())
    expect(text()).toContain(
      "Your agent 'Claude Code' asked to change who's on Reading responses.",
    )
    expect(within(leadLine()).getByText('Claude Code').className).toContain('mono')
    expect(text()).toContain("It didn't say who. If you're not sure, say no.")
    expect(text()).toContain('Yes lets it try that one request once.')
    expect(text()).toContain('It stops waiting at 4:12pm.')
  })

  it('a day it is not today is said', () => {
    open(stage(), { action: asking({ expiresAt: '2026-10-04T18:00:00Z' }) })
    expect(text()).toContain('It stops waiting at 11:00am on 4 October.')
  })

  it('another member’s agent (m129, Rich’s words): theirs by name, its own name in mono', () => {
    open(stage(), { whose: { name: 'Sam Helper' } })
    expect(text()).toContain(
      "Sam Helper's agent 'Claude Code' asked to change who's on Reading responses.",
    )
    expect(within(leadLine()).getByText('Claude Code').className).toContain('mono')
    expect(prose()).not.toContain('Your agent')
  })

  it('an agent whose maker the members do not name (m129): An agent, by its name', () => {
    open(stage(), { whose: { name: null } })
    expect(text()).toContain(
      "An agent 'Claude Code' asked to change who's on Reading responses.",
    )
    expect(within(leadLine()).getByText('Claude Code').className).toContain('mono')
  })

  it('an agent we cannot name: An agent', () => {
    open(stage(), { tokenName: null })
    expect(text()).toContain("An agent asked to change who's on Reading responses.")
  })

  it.each([
    ['members:manage', "change who's on Reading responses", "It didn't say who."],
    [
      'release:promote',
      'let your students have a new version',
      "It didn't say which version.",
    ],
    ['secret:read', 'read one of its secrets', "It didn't say which."],
    ['quota:set', 'change how much it may use', "It didn't say how much."],
  ])('%s: in words, and what it did not say', (action, said, didnt) => {
    open(stage(), { action: asking({ action }) })
    expect(ACTION_WORDS[action]!(PROJECT.name)).toBe(said)
    expect(text()).toContain(`asked to ${said}.`)
    expect(text()).toContain(didnt)
    expect(text()).not.toContain(action)
    expect(machineryIn(prose())).toEqual([])
  })

  it('an action we do not know: the platform’s own summary, in mono, as it says it; never dropped', () => {
    open(stage(), {
      action: asking({
        action: 'payments:spend',
        summary: 'Spend from the production budget',
      }),
    })
    expect(text()).toContain(
      "Your agent 'Claude Code' asked: Spend from the production budget",
    )
    expect(screen.getByText('Spend from the production budget').className).toContain(
      'mono',
    )
    expect(text()).toContain("If you're not sure, say no.")
    expect(machineryIn(prose())).toEqual([])
  })

  it.each(['constructor', 'toString'])(
    'an action named like an object’s own (%s): no words borrowed from it (minors m118)',
    (action) => {
      open(stage(), { action: asking({ action, summary: 'Something new' }) })
      expect(text()).not.toContain('native code')
      expect(text()).toContain("Something newIf you're not sure, say no.")
    },
  )

  it('a helper: an owner answers this, and nothing to press or type (FE-50; (S1: M4))', () => {
    open(stage(), { role: 'helper' })
    expect(text()).toContain(q.ownerAnswers)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('a role not known (the members unread, or not listed): what it asked, that we can’t tell yet whether they can answer, and nothing to press (m114; never "an owner answers" to one who may be, as the Overview’s M6)', () => {
    open(stage(), { role: 'unknown' })
    expect(text()).toContain('asked to')
    expect(text()).toContain("We can't tell right now whether you can answer this.")
    expect(text()).not.toContain(q.ownerAnswers)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('[Yes, once] and [No] (Decision 13)', () => {
  it('each names the agent asking to a screen reader, in mono, and shows the press alone (m111)', () => {
    open(stage())
    for (const press of [q.yes, q.no]) {
      const b = screen.getByRole('button', {
        name: new RegExp(`^${press}\\s*Claude Code$`),
      })
      expect(b.firstChild?.textContent).toBe(press)
      // The review's I4: the space is what a screen reader hears between the press and the name.
      expect(b.querySelector('.visually-hidden.mono')?.textContent).toBe(' Claude Code')
    }
  })

  it('with no name we know, each is the press alone (m111)', () => {
    open(stage(), { tokenName: null })
    expect(screen.getByRole('button', { name: q.yes })).toBeTruthy()
    expect(screen.getByRole('button', { name: q.no })).toBeTruthy()
  })

  it('Yes, once: confirmed, and the page told', async () => {
    const s = stage()
    open(s)
    await press(button(q.yes))
    expect(s.called('confirmPendingAction').map(([id]) => id)).toEqual([ID])
    expect(s.onAnswered).toHaveBeenCalledWith('yes')
  })

  it('Yes, once asks the second sign-in: the platform’s page, back at Agents, nothing pressed by itself', async () => {
    const s = stage({ confirm: { status: 403, code: 'STEP_UP_REQUIRED' } })
    open(s)
    await press(button(q.yes))
    const again = await screen.findByRole('link', {
      name: words.tryingOut.stepUp.again,
    })
    expect(again.getAttribute('href')).toBe(
      stepUpHref('/apps/reading-responses/agents?then=agents'),
    )
    expect(s.onAnswered).not.toHaveBeenCalled()
    expect(s.called('confirmPendingAction')).toHaveLength(1)
  })

  it('Yes, once asks the second sign-in: which question, kept for the way back (the whole-branch review’s I2)', async () => {
    sessionStorage.clear()
    const s = stage({ confirm: { status: 403, code: 'STEP_UP_REQUIRED' } })
    open(s)
    await press(button(q.yes))
    await screen.findByRole('link', { name: words.tryingOut.stepUp.again })
    expect(sessionStorage.getItem(askedKey(PROJECT.slug))).toBe(ID)
    sessionStorage.clear()
  })

  it('No, with their words: rejected with exactly them (trimmed)', async () => {
    const s = stage()
    open(s)
    fireEvent.change(screen.getByLabelText(q.why), {
      target: { value: '  that student is not on this course  ' },
    })
    await press(button(q.no))
    expect(s.called('rejectPendingAction').map(([id, reason]) => [id, reason])).toEqual([
      [ID, 'that student is not on this course'],
    ])
    expect(s.onAnswered).toHaveBeenCalledWith('no')
  })

  it('No, with Tell it why left empty: "No reason given." (the platform asks for one)', async () => {
    const s = stage()
    open(s)
    fireEvent.change(screen.getByLabelText(q.why), { target: { value: '   ' } })
    await press(button(q.no))
    expect(s.called('rejectPendingAction').map(([, reason]) => reason)).toEqual([
      q.noReason,
    ])
  })

  it('Tell it why past 500: kept, said, and No waits (never cut)', () => {
    open(stage())
    const long = 'x'.repeat(520)
    fireEvent.change(screen.getByLabelText(q.why), { target: { value: long } })
    expect((screen.getByLabelText(q.why) as HTMLTextAreaElement).value).toBe(long)
    expect((screen.getByLabelText(q.why) as HTMLTextAreaElement).maxLength).toBe(-1)
    expect(text()).toContain(words.limits.over('520', '500'))
    expect((button(q.no) as HTMLButtonElement).disabled).toBe(true)
  })

  it('answered already, or past its day (PENDING_ACTION_RESOLVED): it has stopped waiting, and the page reads again', async () => {
    const s = stage({ confirm: { status: 409, code: 'PENDING_ACTION_RESOLVED' } })
    open(s)
    await press(button(q.yes))
    expect(s.onAnswered).toHaveBeenCalledWith('gone')
  })

  it('anything else: we couldn’t, it is still waiting, a support reference; the focus back on the button', async () => {
    const s = stage({ reject: { status: 503, code: 'UNAVAILABLE' } })
    open(s)
    await press(button(q.no))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(q.couldnt)
    expect(alert.textContent).toMatch(/[0-9A-F]{4}-[0-9A-F]{4}/)
    expect(s.onAnswered).not.toHaveBeenCalled()
    await waitFor(() => expect(document.activeElement).toBe(button(q.no)))
  })

  it('the session over: the shell’s to say', async () => {
    const s = stage({ confirm: { status: 401, code: 'UNAUTHENTICATED' } })
    open(s)
    await press(button(q.yes))
    expect(s.expire).toHaveBeenCalled()
  })

  it('one press at a time', async () => {
    const s = stage({ confirm: 'never' })
    open(s)
    await press(button(q.yes))
    expect((button(q.no) as HTMLButtonElement).disabled).toBe(true)
    expect(button(q.answering)).toBeTruthy()
  })
})

describe('what it would act on (Task 15, FE-5 (a): PendingAction.object, contract 1.8.0)', () => {
  const o = q.object
  const lead = () => document.querySelector('.agents__question .body-lead')?.textContent
  const SAM = '50000000-0000-4000-8000-000000000001'
  const R1 = '60000000-0000-4000-8000-000000000001'
  const SHA = 'a'.repeat(40)
  const named = (
    namedBy: Schemas['NamedPerson']['namedBy'],
    value: string,
    member: Schemas['NamedPerson']['member'] = null,
  ): Schemas['NamedPerson'] => ({ namedBy, value, member })
  const sam = named('puid', '12345678', { userId: SAM, displayName: 'Sam Helper' })
  const adding = (person: Schemas['NamedPerson'], role: 'owner' | 'collaborator') =>
    asking({ object: { kind: 'member', person, role } })
  const removing = (person: Schemas['NamedPerson']) =>
    asking({ object: { kind: 'member-removal', person }, method: 'DELETE' })
  const deploying = (
    kind: 'sandbox' | 'staging' | 'production' = 'production',
    commitSha: string | null = SHA,
  ) =>
    asking({
      action: 'release:promote',
      summary: 'Deploy a release',
      object: {
        kind: 'deploy',
        release: { id: R1, commitSha },
        environment: { id: '70000000-0000-4000-8000-000000000001', kind },
      },
    })
  /** The honest line is gone, and what is always said is still said. */
  const asEver = () => {
    expect(text()).not.toContain("It didn't say")
    expect(text()).toContain("If you're not sure, say no.")
    expect(text()).toContain('Yes lets it try that one request once.')
    expect(text()).toContain('It stops waiting at 4:12pm.')
    expect(machineryIn(prose())).toEqual([])
  }

  it('a member made an owner, or a helper: by their name, plain, never by how the request named them (D15.2, D15.4)', () => {
    open(stage(), { action: adding(sam, 'owner') })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to make Sam Helper an owner of Reading responses.",
    )
    expect(prose()).toContain('Sam Helper')
    expect(text()).not.toContain('12345678')
    expect(text()).toContain('Yes lets it try that one request once.')
    asEver()
    cleanup()
    open(stage(), { action: adding(sam, 'collaborator') })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to make Sam Helper a helper on Reading responses.",
    )
    asEver()
  })

  it('someone not on it, as the request named them: by CWL login or email, in mono (their words)', () => {
    open(stage(), { action: adding(named('cwlLogin', 'colleague'), 'collaborator') })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to add someone with the CWL login colleague to Reading responses as a helper.",
    )
    expect(screen.getByText('colleague').className).toContain('mono')
    asEver()
    cleanup()
    open(stage(), { action: adding(named('email', 'dana@example.ubc.ca'), 'owner') })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to add someone with the email dana@example.ubc.ca to Reading responses as an owner.",
    )
    expect(screen.getByText('dana@example.ubc.ca').className).toContain('mono')
    asEver()
  })

  it.each([
    ['puid', '12345678'],
    ['userId', '50000000-0000-4000-8000-000000000009'],
  ] as const)(
    'someone named by %s, which a person never reads (C3): someone, and we can’t tell who; the value nowhere',
    (namedBy, value) => {
      open(stage(), { action: adding(named(namedBy, value), 'collaborator') })
      expect(lead()).toBe(
        "Your agent 'Claude Code' asked to add someone to Reading responses as a helper.",
      )
      expect(text()).toContain("We can't tell who that is. If you're not sure, say no.")
      expect(text()).not.toContain(value)
      asEver()
    },
  )

  it('taken off: a member by name; anyone else as the request named them, or someone', () => {
    open(stage(), {
      action: removing(named('userId', SAM, { userId: SAM, displayName: 'Sam Helper' })),
    })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to take Sam Helper off Reading responses.",
    )
    expect(text()).not.toContain(SAM)
    asEver()
    cleanup()
    open(stage(), { action: removing(named('userId', SAM)) })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to take someone off Reading responses.",
    )
    expect(text()).toContain("We can't tell who that is. If you're not sure, say no.")
    expect(text()).not.toContain(SAM)
    asEver()
  })

  it('which version, by its day, and where it goes: your students, your trying-out address, your draft address (D15.3)', () => {
    open(stage(), { action: deploying(), versionAt: '2026-09-18T22:12:00Z' })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to let your students have the version from 18 September, 3:12pm.",
    )
    expect(text()).not.toContain(R1)
    expect(text()).not.toContain(SHA)
    asEver()
    cleanup()
    open(stage(), { action: deploying(), versionAt: '2026-10-03T17:30:00Z' })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to let your students have the version from today, 10:30am.",
    )
    cleanup()
    open(stage(), { action: deploying('staging'), versionAt: '2026-09-18T22:12:00Z' })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to put the version from 18 September, 3:12pm on your trying-out address.",
    )
    asEver()
    cleanup()
    open(stage(), { action: deploying('sandbox'), versionAt: '2026-09-18T22:12:00Z' })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to put the version from 18 September, 3:12pm on your draft address.",
    )
    asEver()
  })

  it('a version whose day we could not read: a version, and we say so', () => {
    open(stage(), { action: deploying(), versionAt: null })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to let your students have a version.",
    )
    expect(text()).toContain(
      "We couldn't read which version just now. If you're not sure, say no.",
    )
    asEver()
  })

  it('a version that is not this app’s (no commit of its own): said, and no day, whatever was read', () => {
    open(stage(), {
      action: deploying('production', null),
      versionAt: '2026-09-18T22:12:00Z',
    })
    expect(lead()).toBe(
      "Your agent 'Claude Code' asked to let your students have a version.",
    )
    expect(text()).toContain(
      "It isn't a version of Reading responses. If you're not sure, say no.",
    )
    expect(text()).not.toContain('18 September')
    asEver()
  })

  it('whose agent and an agent with no name, as Task 12’s card says them', () => {
    open(stage(), {
      action: adding(named('cwlLogin', 'colleague'), 'collaborator'),
      whose: { name: 'Sam Helper' },
    })
    expect(lead()).toBe(
      "Sam Helper's agent 'Claude Code' asked to add someone with the CWL login colleague to Reading responses as a helper.",
    )
    cleanup()
    open(stage(), { action: deploying(), versionAt: null, tokenName: null })
    expect(lead()).toBe('An agent asked to let your students have a version.')
  })

  it('a kind we do not know: the platform’s summary, in mono, as an unknown action; never “It didn’t say”', () => {
    open(stage(), {
      action: asking({
        summary: 'Raise the budget',
        object: { kind: 'budget', amount: 5 } as unknown as Schemas['PendingObject'],
      }),
    })
    expect(lead()).toBe("Your agent 'Claude Code' asked: Raise the budget")
    expect(screen.getByText('Raise the budget').className).toContain('mono')
    asEver()
  })

  it('m149: an environment kind the contract adds later is said by the platform’s summary', () => {
    open(stage(), {
      action: asking({
        summary: 'Deploy a release',
        object: {
          kind: 'deploy',
          release: { id: '60000000-0000-4000-8000-000000000001', commitSha: SHA },
          environment: { id: '70000000-0000-4000-8000-000000000001', kind: 'preview' },
        } as unknown as Schemas['PendingObject'],
      }),
    })
    expect(lead()).toBe("Your agent 'Claude Code' asked: Deploy a release")
    expect(screen.getByText('Deploy a release').className).toContain('mono')
  })

  it('m147: a role the contract adds later is said by the platform’s summary, never “a helper”', () => {
    open(stage(), {
      action: asking({
        summary: 'Add a member to a project',
        object: {
          kind: 'member',
          person: sam,
          role: 'viewer',
        } as unknown as Schemas['PendingObject'],
      }),
    })
    expect(lead()).toBe("Your agent 'Claude Code' asked: Add a member to a project")
    expect(document.body.textContent).not.toMatch(/helper/)
  })

  it('o’s words hold no machinery, unknowns included', () => {
    const all = [
      o.member('Sam Helper', 'owner', PROJECT.name),
      o.member('Sam Helper', 'collaborator', PROJECT.name),
      o.add(o.byLogin('x'), 'owner', PROJECT.name),
      o.add(o.byEmail('x'), 'collaborator', PROJECT.name),
      o.add(o.someone, 'collaborator', PROJECT.name),
      o.remove(o.someone, PROJECT.name),
      o.deploy.production!(o.versionFrom('today, 3:12pm')),
      o.deploy.staging!(o.aVersion),
      o.deploy.sandbox!(o.aVersion),
      o.cantTell,
      o.unread,
      o.notThisApp(PROJECT.name),
    ]
    for (const sentence of all) expect(machineryIn(sentence)).toEqual([])
  })
})
