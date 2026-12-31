/**
 * WHOSE APPS WHICH BUILDER MAKES: a setting of our server's, read once as it starts, and never a thing
 * the person sees or chooses. A piece of work takes its builder from here as it begins, and keeps it
 * (`Run.builder`); this is then read for the next.
 */
export interface BuilderChoice {
  everybody: string
  /** Each person's own, by their email in lower case. */
  people: Record<string, string>
}

/** The names there may be. Which of them our server has is `builderNamed`'s to say. */
const NAMES = ['ours', 'pi']

/** Where pi works: in containers of our own, or in one of the platform's closed rooms. */
export type PiPlace = 'docker' | 'rooms'
/** When nothing says where. */
export const USUAL_PLACE: PiPlace = 'docker'

export const OURS_FOR_EVERYBODY: BuilderChoice = { everybody: 'ours', people: {} }

/** `instructor@example.ca=pi`: an email, and a builder's name. */
const ENTRY = /^([^\s@=;]+@[^\s@=;]+)\s*=\s*([^\s@=;]+)$/

/**
 * `MANIFEST_APP_BUILDER`, ours when it is not set, and `MANIFEST_APP_BUILDER_PEOPLE`, as
 * `instructor@example.ca=pi,…`. What we cannot follow is thrown, so our server does not start: a
 * person would otherwise be given a builder nobody chose for them. Nothing thrown repeats what was
 * written: it may be an email. `place`: where pi works (`piPlaceFrom`), since only in rooms may everybody have it.
 */
export function choiceFrom(env: NodeJS.ProcessEnv, place: PiPlace): BuilderChoice {
  const everybody = env['MANIFEST_APP_BUILDER']?.trim() || OURS_FOR_EVERYBODY.everybody
  if (everybody === 'pi' && place !== 'rooms')
    throw new Error(
      'MANIFEST_APP_BUILDER may be pi only with MANIFEST_APP_PI_PLACE=rooms: our own containers have never been tested for safety, so they are not for everybody. Or name the people who may have it in MANIFEST_APP_BUILDER_PEOPLE.',
    )
  if (!NAMES.includes(everybody))
    throw new Error(
      "MANIFEST_APP_BUILDER names no builder we know: it may be 'ours', or 'pi' with MANIFEST_APP_PI_PLACE=rooms",
    )
  const people: Record<string, string> = {}
  const list = env['MANIFEST_APP_BUILDER_PEOPLE']?.trim() ?? ''
  for (const [n, entry] of (list === '' ? [] : list.split(',')).entries()) {
    const refuse = (why: string) =>
      new Error(
        `MANIFEST_APP_BUILDER_PEOPLE is a list of email=builder, with a comma between two: entry ${n + 1} ${why}`,
      )
    const [, written, name] = ENTRY.exec(entry.trim()) ?? []
    if (written === undefined || name === undefined) throw refuse('is not one')
    if (!NAMES.includes(name))
      throw refuse(`names no builder we know: they are ${NAMES.join(' and ')}`)
    const email = written.toLowerCase()
    if (Object.hasOwn(people, email)) throw refuse('is for a person already named')
    people[email] = name
  }
  return { everybody, people }
}

/** `MANIFEST_APP_PI_PLACE`: Docker when it is not set, and what we do not know is thrown, as above. */
export function piPlaceFrom(env: NodeJS.ProcessEnv): PiPlace {
  const place = env['MANIFEST_APP_PI_PLACE']?.trim() || USUAL_PLACE
  if (place !== 'docker' && place !== 'rooms')
    throw new Error("MANIFEST_APP_PI_PLACE is 'rooms', or 'docker' as when it is not set")
  return place
}

/** For our log as our server starts: where pi works. Null when nobody has it. */
export function whereSaid(
  { everybody, people }: BuilderChoice = OURS_FOR_EVERYBODY,
  place: PiPlace = USUAL_PLACE,
): string | null {
  if (![everybody, ...Object.values(people)].includes('pi')) return null
  return place === 'rooms'
    ? 'pi works in the platform’s rooms'
    : 'pi works in Docker containers of our own'
}

/** The name of a person's builder; everybody's, for somebody whose email we do not know. */
export function builderFor(choice: BuilderChoice, email: string | null): string {
  const key = email?.toLowerCase() ?? ''
  return Object.hasOwn(choice.people, key) ? choice.people[key]! : choice.everybody
}

/** The same, by who they are. `choice`: ours for everybody, unless the setting is given. */
export const builderOfPerson = (
  store: { personEmail(personId: string): string | undefined },
  personId: string,
  choice: BuilderChoice = OURS_FOR_EVERYBODY,
): string => builderFor(choice, store.personEmail(personId) ?? null)
