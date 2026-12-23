import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import { createLine, type Line } from '../line.js'
import {
  TOKEN,
  ALICE,
  PROJECT,
  read,
  commit,
  done,
  ask,
  harness,
  agreed,
  viewOf,
  said,
  untilStatus,
} from '../testing/harness.js'
import { started } from '../testing/changes.js'

describe('the lead on an app that exists (F4 Task 8)', () => {
  it.each([
    ['paused on a question', [ask('When do posts close?', null)], 'paused'],
    ['needing them', [new ModelError('MODEL_UNREACHABLE')], 'needs-you'],
  ] as const)(
    'a round %s keeps its app: the line starts nothing',
    async (_, lead, status) => {
      const begun: string[] = []
      const h = harness({
        script: { lead: [...lead] },
        ended: (conversation) => line.released(conversation.projectId),
      })
      const conversation = agreed(h)
      h.tokens.put(conversation.id, TOKEN)
      const line: Line = createLine({
        store: h.store,
        hub: h.hub,
        now: () => new Date(),
        begin: (next) => void begun.push(next.id),
      })
      line.join(h.store.createChange(ALICE.id, PROJECT.id, 'Next', 'Next.'))
      h.rounds.start(conversation, TOKEN)
      await untilStatus(h, conversation.id, status)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(begun).toEqual([])
      expect(line.holder(PROJECT.id)?.id).toBe(conversation.id)
    },
  )

  it('models_withdrawn (FE-36) with the model we were using still listed: we carry on by ourselves in a new session, and say so once, never the card (Rich, 2026-09-29, at his click; since the platform narrows a session instead, only when what it may use comes back)', async () => {
    const { h, id } = started({
      script: {
        lead: [
          new ModelError('MODEL_KEY_REFUSED', 401),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      endReason: (n) => (n === 0 ? 'models_withdrawn' : null),
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(h.sessionStarts).toHaveLength(2)
    expect(h.models.map((m) => m.model)).toEqual([
      'default-chat-large',
      'default-chat-large',
    ])
    expect(said(h, id).filter((m) => m.kind === 'carried')).toEqual([
      { from: 'we', kind: 'carried', round: 1 },
    ])
    expect(viewOf(h, id)?.needs ?? null).toBeNull()
  })

  it('models_withdrawn with the model we were using gone (an on-campus-only setting): stop and ask first — the new session ended unused, the card; Carry on continues on what the app now allows (Rich: stop and ask first)', async () => {
    const { h, id, conversation } = started({
      script: {
        lead: [
          new ModelError('MODEL_KEY_REFUSED', 401),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      endReason: (n) => (n === 0 ? 'models_withdrawn' : null),
      modelsOf: (n) =>
        n === 0
          ? ['default-chat', 'default-chat-large', 'default-embed']
          : ['default-chat-onprem', 'default-chat-onprem-reasoning', 'default-embed'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)).toMatchObject({ needs: { kind: 'withdrawn' }, reference: null })
    expect(h.sessionStarts).toHaveLength(2)
    expect(h.ended).toContain('session-2')
    expect(said(h, id).filter((m) => m.kind === 'carried')).toEqual([])
    h.rounds.carryOn(h.store.getConversation(conversation.id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.sessionStarts).toHaveLength(3)
    expect(h.models.at(-1)?.model).toBe('default-chat-onprem')
  })

  it('a model narrowed away from the live session (the platform’s sitting 5): never "waiting on an administrator"; renewed once, and with it gone, stop and ask first (Rich), then on what the app allows', async () => {
    const ONPREM = [
      'default-chat-onprem',
      'default-chat-onprem-reasoning',
      'default-embed',
    ]
    const { h, id, conversation } = started({
      script: {
        lead: [
          new ModelError('MODEL_NOT_AVAILABLE', 403),
          read('server.js'),
          commit(),
          done(),
        ],
      },
      narrowed: (n) => (n === 0 ? ONPREM : undefined),
      modelsOf: (n) =>
        n === 0 ? ['default-chat', 'default-chat-large', 'default-embed'] : ONPREM,
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)).toMatchObject({ needs: { kind: 'withdrawn' }, reference: null })
    expect(h.sessionStarts).toHaveLength(2)
    h.rounds.carryOn(h.store.getConversation(conversation.id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.models.at(-1)?.model).toBe('default-chat-onprem')
  })

  it('m140: a session that offers none of the models we build with is Manifest’s to put right, its own refusal, never an administrator’s', async () => {
    const { h, id } = started({
      script: { lead: [read('server.js'), commit(), done()] },
      modelsOf: () => ['default-embed'],
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'BUILD_MODEL_NONE' })
    expect(h.models).toHaveLength(0)
  })

  it('a model refused while the key still holds it is not a narrowing: the refusal stands', async () => {
    const { h, id } = started({
      script: { lead: [new ModelError('MODEL_NOT_AVAILABLE', 403)] },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({
      kind: 'refused',
      code: 'MODEL_NOT_AVAILABLE',
    })
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('a key refused because its person was removed from the app (member_removed, the platform’s sitting 5): the token’s, never the checkpoint', async () => {
    const { h, id } = started({
      script: { lead: [new ModelError('MODEL_KEY_REFUSED', 401)] },
      endReason: (n) => (n === 0 ? 'member_removed' : null),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'token' })
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('a key refused with no such reason (its clock ran out) is still the checkpoint', async () => {
    const { h, id } = started({
      script: { lead: [new ModelError('MODEL_KEY_REFUSED', 401)] },
      endReason: () => null,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'checkpoint' })
  })
})
