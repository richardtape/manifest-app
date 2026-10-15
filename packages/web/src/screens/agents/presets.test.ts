import { describe, expect, it } from 'vitest'
import { MINTABLE } from './model.js'
import { capabilitiesOf, FIRST, PRESETS } from './presets.js'

/**
 * F7 TASK 4: PRESET PERMISSIONS, MANIFEST'S LAYER (design §2b, Rich's Q2; D7.8, D7.9). Three
 * choices on *Let an agent of your own in*: *Build and try it out* first and chosen, *Only look at
 * it*, and *Choose for yourself* (the eleven boxes, nothing ticked), replacing F6b's *"nothing
 * ticked"*. Each preset is what [Make it] sends, in its own order (minors m223); the boxes in `MINTABLE`'s.
 */
const BUILD = [
  'project:read',
  'source:write',
  'build:create',
  'release:create',
  'release:deploy',
  'output:read',
]
const presetOf = (key: string) => PRESETS.find((preset) => preset.key === key)

describe('PRESETS (design §2b, Q2)', () => {
  it('three, in this order: Build and try it out first, then Only look at it, then Choose for yourself', () => {
    expect(PRESETS.map(({ key }) => key)).toEqual(['build', 'look', 'choose'])
    expect(FIRST).toBe('build')
  })

  it('every capability of every preset is one a person may mint (MINTABLE)', () => {
    for (const { capabilities } of PRESETS)
      for (const capability of capabilities ?? []) expect(MINTABLE).toContain(capability)
  })

  it('none holds what a token is refused (D24): members:manage, release:promote, secret:read, quota:set', () => {
    for (const { capabilities } of PRESETS)
      for (const refused of [
        'members:manage',
        'release:promote',
        'secret:read',
        'quota:set',
      ])
        expect(capabilities ?? []).not.toContain(refused)
  })

  it('Build and try it out holds exactly the six (Q2)', () => {
    expect([...(presetOf('build')!.capabilities ?? [])].sort()).toEqual([...BUILD].sort())
  })

  it('Build and try it out leaves out, each on purpose, AI on your allowance, secrets, settings, launch records and a sign-off', () => {
    for (const left of [
      'agent:session',
      'secret:write',
      'project:write',
      'launch:draft',
      'approval:request',
    ])
      expect(presetOf('build')!.capabilities).not.toContain(left)
  })

  it('Only look at it reads the app and what it printed, nothing more', () => {
    expect([...(presetOf('look')!.capabilities ?? [])].sort()).toEqual([
      'output:read',
      'project:read',
    ])
  })

  it('Choose for yourself is no set of its own: the boxes are (D7.9)', () => {
    expect(presetOf('choose')!.capabilities).toBeNull()
  })
})

describe('capabilitiesOf: what [Make it] sends', () => {
  it('a preset: its set, in its own order (the order its sentence says it: minors m223), whatever is ticked', () => {
    const sent = capabilitiesOf('build', new Set(['agent:session', 'secret:write']))
    expect(sent).toEqual(BUILD)
    expect(capabilitiesOf('look', new Set(['source:write']))).toEqual([
      'project:read',
      'output:read',
    ])
  })

  it('Choose for yourself: the boxes ticked, in MINTABLE’s order', () => {
    expect(
      capabilitiesOf('choose', new Set(['build:create', 'project:read', 'source:write'])),
    ).toEqual(['project:read', 'source:write', 'build:create'])
  })

  it('Choose for yourself with nothing ticked: nothing', () => {
    expect(capabilitiesOf('choose', new Set())).toEqual([])
  })

  it('a ticked box that is no capability a person may mint is never sent', () => {
    expect(capabilitiesOf('choose', new Set(['quota:set', 'project:read']))).toEqual([
      'project:read',
    ])
  })
})
