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
  const here = (element: HTMLAnchorElement | HTMLAreaElement | HTMLFormElement) => {
    if (elsewhere(element.target || base())) element.target = '_self'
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
        if (one instanceof HTMLAnchorElement || one instanceof HTMLAreaElement) here(one)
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

export function press(this: Element): Acted {
  const view = this.ownerDocument.defaultView
  if (!this.isConnected || !view) return { no: 'gone' }
  if (this.matches(':disabled') || this.closest('[aria-disabled="true"]'))
    return { no: 'disabled' }
  if (this instanceof view.HTMLSelectElement) return { no: 'select' }
  if (
    this instanceof view.HTMLInputElement &&
    /^(date|time|datetime-local|month|week|color|range|file)$/.test(this.type)
  )
    return { no: 'field' }
  this.scrollIntoView({ block: 'center', behavior: 'instant' })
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
  pointer('pointerover')
  pointer('pointerenter')
  mouse('mouseover')
  mouse('mouseenter')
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
  found.selected = true
  select.dispatchEvent(new view.Event('input', { bubbles: true }))
  select.dispatchEvent(new view.Event('change', { bubbles: true }))
  return { chosen: plain(found.label) }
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
