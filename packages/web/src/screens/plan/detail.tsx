import { Button } from '@manifest-app/ui'
import { useId, useState } from 'react'
import { words } from '../../words.js'

/**
 * THE WHOLE PLAN (better apps, D3): the long half, which the builder works from, behind a button
 * beneath the five parts. It is a model's Markdown, shown as TEXT with headings and lists only:
 * everything else is read as the words it is written in, so nothing in it is ever run or linked.
 */
export function WholePlan({ detail }: { detail: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <div>
        <Button
          kind="secondary"
          expanded={open}
          controls={id}
          onClick={() => setOpen(!open)}
        >
          {words.plan.readWhole}
        </Button>
      </div>
      {/* Always there, so the button's `aria-controls` names something. */}
      <div id={id} className="plan__detail" hidden={!open}>
        {open ? blocksOf(detail).map(shown) : null}
      </div>
    </>
  )
}

interface Item {
  text: string
  lists: List[]
}
interface List {
  ordered: boolean
  /** An ordered list's first number, as written. */
  start: number
  /** How far in its marks are written: further in than the item above is a list inside it. */
  indent: number
  items: Item[]
}
type Block =
  | { kind: 'heading'; level: 3 | 4 | 5 | 6; text: string }
  | { kind: 'words'; lines: string[]; fenced: boolean }
  | { kind: 'list'; list: List }

const HEADING = /^ {0,3}(#{1,6})\s+(.*)$/
const ITEM = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/
/** A fence's marker, and what follows it on its line. */
const FENCE = /^\s*(`{3,}|~{3,})(.*)$/

/** The headings, lists and paragraphs of `detail`. What a code fence holds is words alone. */
function blocksOf(detail: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] | null = null
  /** The lists open here, outermost first. */
  let lists: List[] = []
  /** The marker that opened the fence we are in: only its like closes it. */
  let fence: string | null = null
  const say = (line: string) => {
    lists = []
    if (paragraph === null)
      blocks.push({ kind: 'words', lines: (paragraph = []), fenced: fence !== null })
    paragraph.push(line)
  }
  for (const line of detail.split(/\r?\n/)) {
    const [, marker, after = ''] = FENCE.exec(line) ?? []
    if (fence !== null) {
      // The same mark, as long or longer, with nothing after it.
      if (marker?.startsWith(fence) && after.trim() === '') {
        fence = null
        paragraph = null
      } else say(line)
      continue
    }
    if (marker !== undefined) {
      fence = marker
      paragraph = null
      continue
    }
    // A blank line ends a paragraph; a list may carry on past one.
    if (line.trim() === '') {
      paragraph = null
      continue
    }
    const heading = HEADING.exec(line)
    if (heading !== null) {
      // The page's own headings are levels 1 and 2: ours start beneath them.
      const level = Math.max(3, heading[1]!.length) as 3 | 4 | 5 | 6
      blocks.push({ kind: 'heading', level, text: heading[2]! })
      paragraph = null
      lists = []
      continue
    }
    const item = ITEM.exec(line)
    if (item !== null) {
      const [, space = '', number, text = ''] = item
      const indent = space.length
      const ordered = number !== undefined
      while (lists.length > 0 && indent < lists.at(-1)!.indent) lists.pop()
      if (lists.at(-1)?.indent === indent && lists.at(-1)!.ordered !== ordered)
        lists.pop()
      const above = lists.at(-1)
      if (above === undefined || indent > above.indent) {
        const list = { ordered, start: Number(number ?? 1), indent, items: [] }
        if (above === undefined) blocks.push({ kind: 'list', list })
        else above.items.at(-1)!.lists.push(list)
        lists.push(list)
      }
      lists.at(-1)!.items.push({ text, lists: [] })
      paragraph = null
      continue
    }
    // Set in beneath an item: more of that item.
    const open = lists.at(-1)?.items.at(-1)
    if (open !== undefined && /^\s/.test(line)) open.text += `\n${line.trim()}`
    else say(line)
  }
  return blocks
}

function shown(block: Block, at: number) {
  if (block.kind === 'list') return listed(block.list, at)
  if (block.kind === 'words')
    return (
      <p className={block.fenced ? 'plan__fence' : undefined} key={at}>
        {block.lines.join('\n')}
      </p>
    )
  const Heading = `h${block.level}` as const
  return (
    <Heading className="subheading" key={at}>
      {block.text}
    </Heading>
  )
}

function listed(list: List, at: number) {
  const items = list.items.map((item, n) => (
    <li key={n}>
      {item.text}
      {item.lists.map(listed)}
    </li>
  ))
  return list.ordered ? (
    <ol key={at} start={list.start}>
      {items}
    </ol>
  ) : (
    <ul key={at}>{items}</ul>
  )
}
