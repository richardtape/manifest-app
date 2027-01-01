/**
 * WHAT A STRANGER'S PAGE MAY HOLD (clean.ts). Lists of what stays: whatever is not named here goes. A word
 * may be added when a real page needs it, and only once it is known to fetch nothing, run nothing and take
 * nobody anywhere.
 */
const listed = (words: string) => new Set(words.trim().split(/\s+/))

export const HTML = listed(`
  a abbr address article aside b bdi bdo big blockquote br button caption center cite code col colgroup data dd del
  details dfn dialog div dl dt em fieldset figcaption figure font footer form h1 h2 h3 h4 h5 h6 header hgroup hr i
  img input ins kbd label legend li main mark menu meter nav ol optgroup option output p picture pre progress
  q rp rt ruby s samp search section select slot small span strike strong style sub summary sup table tbody td
  template textarea tfoot th thead time tr tt u ul var wbr`)

/** Without a script an element of somebody's own is a box with words in it, whatever its name. */
export const OWN_ELEMENT = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/

/** In the parser's spelling. Never `image`, `feImage`, `foreignObject`, or what animates. */
export const SVG = listed(`
  svg style g defs symbol use a title path rect circle ellipse line polyline polygon text tspan textPath
  linearGradient radialGradient stop pattern mask clipPath marker
  filter feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting
  feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge
  feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence`)

/** On any element. `style`, `href`, `src` and `tabindex` are clean.ts's own to decide. */
export const ANYWHERE = listed(
  'class id title lang dir hidden role slot part exportparts',
)
export const ANYWHERE_LIKE = /^(?:aria|data)-[a-z0-9_.-]+$/

const each = (lists: Record<string, string>) =>
  new Map(Object.entries(lists).map(([tag, words]) => [tag, listed(words)]))

export const HTML_ATTRIBUTES = each({
  button: 'type disabled value',
  col: 'span',
  colgroup: 'span',
  data: 'value',
  del: 'datetime',
  details: 'open name',
  dialog: 'open',
  fieldset: 'disabled',
  font: 'color size face',
  img: 'alt width height',
  input: `type name value placeholder checked disabled required readonly min max step size maxlength minlength
    multiple accept inputmode`,
  ins: 'datetime',
  label: 'for',
  li: 'value',
  meter: 'value min max low high optimum',
  ol: 'start reversed type',
  optgroup: 'label disabled',
  option: 'value label selected disabled',
  output: 'for',
  progress: 'value max',
  select: 'name size multiple disabled required',
  slot: 'name',
  style: 'media',
  td: 'colspan rowspan headers',
  textarea:
    'name rows cols wrap placeholder disabled required readonly maxlength minlength',
  th: 'colspan rowspan headers scope abbr',
  time: 'datetime',
})

/** Every kind but `image`, which is fetched. */
export const INPUT_TYPES = listed(`
  text search email tel url password number range date time datetime-local month week color checkbox radio file
  submit reset button hidden`)

/** What the parts of ubc-web-components say of themselves (its custom-elements.json, 0.5.6): their styles read it. */
export const OWN_ATTRIBUTES = listed(`
  about again aside-name at-once bar-look bar-place bins button by clean-photos close download ends enter
  exception filter finish for from heading history keep kind layout left links look max max-files max-mb
  max-seconds max-takes menu min moderate name next now person place required scheme shared sign-in sign-out
  sortable source sources start state to total unit whiskers wide writing x-label y-label`)

export const SVG_ATTRIBUTES = listed(`
  media x y x1 y1 x2 y2 cx cy r rx ry fx fy fr width height d points pathLength viewBox preserveAspectRatio
  transform transform-origin dx dy rotate textLength lengthAdjust startOffset side method spacing
  fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin
  stroke-miterlimit stroke-dasharray stroke-dashoffset paint-order vector-effect opacity color display
  visibility overflow clip-path clip-rule mask filter marker-start marker-mid marker-end
  shape-rendering text-rendering color-interpolation color-interpolation-filters
  font-family font-size font-style font-weight font-variant font-stretch letter-spacing word-spacing
  text-anchor text-decoration dominant-baseline alignment-baseline baseline-shift writing-mode
  gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity
  patternUnits patternContentUnits patternTransform maskUnits maskContentUnits clipPathUnits
  markerWidth markerHeight markerUnits refX refY orient
  filterUnits primitiveUnits in in2 result stdDeviation type values tableValues slope intercept amplitude
  exponent mode operator k1 k2 k3 k4 radius baseFrequency numOctaves seed stitchTiles scale xChannelSelector
  yChannelSelector edgeMode order kernelMatrix divisor bias targetX targetY preserveAlpha kernelUnitLength
  flood-color flood-opacity lighting-color surfaceScale diffuseConstant specularConstant specularExponent
  azimuth elevation z pointsAtX pointsAtY pointsAtZ limitingConeAngle`)
