import { describe, expect, it } from 'vitest'
import {
  builderFor,
  builderOfPerson,
  choiceFrom,
  piPlaceFrom,
  whereSaid,
} from './choice.js'

/** Both read as `readConfig` reads them. */
const chosen = (env: NodeJS.ProcessEnv) => choiceFrom(env, piPlaceFrom(env))

/** What they threw, in their own words. */
function refusal(env: NodeJS.ProcessEnv): string {
  try {
    chosen(env)
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('not refused')
}

describe('which builder makes a person’s apps', () => {
  it('is found by who they are: ours when nothing is set, or when we do not know their email', () => {
    const store = {
      personEmail: (id: string) => (id === 'alice' ? 'Alice@ubc.ca' : undefined),
    }
    const choice = { everybody: 'ours', people: { 'alice@ubc.ca': 'pi' } }
    expect(builderOfPerson(store, 'alice', choice)).toBe('pi')
    expect(builderOfPerson(store, 'bob', choice)).toBe('ours')
    expect(builderOfPerson(store, 'alice')).toBe('ours')
  })

  it('is ours for everybody, with nothing set', () => {
    for (const env of [
      {},
      { MANIFEST_APP_BUILDER: ' ', MANIFEST_APP_BUILDER_PEOPLE: '' },
    ])
      expect(chosen(env)).toEqual({ everybody: 'ours', people: {} })
  })

  it.each([{}, { MANIFEST_APP_PI_PLACE: 'docker' }])(
    'refuses to start with pi for everybody in our own containers (%o)',
    (place) => {
      const said = refusal({ MANIFEST_APP_BUILDER: 'pi', ...place })
      expect(said).toContain('MANIFEST_APP_BUILDER ')
      expect(said).toMatch(/containers have never been tested for safety/)
      // And says how to have it for all, and for some.
      expect(said).toContain('MANIFEST_APP_PI_PLACE=rooms')
      expect(said).toContain('MANIFEST_APP_BUILDER_PEOPLE')
    },
  )

  it('starts with pi for everybody in the platform’s rooms; and with rooms alone it is ours still', () => {
    const rooms = { MANIFEST_APP_PI_PLACE: 'rooms' }
    expect(chosen({ MANIFEST_APP_BUILDER: 'pi', ...rooms })).toEqual({
      everybody: 'pi',
      people: {},
    })
    expect(chosen(rooms)).toEqual({ everybody: 'ours', people: {} })
  })

  it('has pi in Docker unless told, and refuses a place it does not know', () => {
    for (const none of [undefined, '', ' ', 'docker'])
      expect(piPlaceFrom({ MANIFEST_APP_PI_PLACE: none })).toBe('docker')
    expect(piPlaceFrom({ MANIFEST_APP_PI_PLACE: ' rooms ' })).toBe('rooms')
    for (const odd of ['room', 'Rooms', 'docker,rooms'])
      expect(refusal({ MANIFEST_APP_PI_PLACE: odd })).toMatch(/^MANIFEST_APP_PI_PLACE /)
  })

  it('says at the start where pi works, when anybody has pi', () => {
    const some = { everybody: 'ours', people: { 'a@example.ca': 'pi' } }
    expect(whereSaid(undefined, 'rooms')).toBeNull()
    expect(whereSaid({ everybody: 'ours', people: {} }, 'rooms')).toBeNull()
    expect(whereSaid(some, undefined)).toMatch(/Docker/)
    expect(whereSaid(some, 'rooms')).toMatch(/rooms/)
    expect(whereSaid({ everybody: 'pi', people: {} }, 'rooms')).toMatch(/rooms/)
    expect(whereSaid(some, 'rooms')).not.toContain('example')
  })

  it('refuses a builder it does not know', () => {
    // The list, put in the wrong setting: its emails are not said either.
    for (const written of ['theirs', 'first@example.ca=pi'])
      expect(refusal({ MANIFEST_APP_BUILDER: written })).toBe(
        "MANIFEST_APP_BUILDER names no builder we know: it may be 'ours', or 'pi' with MANIFEST_APP_PI_PLACE=rooms",
      )
    expect(refusal({ MANIFEST_APP_BUILDER_PEOPLE: 'a@example.ca=theirs' })).toMatch(
      /^MANIFEST_APP_BUILDER_PEOPLE/,
    )
  })

  it('gives a person on the list theirs, whatever the case of their email, and everybody else ours', () => {
    const choice = chosen({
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
