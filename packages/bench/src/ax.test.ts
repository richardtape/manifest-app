import { describe, expect, it } from 'vitest'
import { pageText, type AxNode, type Fact } from './ax.ts'

/** A page as nested parts; each gets its ids in order, from 1. */
interface Part {
  role: string
  name?: string
  value?: string
  is?: Record<string, unknown>
  fact?: Partial<Fact>
  in?: Part[]
}
function read(...parts: Part[]) {
  const nodes: AxNode[] = []
  const facts = new Map<number, Fact>()
  const add = (part: Part): string => {
    const id = nodes.length + 1
    const node: AxNode = {
      nodeId: String(id),
      ignored: part.role === '',
      role: { value: part.role },
      name: { value: part.name ?? '' },
      ...(part.value === undefined ? {} : { value: { value: part.value } }),
      properties: Object.entries(part.is ?? {}).map(([name, value]) => ({
        name,
        value: { value },
      })),
      backendDOMNodeId: id,
    }
    nodes.push(node)
    facts.set(id, {
      tag: 'DIV',
      attributes: {},
      display: 'block',
      visible: true,
      clickable: null,
      labels: null,
      checked: false,
      disabled: false,
      among: 0,
      ...part.fact,
    })
    node.childIds = (part.in ?? []).map(add)
    return node.nodeId
  }
  add({ role: 'RootWebArea', in: parts })
  return pageText(nodes, facts)
}
const HIDDEN_BOX: Partial<Fact> = {
  tag: 'INPUT',
  attributes: { type: 'checkbox' },
  visible: false,
}
const text = (name: string): Part => ({ role: 'StaticText', name })
const button = (name: string, is = {}): Part => ({
  role: 'button',
  name,
  is,
  fact: { tag: 'BUTTON', display: 'inline-block' },
  in: [text(name)],
})

describe('pageText', () => {
  it('numbers two controls of one name apart, each beside its row', () => {
    const row = (time: string): Part => ({
      role: 'row',
      in: [
        { role: 'cell', in: [text(time)] },
        { role: 'cell', in: [button('Book')] },
      ],
    })
    const page = read(row('10:00'), row('10:15'))
    expect(page.text).toBe('10:00 | [1] button "Book"\n10:15 | [2] button "Book"')
    expect(new Set(page.controls.map((one) => one.node)).size).toBe(2)
  })

  it('says each word once: a button and a label are told by their control', () => {
    const page = read({
      role: 'LabelText',
      fact: { tag: 'LABEL', display: 'inline', labels: 4 },
      in: [
        text('Name '),
        {
          role: 'textbox',
          name: 'Name',
          value: 'Ann',
          is: { required: true },
          fact: { tag: 'INPUT' },
          in: [text('Ann')],
        },
      ],
    })
    expect(page.text).toBe('[1] text field "Name" = "Ann" (required)')
  })

  it('lists a control with no name by whatever tells it apart', () => {
    const fact = { tag: 'INPUT', attributes: { placeholder: 'Your week', name: 'w' } }
    expect(read({ role: 'textbox', fact }).text).toBe(
      '[1] text field (no name; placeholder="Your week", name="w") (empty)',
    )
  })

  it('tells the states that matter', () => {
    expect(read(button('Post', { disabled: true, expanded: false })).text).toBe(
      '[1] button "Post" (collapsed, disabled)',
    )
    expect(read({ role: 'checkbox', name: 'Late', is: { checked: 'true' } }).text).toBe(
      '[1] checkbox "Late" (checked)',
    )
    expect(read({ role: 'textbox', name: 'Day', is: { invalid: 'true' } }).text).toBe(
      '[1] text field "Day" (empty) (invalid)',
    )
  })

  it("lists a select's options, the chosen and the disabled among them", () => {
    const page = read({
      role: 'combobox',
      name: 'Week',
      fact: { tag: 'SELECT' },
      in: [
        { role: 'option', name: 'Week 3', is: { selected: true } },
        { role: 'option', name: 'Week 4', is: { disabled: true } },
      ],
    })
    expect(page.text).toBe(
      '[1] select "Week" = "Week 3" options: "Week 3", "Week 4" (disabled)',
    )
    expect(page.controls).toHaveLength(1)
  })

  it('numbers what a person would press though its role does not say so', () => {
    const card = (clickable: Fact['clickable'], ...inside: Part[]) =>
      read({ role: 'generic', fact: { clickable }, in: inside }).text
    expect(card('looks', text('Quiz one'))).toBe('[1] clickable: Quiz one')
    expect(card('listens', text('Quiz one'))).toBe('[1] clickable: Quiz one')
    expect(card('looks', button('Delete'))).toContain('[2] button "Delete"')
    // A listener around controls is how a framework hears of them.
    expect(card('listens', button('Delete'))).toBe('[1] button "Delete"')
  })

  it('numbers a label only when the page hides its field', () => {
    const label = (labels: number) =>
      read(
        {
          role: 'LabelText',
          fact: { tag: 'LABEL', labels, clickable: 'looks' },
          in: [text('Dark')],
        },
        { role: 'checkbox', name: 'Dark' },
      ).text
    expect(label(4)).toBe('[1] checkbox "Dark" (not checked)')
    expect(label(99)).toContain('[1] clickable')
  })

  it('lists nothing that cannot be seen, and a hidden field by its first label that can', () => {
    const label = (words: string, visible: boolean): Part => ({
      role: visible ? 'LabelText' : '',
      fact: { tag: 'LABEL', labels: 5, clickable: 'looks', visible },
      in: visible ? [text(words)] : [],
    })
    const page = read(
      { role: '', fact: { clickable: 'listens', visible: false } },
      label('Hidden', false),
      { role: 'none', in: [{ role: '', fact: HIDDEN_BOX }] },
      label('Late', true),
    )
    expect(page.text).toBe('[1] checkbox "Late" (not checked)')
  })

  it('tells alerts and dialogs from the rest', () => {
    const page = read(
      { role: 'alert', in: [text('Saved')] },
      {
        role: 'dialog',
        name: 'Sure?',
        in: [{ role: 'heading', is: { level: 2 }, in: [text('Sure?')] }, button('Yes')],
      },
      text('After'),
    )
    expect(page.text).toBe(
      'alert: Saved\ndialog:\n## Sure?\n[1] button "Yes"\nend of dialog\nAfter',
    )
  })
})
