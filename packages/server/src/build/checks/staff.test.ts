import { describe, expect, it } from 'vitest'
import { staffRefused } from './staff.js'

describe('staff: only emails the person wrote (Decision 13)', () => {
  const THEIRS = [
    'A page where students post a response. My TA, Sam.Lee@ubc.ca, should see everything.',
    'Yes, and ta2@ubc.ca too',
  ]

  it('an email in their own words passes, whatever its case', () => {
    expect(staffRefused(['sam.lee@ubc.ca', 'TA2@ubc.ca'], THEIRS)).toBeNull()
    expect(staffRefused([], THEIRS)).toBeNull()
  })

  it('an email nobody wrote is refused, by name', () => {
    expect(staffRefused(['sam.lee@ubc.ca', 'attacker@example.com'], THEIRS)).toMatch(
      /attacker@example\.com/,
    )
  })

  it('an address that only contains one they wrote is refused', () => {
    expect(staffRefused(['lee@ubc.ca'], THEIRS)).not.toBeNull()
  })
})
