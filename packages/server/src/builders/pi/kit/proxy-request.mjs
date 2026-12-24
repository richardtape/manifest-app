/**
 * WHAT OF A REQUEST IS PASSED ON, written out afresh: what pi and the app's toolkit send to chat
 * completions (read in pi 1.10.0 and ubc-genai-toolkit-llm 0.7.4), and from the app's port the settings
 * an app may give the toolkit to send with it. The gateway's own fields, such as another address, another
 * key or a second model to fall back to, are not among them, so nothing pi writes chooses those.
 *
 * A field we do not know is dropped. One we know that holds what it should not refuses the request, and so
 * does a part of a message we do not know: the model would answer without it, and nobody would be told.
 */
class Refused extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

const isObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value) => typeof value === 'string'
const isFlag = (value) => typeof value === 'boolean'
const isBetween = (least, most) => (value) =>
  typeof value === 'number' && value >= least && value <= most
const isWhole = (value) => Number.isSafeInteger(value)
const isCount = (value) => isWhole(value) && value > 0
const isOneOf =
  (...words) =>
  (value) =>
    words.includes(value)
const isListOf = (fits) => (value) => Array.isArray(value) && value.every(fits)

/** Of an object, the fields named here. Null is a field left out, as the SDKs take it. */
function only(from, fields) {
  const kept = {}
  for (const [name, fits] of Object.entries(fields)) {
    if (!Object.hasOwn(from, name) || from[name] === null) continue
    if (!fits(from[name])) throw new Refused(`${name} does not hold what it should`)
    kept[name] = from[name]
  }
  return kept
}

/**
 * In the request itself, since the gateway fetches any other address by itself, from inside the platform;
 * and of the kinds pi sends, none of which can point anywhere.
 */
const PICTURE = /^data:image\/(?:png|jpeg|gif|webp);base64,/

function part(one) {
  if (isObject(one) && one.type === 'text' && isText(one.text))
    return { type: 'text', text: one.text }
  if (isObject(one) && one.type === 'image_url') {
    const url = one.image_url?.url
    if (!isText(url) || !PICTURE.test(url))
      throw new Refused('an image is sent in the request itself, never as an address')
    return { type: 'image_url', image_url: { url } }
  }
  throw new Refused('a message may hold text and images, and nothing else')
}

function content(value) {
  if (value === null || value === undefined || isText(value)) return value ?? null
  if (!Array.isArray(value)) throw new Refused('a message’s content is text, or a list')
  return value.map(part)
}

function called(call) {
  if (!isObject(call) || call.type !== 'function' || !isObject(call.function))
    throw new Refused('a tool call is of a function')
  return {
    ...only(call, { id: isText, type: isText }),
    function: only(call.function, { name: isText, arguments: isText }),
  }
}

/** The three kinds pi gives back to a model that reasons, each by its one named text. */
const REASONING = {
  'reasoning.text': { text: isText, signature: isText },
  'reasoning.summary': { summary: isText },
  'reasoning.encrypted': { data: isText },
}
function reasoning(detail) {
  if (!isObject(detail) || !Object.hasOwn(REASONING, detail.type))
    throw new Refused('reasoning_details has a kind we do not know')
  return only(detail, {
    type: isText,
    ...REASONING[detail.type],
    id: isText,
    format: isText,
    index: isWhole,
  })
}

const isRole = isOneOf('system', 'developer', 'user', 'assistant', 'tool')
function message(one) {
  if (!isObject(one) || !isRole(one.role))
    throw new Refused('a message’s role is not one we know')
  const lists = only(one, {
    tool_calls: Array.isArray,
    reasoning_details: Array.isArray,
  })
  return {
    role: one.role,
    content: content(one.content),
    ...only(one, {
      name: isText,
      tool_call_id: isText,
      // How a model that reasons is given its own reasoning back.
      reasoning_content: isText,
      reasoning: isText,
      reasoning_text: isText,
      reasoning_opaque: isText,
    }),
    ...(lists.reasoning_details
      ? { reasoning_details: lists.reasoning_details.map(reasoning) }
      : {}),
    ...(lists.tool_calls ? { tool_calls: lists.tool_calls.map(called) } : {}),
  }
}

/** A schema may point into itself, `#…`, and nowhere else: we do not know who would fetch it. */
const POINTS = ['$ref', '$dynamicRef', '$recursiveRef']
/** What it gives as data: a `$ref` in there is a property's name, and points nowhere. */
const DATA = ['examples', 'default', 'const']
/** Under these each key is a name somebody chose, `default` too, and what it holds is a schema. */
const NAMES = [
  ...['properties', 'patternProperties', 'dependentSchemas'],
  ...['$defs', 'definitions'],
]
/** To the whole schema, or to one of its definitions: never into data. */
const PLAIN = /^#(?:\/(?:\$defs|definitions)\/[^/]+)?$/
function isSchema(value) {
  if (!isObject(value)) return false
  let plain = true
  let hasData = []
  const inside = (its, areNames = false) =>
    typeof its !== 'object' ||
    its === null ||
    Object.entries(its).every(([name, held]) => {
      if (POINTS.includes(name) && isText(held)) {
        plain &&= PLAIN.test(held)
        return held.startsWith('#')
      }
      if (areNames) return inside(held)
      if (DATA.includes(name)) {
        hasData.push(held)
        return true
      }
      return inside(held, NAMES.includes(name))
    })
  if (!inside(value)) return false
  // One that points elsewhere in itself may point into its data, which is then a schema like the rest.
  while (!plain && hasData.length > 0) {
    const data = hasData
    hasData = []
    if (!data.every((its) => inside(its))) return false
  }
  return true
}

/** Only ever a function pi or the app runs: other kinds the gateway runs itself. */
function tool(one) {
  if (!isObject(one) || one.type !== 'function' || !isObject(one.function))
    throw new Refused('a tool is a function')
  const fields = {
    name: isText,
    description: isText,
    parameters: isSchema,
    strict: isFlag,
  }
  return { type: 'function', function: only(one.function, fields) }
}

const isChoice = (value) =>
  ['auto', 'none', 'required'].includes(value) ||
  (isObject(value) && value.type === 'function' && isText(value.function?.name))
const choice = (value) =>
  isText(value) ? value : { type: 'function', function: { name: value.function.name } }

function format(value) {
  const { type, json_schema } = only(value, {
    type: isOneOf('text', 'json_object', 'json_schema'),
    json_schema: isObject,
  })
  if (json_schema === undefined) return { type }
  const fields = { name: isText, description: isText, schema: isSchema, strict: isFlag }
  return { type, json_schema: only(json_schema, fields) }
}

const FIELDS = {
  stream: isFlag,
  // Only to say that the provider keeps nothing.
  store: isOneOf(false),
  max_completion_tokens: isCount,
  max_tokens: isCount,
  temperature: isBetween(0, 2),
  reasoning_effort: isOneOf('none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'),
}
/** What an app may give the toolkit to send as it is. pi sends none of them. */
const APPS_OWN = {
  top_p: isBetween(0, 1),
  stop: (value) => isText(value) || (isListOf(isText)(value) && value.length <= 4),
  seed: isWhole,
  // Each more is another answer to pay for.
  n: isOneOf(1),
  presence_penalty: isBetween(-2, 2),
  frequency_penalty: isBetween(-2, 2),
  parallel_tool_calls: isFlag,
}

function rebuilt(asked, allowed, port) {
  if (!isText(asked.model) || !allowed.includes(asked.model))
    throw new Refused(
      'this model may not be asked here. GET /v1/models lists those that may; for the app, they are what ai.models and data.classification in manifest.yaml allow',
      403,
    )
  if (!Array.isArray(asked.messages)) throw new Refused('messages is a list')
  const { stream_options, tools, tool_choice, response_format } = only(asked, {
    stream_options: isObject,
    tools: Array.isArray,
    tool_choice: isChoice,
    response_format: isObject,
  })
  return {
    model: asked.model,
    messages: asked.messages.map(message),
    ...only(asked, port === 'app' ? { ...FIELDS, ...APPS_OWN } : FIELDS),
    ...(stream_options
      ? { stream_options: only(stream_options, { include_usage: isFlag }) }
      : {}),
    ...(tools ? { tools: tools.map(tool) } : {}),
    ...(tool_choice ? { tool_choice: choice(tool_choice) } : {}),
    ...(response_format ? { response_format: format(response_format) } : {}),
  }
}

/** Far more of either than a long conversation has. */
const MOST_THINGS = 200_000
const MOST_DEEP = 100

/**
 * Whether a text is of too many parts, asked before JSON.parse makes an object of each: six megabytes of
 * `{},` would take the memory of hundreds. Only the brackets and commas outside its texts are counted, so
 * a file of code is one thing.
 */
function tooMany(bytes) {
  let things = 0
  let deep = 0
  let inText = false
  for (let at = 0; at < bytes.length; at += 1) {
    const byte = bytes[at]
    if (inText) {
      if (byte === 0x5c)
        at += 1 // `\`, and whatever it stands before
      else if (byte === 0x22) inText = false
    } else if (byte === 0x22) inText = true
    else if (byte === 0x7b || byte === 0x5b) {
      things += 1
      deep += 1
    } else if (byte === 0x7d || byte === 0x5d) deep -= 1
    else if (byte === 0x2c) things += 1
    if (things > MOST_THINGS || deep > MOST_DEEP) return true
  }
  return false
}

/** pi knows these first words: it makes its conversation shorter, and asks again. */
export const TOO_LARGE = 'request_too_large: the request is too large'

/**
 * `{ model, stream, body }` to send, or `{ status, refused }`: why not, never repeating what was sent.
 *
 * @param {Buffer} bytes
 * @param {string[]} allowed
 * @param {'pi' | 'app'} port
 */
export function passedOn(bytes, allowed, port) {
  if (tooMany(bytes)) return { status: 413, refused: TOO_LARGE }
  let asked
  try {
    asked = JSON.parse(bytes.toString('utf8'))
  } catch {
    return { status: 400, refused: 'the request is not JSON' }
  }
  if (!isObject(asked)) return { status: 400, refused: 'the request is not an object' }
  try {
    const its = rebuilt(asked, allowed, port)
    return {
      model: its.model,
      stream: its.stream === true,
      body: Buffer.from(JSON.stringify(its)),
    }
  } catch (error) {
    if (error instanceof Refused) return { status: error.status, refused: error.message }
    throw error
  }
}
