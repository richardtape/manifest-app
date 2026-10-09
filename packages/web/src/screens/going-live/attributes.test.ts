import { describe, expect, it } from 'vitest'
import { machineryIn } from '../machinery.js'
import { ATTRIBUTE_NAMES, attributeWords } from './attributes.js'

/**
 * F5b TASK 7: WHAT A REGISTRATION ASKS UBC FOR, IN OUR WORDS (the design's §2, Decision 14), keyed
 * on the attribute's name: the platform's seven (`launch/package.ts`'s `ATTRIBUTE_PURPOSES`). A name
 * we do not know is drawn by the platform's `purpose`, the one place the card reads its prose.
 */
describe('attributeWords (Decision 14)', () => {
  it.each([
    [
      'ubcEduCwlPuid',
      'a number that tells each person apart, so the app knows them when they come back',
    ],
    ['mail', 'their email address'],
    ['givenName', 'their first name'],
    ['sn', 'their last name'],
    ['eduPersonAffiliation', 'whether they’re a student, faculty or staff'],
    ['eduPersonPrincipalName', 'their CWL name, to match them with another UBC system'],
    ['uid', 'their CWL name, to match them with another UBC system'],
  ])('%s: %s', (name, said) => expect(attributeWords(name)).toBe(said))

  it('the seven, and no more', () =>
    expect([...ATTRIBUTE_NAMES].sort()).toEqual(
      [
        'eduPersonAffiliation',
        'eduPersonPrincipalName',
        'givenName',
        'mail',
        'sn',
        'ubcEduCwlPuid',
        'uid',
      ].sort(),
    ))

  it('a name we do not know is null, so its purpose is drawn: never a word of an object’s own', () => {
    expect(attributeWords('ubcEduSomethingNew')).toBeNull()
    expect(attributeWords('toString')).toBeNull()
    expect(attributeWords('')).toBeNull()
  })

  it('no machinery in any of the seven (C3)', () => {
    for (const name of ATTRIBUTE_NAMES)
      expect(machineryIn(attributeWords(name)!)).toEqual([])
  })
})
