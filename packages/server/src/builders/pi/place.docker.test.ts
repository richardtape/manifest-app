import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ModelHeard } from '../builder.js'
import {
  aRun,
  docker,
  KEY,
  OWNER,
  pretendGateway,
  ran,
  sh,
  testPlace,
} from './docker.testing.js'
import { dockerCommand } from './docker.js'
import { kitHere } from './kit-hash.mjs'
import { dockerPlace } from './place.js'
import { talk } from './rpc.js'

const id = aRun()
const { place, log } = testPlace()
let gateway: Awaited<ReturnType<typeof pretendGateway>>
const up = (key = KEY) =>
  place.up(id, {
    key,
    baseUrl: gateway.baseUrl,
    model: 'default-chat-large',
    stopped: () => false,
  })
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
  expect(await up()).toBe('new')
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

  it('not a neighbour on Docker’s own network, which only the proxy’s user reaches', async () => {
    const serve = `require('node:http').createServer((q, r) => r.end('hello')).listen(8080)`
    const neighbour = await docker(
      ...['run', '-d', '--init', '--name', `mfa-pi-${id}-neighbour`],
      ...['--label', 'manifest-app.builder=pi', '--memory', '128m', '--cap-drop', 'ALL'],
      ...[kitHere().image, 'node', '-e', serve],
    )
    try {
      const address = await docker(
        ...[
          'inspect',
          '--format',
          '{{.NetworkSettings.Networks.bridge.IPAddress}}',
          neighbour,
        ],
      )
      expect(address).toMatch(/^172\./)
      // So that closed means the rules, and not that nobody was there.
      await vi.waitFor(
        async () => expect(await reach(`${address}:8080`, 'node')).toBe('open'),
        5_000,
      )
      for (const user of ['agent', 'root', '998'])
        expect(await reach(`${address}:8080`, user), user).toBe('closed')
      // The database's own container, whose user pi may command.
      const from = `timeout 5 bash -c 'exec 3<>/dev/tcp/${address}/8080'`
      await expect(
        docker('exec', `mfa-pi-${id}-mongo`, 'bash', '-c', from),
      ).rejects.toThrow()
    } finally {
      await docker('rm', '-f', '-v', neighbour)
    }
  }, 30_000)

  it('not the platform’s own, when they are here', async () => {
    const names = (await docker('ps', '--format', '{{.Names}}')).split('\n')
    const ports = {
      'manifest-postgres': 5432,
      'manifest-registry': 5000,
      'manifest-idp': 8080,
    }
    for (const [name, port] of Object.entries(ports).filter(([one]) =>
      names.includes(one),
    )) {
      const format = '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}'
      const addresses = await docker('inspect', '--format', format, name)
      for (const address of addresses.split(/\s+/).filter(Boolean))
        expect(await reach(`${address}:${port}`), name).toBe('closed')
    }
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
    /** How many of its processes, and of its files, have a word: written so that the search is not found. */
    const having = async (word: string) => {
      const pattern = `${word.slice(0, -1)}[${word.at(-1)}]`
      const { lines } = await sh(
        place,
        id,
        `grep -lae '${pattern}' /proc/[0-9]*/environ /proc/[0-9]*/cmdline 2>/dev/null | wc -l; grep -rlae '${pattern}' /home/agent /workspace /job /tmp /opt/manifest-pi 2>/dev/null | wc -l`,
      )
      return lines.map(Number)
    }
    // It finds what is there.
    const planted = place.run(id, [
      'env',
      'WORD=planted-here',
      'sh',
      '-c',
      'echo planted-here > /tmp/planted; echo ok; cat',
    ])
    await planted.lines[Symbol.asyncIterator]().next()
    const [processes, files] = await having('planted-here')
    expect(processes).toBeGreaterThan(0)
    expect(files).toBe(1)
    planted.end()
    await planted.closed
    expect(await having(KEY)).toEqual([0, 0])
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

  it('end: one that dropped our mark, and has no parent that has it, goes too', async () => {
    const pipe = place.run(id, [
      'bash',
      '-c',
      'trap "" TERM HUP INT; exec env -i sleep 995',
    ])
    await vi.waitFor(
      async () => expect((await running()).join()).toContain('sleep 995'),
      5_000,
    )
    const from = Date.now()
    pipe.end()
    await pipe.closed
    expect(Date.now() - from).toBeLessThan(5_000)
    // Nothing of it runs: the container was stopped, and is as it was at the next up.
    await expect(place.there(id)).rejects.toMatchObject({ code: 'MODEL_UNREACHABLE' })
    expect(await up()).toBe('as-it-was')
    expect(await running()).toEqual([])
  }, 30_000)

  it('pi itself answers, and a new pi ends the last one', async () => {
    const pi = () =>
      place.run(id, [
        'pi',
        '--mode',
        'rpc',
        '--no-approve',
        '-nc',
        '--session-dir',
        '/sessions',
      ])
    const on = {
      say: () => null,
      ask: async () => 'wait' as const,
      busy: () => undefined,
    }
    const first = pi()
    expect(await talk(first, on).session()).toContain('/sessions')
    const second = pi()
    expect(await talk(second, on).session()).toContain('/sessions')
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
      `echo {} > package.json && npm install mongodb@7.0.0 --save-exact >/dev/null 2>&1; echo $?; echo '{"type":"session","id":"one"}' > /sessions/kept.jsonl`,
    )
    expect(got.lines).toEqual(['0'])
    const program = (work: string) => [
      'node',
      '-e',
      `const { MongoClient } = require('mongodb'); (async () => {
        const client = new MongoClient('mongodb://127.0.0.1:27017'); const its = client.db('app').collection('r')
        ${work} })().catch(() => process.exit(9))`,
    ]
    const before = log.length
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
      expect(await up(`another-key-${n}`)).toBe('as-it-was')
      const { lines } = await ran(
        place,
        id,
        ...program(
          `const all = await its.countDocuments({ _id: /^${n}\\./ }); console.log(all); await client.close()`,
        ),
      )
      expect(Number(lines[0])).toBeGreaterThanOrEqual(last + 1)
    }
    // Five stops, each in the middle of its writing, and not one that our log takes for an unclean end.
    expect(log.slice(before)).toEqual([])
    expect(
      (await sh(place, id, 'cat /sessions/kept.jsonl; ls package-lock.json')).lines,
    ).toEqual(['{"type":"session","id":"one"}', 'package-lock.json'])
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

  it.each([
    ['~/.pi a plain file', 'rm -rf ~/.pi; echo hi > ~/.pi'],
    ['~/.pi a dangling link', 'rm -rf ~/.pi; ln -s /workspace/nowhere ~/.pi'],
    [
      'a shut folder with a file in it',
      'mkdir -p ~/.pi/agent/x; touch ~/.pi/agent/x/y; chmod 0 ~/.pi/agent/x',
    ],
    [
      'a shut home, and settings for curl',
      'echo "output = /nowhere/x" > ~/.curlrc; chmod 0 ~',
    ],
    ['a shut workspace', 'chmod 0 /workspace'],
  ])(
    '%s: the next up mends it, and pi’s work is there',
    async (_, spoil) => {
      expect((await sh(place, id, `echo work > work.js; ${spoil}`)).code).toBe(0)
      expect(await up()).toBe('as-it-was')
      const seen = await sh(
        place,
        id,
        'cat work.js; ls ~/.pi/agent/settings.json /sessions/kept.jsonl; rm -f ~/.curlrc',
      )
      expect(seen.lines).toEqual([
        'work',
        '/home/agent/.pi/agent/settings.json',
        '/sessions/kept.jsonl',
      ])
    },
    30_000,
  )

  it.each([
    [
      'the database, by pi’s own command',
      () =>
        docker(
          'exec',
          `mfa-pi-${id}-mongo`,
          'mongosh',
          '--quiet',
          '--eval',
          'db.getSiblingDB("admin").shutdownServer({ force: true })',
        ),
    ],
    ['the proxy', () => docker('kill', `mfa-pi-${id}-proxy`)],
  ])(
    '%s gone: said as a wait, and the next up mends it',
    async (_, end) => {
      await place.there(id)
      await end().catch(() => undefined)
      await vi.waitFor(
        () =>
          expect(place.there(id)).rejects.toMatchObject({
            code: 'MODEL_UNREACHABLE',
            fallback: null,
          }),
        10_000,
      )
      expect(await up()).toBe('as-it-was')
      await place.there(id)
    },
    30_000,
  )

  it('the database’s container removed: pi’s files stay, and an empty one is made', async () => {
    await sh(place, id, 'echo work > work.js')
    await place.rest(id)
    await docker('rm', '-v', `mfa-pi-${id}-mongo`)
    expect(await up()).toBe('as-it-was')
    expect((await sh(place, id, 'cat work.js')).lines).toEqual(['work'])
    await place.there(id)
  }, 30_000)

  it('a healthy stop says nothing in our log', async () => {
    log.length = 0
    await place.rest(id)
    expect(await up()).toBe('as-it-was')
    expect(log).toEqual([])
  }, 30_000)

  it('another run’s container with a name of ours is left alone, and up says why', async () => {
    const run = aRun()
    const name = `mfa-pi-${run}-mongo`
    const theirs = await docker(
      ...['create', '--name', name, '--label', 'manifest-app.builder=pi'],
      ...['--label', 'manifest-app.run=somebody-else', kitHere().image],
    )
    try {
      log.length = 0
      const given = {
        key: KEY,
        baseUrl: gateway.baseUrl,
        model: 'default-chat-large',
        stopped: () => false,
      }
      await expect(place.up(run, given)).rejects.toThrow('name')
      expect(log.join(' ')).toContain(name)
      await place.down(run)
      expect(await docker('inspect', '--format', '{{.State.Status}}', theirs)).toBe(
        'created',
      )
      expect(await docker('ps', '-aq', '--filter', `label=manifest-app.run=${run}`)).toBe(
        '',
      )
    } finally {
      await docker('rm', '-v', theirs)
    }
  }, 30_000)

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
  const given = {
    key: KEY,
    baseUrl: 'http://127.0.0.1:9/v1',
    model: 'default-chat-large',
    stopped: () => false,
  }
  const wanted = { code: 'MODEL_UNREACHABLE', fallback: null }

  it('it is not running', async () => {
    const said: string[] = []
    const away = dockerCommand(['docker', '-H', 'unix:///nonexistent/docker.sock'])
    const none = dockerPlace({
      owner: OWNER,
      docker: away,
      log: (line) => said.push(line),
    })
    await expect(none.up(aRun(), given)).rejects.toMatchObject(wanted)
    expect(said).toEqual([expect.stringMatching(/Docker does not answer/)])
  })

  it('the image is not here', async () => {
    const said: string[] = []
    const none = dockerPlace({
      owner: OWNER,
      kit: () => ({ hash: 'none', image: 'manifest-app-pi:0.0.0' }),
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
    expect(await place.sweep((run) => run !== id)).toEqual({ gone: [id], left: [] })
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

it('one from before pi’s conversations had a folder of their own is made anew, and our log says so', async () => {
  const run = aRun()
  const older = testPlace()
  const given = {
    key: KEY,
    baseUrl: gateway.baseUrl,
    model: 'default-chat-large',
    stopped: () => false,
  }
  try {
    expect(await older.place.up(run, given)).toBe('new')
    await sh(older.place, run, 'echo work > work.js; rm -rf /sessions/* /sessions/.[!.]*')
    await docker('exec', '--user', 'root', `mfa-pi-${run}-agent`, 'rmdir', '/sessions')
    expect(await older.place.up(run, given)).toBe('new')
    expect(older.log).toEqual([expect.stringMatching(/made anew/)])
    expect((await sh(older.place, run, 'ls; ls -d /sessions')).lines).toEqual([
      '/sessions',
    ])
  } finally {
    await older.place.down(run)
  }
}, 60_000)

it('what another server of ours has is left alone by this one: its containers and its volumes', async () => {
  const run = aRun()
  const other = testPlace(`${OWNER}-other`)
  try {
    await other.place.up(run, {
      key: KEY,
      baseUrl: gateway.baseUrl,
      model: 'default-chat-large',
      stopped: () => false,
    })
    expect((await place.sweep(() => false)).gone).not.toContain(run)
    await place.rest(run)
    await place.down(run)
    await other.place.there(run)
    const named = ['volume', 'ls', '-q', '--filter', `label=manifest-app.run=${run}`]
    const its = (await docker(...named)).split('\n')
    expect(its).toHaveLength(3)
    expect(
      await docker(
        ...['volume', 'inspect', '--format', '{{index .Labels "manifest-app.store"}}'],
        ...its,
      ),
    ).toBe([OWNER, OWNER, OWNER].map((one) => `${one}-other`).join('\n'))
    expect(await other.place.sweep(() => false)).toEqual({ gone: [run], left: [] })
    expect(await docker(...named)).toBe('')
  } finally {
    await other.place.down(run)
  }
}, 90_000)
