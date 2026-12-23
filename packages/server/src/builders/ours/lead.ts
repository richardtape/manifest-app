import type { Change } from '../../platform/source.js'
import { defineAgent } from '../../runtime/agent.js'
import { leadMoves } from './moves/index.js'
import { LEAD_PROMPT, toldOf } from './prompt.js'
import { movesOf } from './tool.js'
import { brief } from './view.js'

export type LeadMove =
  | { kind: 'read'; paths: string[] }
  | { kind: 'commit'; message: string; changes: Change[]; line: string; account: string }
  | {
      kind: 'ask_cwl'
      brief: {
        whoGetsIn: string
        youSee: string
        studentsSee: string
        namedEmails: string[]
      }
    }
  | { kind: 'ask_person'; ask: string; default: string | null; secret: string | null }
  | { kind: 'done'; line: string; cannot: string | null; account: string }

export const lead = defineAgent({
  name: 'lead',
  instructions: LEAD_PROMPT,
  told: (view) => toldOf(LEAD_PROMPT, view),
  brief,
  answer: movesOf(leadMoves),
})
