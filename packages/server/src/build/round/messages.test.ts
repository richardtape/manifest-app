import { describe, expect, it } from 'vitest'
import type { Instance } from '../../platform/releases.js'
import { dumpAll } from '../../store/testing.js'
import {
  TOKEN,
  PROJECT,
  BASE,
  read,
  commit,
  done,
  ask,
  held,
  until,
  viewOf,
  stepOf,
  stateOf,
  said,
  leadPrompts,
  startedRound,
  untilStatus,
} from '../testing/harness.js'

describe('their words while it works', () => {
  it('a message mid-build is waiting at once, and after the answers step the round goes back to the pages, in the same session', async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [commit(), done(), commit(), done()] },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.message(conversation, 'Make the title bigger, please.')
    expect(viewOf(h, id)?.messageWaiting).toBe(true)
    expect(said(h, id).at(-1)).toMatchObject({
      from: 'person',
      kind: 'message',
      round: 1,
      text: 'Make the title bigger, please.',
    })
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => viewOf(h, id),
    )
    expect(h.outputs).toEqual(['instance-1'])
    expect(leadPrompts(h)[2]).toContain('- "Make the title bigger, please."')
    expect(viewOf(h, id)?.messageWaiting).toBe(false)
    expect(h.sessionStarts).toHaveLength(1)
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    // Read once: never again.
    expect(leadPrompts(h)[3]).not.toContain('Make the title bigger')
  })

  it('m54: an answer read after it answers, then done with nothing new committed, checks it answers again: the same commit is never built twice', async () => {
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything?', 'Only you can.'),
          commit(),
          done(),
          done(),
        ],
      },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    const [question] = viewOf(h, id)!.questions
    expect(h.rounds.answer(conversation, question!.id, 'Yes, every TA.')).toBe('taken')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[3]).toContain('Yes, every TA.')
    expect(h.started).toHaveLength(1)
    expect(h.deployed).toHaveLength(1)
    expect(h.outputs).toEqual(['instance-1', 'instance-1'])
  })

  it('m54 (the review’s Minor 4): that instance no longer serving the draft (another put a version there): built afresh, never a failed try', async () => {
    let replaced = false
    let deployed: Instance[] = []
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything?', 'Only you can.'),
          commit(),
          done(),
          async () => {
            replaced = true
            return done()
          },
        ],
      },
      listInstances: () =>
        deployed.map((one) => ({
          ...one,
          serving: one.state === 'healthy' && !(replaced && one.id === 'instance-1'),
        })),
    })
    deployed = h.deployed
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    const [question] = viewOf(h, id)!.questions
    h.rounds.answer(conversation, question!.id, 'Yes, every TA.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(h.outputs).toEqual(['instance-1', 'instance-2'])
    expect(stepOf(h, id, 'draft')?.tries).toBe(0)
  })

  it('m54: a commit after their words builds anew', async () => {
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything?', 'Only you can.'),
          commit(),
          done(),
          commit(),
          done(),
        ],
      },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    const [question] = viewOf(h, id)!.questions
    h.rounds.answer(conversation, question!.id, 'Yes, every TA.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.started.length === 2,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(h.deployed).toHaveLength(2)
  })

  it('a message while the pages are written is read at the next move', async () => {
    const reading = held<void>()
    const { h, id, conversation } = await startedRound({
      script: { lead: [read('server.js'), commit(), done()] },
      tree: async () => {
        await reading.promise
        return { commitSha: BASE }
      },
      autoBuild: true,
    })
    h.rounds.message(conversation, 'Call them units, not weeks.')
    reading.resolve()
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)[0]).toContain('- "Call them units, not weeks."')
    expect(leadPrompts(h)[1]).not.toContain('Call them units')
  })
})

describe('questions', () => {
  it('one with a default carries on with it; one without pauses, and its answer resumes', async () => {
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything you see?', "We've built it so only you can."),
          ask('Is a late post still a post?', null),
          commit(),
          done(),
        ],
      },
      autoBuild: true,
    })
    await untilStatus(h, id, 'paused')
    expect(stateOf(h, id)).toBe('paused')
    const questions = viewOf(h, id)!.questions
    expect(questions).toEqual([
      {
        id: expect.any(String),
        ask: 'Should a TA see everything you see?',
        default: "We've built it so only you can.",
        answer: "We've built it so only you can.",
        answered: false,
        secret: false,
      },
      {
        id: expect.any(String),
        ask: 'Is a late post still a post?',
        default: null,
        answer: null,
        answered: false,
        secret: false,
      },
    ])
    expect(h.rounds.answer(conversation, 'no-such-question', 'x')).toBe('unknown')
    expect(
      h.rounds.answer(conversation, questions[1]!.id, 'It closes at the deadline.'),
    ).toBe('taken')
    await untilStatus(h, id, 'done')
    expect(viewOf(h, id)?.questions[1]).toMatchObject({
      answer: 'It closes at the deadline.',
      answered: true,
    })
    expect(leadPrompts(h)[2]).toContain('It closes at the deadline.')
    expect(h.sessionStarts).toHaveLength(1)
  })

  it("a secret's answer goes to the sandbox and nowhere else: no table, no prompt, no trace holds it", async () => {
    const VALUE = 'the-secret-value-9f8e7d'
    const { h, id, conversation } = await startedRound({
      script: { lead: [ask('What is the SIS key?', null, 'SIS_KEY'), commit(), done()] },
      autoBuild: true,
    })
    await untilStatus(h, id, 'paused')
    const question = viewOf(h, id)!.questions[0]!
    expect(question).toMatchObject({ secret: true, answered: false })
    expect(h.rounds.answer(conversation, question.id, 'short')).toBe('invalid')
    expect(h.secretsSet).toEqual([])
    expect(h.rounds.answer(conversation, question.id, VALUE)).toBe('taken')
    await untilStatus(h, id, 'done')
    expect(h.secretsSet).toEqual([
      { token: TOKEN, projectId: PROJECT.id, name: 'SIS_KEY', value: VALUE },
    ])
    expect(viewOf(h, id)?.questions[0]).toMatchObject({ answered: true, answer: null })
    expect(JSON.stringify(dumpAll(h.file))).not.toContain(VALUE)
    expect(JSON.stringify(h.model.calls)).not.toContain(VALUE)
    expect(JSON.stringify(h.frames)).not.toContain(VALUE)
  })
})
