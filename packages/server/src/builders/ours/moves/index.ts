import type { ToolDef } from '../tool.js'
import { askCwl } from './ask-cwl.js'
import { askPerson } from './ask-person.js'
import { commit } from './commit.js'
import type { RoundContext } from './context.js'
import { done } from './done.js'
import { read } from './read.js'

export const leadMoves = [read, commit, askCwl, askPerson, done] as unknown as ToolDef<
  RoundContext,
  never
>[]
