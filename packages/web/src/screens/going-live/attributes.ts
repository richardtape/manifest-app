import { words } from '../../words.js'

const said = words.goingLive.registration.attributes

/** The attributes the platform names (its `launch/package.ts`'s seven), each with words of ours. */
export const ATTRIBUTE_NAMES = Object.keys(said) as readonly (keyof typeof said)[]

/**
 * F5b TASK 7 (Decision 14): OUR WORDS FOR AN ATTRIBUTE THE PLATFORM NAMES, keyed on its name; null
 * for a name we do not know, whose `purpose` the card draws instead (never hidden).
 */
export function attributeWords(name: string): string | null {
  return Object.hasOwn(said, name) ? said[name as keyof typeof said] : null
}
