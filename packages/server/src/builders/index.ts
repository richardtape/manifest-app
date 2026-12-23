import type { Builder } from './builder.js'
import { ours } from './ours/index.js'

/** Every builder there is: another is its folder, and a line here. */
const BUILDERS: Builder[] = [ours]

/** The builder of that name. A name we do not know is a mistake of ours, and thrown. */
export function builderNamed(name: string): Builder {
  const found = BUILDERS.find((builder) => builder.name === name)
  if (found === undefined) throw new Error(`there is no builder named '${name}'`)
  return found
}
