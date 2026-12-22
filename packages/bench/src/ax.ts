/**
 * Chrome's accessibility tree as the text a model works a page from: what a person would
 * read, in order, each control numbered. The tree says roles, names and states; the DOM
 * snapshot beside it says what the tree leaves out: which box starts a new line, what a
 * field is for, and what is pressable though no one marked it as a button.
 */

export interface AxNode {
  nodeId: string
  ignored: boolean
  role?: { value: string }
  name?: { value: string }
  value?: { value: unknown }
  properties?: { name: string; value: { value?: unknown } }[]
  childIds?: string[]
  backendDOMNodeId?: number
}

/** `DOMSnapshot.captureSnapshot`, with the computed styles of `STYLES`. */
export interface Snapshot {
  strings: string[]
  documents: {
    frameId: number
    nodes: {
      parentIndex: number[]
      nodeName: number[]
      backendNodeId: number[]
      attributes: number[][]
      isClickable: { index: number[] }
      inputChecked: { index: number[] }
      contentDocumentIndex: { index: number[]; value: number[] }
    }
    layout: { nodeIndex: number[]; styles: number[][] }
  }[]
}
export const STYLES = [
  'display',
  'cursor',
  // What a choice shows itself by.
  'background-color',
  'background-image',
  'border-top-color',
  'border-top-width',
  'color',
  'outline-style',
  'outline-color',
  'box-shadow',
  'font-weight',
]

/** What the DOM knows of one element. */
export interface Fact {
  tag: string
  attributes: Record<string, string>
  display: string
  /** Pressable by its looks (the hand begins here) or by a listener of its own. */
  clickable: 'looks' | 'listens' | null
  /** For a label: the field it is for. */
  labels: number | null
  /** For a field. */
  checked: boolean
  disabled: boolean
  /** How it is painted, and the box it shares with others like it. */
  paint: string
  among: number
}

export interface Control {
  /** Chrome's id of its element, good until the page is left. */
  node: number
  /** What it is called: `button "Book"`. */
  said: string
}

const FIELDS = ['INPUT', 'SELECT', 'TEXTAREA']

export function factsOf(snapshot: Snapshot): {
  facts: Map<number, Fact>
  /** Each iframe element's document, by Chrome's frame id. */
  frames: Map<number, string>
} {
  const facts = new Map<number, Fact>()
  const frames = new Map<number, string>()
  const text = (index: number | undefined) => snapshot.strings[index ?? -1] ?? ''
  for (const { nodes, layout } of snapshot.documents) {
    const styles = new Map(layout.nodeIndex.map((node, at) => [node, layout.styles[at]]))
    const cursor = (node: number) => text(styles.get(node)?.[1])
    const listens = new Set(nodes.isClickable.index)
    const tags = nodes.nodeName.map((name) => text(name).toUpperCase())
    const attributes = nodes.attributes.map((pairs) => {
      const found: Record<string, string> = {}
      for (let i = 0; i < pairs.length; i += 2) found[text(pairs[i])] = text(pairs[i + 1])
      return found
    })
    const checked = new Set(nodes.inputChecked.index)
    const children = new Map<number, number>()
    nodes.parentIndex.forEach((parent, at) => {
      if (!tags[at]?.startsWith('#'))
        children.set(parent, (children.get(parent) ?? 0) + 1)
    })
    const disabled = (node: number) => {
      for (let at = node; at >= 0; at = nodes.parentIndex[at] ?? -1)
        if (
          (at === node || tags[at] === 'FIELDSET') &&
          attributes[at]?.['disabled'] !== undefined
        )
          return true
      return false
    }
    /** The nearest box around it that holds more than it. */
    const among = (node: number) => {
      let at = nodes.parentIndex[node] ?? -1
      while (at >= 0 && children.get(at) === 1) at = nodes.parentIndex[at] ?? -1
      return at
    }
    const within = (node: number, ancestor: number) => {
      let at = node
      while (at >= 0 && at !== ancestor) at = nodes.parentIndex[at] ?? -1
      return at === ancestor
    }
    tags.forEach((tag, at) => {
      if (tag.startsWith('#')) return
      const parent = nodes.parentIndex[at] ?? -1
      const own = attributes[at] ?? {}
      // The body and its direct children are where frameworks listen for everything.
      const root = tag === 'HTML' || tag === 'BODY' || tags[parent] === 'BODY'
      const labelled =
        tag !== 'LABEL'
          ? -1
          : tags.findIndex(
              (other, i) =>
                FIELDS.includes(other) &&
                (own['for'] ? attributes[i]?.['id'] === own['for'] : within(i, at)),
            )
      facts.set(nodes.backendNodeId[at] as number, {
        tag,
        attributes: own,
        display: text(styles.get(at)?.[0]),
        clickable:
          cursor(at) === 'pointer' && cursor(parent) !== 'pointer'
            ? 'looks'
            : listens.has(at) && !root
              ? 'listens'
              : null,
        labels: labelled < 0 ? null : (nodes.backendNodeId[labelled] as number),
        checked: checked.has(at),
        disabled: FIELDS.includes(tag) && disabled(at),
        paint: (styles.get(at) ?? []).slice(2).join(),
        among: nodes.backendNodeId[among(at)] ?? 0,
      })
    })
    nodes.contentDocumentIndex.index.forEach((node, at) => {
      const inside = snapshot.documents[nodes.contentDocumentIndex.value[at] as number]
      if (inside) frames.set(nodes.backendNodeId[node] as number, text(inside.frameId))
    })
  }
  return { facts, frames }
}

/** Chrome's roles for what a person can work, in a person's words. */
const CONTROLS: Record<string, string> = {
  button: 'button',
  link: 'link',
  textbox: 'text field',
  searchbox: 'search field',
  combobox: 'combobox',
  checkbox: 'checkbox',
  radio: 'radio',
  switch: 'switch',
  option: 'option',
  tab: 'tab',
  treeitem: 'tree item',
  menuitem: 'menu item',
  menuitemcheckbox: 'menu item',
  menuitemradio: 'menu item',
  slider: 'slider',
  spinbutton: 'number field',
  Date: 'date field',
  InputTime: 'time field',
  DateTime: 'date and time field',
  ColorWell: 'color field',
  DisclosureTriangle: 'expander',
}
/** What `type` wants, for the fields whose value has one form. */
export const FORMS: Record<string, string> = {
  date: 'YYYY-MM-DD',
  time: 'HH:MM, 24-hour',
  'datetime-local': 'YYYY-MM-DDTHH:MM',
  month: 'YYYY-MM',
  week: 'YYYY-Www',
  color: '#rrggbb',
}
const HOLDS_TEXT = [
  'textbox',
  'searchbox',
  'combobox',
  'spinbutton',
  'Date',
  'InputTime',
  'DateTime',
]
const CHECKABLE = ['checkbox', 'radio', 'switch', 'menuitemcheckbox', 'menuitemradio']
const LONGEST_VALUE = 2000

const squash = (text: string) => text.replace(/\s+/g, ' ').trim()
const quote = (text: string) => `"${text.replace(/\r?\n/g, '\\n')}"`

export function pageText(
  tree: AxNode[],
  facts: Map<number, Fact>,
  /** The trees of the frames in the page, by their iframe's element. */
  frames: Map<number, AxNode[]> = new Map(),
  /** The element under the mouse, whose colours may only say so. */
  hovered: number | null = null,
): { text: string; controls: Control[] } {
  // Node ids are per frame, so each node carries its own children.
  interface Node {
    ax: AxNode
    role: string
    fact: Fact | undefined
    children: Node[]
  }
  const build = (nodes: AxNode[]): Node | null => {
    const byId = new Map(nodes.map((node) => [node.nodeId, node]))
    const make = (ax: AxNode): Node => {
      const id = ax.backendDOMNodeId
      const inside = id === undefined ? undefined : frames.get(id)
      const frame = inside && build(inside)
      return {
        ax,
        role: ax.ignored ? '' : (ax.role?.value ?? ''),
        fact: id === undefined ? undefined : facts.get(id),
        children: frame
          ? [frame]
          : (ax.childIds ?? []).flatMap((child) => {
              const found = byId.get(child)
              return found ? [make(found)] : []
            }),
      }
    }
    return nodes[0] ? make(nodes[0]) : null
  }
  const root = build(tree)
  if (!root) return { text: '', controls: [] }

  const property = (node: Node, name: string) =>
    node.ax.properties?.find((one) => one.name === name)?.value.value
  const nameOf = (node: Node) => squash(node.ax.name?.value ?? '')
  const editor = (node: Node) =>
    node.fact?.attributes['contenteditable'] !== undefined &&
    node.fact.attributes['contenteditable'] !== 'false'
  /** The kind of control this is, or null. */
  const kindOf = (node: Node): string | null => {
    if (node.ax.ignored || node.ax.backendDOMNodeId === undefined) return null
    const { tag, attributes } = node.fact ?? {}
    if (editor(node)) return 'text area'
    if (tag === 'SELECT')
      return property(node, 'multiselectable') ? 'select, many' : 'select'
    if (tag === 'INPUT') {
      const type = attributes?.['type']?.toLowerCase()
      if (type === 'file') return 'file field'
      if (type === 'password') return 'password field'
      if (type === 'month') return 'month field'
      if (type === 'week') return 'week field'
    }
    if (tag === 'TEXTAREA') return 'text area'
    return CONTROLS[node.role] ?? null
  }

  const every = (node: Node, visit: (node: Node) => void) => {
    visit(node)
    for (const child of node.children) every(child, visit)
  }
  const listed = new Set<number>()
  const names = new Set<string>()
  every(root, (node) => {
    if (kindOf(node) === null) return
    listed.add(node.ax.backendDOMNodeId as number)
    names.add(nameOf(node))
  })
  const textIn = (node: Node): string => {
    if (node.role === 'StaticText') return node.ax.name?.value ?? ''
    if (kindOf(node) !== null) return ''
    return node.children.map(textIn).join(' ')
  }
  const shown = (node: Node) => squash(node.children.map(textIn).join(' '))
  const holds = (node: Node, wanted: (node: Node) => boolean): boolean =>
    node.children.some((child) => wanted(child) || holds(child, wanted))
  /**
   * A label whose field the page hides, drawing the choice itself: to a person it IS the
   * field. Only the first label of a field is.
   */
  const hidden = new Map<number, { fact: Fact; kind: string }>()
  const stoodFor = new Set<number>()
  every(root, (node) => {
    const field = node.fact?.tag === 'LABEL' ? node.fact.labels : null
    const id = node.ax.backendDOMNodeId
    if (field === null || id === undefined || listed.has(field) || stoodFor.has(field))
      return
    const fact = facts.get(field)
    const type = fact?.attributes['type']?.toLowerCase() ?? ''
    if (!fact || !/^(checkbox|radio|file)$/.test(type)) return
    stoodFor.add(field)
    hidden.set(id, { fact, kind: type === 'file' ? 'file field' : type })
  })
  /** Something to press that is no control by its role. */
  const pressable = (node: Node): boolean => {
    const { fact } = node
    if (!fact || node.ax.backendDOMNodeId === undefined) return false
    // A label presses its field, which is listed itself unless the page hides it.
    if (fact.tag === 'LABEL')
      return (
        fact.labels !== null && !listed.has(fact.labels) && !stoodFor.has(fact.labels)
      )
    if (fact.clickable === 'looks') return true
    return (
      fact.clickable === 'listens' &&
      !holds(node, (one) => kindOf(one) !== null || one.fact?.clickable != null)
    )
  }

  /** Choices of one group whose words are the same (stars) are told apart by their value. */
  const wordsOf = (node: Node) => nameOf(node) || shown(node)
  const alike = new Map<string, number>()
  const choice = (node: Node) => {
    const fact = hidden.get(node.ax.backendDOMNodeId ?? -1)?.fact ?? node.fact
    return /^(checkbox|radio)$/.test(fact?.attributes['type']?.toLowerCase() ?? '')
      ? fact
      : undefined
  }
  const sameWords = (node: Node, fact: Fact) =>
    `${fact.attributes['name']}|${wordsOf(node)}`
  every(root, (node) => {
    const fact = choice(node)
    if (fact)
      alike.set(sameWords(node, fact), (alike.get(sameWords(node, fact)) ?? 0) + 1)
  })
  const valueOf = (node: Node) => {
    const fact = choice(node)
    const value = fact?.attributes['value']
    return fact && value && (alike.get(sameWords(node, fact)) ?? 0) > 1
      ? ` value=${quote(value)}`
      : ''
  }
  const odd = oddOnes()
  /** Options already printed, and the control they were printed with. */
  const printed = new Map<string, number>()

  const controls: Control[] = []
  const lines: string[] = []
  let line = ''
  let inRow = false
  /** A control ended the line so far: the next starts one of its own. */
  let afterControl = false
  const write = (text: string) => {
    line += text
    if (text.trim()) afterControl = false
  }
  const apart = (text: string) => write(` ${text} `)
  const breakLine = () => {
    if (inRow) return write(' ')
    const done = squash(line)
    if (done !== '' && done !== '-') lines.push(done)
    line = ''
  }

  /** Its kind and name, or with no name whatever tells it apart. */
  const called = (node: Node, kind: string): string => {
    const name = nameOf(node)
    if (name) return `${kind} ${quote(name)}${valueOf(node)}`
    const attributes = node.fact?.attributes ?? {}
    const hints = ['placeholder', 'title', 'name', 'id', 'type', 'class']
      .filter((key) => attributes[key])
      .slice(0, 2)
      .map((key) => `${key}=${quote(squash(attributes[key] ?? ''))}`)
    return `${kind} (no name${hints.length ? `; ${hints.join(', ')}` : ''})`
  }
  /** What it holds and the state it is in. */
  const state = (node: Node, kind: string): string => {
    const { fact } = node
    const attributes = fact?.attributes ?? {}
    const name = nameOf(node)
    const parts: string[] = []
    // What is on its face, when its name says otherwise.
    const face = kind === 'text area' || fact?.tag === 'SELECT' ? '' : shown(node)
    if (face && name && !HOLDS_TEXT.includes(node.role) && !name.includes(face))
      parts.push(`showing ${quote(face)}`)

    const options: string[] = []
    if (fact?.tag === 'SELECT') {
      const chosen: string[] = []
      every(node, (one) => {
        if (one.role !== 'option') return
        const option = quote(nameOf(one))
        if (property(one, 'selected') === true) chosen.push(option)
        options.push(property(one, 'disabled') ? `${option} (disabled)` : option)
      })
      parts.push(`= ${chosen.join(', ') || 'nothing chosen'}`)
    } else {
      const value = String(node.ax.value?.value ?? '')
      const text = editor(node) || kind === 'text area' || HOLDS_TEXT.includes(node.role)
      if (value)
        parts.push(
          `= ${quote(value.length > LONGEST_VALUE ? `${value.slice(0, LONGEST_VALUE)}…` : value)}`,
        )
      else if (text) {
        parts.push('(empty)')
        const placeholder = squash(attributes['placeholder'] ?? '')
        if (name && placeholder && placeholder !== name)
          parts.push(`(placeholder ${quote(placeholder)})`)
      }
    }

    const states: string[] = []
    const form =
      fact?.tag === 'INPUT' ? FORMS[attributes['type']?.toLowerCase() ?? ''] : undefined
    if (form) states.push(form)
    if (CHECKABLE.includes(node.role)) {
      const checked = String(property(node, 'checked') ?? 'false')
      states.push(
        checked === 'true'
          ? 'checked'
          : checked === 'mixed'
            ? 'partly checked'
            : 'not checked',
      )
    }
    if (property(node, 'selected') === true) states.push('selected')
    const pressed = property(node, 'pressed')
    if (pressed !== undefined)
      states.push(String(pressed) === 'true' ? 'pressed' : 'not pressed')
    const expanded = property(node, 'expanded')
    if (expanded !== undefined && fact?.tag !== 'SELECT')
      states.push(expanded === true ? 'expanded' : 'collapsed')
    const current = attributes['aria-current']
    if (current && current !== 'false') states.push('current')
    if (property(node, 'required') === true) states.push('required')
    const invalid = property(node, 'invalid')
    if (invalid !== undefined && String(invalid) !== 'false') states.push('invalid')
    if (property(node, 'readonly') === true) states.push('read-only')
    if (property(node, 'disabled') === true) states.push('disabled')
    const differs = odd.get(node.ax.backendDOMNodeId as number)
    if (differs && states.length === 0) states.push(differs)
    if (states.length) parts.push(`(${states.join(', ')})`)
    if (options.length) {
      const all = options.join(', ')
      const before = printed.get(all)
      parts.push(before ? `options as in [${before}]` : `options: ${all}`)
      if (!before) printed.set(all, controls.length)
    }
    return parts.join(' ')
  }
  const number = (node: Node, said: string) => {
    controls.push({ node: node.ax.backendDOMNodeId as number, said })
    return `[${controls.length}]`
  }

  /** Its words follow it on the page; one with none is told by what it has. */
  const clickable = (node: Node): string => {
    const words = shown(node)
    const said = words
      ? `clickable ${quote(words.slice(0, 80))}`
      : called(node, 'clickable')
    const differs = odd.get(node.ax.backendDOMNodeId as number)
    return `${number(node, said)} ${words ? 'clickable' : said}${differs ? ` (${differs})` : ''}:`
  }

  /** `quiet`: inside a control, whose name already said the words. */
  const walk = (node: Node, quiet: boolean): void => {
    const { role, fact } = node
    if (role === 'StaticText') {
      if (!quiet) write(node.ax.name?.value ?? '')
      return
    }
    if (role === 'LineBreak') return breakLine()
    if (role === 'ListMarker') return
    const kind = kindOf(node)
    const display = fact?.display ?? ''
    const block =
      role === 'RootWebArea' ||
      (display !== '' && !/^(inline|contents|none)/.test(display))
    const children = (silent: boolean) => {
      for (const child of node.children) walk(child, silent)
    }

    if (kind !== null) {
      if (block || (afterControl && !inRow)) breakLine()
      const said = called(node, kind)
      apart(`${number(node, said)} ${said} ${state(node, kind)}`)
      afterControl = true
      // A field's own parts are not the page's; a link's or a card's may hold more controls.
      const whole =
        editor(node) || HOLDS_TEXT.includes(node.role) || FIELDS.includes(fact?.tag ?? '')
      if (!whole) children(true)
      if (block) breakLine()
      return
    }
    const field = quiet ? undefined : hidden.get(node.ax.backendDOMNodeId ?? -1)
    if (field) {
      if (block || (afterControl && !inRow)) breakLine()
      const words = shown(node)
      const said = words
        ? `${field.kind} ${quote(words)}${valueOf(node)}`
        : called({ ...node, fact: field.fact }, field.kind)
      const states = [
        ...(field.fact.disabled ? ['disabled'] : []),
        ...(field.kind === 'file field'
          ? []
          : [field.fact.checked ? 'checked' : 'not checked']),
      ]
      apart(
        `${number(node, said)} ${said}${states.length ? ` (${states.join(', ')})` : ''}`,
      )
      afterControl = true
      children(true)
      if (block) breakLine()
      return
    }
    // A table with no headings has no rows by its roles.
    if (role === 'row' || fact?.tag === 'TR') {
      breakLine()
      const outer = inRow
      if (!quiet && pressable(node)) apart(clickable(node))
      inRow = true
      const cells = node.children.flatMap(function cell(child): Node[] {
        const tag = child.fact?.tag ?? ''
        return child.ax.ignored && !/^T[DH]$/.test(tag)
          ? child.children.flatMap(cell)
          : [child]
      })
      cells.forEach((cell, at) => {
        if (at > 0 && !quiet) write(' | ')
        walk(cell, quiet)
      })
      inRow = outer
      return breakLine()
    }
    if (block || /^inline-/.test(display)) {
      if (block) breakLine()
      else write(' ')
    }
    if (!quiet && pressable(node)) apart(clickable(node))
    if (role === 'heading' && !quiet)
      write(`${'#'.repeat(Number(property(node, 'level') ?? 2))} `)
    else if (role === 'listitem' && !quiet) {
      const marker = node.children.find((child) => child.role === 'ListMarker')?.ax.name
        ?.value
      write(/\w/.test(marker ?? '') ? `${marker} ` : '- ')
    } else if (
      (role === 'alert' || role === 'dialog' || role === 'alertdialog') &&
      !quiet
    ) {
      const name = nameOf(node)
      const has = shown(node)
      if (role !== 'alert' || has) {
        breakLine()
        write(
          `${role === 'alert' ? 'alert' : 'dialog'}${name && !has.includes(name) ? ` ${quote(name)}` : ''}: `,
        )
        if (role !== 'alert') breakLine()
      }
    } else if (role === 'image' && !quiet && nameOf(node))
      apart(`image ${quote(nameOf(node))}`)
    else if ((role === 'progressbar' || role === 'meter') && !quiet)
      apart(
        `${role} ${nameOf(node) ? `${quote(nameOf(node))} ` : ''}${Math.round(Number(node.ax.value?.value ?? 0) * 100) / 100}`,
      )
    else if (role === 'Iframe' && !quiet && node.children.length === 0)
      apart('(a frame that cannot be read)')

    // A label's words are its field's name, said there.
    const said = role === 'LabelText' && names.has(shown(node))
    children(quiet || said)
    if (/dialog$/.test(role) && !quiet) {
      breakLine()
      write('end of dialog')
      breakLine()
    }
    if (block) breakLine()
    else if (/^inline-/.test(display)) write(' ')
  }
  walk(root, false)
  breakLine()
  return { text: lines.join('\n'), controls }

  /** Those painted unlike the others of their kind beside them, as a chosen card or slot is. */
  function oddOnes(): Map<number, string> {
    interface One {
      id: number
      classes: string[]
      own: string
      all: string
      /** It is no control by its role, so its looks are all it has. */
      bare: boolean
    }
    const groups = new Map<string, One[]>()
    every(root as Node, (node) => {
      const { fact } = node
      const id = node.ax.backendDOMNodeId
      if (!fact || id === undefined) return
      const bare = kindOf(node) === null
      if (bare ? !pressable(node) : !/^(button|link)$/.test(node.role)) return
      const { attributes } = fact
      const told = ['selected', 'checked', 'pressed', 'current'].map(
        (key) => attributes[`aria-${key}`],
      )
      const own = [attributes['class'], attributes['style'], ...told].join('|')
      const key = `${fact.among}|${fact.tag}`
      const classes = (attributes['class'] ?? '').split(/\s+/).filter(Boolean)
      const one = { id, classes, own, all: `${own}|${fact.paint}`, bare }
      groups.set(key, [...(groups.get(key) ?? []), one])
    })
    const found = new Map<number, string>()
    for (const group of groups.values()) {
      const looks = new Map<string, One[]>()
      for (const one of group) looks.set(one.all, [...(looks.get(one.all) ?? []), one])
      if (looks.size < 2) continue
      const [most = [], next = []] = [...looks.values()].sort(
        (a, b) => b.length - a.length,
      )
      const usual = most.length > group.length / 2 ? most : null
      // Of buttons, two that differ are only two buttons (Save, Cancel).
      if (!usual && (looks.size > 2 || !group.every((one) => one.bare))) continue
      const extra = (one: One, than: One[]) =>
        one.classes.filter((name) => !than[0]?.classes.includes(name))
      const mark = (ones: One[], than: One[]) => {
        for (const one of ones) {
          if (one.id === hovered && one.own === than[0]?.own) continue
          const names = extra(one, than).slice(0, 3).join(' ')
          found.set(one.id, `looks different${names ? `: ${names}` : ''}`)
        }
      }
      if (usual)
        mark(
          group.filter((one) => !usual.includes(one)),
          usual,
        )
      // One of each, or as many: the one with more to it is the odd one, if either is.
      else if (
        most[0] &&
        extra(most[0], next).length === 0 &&
        next[0] &&
        extra(next[0], most).length > 0
      )
        mark(next, most)
      else if (
        next[0] &&
        extra(next[0], most).length === 0 &&
        most[0] &&
        extra(most[0], next).length > 0
      )
        mark(most, next)
      else {
        mark(most, next)
        mark(next, most)
      }
    }
    return found
  }
}
