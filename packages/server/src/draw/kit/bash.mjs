// pi's own `bash`, whole, but that a command which is stuck is ended (moves.mjs). By its own factory, so that what pi
// reads of the tool and gets from it is unchanged. pi.mjs starts pi with this, and says what it draws.
import {
  createBashToolDefinition,
  createLocalBashOperations,
} from '@earendil-works/pi-coding-agent'
import { appendFileSync } from 'node:fs'
import { signOf, watched } from './moves.mjs'

/** So many in a row with nothing changed between them, and pi will not get out of it by itself. */
const MOST = 3
/** What pi then ends with, and nothing else of its ends with: our server tells it, in its next prompt (draw/go-on.ts). */
const STUCK = 75

export default function (pi) {
  const { MFA_DESIGN, MFA_LOOKS_MS, MFA_STUCK } = process.env
  const { exec } = createLocalBashOperations()
  const its = watched(exec, {
    every: Number(MFA_LOOKS_MS),
    most: MOST,
    sign: () => signOf(MFA_DESIGN),
    stuck() {
      try {
        // One letter for each: pi.mjs reads how long it is.
        appendFileSync(MFA_STUCK, '.')
      } catch {
        // It is for our records alone, and stands in nobody's way.
      }
    },
    gaveUp: () => process.exit(STUCK),
  })
  pi.registerTool(createBashToolDefinition(process.cwd(), { operations: { exec: its } }))
}
