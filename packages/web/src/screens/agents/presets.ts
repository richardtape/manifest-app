import { MINTABLE, type Capability } from './model.js'

/**
 * F7 TASK 4: PRESET PERMISSIONS, MANIFEST'S LAYER, PURE (design §2b, Rich's Q2; D7.8, D7.9). What
 * a key may do on Manifest, as three choices on *Let an agent of your own in*: ***Build and try it
 * out***, first and chosen; ***Only look at it***; ***Choose for yourself***, the eleven boxes with
 * nothing ticked (F6b's rule, kept inside that choice). This replaces F6b's *"nothing ticked"*.
 * *Build and try it out* leaves out, each on purpose: AI on their allowance (`agent:session`: an
 * outside agent thinks with its own provider), secrets (`secret:write`: a value is theirs to give),
 * settings (`project:write`), and going live's records and sign-off (`launch:draft`,
 * `approval:request`: going live is the person's own). Each is a box under *Choose for yourself*.
 */
export type PresetKey = 'build' | 'look' | 'choose'

/** Each preset's set in its own order: the order its sentence says it, and so its row (m223). */
export const PRESETS: readonly {
  key: PresetKey
  capabilities: readonly Capability[] | null
}[] = [
  {
    key: 'build',
    capabilities: [
      'project:read',
      'source:write',
      'build:create',
      'release:create',
      'release:deploy',
      'output:read',
    ],
  },
  { key: 'look', capabilities: ['project:read', 'output:read'] },
  // The eleven boxes, nothing ticked (D7.9).
  { key: 'choose', capabilities: null },
]

export const FIRST: PresetKey = 'build'

/**
 * What [Make it] sends: the preset's set in its own order (minors m223: the platform keeps the order
 * sent, and the row says them in it, as the preset's sentence does), or the boxes ticked in MINTABLE's
 * order.
 */
export function capabilitiesOf(
  preset: PresetKey,
  ticked: ReadonlySet<string>,
): Capability[] {
  const set = PRESETS.find(({ key }) => key === preset)?.capabilities ?? null
  if (set !== null) return [...set]
  return MINTABLE.filter((capability) => ticked.has(capability))
}
