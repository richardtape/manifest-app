import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { writeRefused } from '../lib/guarding.ts'

/** Sends back a `write` or an `edit` our server would refuse later. A help, never the control. */
export default function (pi: ExtensionAPI) {
  pi.on('tool_call', async (event) => {
    if (event.toolName !== 'write' && event.toolName !== 'edit') return undefined
    const reason = writeRefused(event.toolName, event.input, '/workspace')
    return reason === null ? undefined : { block: true, reason }
  })
}
