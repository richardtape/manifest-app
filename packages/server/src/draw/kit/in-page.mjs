// What freeze.mjs runs within a page. Each function is sent there as it is written, so each is whole in itself.

/** The page as it stands, with all it uses inside it. */
export async function frozen(csp) {
  // What our server would take out, or the freezing does: said, for the picture may not show that it is gone.
  const LOST = 'math, foreignObject, iframe, object, embed, video, audio'
  const lost = new Set()
  const data = async (url) => {
    const r = await fetch(url).catch(() => null)
    if (!r?.ok) return 'data:,'
    const b = await r.blob()
    return new Promise((done) => {
      const reader = new FileReader()
      reader.onload = () => done(reader.result)
      reader.readAsDataURL(b)
    })
  }
  const kept = new Map()
  const keep = (url, base = document.baseURI) => {
    if (!URL.canParse(url, base)) return 'data:,'
    const { href } = new URL(url, base)
    return kept.get(href) ?? kept.set(href, data(href)).get(href)
  }
  /** A component's own states, which only its script can say: asked for in the styles, by name. */
  const STATE = /:state\(\s*([\w-]+)\s*\)/g
  const states = new Set()
  /** The elements that may have one, each with its copy. */
  const owners = []
  const URLS = /url\(\s*(["']?)(.*?)\1\s*\)/g
  /** Everything the CSS names, within it. */
  async function within(text, base) {
    let out = text
    for (const [all, , url] of [...text.matchAll(URLS)])
      if (!/^(?:data:|#)/.test(url))
        out = out.replaceAll(all, `url("${await keep(url, base)}")`)
    return out
  }

  /**
   * A style as it was written, where that is known. Never `cssText` if it can be helped: Chromium writes nothing at all
   * for `border: solid var(--a)` once a `border-width` follows it, and the border is gone.
   */
  async function source(sheet) {
    if (sheet.ownerNode?.localName === 'style') return sheet.ownerNode.textContent
    if (!sheet.href) return sheet.writtenAs ?? null
    const r = await fetch(sheet.href).catch(() => null)
    return r?.ok ? r.text() : null
  }
  const STRING_OR_COMMENT = /"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|\/\*[^]*?\*\//g
  /** What may be missing at the end of one: whoever reads a style alone takes no notice. */
  const ENDS = ['', '}', '}}', '}}}', '*/', '*/}', '*/}}']
  /**
   * A style's text where it is what the page has, and null where it is not: a script changes a rule in place, and no
   * text knows of it. Read as if more came after it, for more does: so it is also closed, and keeps to itself.
   */
  function asItIs(text, live, baseURL) {
    for (const end of ENDS) {
      const sheet = new CSSStyleSheet({ baseURL })
      sheet.replaceSync(`@media all {${text}${end}\n}\n#after {}`)
      const [its, after] = sheet.cssRules
      if (
        sheet.cssRules.length === 2 &&
        after.selectorText === '#after' &&
        its.cssRules?.length === live.length &&
        live.every((rule, n) => rule.cssText === its.cssRules[n].cssText)
      )
        return text + end
    }
    return null
  }
  const IMPORT = /@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/gi
  /** What an `@import` brings in, under the conditions it was brought in with. */
  async function imported({ styleSheet, media, layerName, supportsText }, base) {
    if (!styleSheet) return ''
    let its = await rules(styleSheet, styleSheet.href ?? base)
    if (layerName !== null) its = `@layer ${layerName} {${its}}\n`
    if (supportsText) its = `@supports (${supportsText}) {${its}}\n`
    return media.mediaText ? `@media ${media.mediaText} {${its}}\n` : its
  }
  async function rules(sheet, base) {
    const live = []
    let before = ''
    for (const rule of sheet.cssRules)
      if (rule instanceof CSSImportRule) before += await imported(rule, base)
      else live.push(rule)
    const written = (await source(sheet))
      // An empty comment stands for each: `.a/* */.b` is not `.a .b`.
      ?.replace(STRING_OR_COMMENT, (one) => (one.startsWith('/*') ? '/**/' : one))
      .replace(IMPORT, '')
    const rest =
      asItIs(written ?? '', live, base) ??
      live.map((rule) => rule.cssText + '\n').join('')
    return before + (await within(rest, base))
  }
  async function css(sheet, base) {
    const out = await rules(sheet, base)
    for (const [, state] of out.matchAll(STATE)) states.add(state)
    // Every element had its script here, and has none in the frozen page.
    return out
      .replaceAll(':not(:defined)', ':not(*)')
      .replaceAll(':defined', ':is(*)')
      .replaceAll(STATE, '[data-state-$1]')
      .replaceAll('</', '<\\/')
  }

  const styled = async (sheet, base) => {
    const one = document.createElement('style')
    one.textContent = await css(sheet, base)
    return one
  }

  async function attributes(one, tag) {
    for (const { name, value } of [...one.attributes]) {
      if (
        /^on/i.test(name) ||
        ['action', 'formaction', 'target', 'ping', 'srcset'].includes(name)
      )
        one.removeAttribute(name)
      else if (/href$/i.test(name) && !value.startsWith('#')) {
        if (tag === 'a' || tag === 'area') one.setAttribute(name, '#')
        else one.removeAttribute(name)
      } else if (name === 'src')
        one.setAttribute('src', value.startsWith('data:') ? value : await keep(value))
      else if (name === 'style' && /url\(/.test(value))
        one.setAttribute('style', await within(value, document.baseURI))
    }
  }

  async function copy(node) {
    if (node.nodeType !== 1) return node.nodeType === 3 ? node.cloneNode() : null
    const tag = node.localName
    if (node.matches(LOST)) lost.add(tag)
    if (
      [
        'script',
        'noscript',
        'iframe',
        'object',
        'embed',
        'base',
        'link',
        'template',
      ].includes(tag)
    )
      return null
    if (tag === 'meta' && !node.hasAttribute('charset') && node.name !== 'viewport')
      return null
    if (tag === 'canvas') {
      const picture = document.createElement('img')
      picture.src = node.toDataURL()
      picture.className = node.className
      picture.style.cssText = node.style.cssText
      picture.id = node.id
      return picture
    }
    if (tag === 'style') {
      // In a language that is not CSS, it is no style.
      if (!node.sheet) return null
      const one = await styled(node.sheet, document.baseURI)
      for (const { name, value } of node.attributes) one.setAttribute(name, value)
      return one
    }
    const one = node.cloneNode(false)
    await attributes(one, tag)
    if (tag.includes('-')) owners.push([node, one])
    if (tag === 'input') {
      one.toggleAttribute('checked', node.checked)
      if (!['checkbox', 'radio'].includes(node.type))
        one.setAttribute('value', node.value)
    }
    if (tag === 'option') one.toggleAttribute('selected', node.selected)
    if (node.shadowRoot) {
      const inside = document.createElement('template')
      inside.setAttribute('shadowrootmode', 'open')
      for (const sheet of node.shadowRoot.adoptedStyleSheets)
        inside.content.append(await styled(sheet, document.baseURI))
      await children(node.shadowRoot, inside.content)
      one.append(inside)
    }
    if (tag === 'textarea') one.textContent = node.value
    else await children(node, one)
    return one
  }
  async function children(from, to) {
    for (const child of from.childNodes) {
      const its = await copy(child)
      if (its) to.append(its)
    }
  }

  const html = document.documentElement.cloneNode(false)
  const head = document.createElement('head')
  head.innerHTML = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width, initial-scale=1"><title></title>`
  head.querySelector('title').textContent = document.title
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
    if (sheet.ownerNode && document.body.contains(sheet.ownerNode)) continue
    const one = await styled(sheet, sheet.href ?? document.baseURI)
    if (sheet.media?.mediaText) one.media = sheet.media.mediaText
    head.append(one)
  }
  html.append(head, await copy(document.body))
  // Last, when every style has been read. An attribute weighs what a state does.
  for (const [node, one] of owners)
    for (const state of states)
      if (node.matches(`:state(${state})`)) one.setAttribute(`data-state-${state}`, '')
  return { page: '<!doctype html>\n' + html.outerHTML, lost: [...lost] }
}

/** Before any script of the page: a style that a script makes is written down as it was given. */
export function remember() {
  const { prototype: sheet } = CSSStyleSheet
  for (const name of ['replace', 'replaceSync']) {
    const as = sheet[name]
    sheet[name] = function (text) {
      this.writtenAs = String(text)
      return as.call(this, text)
    }
  }
}
