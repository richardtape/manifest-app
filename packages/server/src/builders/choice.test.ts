import { describe, expect, it } from 'vitest'
import {
  builderFor,
  builderOfPerson,
  builderSaid,
  choiceFrom,
  OURS_FOR_EVERYBODY,
  piPlaceFrom,
} from './choice.js'

/** Both read as `readConfig` reads them. */
const chosen = (env: NodeJS.ProcessEnv, mode: 'mock' | 'edge' = 'edge') =>
  choiceFrom(env, piPlaceFrom(env), mode)

/** What they threw, in their own words. */
function refusal(env: NodeJS.ProcessEnv, mode?: 'mock' | 'edge'): string {
  try {
    chosen(env, mode)
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('not refused')
}

describe('which builder makes a person’s apps', () => {
  it('is found by who they are: everybody’s when we do not know their email', () => {
    const store = {
      personEmail: (id: string) => (id === 'alice' ? 'Alice@ubc.ca' : undefined),
    }
    const choice = { everybody: 'ours', people: { 'alice@ubc.ca': 'pi' } }
    expect(builderOfPerson(store, 'alice', choice)).toBe('pi')
    expect(builderOfPerson(store, 'bob', choice)).toBe('ours')
  })

  it('is pi for everybody with nothing set, and ours in mock mode, whose rooms have no pi', () => {
    for (const env of [
      {},
      { MANIFEST_APP_BUILDER: ' ', MANIFEST_APP_BUILDER_PEOPLE: '' },
    ]) {
      expect(chosen(env)).toEqual({ everybody: 'pi', people: {} })
      expect(chosen(env, 'mock')).toEqual({ everybody: 'ours', people: {} })
    }
  })

  it('is what is named, in either mode', () => {
    for (const mode of ['mock', 'edge'] as const) {
      const env = { MANIFEST_APP_BUILDER_PEOPLE: 'a@example.ca=pi,b@example.ca=ours' }
      expect(chosen({ MANIFEST_APP_BUILDER: 'ours', ...env }, mode)).toEqual({
        everybody: 'ours',
        people: { 'a@example.ca': 'pi', 'b@example.ca': 'ours' },
      })
      expect(chosen({ MANIFEST_APP_BUILDER: 'pi', ...env }, mode).everybody).toBe('pi')
    }
  })

  it('is ours for everybody else when pi works in our own containers and no builder is named', () => {
    const env = { MANIFEST_APP_PI_PLACE: 'docker' }
    expect(chosen(env)).toEqual(OURS_FOR_EVERYBODY)
    expect(chosen({ ...env, MANIFEST_APP_BUILDER_PEOPLE: 'a@example.ca=pi' })).toEqual({
      everybody: 'ours',
      people: { 'a@example.ca': 'pi' },
    })
  })

  it.each(['mock', 'edge'] as const)(
    'refuses to start with pi for everybody in our own containers (%s)',
    (mode) => {
      const said = refusal(
        { MANIFEST_APP_BUILDER: 'pi', MANIFEST_APP_PI_PLACE: 'docker' },
        mode,
      )
      expect(said).toContain('MANIFEST_APP_BUILDER ')
      expect(said).toMatch(/containers have never been tested for safety/)
      // And says how to have it for all, and for some.
      expect(said).toContain('MANIFEST_APP_PI_PLACE=rooms')
      expect(said).toContain('MANIFEST_APP_BUILDER_PEOPLE')
    },
  )

  it('has pi in the platform’s rooms unless told, and refuses a place it does not know', () => {
    for (const none of [undefined, '', ' ', ' rooms '])
      expect(piPlaceFrom({ MANIFEST_APP_PI_PLACE: none })).toBe('rooms')
    expect(piPlaceFrom({ MANIFEST_APP_PI_PLACE: 'docker' })).toBe('docker')
    for (const odd of ['room', 'Rooms', 'docker,rooms'])
      expect(refusal({ MANIFEST_APP_PI_PLACE: odd })).toMatch(/^MANIFEST_APP_PI_PLACE /)
  })

  it('says at each start which builder everybody has, why it is ours, and where pi works', () => {
    const said = (env: NodeJS.ProcessEnv, mode: 'mock' | 'edge' = 'edge') =>
      builderSaid(chosen(env, mode), piPlaceFrom(env), mode)
    expect(said({})).toBe(
      'pi builds everybody’s apps. pi works in the platform’s rooms. MANIFEST_APP_BUILDER=ours would give everybody our older builder.',
    )
    expect(said({ MANIFEST_APP_BUILDER: 'ours' })).toBe(
      'Our older builder, ours, builds everybody’s apps.',
    )
    expect(said({}, 'mock')).toBe(
      'Our older builder, ours, builds everybody’s apps. The mock has no pi, so that is usual in mock mode.',
    )
    const docker = { MANIFEST_APP_PI_PLACE: 'docker' }
    expect(said(docker)).toMatch(/^Our older builder, ours, .*for named people alone/)
    const some = { MANIFEST_APP_BUILDER_PEOPLE: 'a@example.ca=pi,b@example.ca=ours' }
    expect(said({ ...docker, ...some })).toMatch(
      /but for 1 named in MANIFEST_APP_BUILDER_PEOPLE.*Docker containers of our own/,
    )
    expect(said(some)).toMatch(/^pi builds .*but for 1 named .*the platform’s rooms/)
    expect(said(some)).not.toContain('example')
  })

  it('refuses a builder it does not know', () => {
    // The list, put in the wrong setting: its emails are not said either.
    for (const written of ['theirs', 'first@example.ca=pi'])
      expect(refusal({ MANIFEST_APP_BUILDER: written })).toBe(
        "MANIFEST_APP_BUILDER names no builder we know: it may be 'pi', or 'ours'",
      )
    expect(refusal({ MANIFEST_APP_BUILDER_PEOPLE: 'a@example.ca=theirs' })).toMatch(
      /^MANIFEST_APP_BUILDER_PEOPLE/,
    )
  })

  it('gives a person on the list theirs, whatever the case of their email, and everybody else ours', () => {
    const choice = chosen({
      MANIFEST_APP_BUILDER: 'ours',
      MANIFEST_APP_BUILDER_PEOPLE: 'Instructor@Example.ca=pi, colleague@example.ca=ours',
    })
    expect(choice).toEqual({
      everybody: 'ours',
      people: { 'instructor@example.ca': 'pi', 'colleague@example.ca': 'ours' },
    })
    expect(builderFor(choice, 'instructor@example.ca')).toBe('pi')
    expect(builderFor(choice, 'INSTRUCTOR@example.CA')).toBe('pi')
    expect(builderFor(choice, 'colleague@example.ca')).toBe('ours')
    expect(builderFor(choice, 'student@example.ca')).toBe('ours')
    // Nobody we have an email for, and a name every object has.
    expect(builderFor(choice, null)).toBe('ours')
    expect(builderFor(choice, 'constructor')).toBe('ours')
  })

  it.each([
    ['no builder', 'second@example.ca'],
    ['an empty builder', 'second@example.ca='],
    ['no email', '=pi'],
    ['what is no email', 'second=pi'],
    ['nothing between two commas', ''],
    ['another separator', 'second@example.ca=pi;third@example.ca=pi'],
    ['a builder it does not know', 'second@example.ca=theirs'],
    ['a person it named before', 'FIRST@example.ca=ours'],
  ])('refuses a list with %s, and never says an email of it', (_, entry) => {
    const said = refusal({
      MANIFEST_APP_BUILDER_PEOPLE: `first@example.ca=pi,${entry},last@example.ca=pi`,
    })
    expect(said).toContain('MANIFEST_APP_BUILDER_PEOPLE')
    expect(said).toContain('entry 2')
    expect(said).not.toMatch(/example|first|second|third|last|FIRST/)
  })
})
