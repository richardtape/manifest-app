import type { Builder } from './builder.js'
import { USUAL_PLACE, type PiPlace } from './choice.js'
import { ours } from './ours/index.js'
import { pi } from './pi/index.js'
import { dockerPlace } from './pi/place.js'
import { roomPlace } from './pi/room-place.js'

/** Finds a builder by its name. */
export type BuilderNamed = (name: string) => Builder

/**
 * Every builder there is, for one server: another is its folder, and a line here. None starts anything until it is
 * used. `owner`: the id of that server's store (`Store.ownId`), by which it knows what it keeps outside from what
 * another server does. `piPlace`: where pi works (`MANIFEST_APP_PI_PLACE`). Made once for a server, and handed on: what
 * is in use is known to whoever clears the rest.
 */
export function buildersOf(owner: string, piPlace: PiPlace = USUAL_PLACE): BuilderNamed {
  const builders = [ours, pi(piPlace === 'rooms' ? roomPlace() : dockerPlace({ owner }))]
  /** The builder of that name. A name we do not know is a mistake of ours, and thrown. */
  return (name) => {
    const found = builders.find((builder) => builder.name === name)
    if (found === undefined) throw new Error(`there is no builder named '${name}'`)
    return found
  }
}
