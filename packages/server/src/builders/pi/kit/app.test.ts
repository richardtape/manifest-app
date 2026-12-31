import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  environmentOf,
  logs,
  ofTheRoom,
  settingsIn,
  start,
  status,
  stop,
} from './app.mjs'
import { PORTS } from './proxy.mjs'
import { TODAY } from './room.env.mjs'
import { cookieOf, sessionOf, whoIs } from './signed-in.mjs'

const SETTINGS = {
  ...settingsIn(readFileSync(new URL('./dev.env', import.meta.url), 'utf8')),
  ...ofTheRoom(TODAY),
  SESSION_SECRET: 'made-up',
}
const APP = {
  name: 'an-app',
  runtime: { port: 3000, health: '/healthz' },
  services: [{ type: 'mongo', version: '7', name: 'db' }],
  auth: { provider: 'cwl' },
}

describe('the environment an app is tried in', () => {
  it('is the platform’s, for an app with sign-in and a database, and no AI it did not ask for', () => {
    const { variables } = environmentOf(APP, SETTINGS)
    expect(Object.keys(variables).sort()).toEqual([
      'MANIFEST_APP_URL',
      'MANIFEST_ENV',
      'MANIFEST_PROJECT_SLUG',
      'MONGODB_DB_NAME',
      'MONGODB_URI',
      'NODE_ENV',
      'PORT',
      'SAML_CALLBACK_URL',
      'SAML_ENTRY_POINT',
      'SAML_ENVIRONMENT',
      'SAML_IDP_CERT_PATH',
      'SAML_IDP_METADATA_URL',
      'SAML_ISSUER',
      'SAML_LOGOUT_URL',
      'SAML_PRIVATE_KEY_PATH',
      'SESSION_SECRET',
    ])
    expect(variables['MANIFEST_PROJECT_SLUG']).toBe('an-app')
    // The library's own default is a real sign-in service of UBC's.
    expect(variables['SAML_ENVIRONMENT']).toBe('LOCAL')
  })

  it('has no sign-in and no database for an app that asks for neither', () => {
    const { variables } = environmentOf({ name: 'an-app' }, SETTINGS)
    expect(
      Object.keys(variables).filter((name) => /^(SAML|MONGODB|LLM)/.test(name)),
    ).toEqual([])
  })

  it('its sign-in’s own address, where manifest.yaml says it is', () => {
    const { variables } = environmentOf(
      { ...APP, auth: { provider: 'cwl', callback: '/back' } },
      SETTINGS,
    )
    expect(variables['SAML_CALLBACK_URL']).toBe('http://127.0.0.1:3000/back')
  })

  it('AI by the first chat model it names, through the app’s own port of the proxy', () => {
    const { variables } = environmentOf(
      {
        ...APP,
        ai: { models: ['default-embed', 'default-chat-onprem', 'default-chat'] },
      },
      SETTINGS,
    )
    expect(variables).toMatchObject({
      LLM_PROVIDER: 'openai',
      LLM_ENDPOINT: `http://127.0.0.1:${PORTS.app}/v1`,
      LLM_DEFAULT_MODEL: 'default-chat-onprem',
      EMBEDDINGS_PROVIDER: 'openai',
      EMBEDDINGS_MODEL: 'default-embed',
    })
    for (const model of ['ubc-luna', 'ubc-terra'])
      expect(
        environmentOf({ ...APP, ai: { models: [model] } }, SETTINGS).variables,
      ).toMatchObject({ LLM_DEFAULT_MODEL: model })
    const away = environmentOf({ ...APP, ai: { models: ['default-chat'] } }, SETTINGS, {
      aiAway: true,
    }).variables
    expect(away['LLM_ENDPOINT']).not.toContain(String(PORTS.app))
    expect(away['EMBEDDINGS_MODEL']).toBeUndefined()
  })

  it('its database and its AI are where the room says', () => {
    const room = {
      ...TODAY,
      appModels: 'http://door:4101/v1',
      database: 'mongodb://mongo:27017',
    }
    const { variables } = environmentOf(
      { ...APP, ai: { models: ['default-chat'] } },
      { ...SETTINGS, ...ofTheRoom(room) },
    )
    expect(variables).toMatchObject({
      LLM_ENDPOINT: 'http://door:4101/v1',
      MONGODB_URI: 'mongodb://mongo:27017',
    })
    expect(JSON.stringify(variables)).not.toMatch(/127\.0\.0\.1:(?!3000)/)
  })

  const asks = (named: string[], models: string[] | null, aiAway = false) => {
    const { variables } = environmentOf({ ...APP, ai: { models: named } }, SETTINGS, {
      models,
      aiAway,
    })
    return [variables['LLM_DEFAULT_MODEL'], variables['EMBEDDINGS_MODEL']]
  }
  it('the room’s models take the place of those it names, each kind by the first of its own', () => {
    const room = ['room-embed', 'room-chat', 'room-chat-2']
    expect(asks(['default-chat', 'default-embed'], room)).toEqual([
      'room-chat',
      'room-embed',
    ])
    expect(asks(['default-chat'], null)).toEqual(['default-chat', undefined])
    expect(asks(['default-chat'], room, true)).toEqual(['room-chat', undefined])
  })

  it('and give it nothing it did not ask for: it would not have that on Manifest', () => {
    const room = ['room-chat', 'room-embed']
    expect(asks(['default-chat'], room)).toEqual(['room-chat', undefined])
    expect(asks(['default-embed'], room)).toEqual([undefined, 'room-embed'])
    const { variables } = environmentOf(APP, SETTINGS, { models: room })
    expect(Object.keys(variables).filter((name) => /^(LLM|EMB)/.test(name))).toEqual([])
  })

  it('a kind the room has none of keeps its name, so that the app starts as it will on Manifest', () => {
    expect(asks(['default-chat', 'default-embed'], ['room-chat'])).toEqual([
      'room-chat',
      'default-embed',
    ])
    expect(asks(['default-chat'], [])).toEqual(['default-chat', undefined])
  })

  it('its own entries of env, a secret as a stand-in, and never one of the platform’s', () => {
    const { variables, standIns } = environmentOf(
      {
        ...APP,
        env: [
          { name: 'COURSE_CODE', value: "It's $HOME; `x`\n=" },
          { name: 'WEEKS', value: 13 },
          { name: 'LIBRARY_KEY', secret: true },
          { name: 'PORT', value: '1' },
          { name: 'not a name', value: 'x' },
        ],
      },
      SETTINGS,
    )
    expect(variables['COURSE_CODE']).toBe("It's $HOME; `x`\n=")
    expect(variables['WEEKS']).toBe('13')
    expect(variables['LIBRARY_KEY']).toMatch(/stand-in/)
    expect(standIns).toEqual(['LIBRARY_KEY'])
    expect(variables['PORT']).toBe('3000')
    expect(variables).not.toHaveProperty('not a name')
  })
})

describe('run-app', () => {
  let folder: string
  let options: Parameters<typeof start>[0]
  const freePort = () =>
    new Promise<number>((done) => {
      const server = createServer().listen(0, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo
        server.close(() => done(port))
      })
    })
  const app = (code: string) => writeFileSync(join(folder, 'app/server.js'), code)
  const SERVES = `
    const { createServer } = require('node:http')
    console.log('course', process.env.COURSE_CODE, 'mine', process.env.NOT_THE_APPS)
    createServer((_, res) => res.end('ok')).listen(process.env.PORT, '127.0.0.1')`

  beforeEach(async () => {
    folder = mkdtempSync(join(tmpdir(), 'kit-app-'))
    mkdirSync(join(folder, 'app/node_modules'), { recursive: true })
    writeFileSync(
      join(folder, 'app/manifest.yaml'),
      JSON.stringify({ ...APP, env: [{ name: 'COURSE_CODE', value: 'CHEM 121' }] }),
    )
    options = {
      app: join(folder, 'app'),
      state: folder,
      settings: { ...SETTINGS, PORT: String(await freePort()) },
      parse: JSON.parse,
      seconds: 10,
    }
    process.env['NOT_THE_APPS'] = 'leaked'
  })
  afterEach(async () => {
    await stop(options)
    delete process.env['NOT_THE_APPS']
    rmSync(folder, { recursive: true })
  })

  it('starts the app with its own entries of env and nothing of ours, says so, and stops it', async () => {
    app(SERVES)
    const started = await start(options)
    expect(started).toMatchObject({ ok: true })
    expect(logs(options)).toContain('course CHEM 121 mine undefined')
    expect(await status(options)).toMatch(/^running/)
    await stop(options)
    expect(await status(options)).toMatch(/^not running/)
  })

  it.each<[string, (path: string) => void]>([
    // It was ended by nobody who took its number away.
    ['the number of a program that has gone', (path) => writeFileSync(path, '999999999')],
    ['a folder', (path) => mkdirSync(join(path, 'more'), { recursive: true })],
  ])('starts whatever stands where its number goes: %s', async (_what, leave) => {
    app(SERVES)
    leave(join(folder, 'run-app.pid'))
    expect(await start(options)).toMatchObject({ ok: true })
    expect(await status(options)).toMatch(/^running/)
  })

  it('an app that ends as it starts: its last lines', async () => {
    app("console.error('no such table'); process.exit(3)")
    const started = await start(options)
    expect(started.ok).toBe(false)
    expect(started.said).toMatch(/ended[^]*no such table/)
  })

  it('an app that never answers is said to be so', async () => {
    app('setInterval(() => {}, 1000)')
    const started = await start({ ...options, seconds: 1 })
    expect(started.ok).toBe(false)
    expect(started.said).toMatch(/healthz/)
  })

  it('says what is missing: npm ci, or a manifest.yaml it can read', async () => {
    app(SERVES)
    writeFileSync(join(folder, 'app/manifest.yaml'), '{')
    expect((await start(options)).said).toMatch(/manifest\.yaml/)
    rmSync(join(folder, 'app/node_modules'), { recursive: true })
    expect((await start(options)).said).toMatch(/npm ci/)
  })
})

describe('sign-in-as', () => {
  it('staff is the owner config/staff.json names, or it says there is none', () => {
    const staff = '{"puids": ["OWNER1"], "emails": ["helper@example.ca"]}'
    expect(whoIs(['staff'], staff)).toMatchObject({ puid: 'OWNER1' })
    expect(() => whoIs(['staff'], null)).toThrow(/config\/staff\.json/)
    expect(() => whoIs(['staff'], '{"puids": []}')).toThrow(/config\/staff\.json/)
  })

  it('two students who are not each other, and anybody else by PUID and email', () => {
    expect(whoIs(['student'], null).puid).not.toBe(whoIs(['student2'], null).puid)
    expect(whoIs(['PERSON9', 'Helper@Example.ca'], null)).toMatchObject({
      puid: 'PERSON9',
      email: 'Helper@Example.ca',
    })
    expect(() => whoIs([], null)).toThrow(/sign-in-as/)
    expect(() => whoIs(['PERSON9'], null)).toThrow(/email/)
  })

  it('the session a real sign-in leaves, and the cookie express-session reads', () => {
    const person = whoIs(['student'], null)
    const session = JSON.parse(sessionOf(person, new Date(0))) as {
      passport: { user: { user: object } }
    }
    expect(session.passport.user.user).toMatchObject({
      ubcEduCwlPuid: person.puid,
      mail: person.email,
    })
    // cookie-signature's own example.
    expect(cookieOf('hello', 'tobiiscool')).toBe(
      `connect.sid=${encodeURIComponent('s:hello.DGDUkGlIkCzPz+C0B064FNgHdEjox7ch8tOBGslZ5QI')}`,
    )
  })
})
