/**
 * WHAT OF A REQUEST IS PASSED ON: what pi and the app's toolkit really send to chat completions
 * (read in pi 1.10.0 and ubc-genai-toolkit-llm 0.7.4), written out afresh. The gateway's own fields,
 * such as another address, another key or a second model to fall back to, are not among them, so
 * nothing pi writes chooses those. A field we do not know is dropped; a part of a message we do not
 * know refuses the request, since the model would answer without it and nobody would know.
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
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const isFlag = (value) => typeof value === 'boolean'

/** Of an object, the fields named here that are as they should be. */
const only = (from, fields) =>
  Object.fromEntries(
    Object.entries(fields)
      .filter(([name, fits]) => Object.hasOwn(from, name) && fits(from[name]))
      .map(([name]) => [name, from[name]]),
  )

/** In the request itself: the gateway fetches any other address by itself, from inside the platform. */
const PICTURE = /^data:image\/[a-z0-9.+-]+;base64,/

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

const called = (call) => {
  if (!isObject(call) || call.type !== 'function' || !isObject(call.function))
    throw new Refused('a tool call is of a function')
  return {
    ...only(call, { id: isText, type: isText }),
    function: only(call.function, { name: isText, arguments: isText }),
  }
}

const ROLES = ['system', 'developer', 'user', 'assistant', 'tool']
function message(one) {
  if (!isObject(one) || !ROLES.includes(one.role))
    throw new Refused('a message’s role is not one we know')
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
      reasoning_details: Array.isArray,
    }),
    ...(Array.isArray(one.tool_calls) ? { tool_calls: one.tool_calls.map(called) } : {}),
  }
}

/** Only ever a function pi or the app runs: other kinds the gateway runs itself. */
function tool(one) {
  if (!isObject(one) || one.type !== 'function' || !isObject(one.function))
    throw new Refused('a tool is a function')
  const fields = {
    name: isText,
    description: isText,
    parameters: isObject,
    strict: isFlag,
  }
  return { type: 'function', function: only(one.function, fields) }
}

const isChoice = (value) =>
  ['auto', 'none', 'required'].includes(value) ||
  (isObject(value) && value.type === 'function' && isText(value.function?.name))

const FIELDS = {
  stream: isFlag,
  // Only to say that the provider keeps nothing.
  store: (value) => value === false,
  max_completion_tokens: isNumber,
  max_tokens: isNumber,
  temperature: isNumber,
  reasoning_effort: isText,
  user: isText,
}

function rebuilt(asked, allowed) {
  if (!isText(asked.model) || !allowed.includes(asked.model))
    throw new Refused(
      'this model may not be asked here. GET /v1/models lists those that may; for the app, they are what ai.models and data.classification in manifest.yaml allow',
      403,
    )
  if (!Array.isArray(asked.messages)) throw new Refused('messages is a list')
  const { stream_options, tools, tool_choice, response_format } = asked
  return {
    model: asked.model,
    messages: asked.messages.map(message),
    ...only(asked, FIELDS),
    ...(isObject(stream_options)
      ? { stream_options: only(stream_options, { include_usage: isFlag }) }
      : {}),
    ...(Array.isArray(tools) ? { tools: tools.map(tool) } : {}),
    ...(isChoice(tool_choice)
      ? {
          tool_choice: isText(tool_choice)
            ? tool_choice
            : { type: 'function', function: { name: tool_choice.function.name } },
        }
      : {}),
    ...(isObject(response_format)
      ? {
          response_format: only(response_format, { type: isText, json_schema: isObject }),
        }
      : {}),
  }
}

/** `{ model, stream, body }` to send, or `{ status, refused }`: why not, never repeating what was sent. */
export function passedOn(text, allowed) {
  let asked
  try {
    asked = JSON.parse(text)
  } catch {
    return { status: 400, refused: 'the request is not JSON' }
  }
  if (!isObject(asked)) return { status: 400, refused: 'the request is not an object' }
  try {
    const body = rebuilt(asked, allowed)
    return { model: body.model, stream: body.stream === true, body: JSON.stringify(body) }
  } catch (error) {
    if (error instanceof Refused) return { status: error.status, refused: error.message }
    throw error
  }
}
