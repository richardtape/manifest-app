/**
 * THE APP UNDER TRIAL, started as the platform starts it: `node server.js`, with the variables the
 * platform would give it and no others. `run-app` and `sign-in-as` are the commands; pi runs them.
 */
import { spawn } from 'node:child_process'
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { roomHere } from './room.env.mjs'

const HERE = '/opt/manifest-pi'
/** pi has a YAML parser of its own, at an exact version: the image needs no second one. */
const pisYaml = () =>
  createRequire(
    '/usr/local/lib/node_modules/@earendil-works/pi-coding-agent/package.json',
  )('yaml')

/** `NAME=value` a line; `#` begins a comment. */
export const settingsIn = (text) =>
  Object.fromEntries(
    text
      .split('\n')
      .filter((line) => /^[A-Z][A-Z0-9_]*=/.test(line))
      .map((line) => [
        line.slice(0, line.indexOf('=')),
        line.slice(line.indexOf('=') + 1),
      ]),
  )

/** What dev.env leaves out, since it is not the same in each place: where the database is, and the app's AI. */
export const ofTheRoom = ({ database, appModels }) => ({
  MONGODB_URI: database,
  LLM_ENDPOINT: appModels,
})

/** `state` is where the log and the process's number are kept: out of the app, so never committed. */
export const inTheImage = () => {
  const room = roomHere()
  return {
    app: '/workspace',
    state: '/tmp',
    settings: {
      ...settingsIn(
        readFileSync(`${HERE}/dev.env`, 'utf8') +
          readFileSync(`${HERE}/made/session.env`, 'utf8'),
      ),
      ...ofTheRoom(room),
    },
    models: room.models,
    parse: (text) => pisYaml().parse(text),
    seconds: 30,
  }
}

const isObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const listOf = (value) => (Array.isArray(value) ? value : [])
const isEmbedding = (model) => /(^|-)embed(-|$)/.test(model)

/**
 * The variables an app with this manifest.yaml is given: the platform's own table (its
 * spec/injection.ts). The app's come first, so none of them takes the place of one of the platform's.
 *
 * `models`: what answers the app here, where that is not for manifest.yaml to say (room.env.mjs). The first chat model
 * among them takes the place of the first it names, and so for embeddings. Which variables it has is still by what it
 * names, since that is so on Manifest: a kind it did not ask for is not given, and one that nothing here answers keeps
 * its name, and is refused as the app asks it.
 *
 * @param {any} manifest
 * @param {Record<string, string>} settings
 * @param {{ aiAway?: boolean, models?: string[] | null }} [more]
 * @returns {{ variables: Record<string, string>, standIns: string[] }}
 */
export function environmentOf(manifest, settings, { aiAway = false, models } = {}) {
  const standIns = []
  const own = {}
  for (const entry of listOf(manifest.env)) {
    if (!isObject(entry) || !/^[A-Z][A-Z0-9_]*$/.test(entry.name)) continue
    if (entry.secret === true) {
      // Its value is the person's to set, on Manifest: pi never has it, and the app still starts.
      own[entry.name] = `a-stand-in-for-${entry.name}`
      standIns.push(entry.name)
    } else if (entry.value !== undefined) own[entry.name] = String(entry.value)
  }
  const named = listOf(manifest.ai?.models).map(String)
  const first = (is) => {
    const its = named.find(is)
    return its === undefined ? undefined : (listOf(models).find(is) ?? its)
  }
  const chat = first((model) => !isEmbedding(model))
  const embedding = first(isEmbedding)
  const signsIn = manifest.auth?.provider === 'cwl'
  const keeps = listOf(manifest.services).some((service) => service?.type === 'mongo')
  const given = Object.entries(settings).filter(
    ([name]) =>
      (signsIn || !name.startsWith('SAML_')) &&
      (keeps || !name.startsWith('MONGODB_')) &&
      (named.length > 0 || !name.startsWith('LLM_')) &&
      (embedding !== undefined || !name.startsWith('EMBEDDINGS_')),
  )
  const variables = {
    ...own,
    ...Object.fromEntries(given),
    MANIFEST_PROJECT_SLUG: String(manifest.name ?? 'app'),
  }
  if (signsIn)
    variables.SAML_CALLBACK_URL = `${settings.MANIFEST_APP_URL}${manifest.auth.callback ?? '/auth/ubcshib/callback'}`
  if (chat !== undefined) variables.LLM_DEFAULT_MODEL = chat
  if (embedding !== undefined) variables.EMBEDDINGS_MODEL = embedding
  // Port 9 answers nobody: what the app does when AI is not there.
  if (aiAway && named.length > 0) variables.LLM_ENDPOINT = 'http://127.0.0.1:9/v1'
  return { variables, standIns }
}

const pidFile = ({ state }) => join(state, 'run-app.pid')
const logFile = ({ state }) => join(state, 'run-app.log')
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

/** The app's process, if it is there: after the container was stopped, its number may be another's. */
function running(options) {
  try {
    const pid = Number(readFileSync(pidFile(options), 'utf8'))
    process.kill(pid, 0)
    const itself = `/proc/${pid}/cmdline`
    return existsSync('/proc/self') && !readFileSync(itself, 'utf8').includes('server.js')
      ? null
      : pid
  } catch {
    return null
  }
}

export async function stop(options) {
  const pid = running(options)
  if (pid !== null) {
    process.kill(pid)
    for (let n = 0; n < 50 && running(options) !== null; n += 1) await wait(100)
    if (running(options) !== null) process.kill(pid, 'SIGKILL')
  }
  // Whatever stands there: pi can write in that folder, and a program ended by `ended.mjs --all` leaves its number.
  rmSync(pidFile(options), { force: true, recursive: true })
}

export function logs(options, lines = 60) {
  if (!existsSync(logFile(options))) return '(nothing yet)'
  return readFileSync(logFile(options), 'utf8')
    .trimEnd()
    .split('\n')
    .slice(-lines)
    .join('\n')
}

const healthOf = ({ app, parse }) => {
  try {
    return parse(readFileSync(join(app, 'manifest.yaml'), 'utf8')).runtime?.health
  } catch {
    return undefined
  }
}
async function health(options) {
  const path = healthOf(options) ?? '/healthz'
  try {
    const answer = await fetch(`http://127.0.0.1:${options.settings.PORT}${path}`, {
      signal: AbortSignal.timeout(2_000),
      redirect: 'manual',
    })
    await answer.body?.cancel()
    return { path, status: answer.status }
  } catch {
    return { path, status: null }
  }
}

export async function status(options) {
  const pid = running(options)
  const { path, status: answered } = await health(options)
  return `${pid === null ? 'not running' : `running (pid ${pid})`}; ${path} answers ${answered ?? 'nothing'}`
}

/** `ok`, and `said`: what to tell pi. */
export async function start(options) {
  const failed = (said) => ({ ok: false, said })
  await stop(options)
  if (!existsSync(join(options.app, 'node_modules')))
    return failed('node_modules is missing: run `npm ci` first')
  let manifest
  try {
    manifest = options.parse(readFileSync(join(options.app, 'manifest.yaml'), 'utf8'))
  } catch (error) {
    return failed(`manifest.yaml cannot be read: ${error.message}`)
  }
  if (!isObject(manifest)) return failed('manifest.yaml is not a list of settings')
  const { variables, standIns } = environmentOf(manifest, options.settings, options)
  const log = openSync(logFile(options), 'w')
  // Nothing of pi's own environment: the app would find here what it will not have when it is live.
  const child = spawn(process.execPath, ['server.js'], {
    cwd: options.app,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...variables },
    detached: true,
    stdio: ['ignore', log, log],
  })
  closeSync(log)
  let ended = false
  child.on('exit', () => (ended = true))
  child.unref()
  writeFileSync(pidFile(options), String(child.pid))
  const until = Date.now() + options.seconds * 1000
  let last = await health(options)
  while (Date.now() < until && !ended && last.status !== 200) {
    await wait(300)
    last = await health(options)
  }
  if (ended)
    return failed(`The app ended as it started. Its last lines:\n${logs(options, 40)}`)
  if (last.status !== 200)
    return failed(
      `The app is running, but ${last.path} answered ${last.status ?? 'nothing'} and not 200 within ${options.seconds} seconds. Its last lines:\n${logs(options, 40)}`,
    )
  return {
    ok: true,
    said: [
      `Started: ${last.path} answers 200 on http://127.0.0.1:${options.settings.PORT}. What it prints: run-app logs`,
      ...standIns.map(
        (name) => `${name} is a secret: the app has a stand-in for it here.`,
      ),
    ].join('\n'),
  }
}
