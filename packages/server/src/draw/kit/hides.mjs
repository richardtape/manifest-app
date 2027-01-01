/**
 * WHAT A FROZEN PAGE HIDES FROM WHOEVER READS IT, for freeze.mjs to name, and pi to mend. Nothing in a mock-up can be
 * pressed, so what lies outside a box that scrolls or cuts off its content is never seen. Named: a box that scrolls and
 * has more than it shows; one that cuts off words; a fixed box that goes on below the screen; and a page that does not
 * scroll, or is wider than its screen. Left alone, so that pi is not sent chasing nothing: decoration without words or marked `aria-hidden`, words
 * cut with an ellipsis or by a count of lines, words for a screen reader alone, boxes that are shut, what an endless
 * animation carries in and out, and a sliver of a letter.
 *
 * It runs within the page, which has its scripts off: so it is whole in itself, and waits for nothing.
 *
 * @returns {string[]}
 */
export function hides() {
  const NAMED_MOST = 8
  const styles = new Map()
  const styleOf = (box) => {
    if (!styles.has(box)) styles.set(box, getComputedStyle(box))
    return styles.get(box)
  }
  /** The box around this one as it is shown: through a component's slot, and out of its inside. */
  const around = (box) =>
    box.assignedSlot ?? box.parentElement ?? box.getRootNode().host ?? null
  const html = document.documentElement
  const body = document.body
  /** Either's `overflow` is the window's, and not its own: `html`'s, or `body`'s where that has none. */
  const { overflowX: onX, overflowY: onY } = styleOf(html)
  const windows = onX === 'visible' && onY === 'visible' ? body : html
  const isWindows = (box) => box === html || box === windows

  const every = []
  const texts = []
  const look = (root) => {
    // What comes in once has come in: an entrance is no reason to hide.
    for (const moving of root.getAnimations())
      try {
        moving.finish()
      } catch {
        // One without an end.
      }
    const walk = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    )
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.data.trim() !== '') texts.push(node)
        continue
      }
      every.push(node)
      if (node.shadowRoot) look(node.shadowRoot)
    }
  }
  look(document)

  const named = (box) => {
    const { host } = box.getRootNode()
    const by =
      box.id !== ''
        ? `#${box.id}`
        : [...box.classList]
            .slice(0, 2)
            .map((one) => `.${one}`)
            .join('')
    return `${host ? `${host.localName} > ` : ''}${box.localName}${by}`
  }
  const isShown = (box) =>
    box.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const isTiny = ({ width, height }) => width <= 2 || height <= 2
  /** Cut to nothing on purpose, as what is only for a screen reader is. */
  const isCutAway = ({ clip, clipPath }) =>
    /^rect\((?:[01]px,? ?){4}\)$/.test(clip) || /^inset\((?:50|100)%/.test(clipPath)
  const isDecoration = (box) => {
    for (let one = box; one; one = around(one))
      if (one.getAttribute('aria-hidden') === 'true' || isCutAway(styleOf(one)))
        return true
    return false
  }
  const isEndless = (box) =>
    styleOf(box).animationName !== 'none' &&
    box
      .getAnimations()
      .some(
        ({ playState, effect }) =>
          playState === 'running' && effect?.getTiming().iterations === Infinity,
      )
  /** Whether a box that is out of the flow is still placed, and so cut, by this one. */
  const holds = (box, how) => {
    const { position, transform, filter, perspective, contain } = styleOf(box)
    if (how === 'absolute' && position !== 'static') return true
    return (
      [transform, filter, perspective].some((one) => one !== 'none') ||
      /paint|layout|strict|content/.test(contain)
    )
  }
  const scrolls = (overflow) => overflow === 'auto' || overflow === 'scroll'
  const cuts = (overflow) => overflow === 'hidden' || overflow === 'clip'

  const said = []

  const wide = html.scrollWidth
  if (!cuts(styleOf(windows).overflowX) && wide > innerWidth + 1)
    said.push(`the page is wider than the screen: ${wide}px`)

  for (const box of every) {
    if (!(box instanceof HTMLElement) || isWindows(box) || box.localName === 'select')
      continue
    const { overflowX, overflowY } = styleOf(box)
    if (!scrolls(overflowX) && !scrolls(overflowY)) continue
    const { clientWidth, clientHeight, scrollWidth, scrollHeight } = box
    if (isTiny({ width: clientWidth, height: clientHeight })) continue
    const across = scrolls(overflowX) ? scrollWidth - clientWidth : 0
    const down = scrolls(overflowY) ? scrollHeight - clientHeight : 0
    // A few pixels are rounding, or a shadow.
    if (Math.max(across, down) <= 4 || !isShown(box) || isDecoration(box)) continue
    const much = [down > 4 && `${down}px below`, across > 4 && `${across}px to the side`]
    said.push(
      `${named(box)} scrolls, and nobody can scroll it: ${much.filter(Boolean).join(' and ')} is never seen`,
    )
  }

  /** The first words cut by each box, and how far they go beyond it. */
  const cut = new Map()
  const blame = (box, how, words, px) => {
    const was = cut.get(box)
    cut.set(box, was ? { ...was, px: Math.max(was.px, px) } : { how, words, px })
  }

  /** One line of words, by the boxes around it, from the nearest: the first that cuts it is to blame. */
  const follow = (from, words, rect) => {
    let { left, right, top, bottom } = rect
    const high = bottom - top
    // Half a letter across; and half a line down, for lines set close are cut a little by any box.
    const letter = Math.min(high, 24) / 2
    let loose = null
    for (let box = from; box; box = around(box)) {
      if (isEndless(box)) return
      if (loose !== null && !holds(box, loose.how)) continue
      loose = null
      const style = styleOf(box)
      const its = box.getBoundingClientRect()
      if (!isWindows(box) && style.display !== 'inline' && style.display !== 'contents') {
        const edge = {
          left: its.left + parseFloat(style.borderLeftWidth),
          right: its.right - parseFloat(style.borderRightWidth),
          top: its.top + parseFloat(style.borderTopWidth),
          bottom: its.bottom - parseFloat(style.borderBottomWidth),
        }
        const x = style.overflowX !== 'visible'
        const y = style.overflowY !== 'visible'
        if (
          (x || y) &&
          isTiny({ width: edge.right - edge.left, height: edge.bottom - edge.top })
        )
          return
        const meant =
          style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none'
        if (!meant) {
          const side = cuts(style.overflowX)
            ? Math.max(right - edge.right, edge.left - left)
            : 0
          const end = cuts(style.overflowY)
            ? Math.max(bottom - edge.bottom, edge.top - top)
            : 0
          if (side > letter || end > high / 2)
            return blame(box, 'cuts off words', words, Math.max(side, end))
        }
        if (x) [left, right] = [Math.max(left, edge.left), Math.min(right, edge.right)]
        if (y) [top, bottom] = [Math.max(top, edge.top), Math.min(bottom, edge.bottom)]
        // What is left of it is what the next box may still cut.
        if (left >= right || top >= bottom) return
      }
      if (style.position === 'absolute' || style.position === 'fixed')
        loose = { how: style.position, box, its }
    }
    // Words that begin on the screen and end off it. Wholly off it is put away, as a drawer is.
    if (
      cuts(styleOf(windows).overflowX) &&
      left < innerWidth &&
      right - innerWidth > letter
    )
      blame(windows, 'cuts off words at the side', words, right - innerWidth)
    const beyond = bottom - innerHeight
    if (beyond <= high / 2) return
    if (loose?.how === 'fixed') {
      // One that is wholly off the screen is put away on purpose.
      const { its } = loose
      if (
        its.top < innerHeight &&
        its.bottom > 0 &&
        its.left < innerWidth &&
        its.right > 0
      )
        blame(loose.box, 'is fixed, and goes on below the screen', words, beyond)
    } else if (cuts(styleOf(windows).overflowY))
      blame(windows, 'does not let the page scroll, and cuts off words', words, beyond)
  }

  const range = document.createRange()
  for (const text of texts) {
    const from = text.parentElement ?? text.getRootNode().host
    if (!from || /^(?:style|script|title|template|option|textarea)$/.test(from.localName))
      continue
    if (!isShown(from) || isDecoration(from)) continue
    range.selectNodeContents(text)
    const words = text.data.trim().replace(/\s+/g, ' ').slice(0, 40)
    for (const rect of range.getClientRects())
      if (rect.width > 0 && rect.height > 0) follow(from, words, rect)
  }
  for (const [box, { how, words, px }] of cut)
    said.push(`${named(box)} ${how}: up to ${Math.round(px)}px of it, as "${words}"`)

  return said.length <= NAMED_MOST
    ? said
    : [
        ...said.slice(0, NAMED_MOST),
        `and ${said.length - NAMED_MOST} more boxes like these`,
      ]
}
