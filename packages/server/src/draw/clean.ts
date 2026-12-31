import {
  defaultTreeAdapter as make,
  html as spec,
  parse,
  serialize,
  type DefaultTreeAdapterTypes as Tree,
} from 'parse5'
import {
  ANYWHERE,
  ANYWHERE_LIKE,
  HTML,
  HTML_ATTRIBUTES,
  INPUT_TYPES,
  OWN_ATTRIBUTES,
  OWN_ELEMENT,
  SVG,
  SVG_ATTRIBUTES,
} from './allowed.js'
import { GONE, cleanCss } from './clean-css.js'

/**
 * A STRANGER'S PAGE, MADE SAFE TO SHOW. A mock-up comes out of a room where pi, and whatever its page ran, had
 * the run of the place: so did the freezing. This is our server's wall; the browser's is `<iframe sandbox="">`.
 *
 * We read the page as a browser would and write a new one from what is on our lists (allowed.ts, clean-css.ts).
 * What we wrote is read and cleaned again until nothing changes, so it means to a browser what it meant to us.
 */
export const PAGE_MOST = 1024 * 1024
export const PAGE_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"

/** A real page is 17 deep and has 522 elements. Chrome flattens what is over 512 deep. */
const DEEPEST = 200
const MOST_ELEMENTS = 50_000
/** Letters in attributes, as the parser copies them: a few bytes of a page can ask for millions. */
const MOST_IN_ATTRIBUTES = 4 * PAGE_MOST
/** A real page is steady at the second reading. */
const MOST_READINGS = 6

/** Nothing can be pressed. Never `inert`, which would hide the words from a screen reader as well. */
const UNPRESSED = 'html *{pointer-events:none!important}'
/** The same within a component, where a style of the page does not reach. */
const UNPRESSED_WITHIN = '*{pointer-events:none!important}'

const isOurs = (css: string) => css === UNPRESSED || css === UNPRESSED_WITHIN

const PICTURE = /^data:image\/[a-z0-9.+-]+[;,]/i
const PART_OF_PAGE = /^#/
const TAKES_FOCUS = new Set([
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'dialog',
])
/** These have no box that could scroll. */
const NO_BOX = new Set(['br', 'wbr', 'col', 'colgroup', 'option', 'optgroup', 'style'])

/** Never leaves this file: its word is ours, and holds nothing of the page. */
class Refused extends Error {}

/** The page as we send it, or why not. Never a word of the page in `refused`. */
export function cleanPage(bytes: Uint8Array): { html: string } | { refused: string } {
  if (bytes.byteLength > PAGE_MOST) return { refused: 'too large' }
  let page: string
  try {
    page = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { refused: 'not text' }
  }
  if (page.includes('\0')) return { refused: 'not text' }
  try {
    for (let i = 0; i < MOST_READINGS; i++) {
      const again = written(read(page))
      if (Buffer.byteLength(again) > PAGE_MOST) return { refused: 'too large' }
      if (again === page) return { html: page }
      page = again
    }
  } catch (error) {
    if (error instanceof Refused) return { refused: error.message }
    throw error
  }
  return { refused: 'not steady' }
}

/** The page as a browser with no script reads it, given up as soon as it is more than a page could be. */
function read(page: string): Tree.Document {
  let deep = 0
  let elements = 0
  let letters = 0
  return parse(page, {
    scriptingEnabled: false,
    treeAdapter: {
      ...make,
      createElement(tag, namespace, attributes) {
        for (const { name, value } of attributes) letters += name.length + value.length
        if (++elements > MOST_ELEMENTS || letters > MOST_IN_ATTRIBUTES)
          throw new Refused('too much')
        return make.createElement(tag, namespace, attributes)
      },
      onItemPush() {
        if (++deep > DEEPEST) throw new Refused('too deep')
      },
      onItemPop() {
        deep--
      },
    },
  })
}

type Parent = Tree.Element | Tree.DocumentFragment
const { HTML: IN_HTML, SVG: IN_SVG } = spec.NS

/** A new page from what may stay of this one. Its frame is ours: `html`, `head`, `body`, and nothing beside. */
function written(from: Tree.Document): string {
  const page = make.createDocument()
  make.setDocumentType(page, 'html', '', '')
  const root = childNamed(from, 'html')
  const styled = anyStyles(from)

  const html = make.createElement('html', IN_HTML, attributesOf(root, false))
  make.appendChild(page, html)
  const head = element('head')
  make.appendChild(html, head)
  make.appendChild(
    head,
    element('meta', {
      'http-equiv': 'Content-Security-Policy',
      content: PAGE_POLICY,
    }),
  )
  make.appendChild(head, element('meta', { charset: 'utf-8' }))
  inHead(childNamed(root, 'head')?.childNodes ?? [], head)
  make.appendChild(head, style(UNPRESSED))

  const was = childNamed(root, 'body')
  const body = make.createElement('body', IN_HTML, attributesOf(was, styled))
  make.appendChild(html, body)
  copy(was?.childNodes ?? [], body, styled)
  return serialize(page)
}

const childNamed = (parent: Tree.ParentNode | undefined, name: string) =>
  parent?.childNodes.find(
    (node): node is Tree.Element => make.isElementNode(node) && node.tagName === name,
  )

function element(tag: string, attributes: Record<string, string> = {}): Tree.Element {
  const list = Object.entries(attributes).map(([name, value]) => ({ name, value }))
  return make.createElement(tag, IN_HTML, list)
}

function style(css: string): Tree.Element {
  const one = element('style')
  make.insertText(one, css)
  return one
}

const textOf = (node: Tree.ParentNode) =>
  node.childNodes.map((child) => (make.isTextNode(child) ? child.value : '')).join('')

/** One title, what a phone is told of the page's width, and its styles. */
function inHead(nodes: Tree.ChildNode[], head: Tree.Element) {
  const elements = nodes.filter((node) => make.isElementNode(node))
  const said = (node: Tree.Element, name: string) =>
    node.attrs.find((one) => one.name === name)?.value ?? ''
  const viewport = elements.find(
    (node) => node.tagName === 'meta' && said(node, 'name').toLowerCase() === 'viewport',
  )
  if (viewport) {
    const content = plain(said(viewport, 'content'))
    make.appendChild(head, element('meta', { name: 'viewport', content }))
  }
  const title = elements.find((node) => node.tagName === 'title')
  if (title) {
    const words = element('title')
    make.insertText(words, plain(textOf(title)))
    make.appendChild(head, words)
  }
  copy(
    elements.filter((node) => node.tagName === 'style'),
    head,
    false,
  )
}

/** A browser reads a carriage return as a new line, unless it was written as `&#13;`: then only the next one does. */
const plain = (text: string) => text.replace(/\r\n?/g, '\n')

/** What may stay of these nodes, into `to`. By a list of our own, not by recursion: a page says how deep it is. */
function copy(nodes: Tree.ChildNode[], to: Parent, styled: boolean) {
  const left: { from: Tree.ChildNode[]; to: Parent }[] = [{ from: nodes, to }]
  for (let next = left.pop(); next; next = left.pop()) {
    const { from, to } = next
    for (const node of from) {
      if (make.isTextNode(node)) make.insertText(to, plain(node.value))
      if (!make.isElementNode(node) || !stays(node, to)) continue

      const css = node.tagName === 'style' ? cleanCss(textOf(node)) : undefined
      // Ours, from the reading before this one, is written anew.
      if (css !== undefined && isOurs(textOf(node))) continue
      const attributes = attributesOf(node, styled)
      const one = make.createElement(node.tagName, node.namespaceURI, attributes)
      make.appendChild(to, one)

      if (css !== undefined) make.insertText(one, css)
      else if (node.tagName === 'template') {
        const within = make.createDocumentFragment()
        make.setTemplateContent(one as Tree.Template, within)
        left.push({ from: (node as Tree.Template).content.childNodes, to: within })
      } else if (node.namespaceURI === IN_SVG && node.tagName === 'title')
        // Words alone: HTML may stand in it, and a page may be read two ways where the two meet.
        make.insertText(one, plain(textOf(node)))
      else {
        // The browser makes one of its own where there is none, and it would take focus.
        if (node.tagName === 'details' && !childNamed(node, 'summary')) {
          const summary = element('summary', { tabindex: '-1' })
          make.insertText(summary, 'Details')
          make.appendChild(one, summary)
        }
        left.push({ from: node.childNodes, to: one })
      }
    }
  }
  finish(to)
}

/** Whether an element is on our list, and where a browser would have it: never one language's in the other's. */
function stays(node: Tree.Element, parent: Parent): boolean {
  const { tagName, namespaceURI } = node
  const inSvg = make.isElementNode(parent) && parent.namespaceURI === IN_SVG
  const said = (name: string) => node.attrs.find((one) => one.name === name)?.value
  if (tagName === 'style' && !/^(?:text\/css)?$/i.test(said('type') ?? '')) return false
  if (namespaceURI === IN_SVG) return SVG.has(tagName) && (inSvg || tagName === 'svg')
  if (namespaceURI !== IN_HTML || inSvg) return false
  // A plain template shows nothing. Only one that is a component's inside does.
  if (tagName === 'template')
    return /^(?:open|closed)$/i.test(said('shadowrootmode') ?? '')
  return HTML.has(tagName) || OWN_ELEMENT.test(tagName)
}

/** The last words of each part, once all of it is there. */
function finish(top: Parent) {
  const left: Parent[] = [top]
  for (let node = left.pop(); node; node = left.pop()) {
    for (const child of node.childNodes) if (make.isElementNode(child)) left.push(child)
    if (!make.isElementNode(node) || node.namespaceURI !== IN_HTML) continue
    if (node.tagName === 'template') {
      const { content } = node as Tree.Template
      left.push(content)
      make.appendChild(content, style(UNPRESSED_WITHIN))
    }
    // A browser drops the first new line of these two: without another, each reading would lose one.
    const first = node.childNodes[0]
    if (/^(?:pre|textarea)$/.test(node.tagName) && first && make.isTextNode(first))
      if (first.value.startsWith('\n')) first.value = `\n${first.value}`
  }
}

/** What an element keeps of what it says of itself, and whether the keyboard passes it by. */
function attributesOf(node: Tree.Element | undefined, styled: boolean) {
  const kept = new Map<string, string>()
  if (!node) return []
  const { tagName } = node
  const svg = node.namespaceURI === IN_SVG
  const own = !svg && tagName.includes('-') ? OWN_ATTRIBUTES : undefined
  const its = svg ? SVG_ATTRIBUTES : (own ?? HTML_ATTRIBUTES.get(tagName))
  for (const { name, value: raw, prefix } of node.attrs) {
    const value = plain(raw)
    if (
      name === 'href' &&
      (prefix === undefined || prefix === '' || prefix === 'xlink')
    ) {
      // The older `xlink:href` counts only where there is no `href`, as in a browser.
      const links = svg || tagName === 'a'
      if (links && PART_OF_PAGE.test(value) && !(prefix && kept.has('href')))
        kept.set('href', value)
    } else if (prefix) continue
    else if (name === 'style') {
      const css = cleanCss(value)
      if (css.trim()) kept.set(name, css)
    } else if (name === 'src') {
      if (tagName === 'img' && PICTURE.test(value)) kept.set(name, value)
    } else if (name === 'type' && tagName === 'input') {
      if (INPUT_TYPES.has(value.toLowerCase())) kept.set(name, value)
    } else if (name === 'shadowrootmode') {
      if (tagName === 'template') kept.set(name, value.toLowerCase())
    } else if (name === 'popover' && !svg) kept.set(name, value)
    // It would make a style one to be chosen, and so not used; and `<html>` alone still meets the pointer.
    else if (name === 'title' && (tagName === 'style' || tagName === 'html')) continue
    else if (ANYWHERE.has(name) || ANYWHERE_LIKE.test(name)) kept.set(name, value)
    else if (its?.has(name)) {
      // In a drawing these are CSS: an address may be written there in all the ways it may in a style.
      if (!svg || !/[(\\]/.test(value)) kept.set(name, value)
      else {
        const css = cleanCss(value)
        if (!css.includes(GONE)) kept.set(name, css)
      }
    }
  }
  if (outOfReach(node, kept, styled)) kept.set('tabindex', '-1')
  return [...kept].map(([name, value]) => ({ name, value }))
}

function outOfReach(node: Tree.Element, kept: Map<string, string>, styled: boolean) {
  if (kept.has('href')) return node.tagName === 'a'
  if (node.namespaceURI === IN_SVG || node.tagName === 'template') return false
  if (TAKES_FOCUS.has(node.tagName) || kept.has('popover')) return true
  return styled && !NO_BOX.has(node.tagName)
}

/**
 * Whether the page has any style of its own. Any may make a box scroll, and need not say `overflow`: `all:inherit`
 * takes it from a popover. With none, only what is out of reach already does.
 */
function anyStyles(page: Tree.Document): boolean {
  const left: Tree.ParentNode[] = [page]
  for (let node = left.pop(); node; node = left.pop()) {
    if (make.isElementNode(node)) {
      if (node.tagName === 'style' && !isOurs(textOf(node))) return true
      if (node.attrs.some(({ name }) => name === 'style')) return true
      if (node.tagName === 'template' && node.namespaceURI === IN_HTML)
        left.push((node as Tree.Template).content)
    }
    for (const child of node.childNodes) if (make.isElementNode(child)) left.push(child)
  }
  return false
}
