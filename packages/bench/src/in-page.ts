/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/**
 * What a Tab runs INSIDE the page. Each function is sent as its source, so it uses nothing
 * from outside itself. Those that act run with the element as `this`, and answer a word
 * for why they could not, or what came of it.
 */

/** What acting on an element came to: `no` says why not. */
export interface Acted {
  no?:
    | 'covered'
    | 'gone'
    | 'disabled'
    | 'select'
    | 'field'
    | 'read-only'
    | 'takes no text'
    | 'form'
    | 'not a select'
    | 'no option'
    | 'option disabled'
  /** The field's `type`, for its form. */
  type?: string
  /** The keyboard is to put the text in: the field has the focus and its old text is selected. */
  insert?: boolean
  /** A file field, which only the browser can fill. */
  file?: boolean
  options?: string[]
  chosen?: string
  unchosen?: boolean
  /** What covers it, in its own words. */
  by?: string
  /** Where the mouse goes to press it. */
  at?: { x: number; y: number }
}

/**
 * Run in every document before its own scripts. A new window opens in this tab instead (the
 * one tab a person here has), and what the browser would say in a bubble when it will not
 * send a form is told to us.
 */
export function prepare(told: string): void {
  const say = (window as unknown as Record<string, (text: string) => void>)[told]
  const elsewhere = (target: string | null | undefined) =>
    !!target &&
    !/^_(self|parent|top)$/i.test(target) &&
    !document.querySelector(`iframe[name="${CSS.escape(target)}"]`)
  const base = () => document.querySelector<HTMLBaseElement>('base[target]')?.target
  // By the attribute, which a link in a drawing (SVG) has too.
  const here = (element: Element) => {
    if (elsewhere(element.getAttribute('target') || base()))
      element.setAttribute('target', '_self')
  }
  // The window it answers is this one, so `w.location = …` and `w.document.write(…)` work.
  window.open = (url) => {
    if (url) (window.top ?? window).location.assign(new URL(url, document.baseURI))
    return window
  }
  const click = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function () {
    here(this)
    click.call(this)
  }
  const submit = HTMLFormElement.prototype.submit
  HTMLFormElement.prototype.submit = function () {
    here(this)
    submit.call(this)
  }
  addEventListener(
    'click',
    (event) => {
      for (const one of event.composedPath())
        if (one instanceof Element && one.matches('a, area')) here(one)
    },
    true,
  )
  addEventListener(
    'submit',
    (event) => {
      const by = event.submitter
      if (by && elsewhere(by.getAttribute('formtarget')))
        by.setAttribute('formtarget', '_self')
      if (event.target instanceof HTMLFormElement) here(event.target)
    },
    true,
  )
  addEventListener(
    'invalid',
    (event) => {
      const field = event.target as HTMLInputElement
      const name =
        field.labels?.[0]?.textContent ||
        field.ariaLabel ||
        field.placeholder ||
        field.name
      say?.(`"${name.replace(/\s+/g, ' ').trim()}": ${field.validationMessage}`)
    },
    true,
  )
}

/** Is it there to press, and where? Brings it into view. */
export function aim(this: Element): Acted {
  const view = this.ownerDocument.defaultView
  if (!this.isConnected || !view) return { no: 'gone' }
  const field = this instanceof view.HTMLLabelElement ? this.control : null
  if (
    this.matches(':disabled') ||
    field?.matches(':disabled') ||
    this.closest('[aria-disabled="true"]')
  )
    return { no: 'disabled' }
  if (this instanceof view.HTMLSelectElement) return { no: 'select' }
  if (
    this instanceof view.HTMLInputElement &&
    /^(date|time|datetime-local|month|week|color|range|file)$/.test(this.type)
  )
    return { no: 'field' }
  this.scrollIntoView({ block: 'center', behavior: 'instant' })
  const root = this.getRootNode() as Document | ShadowRoot
  const labels = [...((this as HTMLInputElement).labels ?? [])]
  // What is part of it or around it does not cover it, nor its label, nor what is in that.
  const own = (hit: Element) =>
    [this, ...labels].some((one) => one.contains(hit) || hit.contains(one)) ||
    (field !== null && hit.contains(field))
  let over: Element | null = null
  let open: { x: number; y: number } | null = null
  for (const one of [this, ...labels])
    for (const box of one.getClientRects()) {
      // Nothing to see, so nothing that is covered.
      if (box.width < 4 || box.height < 4) continue
      for (const [across, down] of [
        [0.5, 0.5],
        [0.1, 0.5],
        [0.9, 0.5],
        [0.5, 0.15],
        [0.5, 0.85],
      ] as const) {
        const [x, y] = [box.x + box.width * across, box.y + box.height * down]
        const hit = root.elementFromPoint(x, y)
        if (!hit) continue
        if (own(hit)) open ??= { x, y }
        else over ??= hit
      }
    }
  const box = this.getBoundingClientRect()
  let { x, y } = open ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  for (
    let frame = view.frameElement;
    frame;
    frame = frame.ownerDocument.defaultView?.frameElement ?? null
  ) {
    const outer = frame.getBoundingClientRect()
    x += outer.x + frame.clientLeft
    y += outer.y + frame.clientTop
  }
  if (over && !open) {
    // The outermost box of what covers it, whose words say what it is.
    let whole: Element = over
    while (whole.parentElement && !whole.parentElement.contains(this))
      whole = whole.parentElement
    const words = ((whole as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim()
    return { no: 'covered', by: words.slice(0, 80), at: { x, y } }
  }
  return { at: { x, y } }
}

/** A corner of the window with nothing in it but the page, for a mouse that is to be out of the way. */
export function corner(): { x: number; y: number } {
  const [right, bottom] = [innerWidth - 2, innerHeight - 2]
  const all = [
    { x: right, y: bottom },
    { x: 1, y: bottom },
    { x: right, y: 1 },
    { x: 1, y: 1 },
  ]
  const bare = (at: { x: number; y: number }) =>
    document.elementFromPoint(at.x, at.y)?.matches('html, body') ?? true
  return all.find(bare) ?? { x: right, y: bottom }
}

/** How a control looks, to be compared before and after a press. */
export interface Looks {
  focused: boolean
  /** The control, then what is in it; null for what an animation is moving. */
  parts: (string | null)[]
  /** What the focus changes too: compared only when the focus is where it was. */
  rings: (string | null)[]
}
export function looks(this: Element): Looks {
  const focused = this.contains(this.ownerDocument.activeElement)
  /** `background` of `backgroundColor`. */
  const first = (name: string) => name.replace(/[A-Z].*/, '')
  const parts: (string | null)[] = []
  const rings: (string | null)[] = []
  for (const one of [this, ...[...this.querySelectorAll('*')].slice(0, 30)]) {
    const driven = new Set<string>()
    for (const moving of one.getAnimations?.() ?? [])
      if ('transitionProperty' in moving) moving.finish()
      else if (moving.effect instanceof KeyframeEffect)
        for (const frame of moving.effect.getKeyframes())
          for (const name of Object.keys(frame)) driven.add(first(name))
    const style = getComputedStyle(one)
    const aria = [...one.attributes]
      .filter((each) => /^(class|style|aria-.*)$/.test(each.name))
      .map((each) => `${each.name}=${each.value}`)
    const painted = (name: string, value: string) => (driven.has(name) ? null : value)
    parts.push(
      aria.join(),
      painted('color', style.color),
      painted('background', `${style.backgroundColor} ${style.backgroundImage}`),
    )
    rings.push(
      painted('border', `${style.borderColor} ${style.borderWidth}`),
      painted('outline', style.outline),
      painted('box', style.boxShadow),
    )
  }
  return { focused, parts, rings }
}

/** Leaving a field, as pressing anywhere else does: only then is its change told. */
export function leaveField(): boolean {
  let at: Element | null = document.activeElement
  while (at) {
    const inside: Element | null | undefined =
      at.shadowRoot?.activeElement ??
      (at as HTMLIFrameElement).contentDocument?.activeElement
    if (!inside) break
    at = inside
  }
  if (
    !at?.matches('input, textarea, select') &&
    !(at as HTMLElement | null)?.isContentEditable
  )
    return false
  ;(at as HTMLElement).blur()
  return true
}

export function press(this: Element): Acted {
  const view = this.ownerDocument.defaultView
  if (!this.isConnected || !view) return { no: 'gone' }
  const box = this.getBoundingClientRect()
  const at = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  }
  // The whole of a press: many menus and lists open on `pointerdown`, not on `click`.
  const pointer = (type: string, buttons = 0) =>
    this.dispatchEvent(
      new view.PointerEvent(type, {
        ...at,
        buttons,
        pointerType: 'mouse',
        isPrimary: true,
        pointerId: 1,
      }),
    )
  const mouse = (type: string, buttons = 0) =>
    this.dispatchEvent(new view.MouseEvent(type, { ...at, buttons, detail: 1 }))
  // The mouse is there already (`aim`), and has told the page so.
  pointer('pointermove')
  mouse('mousemove')
  pointer('pointerdown', 1)
  if (mouse('mousedown', 1)) {
    const takes = this.closest<HTMLElement>(
      'a[href], button, input, textarea, summary, [tabindex], [contenteditable]',
    )
    if (takes) takes.focus({ preventScroll: true })
    else (this.ownerDocument.activeElement as HTMLElement | null)?.blur?.()
  }
  pointer('pointerup')
  mouse('mouseup')
  if (!this.isConnected) return {}
  if (this instanceof view.HTMLElement) this.click()
  else mouse('click')
  return {}
}

/** Readies a field for `text`, or fills one whose value is set whole. */
export function fill(this: Element, text: string): Acted {
  const view = this.ownerDocument.defaultView
  if (!this.isConnected || !view) return { no: 'gone' }
  const element = this instanceof view.HTMLLabelElement ? (this.control ?? this) : this
  if (element.matches(':disabled') || element.closest('[aria-disabled="true"]'))
    return { no: 'disabled' }
  if (element instanceof view.HTMLSelectElement) return { no: 'select' }
  const input = element instanceof view.HTMLInputElement ? element : null
  if (input?.type === 'file') return { file: true }
  const area = element instanceof view.HTMLTextAreaElement ? element : null
  const editable = element instanceof view.HTMLElement && element.isContentEditable
  if (
    (!input && !area && !editable) ||
    /^(checkbox|radio|button|submit|reset|image|hidden)$/.test(input?.type ?? '')
  )
    return { no: 'takes no text' }
  if ((input ?? area)?.readOnly) return { no: 'read-only' }
  element.scrollIntoView({ block: 'center', behavior: 'instant' })
  ;(element as HTMLElement).focus({ preventScroll: true })
  if (input && /^(date|time|datetime-local|month|week|color|range)$/.test(input.type)) {
    const old = input.value
    const wanted =
      input.type === 'datetime-local' ? text.trim().replace(' ', 'T') : text.trim()
    // The prototype's own setter: React puts one of its own on the element, and hears nothing.
    const set = Object.getOwnPropertyDescriptor(
      view.HTMLInputElement.prototype,
      'value',
    )?.set
    set?.call(input, wanted)
    const refused =
      input.type === 'color' || input.type === 'range'
        ? input.value.toLowerCase() !== wanted.toLowerCase()
        : wanted !== '' && input.value === ''
    if (refused) {
      set?.call(input, old)
      return { no: 'form', type: input.type }
    }
    input.dispatchEvent(new view.Event('input', { bubbles: true }))
    input.dispatchEvent(new view.Event('change', { bubbles: true }))
    return { type: input.type }
  }
  if (input ?? area) (input ?? area)?.select()
  else view.getSelection()?.selectAllChildren(element)
  if (text === '') this.ownerDocument.execCommand('delete')
  return { insert: true, type: input?.type ?? '' }
}

/** What a field holds, as it can be told: never a password. */
export function held(this: Element): string | null {
  const field = ((this as HTMLLabelElement).control ?? this) as HTMLInputElement
  if (field.type === 'password') return null
  return field.value ?? field.textContent
}

export function choose(this: Element, option: string): Acted {
  const view = this.ownerDocument.defaultView
  if (!this.isConnected || !view) return { no: 'gone' }
  const select = this instanceof view.HTMLLabelElement ? this.control : this
  if (!(select instanceof view.HTMLSelectElement)) return { no: 'not a select' }
  if (select.matches(':disabled')) return { no: 'disabled' }
  const plain = (text: string) => text.replace(/\s+/g, ' ').trim()
  const all = [...select.options]
  const wanted = plain(option)
  const found =
    all.find((one) => plain(one.label) === wanted) ??
    all.find((one) => plain(one.label).toLowerCase() === wanted.toLowerCase()) ??
    all.find((one) => one.value === option)
  const options = all.map((one) => plain(one.label))
  if (!found) return { no: 'no option', options }
  if (found.disabled || (found.parentElement as HTMLOptGroupElement).disabled)
    return { no: 'option disabled', options }
  select.scrollIntoView({ block: 'center', behavior: 'instant' })
  select.focus({ preventScroll: true })
  const unchosen = select.multiple && found.selected
  found.selected = !unchosen
  select.dispatchEvent(new view.Event('input', { bubbles: true }))
  select.dispatchEvent(new view.Event('change', { bubbles: true }))
  return { chosen: plain(found.label), unchosen }
}

/** The IdP's form, filled and sent; `again` when it is asked a second time. */
export function signIn(login: string, asked: boolean): 'sent' | 'again' | 'no form' {
  const name = document.querySelector<HTMLInputElement>('input[name=username]')
  const password = document.querySelector<HTMLInputElement>('input[name=password]')
  if (!name?.form || !password) return 'no form'
  if (asked) return 'again'
  name.value = login
  password.value = login
  name.form.submit()
  return 'sent'
}
