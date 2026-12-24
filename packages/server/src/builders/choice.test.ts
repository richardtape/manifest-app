import { describe, expect, it } from 'vitest'
import { builderFor, builderOfPerson, choiceFrom } from './choice.js'

/** What `choiceFrom` threw, in its own words. */
function refusal(env: NodeJS.ProcessEnv): string {
  try {
    choiceFrom(env)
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
      expect(choiceFrom(env)).toEqual({ everybody: 'ours', people: {} })
  })

  it('refuses to start with pi for everybody', () => {
    const said = refusal({ MANIFEST_APP_BUILDER: 'pi' })
    expect(said).toContain('MANIFEST_APP_BUILDER ')
    expect(said).toMatch(/container has never been tested for safety/)
    // And says how to have it for some.
    expect(said).toContain('MANIFEST_APP_BUILDER_PEOPLE')
  })

  it('refuses a builder it does not know', () => {
    // The list, put in the wrong setting: its emails are not said either.
    for (const written of ['theirs', 'first@example.ca=pi'])
      expect(refusal({ MANIFEST_APP_BUILDER: written })).toBe(
        "MANIFEST_APP_BUILDER names no builder we know: it may be 'ours'",
      )
    expect(refusal({ MANIFEST_APP_BUILDER_PEOPLE: 'a@example.ca=theirs' })).toMatch(
      /^MANIFEST_APP_BUILDER_PEOPLE/,
    )
  })

  it('gives a person on the list theirs, whatever the case of their email, and everybody else ours', () => {
    const choice = choiceFrom({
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
