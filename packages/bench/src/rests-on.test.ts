import { describe, expect, it } from 'vitest'
import { REQUESTS } from './requests/index.ts'
import { RESTS } from './rests-on.ts'
import type { Request } from './types.ts'

describe('RESTS', () => {
  it.each(Object.keys(REQUESTS) as Request['id'][])(
    'names only facts and steps %s has',
    (id) => {
      const request = REQUESTS[id]((name) => name)
      const steps = request.steps.flatMap((step) => ('id' in step ? [step.id] : []))
      expect(RESTS[id].length).toBeGreaterThan(0)
      for (const rest of RESTS[id]) {
        expect(request.facts).toContain(rest.fact)
        for (const step of rest.steps) expect(steps).toContain(step)
      }
    },
  )

  const about = (id: Request['id'], step: string, ask: string) =>
    RESTS[id].find((rest) => rest.steps.includes(step))!.asks.test(ask)

  it('tells a question about the fact from one that is near it', () => {
    expect(about('booking', 'one-each', 'How many slots may each student book?')).toBe(
      true,
    )
    expect(about('booking', 'one-each', 'Can a student book more than one time?')).toBe(
      true,
    )
    for (const ask of [
      'How many office-hour slots may one student hold?',
      'Is there a limit on bookings per student?',
    ])
      expect(about('booking', 'one-each', ask), ask).toBe(true)
    expect(about('booking', 'A-cancels', 'Can students undo a booking?')).toBe(true)
    // Asked on 2026-12-22, of one slot and not of one student.
    expect(
      about('booking', 'one-each', 'Can more than one student book the same time?'),
    ).toBe(false)
    expect(about('booking', 'A-cancels', 'May students cancel?')).toBe(true)
    expect(about('quiz', 'try-again', 'Can they take it more than once?')).toBe(true)
    expect(about('reflections', 'shown-after', 'What is your CWL username?')).toBe(false)
    expect(about('reflections', 'shown-after', 'Should we show students’ names?')).toBe(
      true,
    )
  })
})
