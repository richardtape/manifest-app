import { createServer } from 'node:http'

/**
 * A MODEL THAT COSTS NOTHING, FOR DRAWING IN REAL ROOMS (drawings.live.docker.test.ts, which says how all of it is started).
 * It runs in a container of its own, for a room's door speaks to containers alone. To each prompt of ours it answers with one
 * command, and to what that printed, that it is done. It knows a prompt by its first words (draw/kit/*.md, draw/go-on.ts).
 *
 *   POST /control   { together, hold, slow }: what a test wants of it from now on, in place of what it wanted before
 *   GET /asked      each prompt there was: what for, and how many new drawings then waited side by side
 *
 * No key and no word of a prompt is kept or printed.
 */
const IDEAS = {
  signsIn: false,
  pages: ['front', 'staff'].map((one) => ({
    ...{ file: `${one}.html`, title: 'A page', for: 'students' },
  })),
  designs: ['one', 'two', 'three'].map((id) => ({
    ...{ id, name: `Design ${id}`, say: 'What it is like.' },
    ...{ organised: 'By date.', look: 'Blue.' },
  })),
  pick: { id: 'one', why: 'It is the plainest.' },
}
const again = (id) => ({
  ...{ name: `Design ${id}`, say: 'What it is like now.', organised: 'By date.' },
  ...{ look: 'Blue.', signsIn: false, pages: IDEAS.pages },
})
const pageOf = (id) =>
  `<!doctype html><html lang="en"><head><title>A page</title><link rel="stylesheet" href="../ui/theme.css"><script type="module" src="../ui/ubc.js"></script></head><body><ubc-app name="Gear"><h1>Design ${id}</h1></ubc-app></body></html>`
const drawing = (id) =>
  [
    `mkdir -p ${id}`,
    ...(id.startsWith('redraw-')
      ? [`echo '${JSON.stringify(again(id))}' > ${id}/design.json`]
      : []),
    `echo '${pageOf(id)}' | tee ${id}/front.html > ${id}/staff.html`,
    `node /job/freeze.mjs ${id} front.html staff.html`,
  ].join(' && ')
/** Its page says which design its room had in /job/design, and with what files. */
const BUILDS =
  'mkdir -p public && { head -n 1 /job/design/README.md; ls /job/design; } > public/one.html'
/** Of a design that is begun, and that no test waits for. */
const SLOW = (id) =>
  `mkdir -p ${id} && echo begun > ${id}/style.css && (sleep 601 &) ; sleep 602`

/** `together`: so many new drawings are answered at once. `hold`: these are not answered. `slow`: these take for ever. */
let wants = { together: 1, hold: [], slow: [] }
const asked = []
/** Those that wait: each looks again at every change. */
const waiting = new Set()
const look = () => [...waiting].forEach((one) => one())
const until = (isSo) =>
  new Promise((done) => {
    const one = () => {
      if (!isSo()) return
      waiting.delete(one)
      done()
    }
    waiting.add(one)
    one()
  })

const textOf = (content) =>
  typeof content === 'string' ? content : content.map(({ text }) => text ?? '').join('')
/** What a prompt is for, and of which design. */
function read(prompt) {
  if (prompt.startsWith('Read /job/brief.md. Do not draw yet.')) return { does: 'ideas' }
  if (prompt.startsWith('The instructor looked at our designs'))
    return { does: 'redraw', id: /in \/workspace\/(redraw-\d)\//.exec(prompt)[1] }
  const id = /design "([\w-]+)"/.exec(prompt)?.[1]
  if (id !== undefined)
    return { does: prompt.startsWith('Now draw') ? 'draw' : 'go on', id }
  return { does: 'build' }
}

let side = 0
async function commandFor({ does, id }) {
  const one = { does, id: id ?? null, together: 0 }
  asked.push(one)
  if (does === 'ideas') return `echo '${JSON.stringify(IDEAS)}' > ideas.json`
  if (does === 'build') return BUILDS
  if (does === 'draw') {
    side += 1
    one.together = side
    look()
    const { together } = wants
    await until(() => side === 0 || side >= together)
    // The last to come lets go of all.
    if (side >= together) {
      one.together = side
      side = 0
      look()
    }
  }
  await until(() => !wants.hold.includes(id))
  return wants.slow.includes(id) ? SLOW(id) : drawing(id)
}

const json = (res, body) => {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}
createServer((req, res) => {
  let body = ''
  req.on('data', (piece) => (body += piece))
  req.on('end', async () => {
    if (req.url === '/asked') return json(res, asked)
    if (req.url === '/control') {
      wants = { together: 1, hold: [], slow: [], ...JSON.parse(body) }
      look()
      return json(res, {})
    }
    if (!req.url.endsWith('/chat/completions')) return json(res, { data: [] })
    const { messages } = JSON.parse(body)
    const last = messages.at(-1)
    const delta =
      last.role !== 'user'
        ? { content: 'Students can open the first page.' }
        : {
            tool_calls: [
              {
                ...{ index: 0, id: `call-${asked.length}`, type: 'function' },
                function: {
                  name: 'bash',
                  arguments: JSON.stringify({
                    command: await commandFor(read(textOf(last.content))),
                  }),
                },
              },
            ],
          }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const ends = last.role === 'user' ? 'tool_calls' : 'stop'
    for (const choice of [{ delta }, { delta: {}, finish_reason: ends }])
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, ...choice }] })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
}).listen(4000, '0.0.0.0', () => console.log('ready'))
