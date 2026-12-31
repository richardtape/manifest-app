import type { Builder } from './builder.js'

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

/** Our older builder, and pi: the names there may be. Which of them our server has is `builderNamed`'s to say. */
export const OURS = 'ours'
const PI = 'pi'
const NAMES = [OURS, PI]

/** Where pi works: in containers of our own, or in one of the platform's closed rooms. */
export type PiPlace = 'docker' | 'rooms'
/** `Config.mode`. */
type Mode = 'mock' | 'edge'

export const OURS_FOR_EVERYBODY: BuilderChoice = { everybody: OURS, people: {} }

/**
 * WHEN NO BUILDER IS NAMED: pi, for everybody (Rich, 2026-12-30). But ours in mock mode, whose rooms run a pretend
 * program and no pi; and ours where pi works in our own containers, which are for named people alone.
 */
const usual = (place: PiPlace, mode: Mode) =>
  mode === 'edge' && place === 'rooms' ? PI : OURS

/** The model a builder asks, of those a session offers: undefined when it can work with none, or has no say in it. */
export const modelOf = ({ asks }: Builder, offered: string[]): string | undefined =>
  asks?.find((one) => offered.includes(one))

/** Whether a builder can work with a session that offers these models: ours can with any that we build with. */
export const canWorkWith = (builder: Builder, offered: string[]): boolean =>
  builder.asks === undefined || modelOf(builder, offered) !== undefined

/** `instructor@example.ca=pi`: an email, and a builder's name. */
const ENTRY = /^([^\s@=;]+@[^\s@=;]+)\s*=\s*([^\s@=;]+)$/

/**
 * `MANIFEST_APP_BUILDER`, `usual` when it is not set, and `MANIFEST_APP_BUILDER_PEOPLE`, as
 * `instructor@example.ca=pi,…`. What we cannot follow is thrown, so our server does not start: a
 * person would otherwise be given a builder nobody chose for them. Nothing thrown repeats what was
 * written: it may be an email. `place`: where pi works (`piPlaceFrom`), since only in rooms may everybody have it.
 */
export function choiceFrom(
  env: NodeJS.ProcessEnv,
  place: PiPlace,
  mode: Mode,
): BuilderChoice {
  const everybody = env['MANIFEST_APP_BUILDER']?.trim() || usual(place, mode)
  if (everybody === PI && place !== 'rooms')
    throw new Error(
      'MANIFEST_APP_BUILDER may be pi only with MANIFEST_APP_PI_PLACE=rooms: our own containers have never been tested for safety, so they are not for everybody. Or name the people who may have it in MANIFEST_APP_BUILDER_PEOPLE.',
    )
  if (!NAMES.includes(everybody))
    throw new Error(
      "MANIFEST_APP_BUILDER names no builder we know: it may be 'pi', or 'ours'",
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

/** `MANIFEST_APP_PI_PLACE`: the platform's rooms when it is not set, and what we do not know is thrown, as above. */
export function piPlaceFrom(env: NodeJS.ProcessEnv): PiPlace {
  const place = env['MANIFEST_APP_PI_PLACE']?.trim() || 'rooms'
  if (place !== 'docker' && place !== 'rooms')
    throw new Error("MANIFEST_APP_PI_PLACE is 'docker', or 'rooms' as when it is not set")
  return place
}

/** For our log, at each start: which builder everybody has, and where pi works. Never who is named. */
export function builderSaid(
  { everybody, people }: BuilderChoice,
  place: PiPlace,
  mode: Mode,
): string {
  const others = Object.values(people).filter((name) => name !== everybody).length
  const isPi = everybody === PI
  const who = isPi ? 'pi' : 'Our older builder, ours,'
  const but =
    others === 0 ? '' : `, but for ${others} named in MANIFEST_APP_BUILDER_PEOPLE`
  const where =
    place === 'rooms'
      ? 'pi works in the platform’s rooms.'
      : 'pi works in Docker containers of our own, which are for named people alone.'
  return [
    `${who} builds everybody’s apps${but}.`,
    ...(mode === 'mock' && !isPi
      ? ['The mock has no pi, so that is usual in mock mode.']
      : []),
    ...(isPi || others > 0 || place === 'docker' ? [where] : []),
    ...(isPi
      ? ['MANIFEST_APP_BUILDER=ours would give everybody our older builder.']
      : []),
  ].join(' ')
}

/** The name of a person's builder; everybody's, for somebody whose email we do not know. */
export function builderFor(choice: BuilderChoice, email: string | null): string {
  const key = email?.toLowerCase() ?? ''
  return Object.hasOwn(choice.people, key) ? choice.people[key]! : choice.everybody
}

/** The same, by who they are. */
export const builderOfPerson = (
  store: { personEmail(personId: string): string | undefined },
  personId: string,
  choice: BuilderChoice,
): string => builderFor(choice, store.personEmail(personId) ?? null)
