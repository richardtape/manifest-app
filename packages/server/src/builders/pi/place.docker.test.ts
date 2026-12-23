import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ModelHeard } from '../builder.js'
import {
  aRun,
  docker,
  KEY,
  pretendGateway,
  ran,
  sh,
  testPlace,
} from './docker.testing.js'
import { dockerCommand } from './docker.js'
import { dockerPlace } from './place.js'
import { talk } from './rpc.js'

const id = aRun()
const { place, log } = testPlace()
let gateway: Awaited<ReturnType<typeof pretendGateway>>
const up = (key = KEY) =>
  place.up(id, { key, baseUrl: gateway.baseUrl, stopped: () => false })
const agent = `mfa-pi-${id}-agent`
/** What pi's user sees running, but for what keeps the container and this look itself. */
const running = async () =>
  (await docker('exec', agent, 'ps', '-o', 'args'))
    .split('\n')
    .slice(1)
    .filter((line) => !/docker-init|^sleep infinity|^ps /.test(line))
const ask = `curl -s -m 20 -H 'content-type: application/json' -d '{"model":"default-chat-large","stream":true,"messages":[]}' http://127.0.0.1:4100/v1/chat/completions`

beforeAll(async () => {
  gateway = await pretendGateway()
  const from = Date.now()
  expect(await up()).toBe('new')
  console.log(`up, new: ${Date.now() - from} ms`)
}, 60_000)
afterAll(async () => {
  await place.down(id)
  await gateway.close()
}, 60_000)

describe('what pi can reach', () => {
  const reach = async (to: string, user = 'agent') => {
    const at = to.lastIndexOf(':')
    const script = `timeout 5 bash -c 'exec 3<>/dev/tcp/${to.slice(0, at)}/${to.slice(at + 1)}' 2>/dev/null`
    return docker('exec', '--user', user, agent, 'bash', '-c', script).then(
      () => 'open',
      () => 'closed',
    )
  }
  const laptop = () =>
    docker(
      'exec',
      agent,
      'sh',
      '-c',
      `getent ahosts host.docker.internal | awk '/^[0-9.]+ /{print $1; exit}'`,
    )

  it('the mirror and the internet, and what is in its own network', async () => {
    const seen = await sh(
      place,
      id,
      `for a in http://host.docker.internal:7108/is-odd https://registry.npmjs.org/is-odd http://127.0.0.1:4100/v1/models http://127.0.0.1:4101/v1/models; do curl -s -m 10 -o /dev/null -w '%{http_code}\\n' $a; done`,
    )
    expect(seen.lines).toEqual(['200', '200', '200', '200'])
    expect(await reach('127.0.0.1:27017')).toBe('open')
  })

  it.each(['7100', '7106', '27017', '5432', '22'])(
    'not the laptop’s own %s',
    async (port) => {
      expect(await reach(`${await laptop()}:${port}`)).toBe('closed')
      expect(await reach(`host.docker.internal:${port}`)).toBe('closed')
    },
  )

  it('not the platform’s database, nor anything else on Docker’s networks', async () => {
    const all = await docker('ps', '--format', '{{.Names}}')
    const theirs = all
      .split('\n')
      .filter((name) => /^manifest-(postgres|idp|registry)$/.test(name))
    const places = await Promise.all(
      theirs.map((name) =>
        docker(
          'inspect',
          '--format',
          '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}',
          name,
        ),
      ),
    )
    const ports: Record<string, string> = {
      'manifest-postgres': '5432',
      'manifest-registry': '5000',
      'manifest-idp': '8080',
    }
    for (const [n, name] of theirs.entries())
      for (const address of places[n]!.split(/\s+/).filter(Boolean))
        expect(await reach(`${address}:${ports[name]}`), name).toBe('closed')
    expect(await reach('172.17.0.1:22')).toBe('closed')
  })

  it('the proxy, another user, reaches the gateway for it, with the key', async () => {
    const heard: ModelHeard[] = []
    const stop = place.heard(id, (one) => heard.push(one))
    expect((await sh(place, id, ask)).lines.join('')).toContain('Hello')
    await vi.waitFor(() => expect(heard).toHaveLength(1))
    stop()
    expect(heard[0]).toMatchObject({ model: 'default-chat-large', status: 200 })
    expect(gateway.asked.at(-1)).toEqual({
      key: `Bearer ${KEY}`,
      url: '/v1/chat/completions',
    })
    // What closes the network to pi is that it is pi: the same address is open to the other user.
    const port = new URL(gateway.baseUrl).port
    expect(await reach(`host.docker.internal:${port}`)).toBe('closed')
    expect(await reach(`${await laptop()}:${port}`, 'node')).toBe('open')
  })

  it('and it cannot take the rules away', async () => {
    const tried = await sh(
      place,
      id,
      'nft delete table inet closed 2>&1; nft flush ruleset 2>&1; echo tried',
    )
    expect(tried.lines.at(-1)).toBe('tried')
    expect(await reach(`${await laptop()}:7106`)).toBe('closed')
  })
})

describe('the key', () => {
  it('is in nothing pi can read, and in nothing Docker keeps', async () => {
    const found = await sh(
      place,
      id,
      `cat /proc/[0-9]*/environ /proc/[0-9]*/cmdline 2>/dev/null | tr '\\0' '\\n' | grep -c made-up-for; grep -rl made-up-for /home/agent /workspace /job /tmp /opt/manifest-pi 2>/dev/null | wc -l`,
    )
    // The search itself has the words on its own command line, and its shell.
    expect(Number(found.lines[1])).toBe(0)
    expect(JSON.stringify(found.lines)).not.toContain(KEY)
    for (const part of ['agent', 'proxy', 'mongo']) {
      expect(await docker('inspect', `mfa-pi-${id}-${part}`)).not.toContain(KEY)
      expect(await docker('logs', `mfa-pi-${id}-${part}`)).not.toContain(KEY)
    }
    const environments = await docker(
      'exec',
      agent,
      'sh',
      '-c',
      `cat /proc/[0-9]*/environ | tr '\\0' '\\n'`,
    )
    expect(environments).not.toContain(KEY)
    expect(log.join(' ')).not.toContain(KEY)
  })
})

describe('a program, both ways', () => {
  it('1 MB each way, whole', async () => {
    const pipe = place.run(id, ['cat'])
    const line = JSON.stringify({ text: 'é\u2028'.repeat(210_000) })
    expect(Buffer.byteLength(line)).toBeGreaterThan(1024 * 1024)
    pipe.write(line)
    const { value } = await pipe.lines[Symbol.asyncIterator]().next()
    expect(value === line).toBe(true)
    pipe.end()
    expect(await pipe.closed).toBe(0)
  })

  it('end: one that will not go is gone within 5 seconds, and what it started', async () => {
    const pipe = place.run(id, [
      'bash',
      '-c',
      'trap "" TERM HUP INT; (trap "" TERM; exec -a server.js sleep 991) & env -i sleep 992 & while :; do sleep 1; done',
    ])
    await vi.waitFor(
      async () => expect((await running()).join()).toContain('sleep 992'),
      5_000,
    )
    const from = Date.now()
    pipe.end()
    await pipe.closed
    expect(Date.now() - from).toBeLessThan(5_000)
    expect(await running()).toEqual([])
  })

  it('pi itself answers, and a new pi ends the last one', async () => {
    const pi = () =>
      place.run(id, [
        'pi',
        '--mode',
        'rpc',
        '--no-approve',
        '-nc',
        '--session-dir',
        '/home/agent/sessions',
      ])
    const on = {
      say: () => null,
      ask: async () => 'wait' as const,
      busy: () => undefined,
    }
    const first = pi()
    expect(await talk(first, on).session()).toContain('/home/agent/sessions')
    const second = pi()
    expect(await talk(second, on).session()).toContain('/home/agent/sessions')
    // The old one was ended, though nobody closed its pipe.
    expect(await first.closed).not.toBe(0)
    second.end()
    await second.closed
    expect(await running()).toEqual([])
  }, 60_000)
})

describe('many legs', () => {
  it('a stop keeps the files, pi’s conversations and the app’s records, five times over', async () => {
    const got = await sh(
      place,
      id,
      'echo {} > package.json && npm install mongodb@7.0.0 --save-exact >/dev/null 2>&1; echo $?; echo one > /home/agent/sessions/kept',
    )
    expect(got.lines).toEqual(['0'])
    const program = (work: string) => [
      'node',
      '-e',
      `const { MongoClient } = require('mongodb'); (async () => {
        const client = new MongoClient('mongodb://127.0.0.1:27017'); const its = client.db('app').collection('r')
        ${work} })().catch(() => process.exit(9))`,
    ]
    const times: number[] = []
    for (let n = 1; n <= 5; n += 1) {
      // It writes until everything stops: each number it says was taken by the database.
      const writer = place.run(
        id,
        program(
          `for (let i = 0; ; i += 1) { await its.insertOne({ _id: '${n}.' + i }); console.log(i) }`,
        ),
      )
      let last = -1
      const reading = (async () => {
        for await (const line of writer.lines) last = Number(line)
      })()
      await vi.waitFor(() => expect(last).toBeGreaterThan(20), 10_000)
      await place.rest(id)
      await reading
      const from = Date.now()
      expect(await up(`another-key-${n}`)).toBe('as-it-was')
      times.push(Date.now() - from)
      const { lines } = await ran(
        place,
        id,
        ...program(
          `const all = await its.countDocuments({ _id: /^${n}\\./ }); console.log(all); await client.close()`,
        ),
      )
      expect(Number(lines[0])).toBeGreaterThanOrEqual(last + 1)
    }
    console.log(`up, as it was: ${times.join(', ')} ms`)
    expect(
      (await sh(place, id, 'cat /home/agent/sessions/kept; ls package-lock.json')).lines,
    ).toEqual(['one', 'package-lock.json'])
    await sh(place, id, ask)
    expect(gateway.asked.at(-1)!.key).toBe('Bearer another-key-5')
  }, 120_000)

  it('the network is closed again after it, and the app under trial is gone', async () => {
    await sh(place, id, 'env -i setsid sleep 993 >/dev/null 2>&1 &')
    expect((await running()).join()).toContain('sleep 993')
    await place.rest(id)
    expect(() => place.run(id, ['true'])).toThrow('not up')
    expect(await up()).toBe('as-it-was')
    expect(await running()).toEqual([])
    const tried = await sh(place, id, 'exec 3<>/dev/tcp/host.docker.internal/7106')
    expect(tried.code).not.toBe(0)
  }, 60_000)

  it('stopped behind our back: said as a wait, and the next up mends it', async () => {
    await docker('stop', '-t', '1', agent)
    await expect(place.there(id)).rejects.toMatchObject({
      code: 'MODEL_UNREACHABLE',
      fallback: null,
    })
    await expect(
      place.put(id, [{ path: 'x', bytes: Buffer.from('x') }]),
    ).rejects.toMatchObject({ code: 'MODEL_UNREACHABLE' })
    expect(await up()).toBe('as-it-was')
    await place.there(id)
  }, 60_000)

  it('with every process used up, end still ends all within 5 seconds', async () => {
    const pipe = place.run(id, ['bash', '-c', 'while :; do sleep 994 & done 2>/dev/null'])
    await vi.waitFor(
      async () =>
        expect(
          Number(await docker('stats', '--no-stream', '--format', '{{.PIDs}}', agent)),
        ).toBeGreaterThan(1_000),
      { timeout: 20_000, interval: 300 },
    )
    const from = Date.now()
    pipe.end()
    await pipe.closed
    expect(Date.now() - from).toBeLessThan(5_000)
    await expect(place.there(id)).rejects.toMatchObject({ code: 'MODEL_UNREACHABLE' })
    expect(await up()).toBe('as-it-was')
    expect(await running()).toEqual([])
  }, 60_000)
})

describe('Docker’s own words, when it cannot', () => {
  const given = { key: KEY, baseUrl: 'http://127.0.0.1:9/v1', stopped: () => false }
  const wanted = { code: 'MODEL_UNREACHABLE', fallback: null }

  it('it is not running', async () => {
    const said: string[] = []
    const away = dockerCommand(['docker', '-H', 'unix:///nonexistent/docker.sock'])
    const none = dockerPlace({ docker: away, log: (line) => said.push(line) })
    await expect(none.up(aRun(), given)).rejects.toMatchObject(wanted)
    expect(said).toEqual([expect.stringMatching(/Docker does not answer/)])
  })

  it('the image is not here', async () => {
    const said: string[] = []
    const none = dockerPlace({
      image: 'manifest-app-pi:0.0.0',
      log: (line) => said.push(line),
    })
    await expect(none.up(aRun(), given)).rejects.toMatchObject(wanted)
    expect(said).toEqual([expect.stringMatching(/scripts\/pi-image\.sh/)])
  })
})

describe('the end of a run', () => {
  it('down leaves no container and no volume', async () => {
    const mounts = await Promise.all(
      ['agent', 'mongo', 'proxy'].map((part) =>
        docker(
          'inspect',
          '--format',
          '{{range .Mounts}}{{.Name}} {{end}}',
          `mfa-pi-${id}-${part}`,
        ),
      ),
    )
    const volumes = [...new Set(mounts.join(' ').split(/\s+/).filter(Boolean))]
    expect(volumes.length).toBeGreaterThanOrEqual(3)
    await place.down(id)
    expect(await docker('ps', '-aq', '--filter', `label=manifest-app.run=${id}`)).toBe('')
    for (const volume of volumes)
      await expect(docker('volume', 'inspect', volume)).rejects.toThrow()
  }, 30_000)

  it('the sweep takes ours by its label, and nothing without it', async () => {
    const before = await docker('ps', '-a', '--format', '{{.Names}}')
    expect(await up()).toBe('new')
    // Every other run there is, another session's too, is kept.
    expect(await place.sweep((run) => run !== id)).toEqual([id])
    const after = new Set(
      (await docker('ps', '-a', '--format', '{{.Names}}')).split('\n'),
    )
    const lost = before
      .split('\n')
      .filter((name) => !name.startsWith('mfa-pi-') && !after.has(name))
    expect(lost).toEqual([])
    expect([...after].some((name) => name.startsWith(`mfa-pi-${id}-`))).toBe(false)
  }, 60_000)
})
