import {
  createBashToolDefinition,
  createLocalBashOperations,
  type ExtensionAPI,
} from '@earendil-works/pi-coding-agent'
import { watched } from '../lib/progress.ts'

/**
 * pi's own `bash`, whole, but that a command which gets nowhere is ended (../lib/progress.ts). By its own factory, so
 * that what pi reads of the tool and gets from it is unchanged.
 */
export default function (pi: ExtensionAPI) {
  const { exec } = createLocalBashOperations()
  pi.registerTool(
    createBashToolDefinition(process.cwd(), { operations: { exec: watched(exec) } }),
  )
}
