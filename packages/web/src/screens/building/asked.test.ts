import type { Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import { describe, expect, it } from 'vitest'
import { alsoOf, askedOf, freshOf } from './asked.js'

/**
 * F6b TASK 14 (D14.2): WHERE A NEW DETAIL'S ASK HAS GOT TO, from production's registration as the
 * page reads it (FE-47 as it landed, contract 1.8.0). The mock's registration is `active`,
 * registering `givenName`, `mail`, `sn`, `ubcEduCwlPuid`, first sent on 10 September and
 * registered on the 15th.
 */
const LIVE = fixtures.IAM_REGISTRATION
const IAM = (
  over: Partial<Schemas['IamRegistration']> = {},
): Schemas['IamRegistration'] => ({
  ...LIVE,
  ...over,
})
const SENT_AT = '2026-10-08T17:15:00.000Z'
/** When the conversation began: a hand-back before it is not its own (the review's I5). */
const BEGAN = '2026-10-08T16:00:00.000Z'
const FILED_AT = '2026-10-09T19:00:00.000Z'

describe('askedOf: where it has got to', () => {
  it('nothing asked: theirs to ask', () => {
    expect(askedOf(IAM(), ['eduPersonAffiliation'], BEGAN)).toEqual({
      kind: 'ask',
      after: null,
    })
    expect(askedOf(null, ['eduPersonAffiliation'])).toEqual({ kind: 'ask', after: null })
  })

  it('sent: with the Manifest team, since the send', () => {
    const sent = IAM({ state: 'sent', sentFrom: 'active', sentAt: SENT_AT })
    expect(askedOf(sent, ['eduPersonAffiliation'])).toEqual({
      kind: 'team',
      sentAt: SENT_AT,
    })
    expect(askedOf(IAM({ state: 'sent', sentAt: null }), [])).toEqual({
      kind: 'team',
      sentAt: null,
    })
  })

  it('filed with UBC as a change, or submitted: with UBC’s identity team, since it went', () => {
    const filed = IAM({
      state: 'change_requested',
      changeRequestedFrom: 'active',
      sentAt: SENT_AT,
      submittedAt: FILED_AT,
    })
    expect(askedOf(filed, ['eduPersonAffiliation'])).toEqual({
      kind: 'ubc',
      since: FILED_AT,
    })
    expect(askedOf(IAM({ state: 'submitted', submittedAt: FILED_AT }), [])).toEqual({
      kind: 'ubc',
      since: FILED_AT,
    })
    expect(askedOf(IAM({ state: 'submitted', submittedAt: null }), [])).toEqual({
      kind: 'ubc',
      since: null,
    })
  })

  it('m177 (FE-60): a request with the team or UBC that does not ask for this card’s details is another request', () => {
    const registered = LIVE.registeredAttributes
    expect(
      askedOf(
        IAM({ state: 'sent', sentAt: SENT_AT, requestedAttributes: [...registered] }),
        ['eduPersonAffiliation'],
      ),
    ).toEqual({ kind: 'team', sentAt: SENT_AT, other: true })
    expect(
      askedOf(
        IAM({ state: 'submitted', submittedAt: FILED_AT, requestedAttributes: ['sn'] }),
        ['eduPersonAffiliation'],
      ),
    ).toEqual({ kind: 'ubc', since: FILED_AT, other: true })
  })

  it('m177: one that asks for every detail the card names, or names nothing, is this card’s, as before', () => {
    expect(
      askedOf(
        IAM({
          state: 'sent',
          sentAt: SENT_AT,
          requestedAttributes: [...LIVE.registeredAttributes, 'eduPersonAffiliation'],
        }),
        ['eduPersonAffiliation'],
      ),
    ).toEqual({ kind: 'team', sentAt: SENT_AT })
    expect(
      askedOf(IAM({ state: 'sent', sentAt: SENT_AT, requestedAttributes: null }), [
        'eduPersonAffiliation',
      ]),
    ).toEqual({ kind: 'team', sentAt: SENT_AT })
  })

  it('UBC’s questions (change_requested from submitted): theirs to ask again, and said why', () => {
    const questions = IAM({ state: 'change_requested', changeRequestedFrom: 'submitted' })
    expect(askedOf(questions, ['eduPersonAffiliation'])).toEqual({
      kind: 'ask',
      after: 'questions',
    })
  })

  it('handed back by the Manifest team (active, sent after it was registered): theirs to ask again, and said so', () => {
    const back = IAM({
      state: 'active',
      sentAt: SENT_AT,
      registeredAt: LIVE.registeredAt,
    })
    expect(askedOf(back, ['eduPersonAffiliation'], BEGAN)).toEqual({
      kind: 'ask',
      after: 'handed-back',
    })
    // The review's I5: one sent before this conversation began is not its own.
    expect(askedOf(back, ['eduPersonAffiliation'], '2026-10-09T00:00:00.000Z')).toEqual({
      kind: 'ask',
      after: null,
    })
    // A first launch's send, before it was registered, is no hand-back.
    expect(askedOf(IAM(), ['eduPersonAffiliation'], BEGAN)).toEqual({
      kind: 'ask',
      after: null,
    })
  })

  it('agreed: active, registering every detail the card names', () => {
    const agreed = IAM({
      registeredAttributes: [...LIVE.registeredAttributes, 'eduPersonAffiliation'],
      registeredAt: '2026-10-12T19:00:00.000Z',
      sentAt: SENT_AT,
    })
    expect(askedOf(agreed, ['eduPersonAffiliation'])).toEqual({ kind: 'agreed' })
    // One of two registered is not agreed.
    expect(askedOf(agreed, ['eduPersonAffiliation', 'eduPersonPrincipalName'])).toEqual({
      kind: 'ask',
      after: null,
    })
  })

  it('no detail we could read is never agreed by the records alone (the press’s empty draft says it)', () => {
    expect(askedOf(IAM(), [])).toEqual({ kind: 'ask', after: null })
  })

  it('lapsed, a draft, or a state we do not know: theirs to ask', () => {
    for (const state of ['expired', 'draft', 'archived'])
      expect(
        askedOf(IAM({ state: state as Schemas['IamRegistration']['state'] }), [
          'eduPersonAffiliation',
        ]),
      ).toEqual({ kind: 'ask', after: null })
  })

  it('never agreed while a change is with someone, whatever it registers', () => {
    const sent = IAM({
      state: 'sent',
      sentFrom: 'active',
      sentAt: SENT_AT,
      registeredAttributes: [...LIVE.registeredAttributes, 'eduPersonAffiliation'],
    })
    expect(askedOf(sent, ['eduPersonAffiliation']).kind).toBe('team')
  })
})

describe('freshOf: what a change drafted from the live registration asks that UBC has not registered', () => {
  const attribute = (name: string) => ({
    name,
    oid: 'urn:oid:1',
    purpose: 'p',
    usedAt: [],
    justification: 'j',
    unused: false,
  })
  const drafted = (names: string[], registered = LIVE.registeredAttributes) =>
    IAM({
      registeredAttributes: registered,
      package: { ...LIVE.package!, attributes: names.map(attribute) },
    })

  it('the new ones, in the package’s order, each once', () => {
    expect(
      freshOf(
        drafted([
          'ubcEduCwlPuid',
          'eduPersonAffiliation',
          'mail',
          'eduPersonPrincipalName',
        ]),
      ),
    ).toEqual(['eduPersonAffiliation', 'eduPersonPrincipalName'])
    expect(
      freshOf(drafted(['eduPersonAffiliation', 'sn', 'eduPersonAffiliation'])),
    ).toEqual(['eduPersonAffiliation'])
  })

  it('nothing new, or no package: none', () => {
    expect(freshOf(drafted(['mail', 'sn']))).toEqual([])
    expect(freshOf(IAM({ package: null }))).toEqual([])
  })
})

describe('alsoOf (m179): what else a change drafted from the live registration would change, beyond the new details', () => {
  const attribute = (name: string) => ({
    name,
    oid: 'urn:oid:1',
    purpose: 'p',
    usedAt: [],
    justification: 'j',
    unused: false,
  })
  const drafted = (
    names: string[],
    patch: Partial<NonNullable<ReturnType<typeof IAM>['package']>> = {},
  ) =>
    IAM({
      registeredAttributes: ['ubcEduCwlPuid', 'mail', 'sn'],
      package: { ...LIVE.package!, attributes: names.map(attribute), ...patch },
    })

  it('a registered detail it no longer asks for, in the registration’s order', () => {
    expect(alsoOf(drafted(['ubcEduCwlPuid', 'eduPersonAffiliation'])).dropped).toEqual([
      'mail',
      'sn',
    ])
    expect(alsoOf(drafted(['ubcEduCwlPuid', 'mail', 'sn'])).dropped).toEqual([])
  })

  it('where people come back to after signing in or out, moved from what UBC registered', () => {
    const live = drafted(['ubcEduCwlPuid', 'mail', 'sn'])
    expect(alsoOf(live).moved).toBe(false)
    expect(
      alsoOf(drafted(['ubcEduCwlPuid', 'mail', 'sn'], { acsUrl: `${LIVE.acsUrl}/x` }))
        .moved,
    ).toBe(true)
    expect(
      alsoOf(drafted(['ubcEduCwlPuid', 'mail', 'sn'], { sloUrl: `${LIVE.sloUrl}/x` }))
        .moved,
    ).toBe(true)
  })

  it('nothing registered yet, or no package: nothing else', () => {
    expect(
      alsoOf(
        IAM({
          registeredAt: null,
          registeredAttributes: [],
          package: { ...LIVE.package!, acsUrl: 'https://elsewhere.example/x' },
        }),
      ),
    ).toEqual({ dropped: [], moved: false })
    expect(alsoOf(IAM({ package: null }))).toEqual({ dropped: [], moved: false })
  })
})
