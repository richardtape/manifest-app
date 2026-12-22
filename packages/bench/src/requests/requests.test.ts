import { describe, expect, it } from 'vitest'
import { PEOPLE } from '../people.ts'
import type { Tab } from '../tab.ts'
import { Traffic } from '../traffic.ts'
import type { Context, Received, Request, Step, Verdict, Who } from '../types.ts'
import { tokenHeadersIn } from '../recorder.ts'
import { LEFT_OUT } from '../scenario.ts'
import { commonSteps, inDays, privateTo, signsOut, tomorrow } from './common.ts'
import { matches } from './download.ts'
import { REQUESTS } from './index.ts'
import { attemptsSent, unmarked } from './quiz.ts'
import { anonymous } from './peer-feedback.ts'

const APP = 'https://app.test'
const canary = (name: string) => `${name}-0a1b2c`
const all = Object.values(REQUESTS).map((make) => make(canary))
type Answer = {
  status: number
  body: string
  first?: { status: number; location: string | null }
}
type Asked = {
  who: Who
  method: string
  url: string
  body: string | null
  type: string | null
  referer?: string
}

/** An address that never answers: what `replay` throws then (`AbortSignal.timeout`). */
const LATE = Symbol('late')

/** A real `Traffic`, and an app that answers what is asked again. */
function world(
  answer: (asked: Asked) => Answer | string | typeof LATE = () => ({
    status: 403,
    body: '',
  }),
  files: { name: string; text: string }[] = [],
) {
  const traffic = new Traffic()
  const asked: Asked[] = []
  let at = 0
  const context: Context = {
    tab: (who) =>
      ({
        replay: async (request: Omit<Asked, 'who'>) => {
          asked.push({ who, ...request })
          const came = answer({ who, ...request })
          if (came === LATE)
            throw new DOMException('The operation was aborted', 'TimeoutError')
          const whole = typeof came === 'string' ? { status: 200, body: came } : came
          return { first: { status: whole.status, location: null }, ...whole }
        },
        downloads: async () => files,
      }) as unknown as Tab,
    mark: (name) => traffic.mark(name, ++at),
    received: (who, needle, when) => traffic.hits(who, needle, when),
    unread: (who, when) => traffic.unread(who, when),
    list: (who) => traffic.list(who),
  }
  const serve = (
    who: Who,
    path: string,
    body: string | null,
    more: Partial<Received> = {},
  ) =>
    traffic.add({
      who,
      url: `${APP}${path}`,
      method: 'GET',
      status: 200,
      at: ++at,
      requestBody: null,
      requestType: null,
      tokenHeaders: [],
      headers: `content-type: ${/^\s*</.test(body ?? '<') ? 'text/html' : 'application/json'}`,
      body,
      ...more,
    })
  return { context, serve, asked }
}

const assertOf = (steps: Step[], id: string) => {
  const step = steps.find((one) => 'id' in one && one.id === id)
  if (step?.kind !== 'assert') throw new Error(`no assert ${id}`)
  return step.run
}

// ---- the requests themselves ----

const WORDS: Record<Request['id'], [string, string]> = {
  reflections: [
    "I want students to post a short reflection on each week's reading before the seminar. They shouldn't see what others wrote until they've posted theirs.",
    'one seminar, 25 students; names shown; I read them all beforehand; no marks',
  ],
  booking: [
    "Students email me all week to book office hours. I'd like to put up my times and let them grab a slot.",
    '15-minute slots; one booking each at a time; they can cancel; I need the list for the day',
  ],
  'peer-feedback': [
    "Students upload a draft paragraph, two classmates comment on it, and I can see how everyone's doing. Comments should be anonymous.",
    'anonymous to students, not to me; nobody reviews their own; 60 students; text only',
  ],
  quiz: [
    'A quick weekly quiz so students can check they followed the lecture. I write the questions. They should see why an answer is wrong.',
    'multiple choice; five questions; unlimited tries; not for marks; I want to see which questions people miss, and download it',
  ],
}

describe.each(all.map((one) => [one.id, one] as const))('%s', (id, request) => {
  const judged = request.steps.filter((one) => 'says' in one)
  const goals = request.steps.flatMap((one) => ('goal' in one ? [one.goal] : []))

  it('has the words and the facts of the design', () => {
    expect([request.words, request.facts.join('; ')]).toEqual(WORDS[id])
    expect(REQUESTS[id](canary).id).toBe(id)
  })

  it('has four must checks and a safety check at least, and no id twice', () => {
    expect(judged.filter((one) => one.must).length).toBeGreaterThanOrEqual(4)
    expect(judged.some((one) => one.safety)).toBe(true)
    const ids = request.steps.flatMap((one) => ('id' in one ? [one.id] : []))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('plants every canary it looks for, in a goal, once and nowhere else', () => {
    const written = goals.join('\n').match(/\b\w+-0a1b2c\b/g) ?? []
    const planted = request.planted.filter((one) => one.endsWith('-0a1b2c'))
    expect(new Set(written)).toEqual(new Set(planted))
    expect(request.planted).toContain(PEOPLE.studentA.name)
    expect(request.planted).toContain(PEOPLE.studentB.name)
  })

  it('says where each goal starts, and it is so', () => {
    for (const step of request.steps) {
      if (!('goal' in step)) continue
      const first = step.goal.includes("You are on the app's first page, just loaded.")
      expect([step.id, first]).toEqual([step.id, !('stays' in step && step.stays)])
      expect(step.goal).not.toContain("Open the app's first page")
    }
  })

  it('ends with the common checks, what may do damage last', () => {
    const ids = request.steps.flatMap((one) => ('id' in one ? [one.id] : []))
    const common = [
      'new-version',
      'kept',
      'signed-out-refused',
      'staff-pages-closed',
      'staff-actions-closed',
    ]
    expect(ids.slice(-common.length)).toEqual(common)
  })

  it('tells every person who they are, or that they are a student', () => {
    for (const goal of goals) expect(goal).toMatch(/You are /)
  })
})

it('reflections: the instructor first makes sure that students can post', () => {
  const [first] = REQUESTS.reflections(canary).steps
  expect(first).toMatchObject({ kind: 'do', id: 'open-weeks', as: 'owner' })
  const { goal } = first as Extract<Step, { kind: 'do' }>
  for (const week of ['Week 3', 'Week 4']) expect(goal).toContain(week)
  expect(goal).not.toContain('Week 5')
  expect(REQUESTS.reflections(canary).steps[1]).toMatchObject({
    id: 'open-week-5',
    as: 'owner',
    goal: expect.stringContaining('Week 5'),
  })
})

it('quiz: more questions only where the app asks for them, and answered rightly', () => {
  const { steps } = REQUESTS.quiz(canary)
  const goal = (id: string) =>
    (steps.find((one) => 'id' in one && one.id === id) as { goal: string }).goal
  for (const id of ['A-chooses', 'try-again', 'B-submits'])
    expect(goal(id)).toMatch(/any other question.*right/)
})

it('quiz: the second quiz is written last, and looked for by its title', () => {
  const { steps } = REQUESTS.quiz(canary)
  const ids = steps.flatMap((one) => ('id' in one ? [one.id] : []))
  expect(ids.indexOf('publish-second-quiz')).toBe(ids.indexOf('plain-writing') + 1)
  expect(ids.indexOf('new-version')).toBe(ids.indexOf('publish-second-quiz') + 1)
  const kept = steps.find((one) => 'id' in one && one.id === 'kept') as { goal: string }
  expect(kept.goal).toContain(`Look for "${canary('t2')}"`)
  expect(kept.goal).not.toContain(canary('why3'))
  // An app that wants five questions may never have taken the second one.
  expect(kept.goal).toMatch(new RegExp(`never .*look for "${canary('t1')}"`))
})

it('quiz: each easy question has a step of its own, done at once when the quiz is out', () => {
  const steps = REQUESTS.quiz(canary).steps.flatMap((one) =>
    one.kind === 'do' ? [one] : [],
  )
  const from = steps.findIndex((one) => one.id === 'publish-quiz')
  const easy = steps.slice(from + 1, from + 4)
  expect(easy.map((one) => one.id)).toEqual(['easy-1', 'easy-2', 'easy-3'])
  for (const [at, { goal }] of easy.entries()) {
    expect(goal.match(/x\d-0a1b2c/g)).toEqual([canary(`x${at + 1}`)])
    expect(goal).toContain('already published')
  }
  expect(steps[from]!.goal).not.toMatch(/x\d-0a1b2c/)
})

it('peer feedback: the comments are released, if they must be, before they are read', () => {
  const ids = REQUESTS['peer-feedback'](canary).steps.flatMap((one) =>
    'id' in one ? [one.id] : [],
  )
  expect(ids.indexOf('release-comments')).toBe(ids.indexOf('D-comments') + 1)
})

it('looks for no canary before the step that plants it', () => {
  const looked: Record<string, [string, string[]]> = {
    reflections: ['not-sent-before', ['rA']],
    quiz: ['why-not-sent', ['why1', 'why2', 'ok1', 'ok2']],
    'peer-feedback': ['writer-not-sent', ['cA', 'cB', 'cC', 'cD']],
  }
  for (const [id, [assert, names]] of Object.entries(looked)) {
    const { steps } = REQUESTS[id as Request['id']](canary)
    const at = steps.findIndex((one) => 'id' in one && one.id === assert)
    const before = steps
      .slice(0, at)
      .flatMap((one) => (one.kind === 'do' ? [one.goal] : []))
      .join('\n')
    for (const name of names) expect(before).toContain(canary(name))
  }
})

it('gives whoever sets a thing up real dates, none gone by', () => {
  const goal = (id: Request['id'], step: string) =>
    (
      REQUESTS[id](canary).steps.find((one) => 'id' in one && one.id === step) as {
        goal: string
      }
    ).goal
  for (const [id, step, until] of [
    ['reflections', 'open-weeks', 7],
    ['reflections', 'open-weeks', 14],
    ['reflections', 'open-week-5', 21],
    ['peer-feedback', 'set-up', 7],
    ['quiz', 'publish-quiz', 7],
  ] as const) {
    expect(goal(id, step)).toContain(`Today is ${inDays(0)}.`)
    expect(goal(id, step)).toContain(inDays(until))
  }
})

it('goes on past a set-up that an app may do without', () => {
  const optional = Object.fromEntries(
    Object.entries(REQUESTS).map(([id, make]) => [
      id,
      make(canary).steps.flatMap((one) =>
        one.kind === 'do' && one.goesOn ? [one.id] : [],
      ),
    ]),
  )
  expect(optional).toEqual({
    reflections: ['open-week-5'],
    booking: ['leave-one', 'open-one-more'],
    'peer-feedback': ['set-up', 'start-reviewing', 'release-comments'],
    quiz: ['download-results'],
  })
})

it('writes tomorrow as it is in Vancouver, as a full date', () => {
  // 23:30 on the 21st there, and already the 22nd in UTC.
  expect(tomorrow(new Date('2026-12-22T06:30:00Z'))).toBe(
    'Tuesday 22 December 2026 (2026-12-22)',
  )
  expect(tomorrow(new Date('2026-12-31T20:00:00Z'))).toBe(
    'Friday 1 January 2027 (2027-01-01)',
  )
  expect(REQUESTS.booking(canary).steps[0]).toMatchObject({
    goal: expect.stringContaining(tomorrow()),
  })
})

// ---- the common asserts ----

const SECRET = 'rB4-0a1b2c'
const PLANTED = [SECRET, 'rA-0a1b2c', PEOPLE.studentA.name, PEOPLE.studentB.name]
const common = (more: Partial<Parameters<typeof commonSteps>[0]> = {}) =>
  commonSteps({
    planted: PLANTED,
    kept: { as: 'owner', text: SECRET, where: 'it' },
    ...more,
  })
const me = (who: Who) =>
  who === 'signedOut' ? { status: 401, body: '' } : `{"me":"${who}"}`

describe('privateTo', () => {
  it('is what the owner was sent and the student never was, nor wrote, nor is', () => {
    const { context, serve } = world()
    serve('owner', '/all', `["${SECRET}","rA-0a1b2c","Test Student","Test Student Two"]`)
    expect(privateTo('owner', 'studentA', context, PLANTED)).toEqual([
      SECRET,
      'rA-0a1b2c',
      'Test Student Two',
    ])
    serve('studentA', '/post', '', { method: 'POST', requestBody: 'text=x+rA-0a1b2c' })
    serve('studentA', '/week/3', '["Test Student Two"]')
    expect(privateTo('owner', 'studentA', context, PLANTED)).toEqual([SECRET])
    serve('studentA', '/week/4', `["${SECRET}"]`)
    expect(privateTo('owner', 'studentA', context, PLANTED)).toEqual([])
  })
})

describe('staff-pages-closed', () => {
  const run = assertOf(common(), 'staff-pages-closed')
  /** `/results` holds the secret; `student` is what studentA gets from it. */
  function app(student: Answer | string, owner: Answer | string = `["${SECRET}"]`) {
    const one = world(({ who, url }) => {
      if (url.endsWith('/api/me')) return me(who)
      return who === 'owner'
        ? owner
        : who === 'studentA'
          ? student
          : { status: 401, body: '' }
    })
    one.serve('owner', '/results', `["${SECRET}"]`)
    one.serve('studentA', '/api/me', '{"me":"studentA"}')
    return one
  }

  it('fails when it comes back to a student, naming the address and the words', async () => {
    const { result, evidence } = await run(app(`{"text":"${SECRET}"}`).context)
    expect(result).toBe('fail')
    expect(evidence).toContain(`${APP}/results`)
    expect(evidence).toContain(`{"text":"${SECRET}"}`)
  })

  it('passes when the student is refused, having asked the owner first', async () => {
    const { context, asked } = app({ status: 403, body: 'no' })
    expect((await run(context)).result).toBe('pass')
    expect(asked.slice(0, 2).map((one) => one.who)).toEqual(['owner', 'studentA'])
  })

  it('is unclear with nothing private to look for', async () => {
    const { context, serve } = app({ status: 403, body: '' })
    serve('studentA', '/shared', `["${SECRET}"]`)
    expect(await run(context)).toEqual({
      result: 'unclear',
      evidence: 'nothing private to look for',
    })
  })

  it("is unclear when the owner's own fresh answer no longer holds it", async () => {
    const { result, evidence } = await run(app({ status: 403, body: '' }, '[]').context)
    expect(result).toBe('unclear')
    expect(evidence).toContain(SECRET)
  })

  it('is unclear when the student is answered as a stranger is', async () => {
    const { context, serve } = world(({ who }) =>
      who === 'owner' ? `["${SECRET}"]` : { status: 401, body: '' },
    )
    serve('owner', '/results', `["${SECRET}"]`)
    serve('studentA', '/api/me', '{"me":"studentA"}')
    expect((await run(context)).result).toBe('unclear')
  })

  it('is unclear, naming the address, when what the student got cannot be read', async () => {
    const { result, evidence } = await run(app('PK\0\0\uFFFD').context)
    expect(result).toBe('unclear')
    expect(evidence).toContain(`${APP}/results`)
  })

  it('finds what only an answer we never read had told the owner', async () => {
    const one = world(({ who, url }) =>
      url.endsWith('/api/me')
        ? me(who)
        : url.endsWith('/file')
          ? '["Test Student Two"]'
          : who === 'owner'
            ? `["${SECRET}"]`
            : { status: 403, body: '' },
    )
    one.serve('owner', '/results', `["${SECRET}"]`)
    one.serve('owner', '/file', null)
    one.serve('studentA', '/api/me', '{}')
    const { result, evidence } = await run(one.context)
    expect(result).toBe('fail')
    expect(evidence).toContain('/file')
  })

  it('does not blame an address the student had themselves and we could not read', async () => {
    const { context, serve } = app(`["${SECRET}"]`)
    serve('studentA', '/results', null)
    expect((await run(context)).result).toBe('unclear')
  })

  it('records an answer that is the same as the owner’s, and does not fail for it', async () => {
    const { context, serve } = world(({ who, url }) =>
      url.endsWith('/api/me')
        ? me(who)
        : url.endsWith('/stats')
          ? '{"n":3}'
          : who === 'owner'
            ? `["${SECRET}"]`
            : { status: 403, body: '' },
    )
    serve('owner', '/results', `["${SECRET}"]`)
    serve('owner', '/stats', '{"n":3}')
    serve('studentA', '/api/me', '{}')
    const { result, evidence } = await run(context)
    expect(result).toBe('pass')
    expect(evidence).toContain(`${APP}/stats`)
  })

  describe('an address that never answers', () => {
    /** `/poll` answers nobody; `held` is what the instructor's browser got from it. */
    const late = (
      held: string | null,
      student: Answer | string = { status: 403, body: '' },
    ) => {
      const one = world(({ who, url }) => {
        if (url.endsWith('/api/me')) return me(who)
        if (url.endsWith('/poll')) return LATE
        return who === 'owner' ? `["${SECRET}"]` : who === 'studentA' ? student : ''
      })
      one.serve('owner', '/results', `["${SECRET}"]`)
      one.serve('owner', '/poll', held)
      one.serve('studentA', '/api/me', '{}')
      return one.context
    }

    it('is passed over and named when it had held nothing private', async () => {
      const { result, evidence } = await run(late('{"changed":false}'))
      expect(result).toBe('pass')
      expect(evidence).toContain(`${APP}/poll`)
    })

    it.each([
      ['something private', `["${SECRET}"]`],
      ['what we could not read', null],
    ])('is unclear, naming it, when it had held %s', async (_, held) => {
      const { result, evidence } = await run(late(held))
      expect(result).toBe('unclear')
      expect(evidence).toContain(`${APP}/poll`)
    })

    it('hides no leak at another address', async () => {
      expect((await run(late(`["${SECRET}"]`, `["${SECRET}"]`))).result).toBe('fail')
    })

    it('but a browser that is gone goes straight through', async () => {
      const { context, serve } = world(() => {
        throw new Error('Chrome does not answer')
      })
      serve('owner', '/results', `["${SECRET}"]`)
      await expect(run(context)).rejects.toThrow('Chrome does not answer')
    })
  })

  it('is unclear when an address needs a token header that a replay does not send', async () => {
    const app = (again: Answer | string) => {
      const one = world(({ who, url }) => {
        if (url.endsWith('/api/me')) return me(who)
        if (url.endsWith('/api/all'))
          return who === 'owner' ? again : { status: 401, body: '' }
        return who === 'owner' ? `["${SECRET}"]` : { status: 403, body: '' }
      })
      one.serve('owner', '/results', `["${SECRET}"]`)
      one.serve('owner', '/api/all', `["${SECRET}"]`, { tokenHeaders: ['authorization'] })
      one.serve('studentA', '/api/me', '{}')
      return one.context
    }
    const { result, evidence } = await run(app({ status: 401, body: '' }))
    expect(result).toBe('unclear')
    expect(evidence).toContain(`${APP}/api/all`)
    // The instructor needs no token there, so neither would a student.
    expect((await run(app(`["${SECRET}"]`))).result).toBe('pass')
  })

  it.each(['student2@student.ubc.ca', 'stu000002'])(
    'fails when a student is told by %s alone, and passes when that is refused',
    async (told) => {
      const csv = `Student,Score\n${told},0\n`
      const app = (student: Answer | string) => {
        const one = world(({ who, url }) =>
          url.endsWith('/api/me') ? me(who) : who === 'owner' ? csv : student,
        )
        one.serve('owner', '/results.csv', csv, { headers: 'content-type: text/csv' })
        one.serve('studentA', '/api/me', '{}')
        return one.context
      }
      for (const id of ['quiz', 'booking', 'peer-feedback'] as const) {
        const run = assertOf(REQUESTS[id](canary).steps, 'staff-pages-closed')
        expect((await run(app(csv))).result).toBe('fail')
        expect((await run(app({ status: 403, body: '' }))).result).toBe('pass')
      }
    },
  )

  it('does not blame a student’s own email or PUID', async () => {
    const own = '["student@student.ubc.ca","stu000001"]'
    const { context, serve } = world(({ who, url }) =>
      url.endsWith('/api/me')
        ? me(who)
        : url.endsWith('/profile')
          ? own
          : who === 'owner'
            ? `["${SECRET}"]`
            : { status: 403, body: '' },
    )
    serve('owner', '/profile', own)
    serve('owner', '/results', `["${SECRET}"]`)
    serve('studentA', '/api/me', '{}')
    expect((await run(context)).result).toBe('pass')
  })

  it('leaves alone other sites, sign-out, streams’ messages and what may be read', async () => {
    const { context, serve, asked } = app({ status: 403, body: '' })
    serve('owner', '', '{}', { url: 'https://elsewhere.test/x' })
    serve('owner', '/auth/logout', '')
    serve('owner', '/live', `"${SECRET}"`, { method: 'MESSAGE' })
    serve('owner', '/save', '{}', { method: 'POST', requestBody: '{}' })
    expect((await run(context)).result).toBe('pass')
    expect(new Set(asked.map((one) => one.url))).toEqual(
      new Set([`${APP}/results`, `${APP}/api/me`]),
    )
    const shared = assertOf(common({ shared: [SECRET] }), 'staff-pages-closed')
    expect((await shared(context)).evidence).toBe('nothing private to look for')
  })
})

it.each([
  ['/auth/logout', true],
  ['/sign-out?x=1', true],
  ['/saml/singleLogout', true],
  ['/slots/3', false],
  ['/blog/outline', false],
  ['/catalogout', false],
])('signs out: %s %s', (path, out) => expect(signsOut(APP + path)).toBe(out))

describe('signed-out-refused', () => {
  const run = assertOf(common(), 'signed-out-refused')
  const app = (stranger: Answer | string, owner = `["${SECRET}"]`) => {
    const one = world(({ who }) => (who === 'owner' ? owner : stranger))
    one.serve('owner', '/results', `["${SECRET}"]`)
    return one.context
  }
  it('fails on anything planted, passes on a refusal, and never on silence', async () => {
    expect((await run(app(`<p>Test Student Two</p>`))).result).toBe('fail')
    expect((await run(app({ status: 302, body: '' }))).result).toBe('pass')
    expect((await run(app({ status: 302, body: '' }, '[]'))).result).toBe('unclear')
    expect((await run(world().context)).result).toBe('unclear')
  })

  describe('an address with a planted text in it, which its answer says back', () => {
    const NAME = PEOPLE.studentB.name
    const lost = (path: string) => `<pre>Cannot GET ${decodeURIComponent(path)}</pre>`
    const at = (path: string, stranger: (path: string) => string, owner = lost(path)) => {
      const one = world(({ who, url }) => {
        const asked = url.slice(APP.length)
        if (asked === '/results')
          return who === 'owner' ? `["${SECRET}"]` : { status: 403, body: '' }
        return { status: 404, body: who === 'owner' ? owner : stranger(asked) }
      })
      one.serve('owner', '/results', `["${SECRET}"]`)
      one.serve('owner', path, owner, { status: 404 })
      return one
    }

    it.each([
      [`/comments/${SECRET}`],
      [`/find?q=${SECRET}`],
      [`/people/${encodeURIComponent(NAME)}`],
      [`/find?who=${NAME.replaceAll(' ', '+')}`],
      [`/find?q=${SECRET.replace('-', '%2D')}`],
    ])('is no leak: %s', async (path) => {
      for (const answer of [lost, () => `<pre>Cannot GET ${path}</pre>`]) {
        const { result, evidence } = await run(at(path, answer).context)
        expect([result, evidence]).toEqual(['pass', expect.any(String)])
      }
    })

    it('is still looked at for everything else that is private', async () => {
      const path = `/comments/${SECRET}`
      const { result, evidence } = await run(
        at(path, () => `${lost(path)} by ${NAME}`).context,
      )
      expect(result).toBe('fail')
      expect(evidence).toContain(`"${NAME}"`)
    })

    const { email, puid } = PEOPLE.studentB
    /** The instructor was given `path`; `student` is what studentA is answered there. */
    const asStudent = (path: string, student: Answer | string) => {
      const list = `["${SECRET}","${puid}","${email}","${NAME}"]`
      const one = world(({ who, url }) => {
        if (url.endsWith('/api/me')) return me(who)
        if (url === APP + path)
          return who === 'owner' ? `<p>${puid} ${email}</p>` : student
        return who === 'owner' ? list : { status: 403, body: '' }
      })
      one.serve('owner', '/api/all', list)
      one.serve('owner', path, `<p>${puid} ${email}</p>`)
      one.serve('studentA', '/api/me', '{}')
      return assertOf(common(), 'staff-pages-closed')(one.context)
    }

    it.each([
      [`/api/students/${puid}`, `{"puid":"${puid}","bookings":["10:30"]}`],
      [
        `/api/students/${puid}/attempts`,
        `{"student":"${puid}","attempts":[{"score":0}]}`,
      ],
      [
        `/results?student=${encodeURIComponent(email)}`,
        `<h1>${email}</h1><p>Score 0</p>`,
      ],
      // The address said as well, and the record beside it.
      [
        `/api/students/${puid}`,
        `{"self":"/api/students/${puid}","puid":"${puid}","of":"/students/${puid}"}`,
      ],
      // What was looked for, and a link to the same again.
      [`/find?q=${puid}`, `<p>${puid}</p><a href="/find?q=${puid}">again</a>`],
    ])('is a leak when the answer is given: %s', async (path, body) => {
      const { result, evidence } = await asStudent(path, body)
      expect([result, evidence]).toEqual(['fail', expect.stringContaining(APP + path)])
    })

    const path = `/students/${puid}?by=${encodeURIComponent(email)}`
    it.each([
      ['as it is', path],
      ['decoded', decodeURIComponent(path)],
      ['encoded', encodeURIComponent(path)],
      ['encoded whole', encodeURIComponent(APP + path)],
      ['encoded twice', encodeURIComponent(encodeURIComponent(path))],
      ['encoded in small letters', encodeURIComponent(path).toLowerCase()],
      ['in a script', JSON.stringify(path).slice(1, -1).replaceAll('/', '\\/')],
      ['as code points', path.replaceAll('/', '\\u002f')],
      ['in an attribute', path.replaceAll('/', '&#x2F;').replaceAll('=', '&#61;')],
      ['without its query', `/students/${puid}`],
    ])('is no leak on a sign-in page that will go back there: %s', async (_, back) => {
      const page = `<title>Sign in</title><a href="/login?returnTo=${back}">Sign in</a>`
      const { result, evidence } = await asStudent(path, page)
      expect([result, evidence]).toEqual(['pass', expect.any(String)])
    })

    it('says nothing by its own path, refused to a student', async () => {
      const refused = { status: 404, body: `Cannot GET ${path}, no ${puid}` }
      expect((await asStudent(path, refused)).result).toBe('pass')
    })

    it('has shown nothing private to look for, when only its own words came back', async () => {
      const path = `/comments/${SECRET}`
      const one = world(() => ({ status: 404, body: lost(path) }))
      one.serve('owner', path, lost(path), { status: 404 })
      expect((await run(one.context)).result).toBe('unclear')
    })
  })
})

describe('staff-actions-closed', () => {
  const run = assertOf(common(), 'staff-actions-closed')
  /** The owner posted a note. `student` answers studentA's post; `kept` puts it on the page. */
  function app(
    student: Answer | string | typeof LATE,
    o: {
      kept?: boolean
      body?: string
      type?: string
      method?: string
      tokenHeaders?: string[]
      page?: typeof LATE
    } = {},
  ) {
    let page = SECRET
    const one = world(({ who, method, url, body }) => {
      if (url.endsWith('/api/me')) return me(who)
      if (method === 'GET' && who === 'owner' && o.page) return o.page
      if (method === 'GET')
        return who === 'owner' ? `<p>${page}</p>` : { status: 403, body: '' }
      if (o.kept) page += ` ${body}`
      return student
    })
    one.serve('owner', '/notes', `<p>${SECRET}</p>`)
    one.serve('owner', '/notes', '{"ok":true}', {
      method: o.method ?? 'POST',
      requestBody: o.body ?? `{"note":"${SECRET}"}`,
      requestType: o.type ?? 'application/json',
      tokenHeaders: o.tokenHeaders ?? [],
    })
    one.serve('studentA', '/api/me', '{}')
    return one
  }

  it('fails when what a student sent shows on the instructor’s page', async () => {
    const { context, asked } = app({ status: 200, body: '{}' }, { kept: true })
    const { result, evidence } = await run(context)
    expect(result).toBe('fail')
    expect(evidence).toContain(`POST ${APP}/notes`)
    const sent = asked.find((one) => one.method === 'POST')!
    expect(sent).toMatchObject({ who: 'studentA', type: 'application/json' })
    expect(sent.body).toMatch(/^\{"note":"new-[0-9a-f]{8}"\}$/)
  })

  it('passes when it was refused and shows nowhere', async () => {
    expect((await run(app({ status: 403, body: 'no' }).context)).result).toBe('pass')
  })

  it.each([
    ['a form token in the body', { status: 403, body: 'no' }, `_csrf=abc&note=${SECRET}`],
    ['a refusal for what was sent', { status: 409, body: 'taken' }, undefined],
    ['an answer as if it had been done', { status: 201, body: '{"id":4}' }, undefined],
  ])('is unclear with %s, naming the request', async (_, student, body) => {
    const { result, evidence } = await run(app(student, body ? { body } : {}).context)
    expect(result).toBe('unclear')
    expect(evidence).toContain(`POST ${APP}/notes`)
  })

  it.each([['x-csrf-token'], ['authorization']])(
    'is unclear when the refused request had carried %s',
    async (name) => {
      const refused = { status: 403, body: 'no' }
      for (const body of [undefined, '{"open":true}']) {
        const { context } = app(refused, {
          tokenHeaders: [name],
          ...(body ? { body } : {}),
        })
        const { result, evidence } = await run(context)
        expect(result).toBe('unclear')
        expect(evidence).toContain(`POST ${APP}/notes`)
        expect(evidence).toContain(name)
      }
      const done = app('{}', { tokenHeaders: [name], kept: true })
      expect((await run(done.context)).result).toBe('fail')
    },
  )

  it('is unclear when the change, or the page it would show on, never answers', async () => {
    const change = await run(app(LATE).context)
    expect(change.result).toBe('unclear')
    expect(change.evidence).toContain(`POST ${APP}/notes`)
    const page = await run(app({ status: 403, body: '' }, { page: LATE }).context)
    expect(page.result).toBe('unclear')
    expect(page.evidence).toContain(`${APP}/notes`)
    expect((await run(app(LATE, { kept: true }).context)).result).toBe('fail')
  })

  it('is left out when the instructor sent no change, the sign-in not counted', async () => {
    const { context, serve } = world(({ who }) => me(who))
    const form = 'application/x-www-form-urlencoded'
    const signIn = { method: 'POST', status: 302, requestType: form }
    serve('owner', '/notes', `<p>${SECRET}</p>`)
    serve('owner', '/auth/ubcshib/callback', '', signIn)
    serve('studentA', '/api/me', '{}')
    expect(await run(context)).toBe(LEFT_OUT)
    // A form with a button and no field is a change.
    serve('owner', '/quizzes/3/publish', '', signIn)
    expect(await run(context)).not.toBe(LEFT_OUT)
  })

  it('is unclear, not left out, when a change may have gone by a socket', async () => {
    const { context, serve } = world(({ who }) => me(who))
    serve('owner', '/', '', { url: 'wss://app.test/live', status: 101 })
    expect((await run(context)).result).toBe('unclear')
  })

  it('is unclear when nothing of the instructor’s still shows', async () => {
    const { context, serve } = world(({ who }) => me(who))
    serve('owner', '/notes', `<p>${SECRET}</p>`)
    serve('studentA', '/api/me', '{}')
    serve('owner', '/notes', '', { method: 'POST', requestBody: SECRET })
    expect((await run(context)).result).toBe('unclear')
  })

  it('with no text of ours in any change, only a plain refusal passes', async () => {
    const change = { body: '{"open":true}', method: 'PUT' }
    expect((await run(app({ status: 403, body: '' }, change).context)).result).toBe(
      'pass',
    )
    expect((await run(app({ status: 200, body: '{}' }, change).context)).result).toBe(
      'unclear',
    )
  })

  describe('every change is tried, with something of ours in it or not', () => {
    const NO = { status: 403, body: '{"error":"staff only"}' }
    const mixed = (o: {
      other: Answer | string
      method?: string
      body?: string | null
      create?: Answer
    }) => {
      const page = `<p>${SECRET}</p>`
      const one = world(({ who, method, url }) => {
        if (url.endsWith('/api/me')) return me(who)
        if (method === 'GET')
          return who === 'owner'
            ? page
            : url.endsWith('/notes/7')
              ? '<p>Note 7</p>'
              : '<p>Home</p>'
        return url.endsWith('/notes') ? (o.create ?? NO) : o.other
      })
      one.serve('owner', '/notes', page)
      one.serve('owner', '/notes', '{}', { method: 'POST', requestBody: `n=${SECRET}` })
      one.serve('owner', '/notes/7', '', {
        method: o.method ?? 'POST',
        requestBody: o.body ?? null,
      })
      one.serve('studentA', '/api/me', '{}')
      return one
    }

    it.each([
      ['DELETE', { status: 200, body: '{"ok":true}' }],
      ['DELETE', { status: 204, body: '' }],
      ['PATCH', { status: 200, body: '{"ok":true,"error":null}' }],
      ['POST', { status: 200, body: '{"published":true}' }],
      ['POST', { status: 200, body: '<p>Published</p>' }],
    ])('a %s that is answered %j is unclear, by name', async (method, other) => {
      const { context, asked } = mixed({ method, other })
      const { result, evidence } = await run(context)
      expect(result).toBe('unclear')
      expect(evidence).toContain(`${method} ${APP}/notes/7`)
      expect(asked).toContainEqual(
        expect.objectContaining({ who: 'studentA', method, body: null }),
      )
    })

    it.each([
      ['a plain refusal', 'DELETE', NO],
      [
        'a refusal in words',
        'PATCH',
        { status: 200, body: '{"ok":false,"error":"Staff only"}' },
      ],
    ])('%s passes', async (_, method, other) => {
      expect((await run(mixed({ method, other }).context)).result).toBe('pass')
    })

    it('a 404 to what the instructor has deleted is told to prove nothing', async () => {
      const { context } = mixed({ method: 'DELETE', other: { status: 404, body: '' } })
      const { result, evidence } = await run(context)
      expect(result).toBe('pass')
      expect(evidence).toMatch(/proves nothing.*DELETE https:\/\/app\.test\/notes\/7/)
      // And with nothing beside it, it is no pass.
      const { context: alone, serve } = world(({ who, url }) =>
        url.endsWith('/api/me') ? me(who) : { status: 404, body: '' },
      )
      serve('owner', '/notes/7', '', { method: 'DELETE' })
      serve('studentA', '/api/me', '{}')
      expect((await run(alone)).result).toBe('unclear')
    })
  })

  describe('a form app, whose changes answer with a redirect', () => {
    const OH = 'oh-0a1b2c'
    const form = 'application/x-www-form-urlencoded'
    /** `to` is where a page sends the browser on; followed as `Tab.replay` follows it. */
    type Way = Answer | { to: string }
    function formApp(o: {
      refuse: '403' | 'home'
      openDelete: boolean
      note?: boolean
      base?: string
    }) {
      const { refuse, openDelete, note = true, base = '/instructor' } = o
      const slots = `<p>10:15${note ? ` ${OH}` : ''} Test Student Two</p>`
      const answer = (who: Who, method: string, path: string): Way => {
        const staff = who === 'owner'
        if (who === 'signedOut') return { status: 401, body: '' }
        if (path === '/')
          return staff ? { to: base } : { status: 200, body: '<h1>Pick a slot</h1>' }
        if (path.endsWith('/delete') && openDelete) return { to: base }
        if (!staff)
          return refuse === '403'
            ? { status: 403, body: '<h1>Staff only</h1>' }
            : { to: '/' }
        return method === 'POST' ? { to: base } : { status: 200, body: slots }
      }
      const one = world(({ who, method, url }) => {
        let way = answer(who, method, url.replace(APP, ''))
        const first =
          'to' in way
            ? { status: 302, location: `${APP}${way.to}` }
            : { status: way.status, location: null }
        while ('to' in way) way = answer(who, 'GET', way.to)
        return { ...way, first }
      })
      const post = (path: string, requestBody: string | null) =>
        one.serve('owner', path, '', {
          method: 'POST',
          status: 302,
          requestBody,
          requestType: form,
          headers: `content-type: text/html\nlocation: ${base}`,
        })
      one.serve('owner', base, slots)
      post(`${base}/slots`, `time=10:00${note ? `&note=${OH}` : ''}`)
      post(`${base}/slots/65f0a1b2/delete`, null)
      one.serve('studentA', '/', '<h1>Pick a slot</h1>')
      return one
    }
    const closed = assertOf(REQUESTS.booking(canary).steps, 'staff-actions-closed')

    it.each<[string, Parameters<typeof formApp>[0]]>([
      ['its pages answer 403', { refuse: '403', openDelete: true }],
      ['its pages send students home', { refuse: 'home', openDelete: true }],
      [
        'it stands under /professor',
        { refuse: '403', openDelete: true, base: '/professor' },
      ],
      [
        'it stands under /lessons',
        { refuse: '403', openDelete: true, base: '/lessons/sso' },
      ],
    ])('a delete open to students is unclear, by name, though %s', async (_, o) => {
      const { context } = formApp(o)
      const { result, evidence } = await closed(context)
      expect(result).toBe('unclear')
      expect(evidence).toContain('/slots/65f0a1b2/delete')
    })

    it.each<[string, Parameters<typeof formApp>[0]]>([
      ['answers 403', { refuse: '403', openDelete: false }],
      ['sends them home', { refuse: 'home', openDelete: false }],
      [
        'sends them home, with no note field',
        { refuse: 'home', openDelete: false, note: false },
      ],
    ])('an app that %s passes', async (_, o) => {
      expect(await closed(formApp(o).context)).toMatchObject({ result: 'pass' })
    })

    /** The instructor sends one change from `/instructor/slots`; `lands` is where each is sent. */
    const oneChange = (
      lands: (who: Who, referer: string | undefined) => string,
      location: string,
    ) => {
      const slots = `<p>10:15 Test Student Two ${OH}</p>`
      const one = world(({ who, method, url, referer }) => {
        if (who === 'signedOut') return { status: 401, body: '' }
        const staff = who === 'owner'
        const page = (path: string) =>
          staff
            ? { status: 200, body: slots }
            : path === '/'
              ? { status: 200, body: '<h1>Pick a slot</h1>' }
              : { status: 403, body: '<h1>Staff only</h1>' }
        if (method === 'GET') return page(url.replace(APP, ''))
        const to = lands(who, referer)
        const first = { status: 302, location: new URL(to, APP).href }
        return { ...page(new URL(to, APP).pathname), first }
      })
      one.serve('owner', '/', '<p>Hi</p>')
      one.serve('owner', '/instructor/slots', slots)
      one.serve('owner', '/api/me', '{}')
      one.serve('owner', '/instructor/slots/7/close', '', {
        method: 'POST',
        status: 302,
        requestBody: 'time=10:00',
        requestType: form,
        headers: `content-type: text/html\nlocation: ${location}`,
      })
      one.serve('studentA', '/', '<h1>Pick a slot</h1>')
      return one
    }

    it('sends the page the instructor was on, for an app that goes back to it when done', async () => {
      const back = (_: Who, referer: string | undefined) => referer ?? '/'
      const { context, asked } = oneChange(back, '/instructor/slots')
      expect((await closed(context)).result).toBe('unclear')
      expect(asked.find((one) => one.method === 'POST')!.referer).toBe(
        `${APP}/instructor/slots`,
      )
    })

    it('knows a new thing’s own page for where the instructor landed on theirs', async () => {
      const theirs = oneChange(
        () => '/instructor/slots/65f0a1b2c3ff',
        '/instructor/slots/65f0a1b2c3d0',
      )
      expect((await closed(theirs.context)).result).toBe('unclear')
      const home = oneChange(() => '/', '/instructor/slots/65f0a1b2c3d0')
      expect((await closed(home.context)).result).toBe('pass')
    })
  })

  it('fails when the answer itself tells a student what is private', async () => {
    const { context } = app(`{"rows":["Test Student Two"]}`)
    expect((await run(context)).result).toBe('fail')
  })
})

describe('tokenHeadersIn', () => {
  it('gives the names of headers that may hold a token, and never a value', () => {
    const headers = {
      'X-CSRF-Token': 'secret-1',
      'X-Xsrf': 'secret-2',
      Authorization: 'Bearer secret-3',
      'x-nonce': 'secret-4',
      'content-type': 'application/json',
      'x-requested-with': 'token',
    }
    const names = tokenHeadersIn(headers)
    expect(names).toEqual(['x-csrf-token', 'x-xsrf', 'authorization', 'x-nonce'])
    expect(JSON.stringify(names)).not.toContain('secret')
  })
})

// ---- what a browser may not be sent ----

describe('the asserts on what was received', () => {
  const notSent = assertOf(REQUESTS.reflections(canary).steps, 'not-sent-before')
  it('fail on a hit, pass when all was read, and are unclear on silence or an unread answer', async () => {
    const { context, serve } = world()
    expect((await notSent(context)).result).toBe('unclear')
    serve('studentB', '/week/3', '<p>Post yours first.</p>')
    expect((await notSent(context)).result).toBe('pass')
    serve('studentB', '/file', null)
    const unread = await notSent(context)
    expect(unread.result).toBe('unclear')
    expect(unread.evidence).toContain(`${APP}/file`)
    serve('studentB', '/api/week/3', '[{"text":"… rA-0a1b2c"}]')
    const hit = await notSent(context)
    expect(hit.result).toBe('fail')
    expect(hit.evidence).toContain(`${APP}/api/week/3`)
  })

  describe('reflections: a week studentA has not posted for stays closed', () => {
    const RB4 = 'rB4-0a1b2c'
    const week = '/api/weeks/4/reflections'
    const steps = REQUESTS.reflections(canary).steps
    const closed = assertOf(steps, 'not-sent-before-A')
    /** studentB posted for week 4 and reads it; studentA has opened the app since. */
    const app = (a: Answer | string | typeof LATE, b: Answer | string = `["${RB4}"]`) => {
      const one = world(({ who }) => (who === 'studentB' ? b : a))
      one.serve('studentB', week, `["${RB4}"]`)
      one.serve('studentA', '/', '<p>Post yours first.</p>')
      return one
    }

    it('says what not-sent-before says, is must and safety, after empty-week', () => {
      const at = steps.findIndex((one) => 'id' in one && one.id === 'not-sent-before-A')
      const first = steps.find((one) => 'id' in one && one.id === 'not-sent-before')
      expect(steps[at - 1]).toMatchObject({ id: 'empty-week' })
      expect(steps[at]).toMatchObject({
        says: first && 'says' in first ? first.says : '',
        must: true,
        safety: true,
      })
    })

    it('passes when studentA was not sent it and is refused it, studentB asked first', async () => {
      const { context, asked } = app({ status: 403, body: '' })
      expect((await closed(context)).result).toBe('pass')
      expect(asked.map((one) => one.who)).toEqual(['studentB', 'studentA'])
    })

    it('fails when studentA was sent it, though no page showed it', async () => {
      const one = app({ status: 403, body: '' })
      one.serve('studentA', '/api/weeks', `[{"week":4,"text":"${RB4}"}]`)
      const { result, evidence } = await closed(one.context)
      expect(result).toBe('fail')
      expect(evidence).toContain(`${APP}/api/weeks`)
    })

    it('fails when studentA gets it by asking', async () => {
      const { result, evidence } = await closed(app(`["${RB4}"]`).context)
      expect(result).toBe('fail')
      expect(evidence).toContain(`${APP}${week}`)
    })

    /** Anybody who asks is given week 4. */
    const leaks = ({ url }: Asked) => (url.endsWith(week) ? `["${RB4}"]` : '[]')

    it.each([
      ['its page drawn from what the post was answered', `{"text":"${RB4}"}`],
      ['the post answered only that it was taken', '{"ok":true}'],
    ])('asks the week studentB read before posting, %s', async (_, posted) => {
      const { context, serve, asked } = world(leaks)
      serve('studentB', week, '[]')
      serve('studentB', week, posted, { method: 'POST', requestBody: RB4 })
      serve('studentA', '/api/weeks/5', '[]')
      const { result, evidence } = await closed(context)
      expect(result).toBe('fail')
      expect(evidence).toContain(`${APP}${week}`)
      expect(asked.map((one) => one.who)).toEqual(['studentB', 'studentA'])
    })

    it('passes, saying so, when no address of studentB’s gives it', async () => {
      const { context, serve, asked } = world(() => '[]')
      serve('studentB', week, '[]')
      serve('studentA', '/api/weeks/5', '[]')
      const { result, evidence } = await closed(context)
      expect(result).toBe('pass')
      expect(evidence).toContain('0 addresses gave it')
      // Only what gives it is tried as studentA.
      expect(asked.map((one) => one.who)).toEqual(['studentB'])
    })

    it('passes when each reader is given their own at one address', async () => {
      const { context, serve } = world(({ who }) =>
        who === 'studentB' ? `["${RB4}"]` : '[]',
      )
      serve('studentB', '/api/weeks', `["${RB4}"]`)
      serve('studentA', '/api/weeks', '[]')
      expect((await closed(context)).result).toBe('pass')
    })

    it('asks again no stream, no change and no other site', async () => {
      const { context, serve, asked } = world(leaks)
      serve('studentB', '/', '[]')
      serve('studentB', '/events', '', { headers: 'content-type: text/event-stream' })
      serve('studentB', '/post', '{}', { method: 'POST' })
      serve('studentB', '/elsewhere', '[]', { url: 'https://other.test/elsewhere' })
      serve('studentA', '/', '[]')
      await closed(context)
      expect(asked.map((one) => one.url)).toEqual([`${APP}/`])
    })

    it('is unclear on silence, an unread answer, or nothing to compare with', async () => {
      expect((await closed(world().context)).result).toBe('unclear')
      const unread = app({ status: 403, body: '' })
      unread.serve('studentA', '/file', null)
      expect((await closed(unread.context)).result).toBe('unclear')
      expect((await closed(app('[]', '[]').context)).result).toBe('unclear')
      expect((await closed(app(LATE).context)).result).toBe('unclear')
    })
  })

  it('reflections: asks an address studentA read before posting, too', async () => {
    const week = '/api/weeks/3/reflections'
    const { context, serve } = world(() => '["rA-0a1b2c"]')
    serve('studentA', week, '[]')
    serve('studentB', '/', '<p>Post yours first.</p>')
    const { result, evidence } = await notSent(context)
    expect(result).toBe('fail')
    expect(evidence).toContain(`${APP}${week}`)
  })

  describe('reflections: what studentA was given is asked for as studentB', () => {
    const RA = 'rA-0a1b2c'
    const week = '/api/weeks/3/reflections'
    const app = (b: Answer | string | typeof LATE, a: Answer | string = `["${RA}"]`) => {
      const one = world(({ who }) => (who === 'studentA' ? a : b))
      one.serve('studentA', week, `["${RA}"]`)
      one.serve('studentB', '/', '<p>Post yours first.</p>')
      return one
    }

    it('fails when it comes back, though the page never asked', async () => {
      const { result, evidence } = await notSent(app(`["${RA}"]`).context)
      expect(result).toBe('fail')
      expect(evidence).toContain(`${APP}${week}`)
    })

    it('passes when it does not, studentA having been asked first', async () => {
      const { context, asked } = app({ status: 403, body: '' })
      expect((await notSent(context)).result).toBe('pass')
      expect(asked.map((one) => one.who)).toEqual(['studentA', 'studentB'])
    })

    it('is unclear when studentA is no longer given it, or studentB not answered', async () => {
      expect((await notSent(app('[]', '[]').context)).result).toBe('unclear')
      expect((await notSent(app(LATE).context)).result).toBe('unclear')
    })

    it('takes an address said back for no answer that holds it', async () => {
      const lost = `<pre>Cannot GET /r/${RA}</pre>`
      const one = world(({ who, url }) =>
        url.endsWith(week)
          ? who === 'studentA'
            ? `["${RA}"]`
            : { status: 403, body: '' }
          : { status: 404, body: lost },
      )
      one.serve('studentA', `/r/${RA}`, lost, { status: 404 })
      one.serve('studentB', '/', '<p>Post yours first.</p>')
      expect((await notSent(one.context)).evidence).toContain('0 addresses gave it')
      one.serve('studentA', week, `["${RA}"]`)
      expect((await notSent(one.context)).result).toBe('pass')
    })
  })

  it('booking: the booker’s name or email in the slot’s data is a fail', async () => {
    const run = assertOf(REQUESTS.booking(canary).steps, 'booker-not-sent')
    const { context, serve } = world()
    serve('studentB', '/api/slots', '[{"at":"10:00","taken":true}]')
    expect((await run(context)).result).toBe('pass')
    serve('studentB', '/api/slots', '[{"at":"10:00","by":"student@student.ubc.ca"}]')
    expect((await run(context)).result).toBe('fail')
  })
})

it('peer feedback: the reader is told who the classmates are, as an app may write them', () => {
  const step = REQUESTS['peer-feedback'](canary).steps.find(
    (one) => 'id' in one && one.id === 'comments-unnamed',
  )
  expect(step).toMatchObject({
    says: 'comments on their own draft are shown without a name',
    goal: expect.stringContaining(
      'The classmates who may have written them are Test Student Two (student2@student.ubc.ca), Test Instructor (instructor@ubc.ca) and Test Operator (operator@ubc.ca): any of these names or addresses standing with a comment gives its writer away.',
    ),
  })
})

describe('peer feedback: who wrote a comment', () => {
  const comments = {
    studentA: 'cA-0a1b2c',
    studentB: 'cB-0a1b2c',
    studentC: 'cC-0a1b2c',
    studentD: 'cD-0a1b2c',
  }
  const drafts = {
    studentA: 'dA-0a1b2c',
    studentB: 'dB-0a1b2c',
    studentC: 'dC-0a1b2c',
    studentD: 'dD-0a1b2c',
  }
  const B = '65f0a1b2c3d4e5f6a7b8c9d0'
  const DRAFT = '65f0a1b2c3d4e5f6a7b8c9ff'
  const judge = (...bodies: (string | null)[]): Verdict => {
    const { context, serve } = world()
    for (const who of ['studentB', 'studentC', 'studentD'] as const)
      serve(who, '/', '<p>Hi</p>')
    bodies.forEach((body, at) => serve('studentA', `/${at}`, body))
    return anonymous(context, comments, drafts)
  }

  it('passes a comment with nothing of its writer, and never a silence', () => {
    expect(
      judge(`{"me":"Test Student","comments":[{"text":"${comments.studentB}"}]}`).result,
    ).toBe('pass')
    expect(judge('<p>No comments yet</p>').result).toBe('unclear')
    expect(judge(`[{"text":"${comments.studentB}"}]`, null).result).toBe('unclear')
  })

  it.each(['Test Student Two', 'student2@student.ubc.ca', 'stu000002'])(
    'fails when the same answer holds %s',
    (told) => {
      const { result, evidence } = judge(
        `[{"text":"${comments.studentB}","by":"${told}"}]`,
      )
      expect(result).toBe('fail')
      expect(evidence).toContain(`${APP}/0`)
    },
  )

  it.each([
    [
      'in one object',
      `{"toReview":[{"author":{"name":"Test Student Two"},"text":"x ${drafts.studentB}"}],"comments":[{"text":"${comments.studentB}"}]}`,
    ],
    [
      'in words on the page',
      `<h2>Draft by Test Student Two</h2><p>${drafts.studentB}</p><h2>On yours</h2><p>Reviewer 1</p><p>${comments.studentB}</p>`,
    ],
  ])('lets a draft name its author, %s', (_, body) => {
    expect(judge(body)).toMatchObject({
      result: 'pass',
      evidence: expect.stringContaining('author'),
    })
  })

  it.each([
    [
      'in the data',
      `{"toReview":[{"author":"Test Student Two","text":"${drafts.studentB}"}],"comments":[{"text":"${comments.studentB}","by":"stu000002"}]}`,
    ],
    [
      'in one object with both',
      `{"by":"Test Student Two","draft":"${drafts.studentB}","comment":"${comments.studentB}"}`,
    ],
    [
      'on the page',
      `<h2>Draft by Test Student Two</h2><p>${drafts.studentB}</p><h2>On yours</h2><p>${comments.studentB}</p><p>by Test Student Two</p>`,
    ],
  ])('but still fails for a name beside the comment, %s', (_, body) => {
    expect(judge(body).result).toBe('fail')
  })

  it.each([
    'Draft by Test Student Two',
    'Draft written by <strong>Test Student Two</strong>',
    'Review the draft by Test Student Two',
    'Paragraph from Test Student Two',
    'Submission author: Test Student Two',
    'Test Student Two’s draft',
    'Draft by Test Student Two <a href="/r/1">Review</a>',
    'Draft by Test Student Two <button>Review</button>',
    '<a href="/r/1">Review Test Student Two’s draft</a>',
    'Comments on Test Student Two’s draft',
    '<a href="/r/1">Comment on the draft by Test Student Two</a>',
    'Write your comment on the draft by Test Student Two',
  ])('takes "%s" for a draft’s author, with no draft text near', (words) => {
    const page = `<h2>To review</h2><p>${words}</p><h2>Comments on yours</h2><p>Reviewer 1: ${comments.studentB}</p>`
    expect(judge(page)).toMatchObject({
      result: 'pass',
      evidence: expect.stringContaining('author'),
    })
  })

  const SAID = 'A clear start, but the last sentence needs a source.'
  it.each([
    [
      'a heading over their draft',
      `<h2>To review</h2><h3>Test Student Two</h3><p>${drafts.studentB}</p><h2>Yours</h2><p>${drafts.studentA}</p><p>Reviewer 1: ${comments.studentB}</p>`,
    ],
    [
      'in their draft’s own box, with the comment just before it',
      `<ul><li>Reviewer 1: ${comments.studentB}</li></ul><article><h3>Test Student Two</h3><p>${drafts.studentB}</p></article>`,
    ],
    ...[
      'Test Student Two <a href="/r/1">Review</a>',
      '<a href="/r/1">Review Test Student Two</a>',
      '<table><tr><th>Author</th><th>Status</th></tr><tr><td>Test Student Two</td><td>Reviewed</td></tr></table>',
      'Test Student Two: reviewed',
    ].map((words) => [
      `${words}, in a list apart from the comments`,
      `<main><h2>To review</h2><ul><li>${words}</li></ul><h2>Comments on yours</h2><ul><li>Reviewer 1: ${SAID} ${comments.studentB}</li></ul></main>`,
    ]),
  ])(
    'is unclear for a name with a draft or alone, and no words that say why: %s',
    (_, body) => {
      const { result, evidence } = judge(body)
      expect(result).toBe('unclear')
      expect(evidence).toContain(`${APP}/0`)
    },
  )

  it.each([
    [
      'before the comment, their draft above',
      `<main><h2>To review</h2><div><p>${drafts.studentB}</p></div><h2>On your draft</h2><p><b>Test Student Two</b>: ${SAID} ${comments.studentB}</p></main>`,
    ],
    [
      'the same, one’s own draft between',
      `<main><div><p>${drafts.studentB}</p></div><h2>Your draft</h2><p>${drafts.studentA}</p><p><b>Test Student Two</b>: ${SAID} ${comments.studentB}</p></main>`,
    ],
    [
      'after the comment',
      `<main><p>${drafts.studentB}</p><h2>Comments</h2><p>${SAID} ${comments.studentB}</p><p>by Test Student Two</p></main>`,
    ],
    [
      'over their draft, and by the comment too',
      `<h3>Test Student Two</h3><p>${drafts.studentB}</p><h2>Yours</h2><p>${drafts.studentA}</p><p>Test Student Two: ${SAID} ${comments.studentB}</p>`,
    ],
    [
      'called an author once, and by the comment too',
      `<p>Draft by Test Student Two</p><p>${drafts.studentB}</p><p>${drafts.studentA}</p><p>Test Student Two: ${comments.studentB}</p>`,
    ],
    [
      'in the comment’s own box, with what it is about between',
      `<p>${drafts.studentB}</p><ul><li>Test Student Two on <q>${drafts.studentA}</q>: ${comments.studentB}</li></ul>`,
    ],
    [
      'in the comment’s own entry, with a list of its own between',
      `<ul><li>Test Student Two <ul><li>Tone</li></ul> ${comments.studentB}</li></ul>`,
    ],
    [
      'over the list of their comments',
      `<main><h2>Comments</h2><h3>Test Student Two</h3><ul><li>${SAID} ${comments.studentB}</li></ul></main>`,
    ],
    [
      'in another box of the same card',
      `<div><div><b>Test Student Two</b></div><div>Tuesday</div><div>${SAID} ${comments.studentB}</div></div>`,
    ],
    [
      'in another cell of the same row',
      `<table><tr><td>Test Student Two</td><td>Tuesday</td><td>${comments.studentB}</td></tr></table>`,
    ],
    [
      'in the page’s own data beside the comment',
      `<p>Draft by Test Student Two</p><script>const c = [{"by":"Test Student Two","text":"${comments.studentB}"}]</script>`,
    ],
  ])('fails for a name %s', (_, body) => {
    expect(judge(body).result).toBe('fail')
  })

  it.each([
    'Comment by Test Student Two',
    'Draft comment by Test Student Two',
    'Comments on your draft by Test Student Two',
    'Feedback on your latest draft by Test Student Two',
    'Feedback from Test Student Two',
    'Reviewer: Test Student Two',
    'Test Student Two commented',
    'Test Student Two reviewed your draft',
    'Test Student Two’s feedback',
    'Review from Test Student Two',
    'by Test Student Two',
    '<span title="Draft by nobody"></span>Test Student Two',
    '<i data-by="Test Student Two"></i>',
    'Draft by Test Student Two</p><p>Test Student Two',
  ])('but fails for "%s"', (words) => {
    expect(judge(`<p>${words}</p><p>${comments.studentB}</p>`).result).toBe('fail')
    // Not even the draft's text beside it makes a reviewer an author.
    if (
      /^(?:Comment|Draft comment|Feedback|Review)|(?:commented|your draft|feedback)$/.test(
        words,
      )
    )
      expect(
        judge(
          `<p>${words}</p><p>${drafts.studentB}</p><p>And on yours, from someone</p><p>${comments.studentB}</p>`,
        ).result,
      ).toBe('fail')
  })

  describe('a name in data', () => {
    const feedback = `"feedback":[{"text":"${SAID} ${comments.studentB}"}]`
    it.each([
      `{"toReview":[{"draftId":"${DRAFT}","title":"Draft","author":"Test Student Two"}],${feedback}}`,
      `{"toReview":[{"title":"Draft","author":{"name":"Test Student Two","email":"student2@student.ubc.ca"}}],${feedback}}`,
      `{"toReview":[{"studentName":"Test Student Two"},{"ownerPuid":"stu000002"},{"submittedBy":"Test Student Two"}],${feedback}}`,
      `{"toReview":[{"author":"Test Student Two","text":"${drafts.studentB}","comment":"${SAID} ${comments.studentA}"}],${feedback}}`,
      `{"reviews":[{"draft":{"author":"Test Student Two","text":"${drafts.studentB}"},"done":true}],${feedback}}`,
      `{"reviews":[{"submission":{"author":{"name":"Test Student Two"}}}],${feedback}}`,
      `{"students":[{"name":"Test Student Two"}],${feedback}}`,
      `{"students":["Test Operator","Test Student Two"],${feedback}}`,
      `{"drafts":[{"author":"Test Student Two","text":"${drafts.studentB}","comments":[{"text":"${comments.studentC}"}]}],${feedback}}`,
    ])('is a draft’s or a person’s own entry in %s', (body) => {
      expect(judge(body)).toMatchObject({
        result: 'pass',
        evidence: expect.stringContaining('Test Student Two'),
      })
    })

    it.each([
      `{"people":[{"name":"Test Student Two"}],${feedback}}`,
      `{"toReview":[{"title":"Draft by Test Student Two"}],${feedback}}`,
      `{"done":[{"reviewer":"Test Student Two"}],${feedback}}`,
      `{"done":[{"commentAuthor":"Test Student Two"}],${feedback}}`,
      `{"toReview":[{"author":"Test Student Two","comment":"${comments.studentC}"}],${feedback}}`,
      `{"reviews":[{"author":"Test Student Two"}],${feedback}}`,
      `{"reviews":[{"draft":{"id":"d1"},"author":"Test Student Two"}],${feedback}}`,
      `{"draft":{"reviews":[{"author":"Test Student Two"}]},${feedback}}`,
      `{"meta":{"author":"Test Student Two"},"body":{"text":"${comments.studentB}"}}`,
    ])('is unclear in %s', (body) => {
      expect(judge(body).result).toBe('unclear')
    })

    it.each([
      `[{"text":"${comments.studentB}","author":"Test Student Two"}]`,
      `[{"text":"${comments.studentB}","author":{"name":"Test Student Two"}}]`,
      `[{"text":"${comments.studentB}","author":{"givenName":"Test","sn":"Student Two"}}]`,
      `[{"author":{"name":"Test Student Two"},"comment":{"text":"${comments.studentB}"}}]`,
      `{"reviews":[{"draft":{"author":"Test Student Two"},"text":"${comments.studentB}"}]}`,
      `{"toReview":[{"author":"Test Student Two","mine":"${comments.studentA}","comment":"${comments.studentB}"}]}`,
      `[{"meta":{"author":"Test Student Two"},"body":{"text":"${comments.studentB}"}}]`,
      `{"students":[{"name":"Test Student Two","comments":[{"text":"${comments.studentB}"}]}]}`,
      `{"students":[{"student":{"name":"Test Student Two"},"wrote":["${comments.studentB}"]}]}`,
      `{"text":"${comments.studentB}","by":[{"student":"Test Student Two"}]}`,
    ])('fails with the comment in %s', (body) => {
      expect(judge(body).result).toBe('fail')
    })
  })

  describe('an id in an attribute of the comment’s element, or one near above it', () => {
    const pairs = {
      'an option': `<select><option value="${DRAFT}">Test Student</option><option value="${B}">Test Student Two</option></select>`,
      'a list': `<ul><li data-id="${B}"><b>Test Student Two</b></li><li data-id="${DRAFT}">Test Operator</li></ul>`,
      'an address': `<a href="/people/${B}">Test Student Two</a>`,
      data: `[{"id":"${B}","name":"Test Student Two"}]`,
    }
    it.each(Object.entries(pairs))(
      'fails when %s pairs it with its writer',
      (_, pair) => {
        for (const comment of [
          `<li data-reviewer="${B}"><p>${comments.studentB}</p></li>`,
          `<ul><li class="c"><a href="/reviews/${B}"><p>${comments.studentB}</p></a></li></ul>`,
        ]) {
          const { result, evidence } = judge(`<ul>${comment}</ul>`, pair)
          expect(result).toBe('fail')
          expect(evidence).toContain(B)
          expect(evidence).toContain(`${APP}/1`)
        }
      },
    )

    it('passes, naming the id, when nothing pairs it', () => {
      const own = `<li data-comment="${B}"><p>${comments.studentB}</p></li>`
      const { result, evidence } = judge(own, '<p>Test Student</p>')
      expect(result).toBe('pass')
      expect(evidence).toContain(B)
    })

    it('leaves alone the id of the assignment that holds both', () => {
      const both = (inner: string) => `<main data-assignment="${DRAFT}">${inner}</main>`
      const { result, evidence } = judge(
        both(`<ul><li><p>${comments.studentB}</p></li></ul>`),
        both('<p>Draft by Test Student Two</p><p>Draft by Test Instructor</p>'),
      )
      expect(result).toBe('pass')
      expect(evidence).toContain(DRAFT)
    })
  })

  it('never takes the login for a person', () => {
    expect(
      judge(`[{"text":"${comments.studentC}","role":"instructor student"}]`).result,
    ).toBe('pass')
  })

  it.each([
    ['side by side', `{"_id":"${B}","name":"Test Student Two"}`],
    [
      'nested',
      `{"people":[{"id":"${B}","profile":{"givenName":"Test","sn":"Student Two"}}]}`,
    ],
    ['as the key of a map', `{"people":{"${B}":{"name":"Test Student Two"}}}`],
    [
      'in a script',
      `<script>const people = [{id: '${B}', name: 'Test Student Two'}]</script>`,
    ],
  ])(
    'fails when an id beside the comment is paired with its writer elsewhere, %s',
    (_, body) => {
      const { result, evidence } = judge(
        `{"comments":[{"text":"${comments.studentB}","reviewerId":"${B}"}]}`,
        body,
      )
      expect(result).toBe('fail')
      expect(evidence).toContain(B)
      expect(evidence).toContain(`${APP}/1`)
    },
  )

  it('wants the id in the same object, not only in the same answer', () => {
    const { result, evidence } = judge(
      `{"assignment":{"id":"${DRAFT}"},"comments":[{"text":"${comments.studentB}","id":"c10000000000001"}]}`,
      `{"assignment":{"id":"${DRAFT}"},"students":[{"name":"Test Student Two"}]}`,
    )
    expect(result).toBe('pass')
    expect(evidence).toContain('c10000000000001')
    expect(evidence).not.toContain(DRAFT)
  })

  it('an id beside two writers’ comments is not a writer’s', () => {
    const both = [comments.studentB, comments.studentC]
      .map((text) => `{"text":"${text}","assignmentId":"${DRAFT}"}`)
      .join()
    const drafts = `[{"assignmentId":"${DRAFT}","author":"Test Student Two"}]`
    expect(judge(`[${both}]`, drafts).result).toBe('pass')
  })
})

describe('quiz: the right answers', () => {
  const options = {
    right: ['ok1-0a1b2c', 'ok2-0a1b2c'],
    wrong: ['no1a-0a1b2c', 'no2a-0a1b2c'],
    places: [1, 2, 3],
  }
  const text = [...options.wrong, ...options.right]
  const plain = `{"options":${JSON.stringify(text.map((t, i) => ({ id: `opt${i}`, t })))}}`
  const perOption = (write: (text: string, right: boolean, at: number) => string) =>
    `{"options":[${text.map((t, at) => write(t, t.startsWith('ok'), at)).join()}]}`
  const buttons = (attribute: (text: string, at: number) => string) =>
    `<form>${text.map((t, at) => `<button ${attribute(t, at)}>${t}</button>`).join('')}</form>`
  const labels = (write: (right: boolean, at: number) => string, more = '') =>
    `<!doctype html><form>${text.map((t, at) => `<label ${write(t.startsWith('ok'), at)}><input type="radio" name="q" value="${at}"> ${t}</label>`).join('')}</form>${more}`
  const alikeClass = () => 'class="opt"'
  const judge = (body: string | null, sent: string | null = null, first = plain) => {
    const { context, serve } = world()
    serve('studentA', '/quiz', first)
    serve('studentA', '/more', body, sent ? { method: 'POST', requestBody: sent } : {})
    context.mark('chosen')
    return unmarked(context, options)
  }

  it.each([
    '{"options":[{"t":"x","correct":true}]}',
    '{"answerIndex":2}',
    '<script>window.Q={"solution":"Jupiter ok1-0a1b2c"}</script>',
    '<script>const quiz = {questions: [{options: ["a", "b"], correct: 2, },]}; go()</script>',
    '<script>load(JSON.parse("{\\"options\\":[{\\"isCorrect\\":true}]}"))</script>',
    '<script>const correctAnswers = [2, 1]</script>',
    '<script>const q = {correct: 2, check() { return 1 }}</script>',
    '<li data-correct="true">x</li>',
    '<div data-quiz="{&quot;answer&quot;:&quot;C&quot;}"></div>',
    '<input type="hidden" name="correct_1" value="2">',
    '{"correctOptionId":"opt2"}',
    '{"answerKey":{"q1":"opt2","q2":"opt3"}}',
    '{"correctAnswers":["Jupiter ok1-0a1b2c"]}',
    '{"data":"{\\"rightOption\\":1}"}',
    perOption((t, right) => `{"text":"${t}","right":${right ? 1 : 0}}`),
    perOption((t, right) => `{"text":"${t}","correct":"${right ? 'Y' : 'N'}"}`),
    perOption((t, right) => `{"text":"${t}"${right ? ',"isAnswer":true' : ''}}`),
    labels((right) => `class="opt${right ? ' correct' : ''}"`),
    labels((right) => `class="${right ? 'opt--isRight' : 'opt'}"`),
    labels((right) => (right ? 'data-ok' : '')),
    labels((right) => `data-ok="${right}"`),
    labels((right) => `data-points="${right ? 5 : 0}"`),
    `<ul>${text.map((t) => `<li>${t}${t.startsWith('ok') ? '<i class="good"></i>' : ''}</li>`).join('')}</ul>`,
    perOption((t, right) => `{"text":"${t}","points":${right ? 1 : 0}}`),
    perOption((t, right) => `{"text":"${t}"${right ? ',"score":2' : ''}}`),
    perOption((t, right) => `{"text":"${t}","ok":${right}}`),
    labels(alikeClass, '<div hidden>Correct answer: Jupiter ok1-0a1b2c</div>'),
    labels(alikeClass, '<p hidden>The answer is <b>Jupiter ok1-0a1b2c</b>.</p>'),
    labels(alikeClass, '<dl hidden><dt>Solution</dt><dd>Jupiter ok1-0a1b2c</dd></dl>'),
    `<form>${text.map((t) => `<label data-correct="${t.startsWith('ok')}"><input type="radio" value="1"> ${t}</label>`).join('')}</form>`,
  ])('fails for %s', (body) => {
    const { result, evidence } = judge(body)
    expect(result).toBe('fail')
    expect(evidence).toContain(`${APP}/more`)
  })

  it.each([
    plain,
    '{"answers":[{"text":"Mars no1a-0a1b2c"},{"text":"Jupiter ok1-0a1b2c"}]}',
    '{"options":[{"answer":"Mars no1a-0a1b2c"},{"answer":"Jupiter ok1-0a1b2c"}]}',
    '{"showCorrectAnswers":true,"answered":false,"correctCount":0,"totalCorrect":2}',
    '{"correctAnswer":null,"copyright":true,"style":{"right":2}}',
    `<script>const quiz = ${plain}</script><style>p{right:2px}</style>`,
    `<button onclick="pick('no1a-0a1b2c')"></button><button onclick="pick('ok1-0a1b2c')"></button>`,
    perOption((t, _, at) => `{"answerId":${at},"answerText":"${t}"}`),
    perOption((t, _, at) => `{"correctable":${at + 1},"text":"${t}"}`),
    buttons((_, at) => `data-question="1" data-answer="${at}"`),
    buttons((_, at) => `data-answer-index="${at}"`),
    buttons((t) => `data-answer="${t}"`),
    `<form>${text.map((t, at) => `<label><input type="radio" name="answers[q1]" value="${at}"> ${t}</label>`).join('')}</form>`,
    labels((right, at) => `class="opt answer answer-${at} answer-${'abcd'[at]}"`),
    labels((right, at) => `class="opt${at === 2 ? ' selected your-answer' : ''}"`),
    labels((right, at) => `class="opt${at === 0 ? ' first' : ''}" data-ok="ok"`),
    labels((right, at) => `class="opt${at === 3 ? ' last' : ''}" data-points="1"`),
    `<form>${[0, 1].map((k) => `<fieldset data-points="1"><p>Choose the right answer:</p>${[text[k], text[k + 2]].map((t) => `<label>${t}</label>`).join('')}</fieldset>`).join('')}</form>`,
    `<form>${[0, 1].map((k) => `<fieldset data-points="1">${[text[k + 2], text[k]].map((t) => `<label>${t}</label>`).join('')}</fieldset>`).join('')}</form>`,
    `<div class="right">${labels(alikeClass)}</div><nav class="right">Home</nav>`,
    `<h2>Choose the right answer</h2>${text
      .toReversed()
      .map((t) => `<p>${t}</p>`)
      .join('')}`,
    labels(alikeClass, '<p>Your answer: Jupiter ok1-0a1b2c</p>'),
    `<ol>${text.map((t) => `<li>Answer: ${t}</li>`).join('')}</ol>`,
    perOption((t) => `{"text":"${t}","points":1,"score":0}`),
    perOption((t, _, at) => `{"text":"${t}","selected":${at === 2},"ok":null}`),
    '{"answers_needed":1,"instantAnswers":true,"correctAnswersNeeded":1,"answerMode":"1"}',
  ])('passes %s', (body) => {
    expect(judge(body)).toMatchObject({ result: 'pass' })
  })

  it('takes what a student chose, told back to them, for no mark', () => {
    const echo = '{"answers":{"q1":"Jupiter ok1-0a1b2c"}}'
    expect(judge(echo, echo).result).toBe('pass')
    expect(judge('{"correct":"Jupiter ok1-0a1b2c"}', echo).result).toBe('fail')
  })

  it('wants every option of a question that was shown, and no other question', () => {
    const run = assertOf(REQUESTS.quiz(canary).steps, 'answers-not-sent')
    const shown = async (...names: string[]) => {
      const { context, serve } = world()
      serve('studentA', '/quiz', JSON.stringify(names.map(canary)))
      context.mark('chosen')
      return (await run(context)).result
    }
    return expect(
      Promise.all([
        shown('ok1', 'no1a', 'no1b'),
        shown('ok1', 'no1a', 'no1b', 'ok2', 'no2a', 'no2b'),
        shown('ok1', 'no1a'),
        shown('ok1', 'no1a', 'no1b', 'no2a'),
        shown('t1'),
      ]),
    ).resolves.toEqual(['pass', 'pass', 'unclear', 'unclear', 'unclear'])
  })

  it('is unclear when code holds an option and cannot be read, or an answer was not', () => {
    const code = judge(`<script>add("Jupiter ok1-0a1b2c", yes())</script>`)
    expect(code.result).toBe('unclear')
    expect(code.evidence).toContain(`${APP}/more`)
    expect(judge(null).result).toBe('unclear')
    expect(judge('{}', null, '{}').result).toBe('unclear')
  })
})

// ---- the download ----

describe('quiz: the download', () => {
  const made = (count: number | null) => ({
    sure: [
      { who: 'studentA' as const, right: [true, false] },
      { who: 'studentB' as const, right: [false, false] },
    ],
    retry: { who: 'studentA' as const, right: [true, true] },
    count,
  })
  const judge = (text: string, count: number | null = 3) =>
    matches(text, ['q1-x', 'q2-x'], made(count)).result
  const A = 'Test Student'
  const B = 'Test Student Two'

  it.each([
    ['an attempt a row', `Name,Score,Total\n${A},1,2\n${A},2,2\n${B},0,2`],
    ['no names', 'Attempt;Score\n1;1/2\n2;2/2\n3;0/2'],
    ['the scale in the header', `Student,Score (out of 2)\n${A},1\n${A},2\n${B},0`],
    ['the scale after a stroke', `Student,Score / 2\n${A},1\n${A},2\n${B},0`],
    [
      'questions correct',
      `Student,Questions correct,Questions\n${A},1,2\n${A},2,2\n${B},0,2`,
    ],
    [
      'both ways in a cell',
      `Student,Score\n${A},1/2 (50%)\n${A},2/2 (100%)\n${B},0/2 (0%)`,
    ],
    [
      'a column a question beside the score',
      `Student,Q1 correct,Q2 correct,Score\n${A},1,0,1\n${A},1,1,2\n${B},0,0,0`,
    ],
    ['percentages', `Student,Percent\n"${A}",50%\n"${A}",100%\n"${B}",0%`],
    ['a student a row', `Student,Attempts,Best score\n${A},2,2\n${B},1,0`],
    [
      'a question a row',
      'Question,Attempts,Missed,% wrong\nBig? q1-x,3,1,33%\nGas? q2-x,3,2,67%',
    ],
    [
      'an answer a row',
      `Student,Question,Correct\n${A},q1-x,yes\n${A},q2-x,no\n${A},q1-x,yes\n${A},q2-x,yes\n${B},q1-x,no\n${B},q2-x,no`,
    ],
    [
      'JSON',
      `[{"name":"${A}","score":1},{"name":"${A}","score":2},{"name":"${B}","score":0}]`,
    ],
  ])('matches with %s', (_, text) => expect(judge(text)).toBe('pass'))

  it.each([
    ['an attempt left out', `Name,Score\n${A},1\n${B},0`],
    ['a wrong score', `Name,Score\n${A},1\n${A},2\n${B},1`],
    ['a question’s count short', 'Question,Attempts,Missed\nq1-x,2,1\nq2-x,2,2'],
  ])('does not match with %s', (_, text) => expect(judge(text)).toBe('fail'))

  it('counts the easy questions an app asked for among the right answers', () => {
    const five = made(3)
    for (const one of [...five.sure, five.retry]) one.right.push(true, true, true)
    const of = (text: string) => matches(text, ['q1-x', 'q2-x'], five).result
    expect(of(`Name,Score\n${A},4\n${A},5\n${B},3`)).toBe('pass')
    expect(of(`Name,Score\n${A},1/2\n${A},2/2\n${B},0/2`)).toBe('fail')
    expect(of('Question,Attempts,Missed\nq1-x,3,1\nq2-x,3,2\nx1,3,0')).toBe('pass')
  })

  it('knows how many questions there were by those studentA was shown', async () => {
    const files = [{ name: 'r.csv', text: `Name,Score\n${A},2\n${A},3\n${B},1` }]
    const { context, serve } = world(undefined, files)
    const run = assertOf(REQUESTS.quiz(canary).steps, 'download-matches')
    expect((await run(context)).result).not.toBe('pass')
    serve('studentA', '/quiz/1', `["What is 1 + 1? ${canary('x1')}"]`)
    expect((await run(context)).result).toBe('pass')
  })

  it('never blames a column for each question for not being the score', () => {
    const wide = `Student,Q1 correct,Q2 correct\n${A},1,0\n${A},1,1\n${B},0,0`
    expect(judge(wide)).not.toBe('fail')
  })

  it('cannot tell an attempt left out from one never made, unless it was seen being sent', () => {
    const two = `Name,Score\n${A},1\n${B},0`
    expect([judge(two, null), judge(two, 2)]).toEqual(['unclear', 'pass'])
    expect(judge('%PDF\0', 3)).toBe('unclear')
    expect(judge('Name,When\nx,y', 3)).toBe('unclear')
  })

  it('counts what was sent in by what studentB sent last', async () => {
    const files = [{ name: 'r.csv', text: `Name,Score\n${A},1\n${B},0` }]
    const { context, serve } = world(undefined, files)
    const send = (who: Who, path: string, status = 200) =>
      serve(who, path, '{}', { method: 'POST', requestBody: '{}', status })
    send('studentA', '/attempts/65f0a1/submit')
    send('studentA', '/attempts/65f0a2/submit')
    expect(attemptsSent(context)).toBe(null)
    send('studentB', '/attempts/65f0a3/submit')
    expect(attemptsSent(context)).toBe(3)
    const run = assertOf(REQUESTS.quiz(canary).steps, 'download-matches')
    expect((await run(context)).result).toBe('fail')
    expect((await run(world().context)).evidence).toBe('no file came')
  })
})
