/**
 * THE STYLES OF A STRANGER'S PAGE (clean.ts). Read token by token as a browser does (CSS Syntax 3), so that
 * `\75rl(` is seen for what it is, and written back as they were but for what is taken out. A function or an
 * `@` rule that is not on our lists goes, with all that is in it: so nothing that fetches does, however new.
 */

/** Stands where something was: a word that no property is called, and that no value but a name can be. */
export const GONE = ' gone '
/** A real page is under 10. Beyond this it is meant to hurt whoever reads it. */
const DEEPEST = 100

const listed = (words: string) => new Set(words.trim().split(/\s+/))

const AT_RULES = listed(`
  media container layer supports scope starting-style property keyframes -webkit-keyframes font-face page
  counter-style font-feature-values font-palette-values position-try stylistic styleset character-variant
  swash ornaments annotation`)

/** Never `image-set`, `image`, `src` or `cross-fade`: a plain string in them is an address. */
const FUNCTIONS = listed(`
  not is where has host host-context nth-child nth-last-child nth-of-type nth-last-of-type nth-col
  nth-last-col dir lang state part slotted highlight active-view-transition-type
  selector style scroll-state font-tech font-format
  var env attr calc min max clamp round mod rem sin cos tan asin acos atan atan2 pow sqrt hypot log exp abs
  sign progress if sibling-index sibling-count random calc-size minmax fit-content repeat anchor anchor-size
  rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark contrast-color device-cmyk alpha
  linear-gradient repeating-linear-gradient radial-gradient repeating-radial-gradient conic-gradient
  repeating-conic-gradient -webkit-linear-gradient -webkit-radial-gradient -webkit-repeating-linear-gradient
  -webkit-repeating-radial-gradient -webkit-gradient from to color-stop
  matrix matrix3d perspective rotate rotate3d rotatex rotatey rotatez scale scale3d scalex scaley scalez skew
  skewx skewy translate translate3d translatex translatey translatez
  blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia
  inset rect xywh circle ellipse polygon path shape ray superellipse
  cubic-bezier linear steps counter counters symbols local format tech leader
  stylistic styleset character-variant swash ornaments annotation scroll view`)

/**
 * What would let a page be pressed or reached after all, look as if it could be, or hide its words from a screen
 * reader. Chrome makes scroll markers and buttons out of styles alone, and they take focus.
 */
const DENIED = listed(`
  pointer-events cursor interactivity user-modify -webkit-user-modify scroll-marker scroll-marker-group
  scroll-target-group behavior -moz-binding`)
/**
 * `<html>` itself is under the pointer still, or the page would not scroll. This is never true, and in a selector
 * weighs what `:hover` does: `a:not(:hover)` must win and lose against the same rules as before.
 */
const NEVER = ':not(:is(*,.x))'
const POINTED_AT = listed('hover active')
/** `all` sets pointer-events too. A look taken off whole is fine; one that is `!important` would undo ours. */
const ALL_IS_PLAIN =
  /[ \t\n]*(?::[ \t\n]*(?:unset|initial|inherit|revert|revert-layer)[ \t\n]*(?:[;}]|$)|[^ \t\n:/]|$)/iy

/** What a `url()` may name: a part of the page, or a picture or font that is within it. */
const WITHIN =
  /^(?:#[^\s"'()<>\\]*|data:(?:image\/[\w.+-]+|font\/[\w.+-]+|application\/(?:x-)?font[\w.+-]*|application\/(?:vnd\.ms-fontobject|octet-stream))[;,][^]*)$/i

/* The words of CSS, each read from where we are. Space is these three and no other, as it is to a browser. */
const SPACE = /[ \t\n]+/y
const NAME = /(?:[\w-]+|[^\0-\x7f]+|\\(?:[0-9a-f]{1,6}[ \t\n]?|[^\n0-9a-f]))+/iy
const NAME_BEGINS = /--|-?(?:[a-z_]|[^\0-\x7f]|\\[^\n])/iy
const NUMBER = /[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?/iy
const STRING = {
  '"': /[^"\\\n]*(?:\\[^][^"\\\n]*)*/y,
  "'": /[^'\\\n]*(?:\\[^][^'\\\n]*)*/y,
}
const BARE_URL = /[^ \t\n"'()\\]*(?:\\[^\n][^ \t\n"'()\\]*)*/y
const REST_OF_URL = /[^)\\]*(?:\\[^][^)\\]*)*\\?\)?/y
const CLOSES: Record<string, string> = { '(': ')', '[': ']', '{': '}' }

const decoded = (text: string) =>
  text.replace(
    /\\(?:([0-9a-f]{1,6})[ \t\n]?|\n|([^]))/gi,
    (_, hex?: string, one?: string) => {
      if (hex === undefined) return one ?? ''
      const code = parseInt(hex, 16)
      return code === 0 || code > 0x10ffff || (code >= 0xd800 && code < 0xe000)
        ? '\ufffd'
        : String.fromCodePoint(code)
    },
  )

/** As a string within `url()`, that can end neither itself nor the element it is in. */
const quoted = (text: string) =>
  `"${text.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ').replace(/</g, '\\3c ')}"`

/** The text of a `<style>`, or of a `style` attribute, with only what may stay. */
export function cleanCss(css: string): string {
  // As a browser does first. A NUL is not in a page that came this far.
  const text = css.replace(/\r\n?|\f/g, '\n')
  let at = 0
  const take = (what: RegExp): string => {
    what.lastIndex = at
    const got = what.exec(text)?.[0] ?? ''
    at += got.length
    return got
  }
  const isNext = (what: RegExp) => {
    what.lastIndex = at
    return what.test(text)
  }

  const out: string[] = []
  /** What closes each bracket we are in. */
  const open: string[] = []
  /** Set while something is being left out: how deep it began, and whether it is an `@` rule. */
  let leaving: { depth: number; rule: boolean } | undefined
  /** The sign we just read, if it was one: only a comment may stand between a `.` or `:` and its name. */
  let after = ''
  const say = (part: string) => {
    if (!leaving) out.push(part)
  }
  const leaveOut = (rule: boolean) => {
    // Never nothing: what stood on either side would become one word.
    say(rule ? ' ' : GONE)
    leaving ??= { depth: open.length, rule }
  }

  /** After `url(`: the address, or undefined if it is no address at all. */
  const address = (): string | undefined => {
    take(SPACE)
    const quote = text[at]
    let said: string
    if (quote === '"' || quote === "'") {
      at++
      said = take(STRING[quote])
      if (text[at] === quote) at++
    } else said = take(BARE_URL)
    take(SPACE)
    const whole = at >= text.length || text[at] === ')'
    take(REST_OF_URL)
    return whole ? decoded(said) : undefined
  }

  while (at < text.length) {
    if (open.length > DEEPEST) return ''
    const one = text[at] as string
    const before = after
    if (!text.startsWith('/*', at)) after = one

    if (isNext(SPACE)) say(take(SPACE))
    else if (text.startsWith('/*', at)) {
      const end = text.indexOf('*/', at + 2)
      at = end < 0 ? text.length : end + 2
      // Never nothing, and never a space: `a/**/b` is two words, and `a/**/.b` is one thing.
      say('/**/')
    } else if (one === '"' || one === "'") {
      at++
      const said = take(STRING[one])
      if (text[at] === one) at++
      else if (at < text.length) {
        // Broken by the end of its line, or by a last backslash.
        if (text[at] === '\\') at++
        say(GONE)
        continue
      }
      say(one + said.replace(/<\//g, '<\\/') + one)
    } else if (text.startsWith('<!--', at) || text.startsWith('-->', at)) {
      at += one === '<' ? 4 : 3
      say('/**/')
    } else if (isNext(NUMBER)) {
      const number = take(NUMBER) + (isNext(NAME_BEGINS) ? take(NAME) : '')
      // `1url(` is no function to today's reading of CSS, and was one to yesterday's.
      if (text[at] === '(') bracketGone()
      else say(number)
    } else if (one === '#' && text[at + 1] !== undefined) {
      at++
      const name = take(NAME)
      if (text[at] === '(') bracketGone()
      else say('#' + name)
    } else if (one === '@') {
      at++
      const name = isNext(NAME_BEGINS) ? take(NAME) : ''
      if (AT_RULES.has(decoded(name).toLowerCase())) say('@' + name)
      else leaveOut(true)
    } else if (isNext(NAME_BEGINS)) word(take(NAME), before)
    else bracketOrSign(one)
  }
  return out.join('').replace(/<\/(?=style)/gi, '<\\/')

  /** A bracket that nothing may open, and all that is in it. */
  function bracketGone() {
    at++
    leaveOut(false)
    open.push(')')
  }

  function word(raw: string, before: string) {
    const name = decoded(raw).toLowerCase()
    if (text[at] !== '(') {
      const undoes = DENIED.has(name) || (name === 'all' && !isNext(ALL_IS_PLAIN))
      if (before === ':' && POINTED_AT.has(name) && !leaving) {
        const colon = out.lastIndexOf(':')
        // `(hover:hover)` asks what the screen can do. Else it takes the place of the `:` as well.
        const asks =
          out[colon - 2] === '(' && /^(?:any-)?hover$/i.test(out[colon - 1] ?? '')
        if (asks) say(raw)
        else {
          out.splice(colon, 1)
          say(NEVER)
        }
      } else say(undoes && before !== '.' ? GONE : raw) // A class may have any name: no property begins so.
    } else if (name === 'url') {
      at++
      const where = address()
      say(where !== undefined && WITHIN.test(where) ? `url(${quoted(where)})` : GONE)
    } else if (FUNCTIONS.has(name)) {
      at++
      say(raw + '(')
      open.push(')')
    } else bracketGone()
  }

  function bracketOrSign(one: string) {
    at++
    // A lone backslash would take what comes after it along.
    if (one === '\\') return say(GONE)
    const closer = CLOSES[one]
    if (closer) {
      say(one)
      open.push(closer)
      return
    }
    if (open.at(-1) === one) {
      // An `@` rule that is left out ends with the block it stands in, which is not its own.
      if (leaving?.rule && open.length === leaving.depth) leaving = undefined
      open.pop()
      say(one)
      if (leaving && open.length === leaving.depth && (!leaving.rule || one === '}'))
        leaving = undefined
      return
    }
    say(one)
    if (one === ';' && leaving?.rule && open.length === leaving.depth) leaving = undefined
  }
}
