import type { Builder } from './builder.js'
import { ours } from './ours/index.js'
import { pi } from './pi/index.js'
import { dockerPlace } from './pi/place.js'

/**
 * Every builder there is, for one server: another is its folder, and a line here. None starts anything until it is
 * used. `owner`: the id of that server's store (`Store.ownId`), by which it knows what it keeps outside from what
 * another server does. Made once: what is in use is known to whoever clears the rest.
 */
export function buildersOf(owner?: string): (name: string) => Builder {
  const builders = [ours, pi(dockerPlace(owner === undefined ? {} : { owner }))]
  /** The builder of that name. A name we do not know is a mistake of ours, and thrown. */
  return (name) => {
    const found = builders.find((builder) => builder.name === name)
    if (found === undefined) throw new Error(`there is no builder named '${name}'`)
    return found
  }
}

/** For what only asks about a builder. With no owner, pi starts no container. */
export const builderNamed = buildersOf()
