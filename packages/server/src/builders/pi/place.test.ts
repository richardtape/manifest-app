import { describe, expect, it, vi } from 'vitest'
import { ModelError } from '../../model/client.js'
import type { ModelHeard } from '../builder.js'
import type { Said } from './docker.js'
import { AGENT, DATABASE } from './images.js'
import { MIRROR } from './kit/mirror.mjs'
import { dockerPlace } from './place.js'
import { pretendDocker } from './pretend-docker.testing.js'

/** Made up, and shaped like one, so that a command that held it would show it. */
const KEY = ['sk', 'made-up-for-this-test'].join('-')
const given = (over = {}) => ({
  key: KEY,
  baseUrl: 'http://127.0.0.1:7106/v1',
  stopped: () => false,
  ...over,
})
const make = (fail?: (args: string[]) => Said | null) => {
  const pretend = pretendDocker(fail)
  const log = vi.fn<(line: string) => void>()
  const place = dockerPlace({
    owner: 'store-1',
    docker: pretend.docker,
    log,
    laptop: () => ['142.103.1.2', '192.168.1.150'],
  })
  return { ...pretend, log, place }
}
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const of = (asked: { args: string[] }[], what: string) =>
  asked.map(({ args }) => args).filter((args) => args.join(' ').includes(what))
const THREE = [
  'manifest-app.builder=pi',
  'manifest-app.run=r1',
  'manifest-app.store=store-1',
]
const LABELS = THREE.flatMap((label) => ['--label', label])
const volume = (folder: string) => [
  '--mount',
  `type=volume,destination=${folder},${THREE.map((label) => `volume-label=${label}`).join(',')}`,
]
const SAFE = ['--cap-drop', 'ALL', '--security-opt', 'no-new-privileges']

describe('the containers of a run', () => {
  it('are these, to the letter: nobody root, no folder of the laptop, no network made', async () => {
    const { place, asked, proxies } = make()
    expect(await place.up('r1', given())).toBe('new')
    const runs = [
      ...asked.map(({ args }) => args),
      ...proxies.map(({ args }) => args),
    ].filter(([verb]) => verb === 'run')
    expect(runs).toEqual([
      ['run', '-d', '--init', '--pull', 'never', '--name', 'mfa-pi-r1-agent', ...LABELS]
        .concat(volume('/workspace'))
        .concat(
          '--memory',
          '4g',
          '--memory-swap',
          '4g',
          '--cpus',
          '2',
          '--pids-limit',
          '1024',
        )
        .concat(SAFE, '--user', 'agent', AGENT, 'sleep', 'infinity'),
      ['run', '--rm', '--pull', 'never', '--name', 'mfa-pi-r1-rules', ...LABELS]
        .concat('--memory', '64m', '--pids-limit', '32', SAFE, '--cap-add', 'NET_ADMIN')
        .concat('--user', 'root', '--read-only', '--network', 'container:mfa-pi-r1-agent')
        .concat(
          AGENT,
          '/opt/manifest-pi/closed-network',
          '7108',
          '142.103.1.2',
          '192.168.1.150',
        ),
      ['run', '-d', '--init', '--pull', 'never', '--name', 'mfa-pi-r1-mongo', ...LABELS]
        .concat('--memory', '512m', '--memory-swap', '512m', '--pids-limit', '256', SAFE)
        .concat(volume('/data/db'), volume('/data/configdb'))
        .concat('--network', 'container:mfa-pi-r1-agent', DATABASE)
        .concat('mongod', '--bind_ip', '127.0.0.1', '--wiredTigerCacheSizeGB', '0.25'),
      ['run', '-i', '--init', '--sig-proxy=false', '--pull', 'never']
        .concat('--name', 'mfa-pi-r1-proxy', LABELS)
        .concat('--memory', '512m', '--memory-swap', '512m', '--pids-limit', '64', SAFE)
        .concat('--user', 'node', '--read-only', '--network', 'container:mfa-pi-r1-agent')
        .concat('--volumes-from', 'mfa-pi-r1-agent:ro')
        .concat('-e', 'MODEL_GATEWAY=http://host.docker.internal:7106/v1')
        .concat(AGENT, 'node', '/opt/manifest-pi/proxy.mjs'),
    ])
    const all = runs.flat().join(' ')
    expect(all).not.toMatch(
      /--mount (?!type=volume,destination=)|source=|-v |--volume |--privileged|--network (?!container:)/,
    )
    expect(MIRROR).toContain(':7108/')
  })

  it('the key goes in on the proxy’s standard input, and nowhere else', async () => {
    const { place, asked, proxies, programs, log } = make()
    await place.up('r1', given())
    place.run('r1', ['pi', '--mode', 'rpc'])
    await place.put('r1', [{ path: '/job/brief.md', bytes: Buffer.from('b') }])
    expect(proxies.map(({ written }) => written)).toEqual([`${KEY}\n<end>`])
    const rest = [asked, proxies.map(({ args }) => args), programs, log.mock.calls]
    expect(JSON.stringify(rest)).not.toContain(KEY)
  })

  it('the rules are there before anything of pi’s, and the mark that all is whole is last', async () => {
    const { place, asked } = make()
    await place.up('r1', given())
    const said = asked.map(({ args }) => args.join(' '))
    const at = (what: string) => said.findIndex((one) => one.includes(what))
    expect(at('closed-network')).toBe(
      at('run -d --init --pull never --name mfa-pi-r1-agent') + 1,
    )
    expect(at('touch /job/whole')).toBe(said.length - 1)
    expect(said.at(-1)).toContain('--user root')
  })

  it.each([
    ['http://localhost:7106/v1', 'http://host.docker.internal:7106/v1'],
    ['http://[::1]:7106/v1', 'http://host.docker.internal:7106/v1'],
    ['https://ai.example.ca/v1', 'https://ai.example.ca/v1'],
  ])('%s, as our server sees it, is %s there', async (baseUrl, there) => {
    const { place, proxies } = make()
    await place.up('r1', given({ baseUrl }))
    expect(proxies[0]!.args).toContain(`MODEL_GATEWAY=${there}`)
  })

  it.each(['', 'a b', '../x', '-f', 'a'.repeat(80), 'x\ny'])(
    'a run’s id that is no name of a container is refused: %j',
    async (run) => {
      const { place, asked } = make()
      await expect(place.up(run, given())).rejects.toThrow('not a run')
      expect(asked).toEqual([])
    },
  )

  it('what is no key is refused, and not repeated', async () => {
    const { place, asked } = make()
    // As the proxy's own rule has it: else it would end, and we would wait for it in vain.
    await expect(place.up('r1', given({ key: 'has%a%mark' }))).rejects.toThrow('key')
    const error = await place
      .up('r1', given({ key: `${KEY}\nmore` }))
      .catch((one: Error) => one)
    expect(String(error)).toMatch(/key/)
    expect(String(error)).not.toContain(KEY)
    expect(asked).toEqual([])
  })
})

describe('one run, many legs', () => {
  it('stopped: the same containers, the rules again, and a new proxy with the new key', async () => {
    const { place, asked, proxies, containers } = make()
    await place.up('r1', given())
    await place.rest('r1')
    expect([...containers].map(([name, { state }]) => [name, state])).toEqual([
      ['mfa-pi-r1-agent', 'exited'],
      ['mfa-pi-r1-mongo', 'exited'],
    ])
    asked.length = 0
    expect(await place.up('r1', given({ key: 'another-key' }))).toBe('as-it-was')
    const said = asked.map(({ args }) => args.join(' '))
    const order = [
      'start id-mfa-pi-r1-agent',
      '[ -e /job/whole ]',
      'closed-network',
      'start id-mfa-pi-r1-mongo',
    ]
    const places = order.map((what) => said.findIndex((one) => one.includes(what)))
    expect(places).not.toContain(-1)
    expect([...places].sort((a, b) => a - b)).toEqual(places)
    expect(of(asked, 'run -d')).toEqual([])
    expect(proxies.map(({ written }) => written)).toEqual([
      `${KEY}\n<end>`,
      'another-key\n<end>',
    ])
  })

  it('running, as our server left it when it died: stopped first, so nothing of the old one goes on', async () => {
    const { place, docker, asked } = make()
    await place.up('r1', given())
    asked.length = 0
    const next = dockerPlace({
      owner: 'store-1',
      docker,
      log: () => undefined,
      laptop: () => [],
    })
    expect(await next.up('r1', given())).toBe('as-it-was')
    const said = asked.map(({ args }) => args.join(' '))
    const stop = said.findIndex((one) => one.startsWith('stop') && one.endsWith('-agent'))
    expect(stop).toBeGreaterThan(-1)
    expect(said.findIndex((one) => one === 'start id-mfa-pi-r1-agent')).toBeGreaterThan(
      stop,
    )
  })

  it.each([
    [
      'made, and our server died before it was whole',
      (one: ReturnType<typeof make>) => {
        one.containers.get('mfa-pi-r1-agent')!.whole = false
      },
    ],
    [
      'only its database is left',
      (one: ReturnType<typeof make>) => {
        one.containers.delete('mfa-pi-r1-agent')
      },
    ],
  ])('half a set is never answered as whole: %s', async (_, spoil) => {
    const all = make()
    await all.place.up('r1', given())
    await all.place.rest('r1')
    spoil(all)
    expect(await all.place.up('r1', given())).toBe('new')
    expect(
      of(all.asked, 'run -d --init --pull never --name mfa-pi-r1-agent'),
    ).toHaveLength(2)
    expect(all.containers.get('mfa-pi-r1-agent')?.whole).toBe(true)
  })

  it('the database’s container gone: it alone is made again, and pi’s files stay', async () => {
    const { place, asked, containers, log } = make()
    await place.up('r1', given())
    await place.rest('r1')
    containers.delete('mfa-pi-r1-mongo')
    asked.length = 0
    expect(await place.up('r1', given())).toBe('as-it-was')
    expect(of(asked, 'run -d').map((args) => args[args.indexOf('--name') + 1])).toEqual([
      'mfa-pi-r1-mongo',
    ])
    expect(
      asked.some(({ args }) => args[0] === 'rm' && args.at(-1)!.endsWith('-agent')),
    ).toBe(false)
    expect(log.mock.calls.join(' ')).toMatch(/database/)
  })

  it('a healthy stop says nothing in our log', async () => {
    const { place, log } = make()
    await place.up('r1', given())
    await place.rest('r1')
    await place.up('r1', given())
    await place.down('r1')
    expect(log).not.toHaveBeenCalled()
  })

  it('a database that will not stop does not leave pi running: the rest is stopped, and then it is said', async () => {
    const { place, containers, say } = make((args) =>
      args[0] === 'stop' && args.at(-1) === 'id-mfa-pi-r1-mongo'
        ? say(1, '', 'busy')
        : null,
    )
    await place.up('r1', given())
    await expect(place.rest('r1')).rejects.toThrow('stopping the database')
    expect(containers.get('mfa-pi-r1-agent')!.state).toBe('exited')
    expect(containers.has('mfa-pi-r1-proxy')).toBe(false)
  })

  it.each<[string, Partial<Said>, boolean]>([
    ['ended by force', { out: 'exited 137\n' }, true],
    ['ended by a fault of its own', { out: 'exited 139\n' }, true],
    ['ended in its own way', { out: 'exited 0\n' }, false],
    // Seen after a healthy stop: the same end, asked for by Docker's own signal.
    ['ended as Docker asked it to', { out: 'exited 143\n' }, false],
    ['taken away before we looked', { code: 1, why: 'No such object' }, false],
  ])(
    'a database %s: our log has it only when that was no clean end',
    async (_, is, told) => {
      const { place, log, say } = make((args) =>
        args[0] === 'inspect' ? { ...say(0), ...is } : null,
      )
      await place.up('r1', given())
      await place.rest('r1')
      expect(log.mock.calls).toEqual(
        told ? [[expect.stringMatching(/database did not shut down/)]] : [],
      )
    },
  )

  it.each([null, 1, 126])(
    'a look that failed (%s) is no answer: pi’s work is not thrown away for it',
    async (code) => {
      let failing = false
      const { place, containers, say } = make((args) =>
        failing && args.join(' ').includes('/job/whole') ? say(code) : null,
      )
      await place.up('r1', given())
      await place.rest('r1')
      failing = true
      await expect(place.up('r1', given())).rejects.toThrow('did not work')
      expect(containers.get('mfa-pi-r1-agent')).toEqual({
        state: 'exited',
        run: 'r1',
        ours: true,
        exitCode: 0,
        whole: true,
      })
      failing = false
      expect(await place.up('r1', given())).toBe('as-it-was')
    },
  )

  it('rest shuts the database down before anything stops, and takes the proxy and its key away', async () => {
    const { place, asked, containers } = make()
    await place.up('r1', given())
    asked.length = 0
    await place.rest('r1')
    const said = asked.map(({ args }) => args.join(' '))
    const shut = said.findIndex((one) => one.includes('mongod --shutdown'))
    const stops = said.flatMap((one, n) => (/^(stop|rm)/.test(one) ? [n] : []))
    expect(shut).toBeGreaterThan(-1)
    expect(Math.min(...stops)).toBeGreaterThan(shut)
    expect(containers.has('mfa-pi-r1-proxy')).toBe(false)
  })

  it('down takes all of it, its volumes too, the agent’s last since the others hold on to it', async () => {
    const { place, asked, containers } = make()
    await place.up('r1', given())
    asked.length = 0
    await place.down('r1')
    expect(containers.size).toBe(0)
    const removed = asked.map(({ args }) => args).filter(([verb]) => verb === 'rm')
    expect(removed.every((args) => args.includes('-v') && args.includes('-f'))).toBe(true)
    expect(removed.at(-1)).toEqual(['rm', '-f', '-v', 'id-mfa-pi-r1-agent'])
    await place.down('r1')
  })

  it('the network not closed: up fails, and nothing is left running', async () => {
    const { place, containers, say, log } = make((args) =>
      args.includes('/opt/manifest-pi/closed-network') ? say(1, '', 'no nftables') : null,
    )
    const error = await place.up('r1', given()).catch((one: unknown) => one)
    expect(error).toBeInstanceOf(Error)
    // Ours to mend, and no wait would: not said as a model that cannot be reached.
    expect(error).not.toBeInstanceOf(ModelError)
    expect([...containers.values()].some(({ state }) => state === 'running')).toBe(false)
    expect(log.mock.calls.join(' ')).toContain('no nftables')
  })
})

describe('another’s container with a name of ours', () => {
  it.each(['agent', 'mongo', 'proxy', 'rules'])(
    '%s: up fails and says so, and nothing is done to it',
    async (part) => {
      const { place, containers, asked, log } = make()
      const name = `mfa-pi-r1-${part}`
      const theirs = {
        state: 'running' as const,
        run: '',
        ours: false,
        exitCode: 0,
        whole: false,
      }
      containers.set(name, theirs)
      const error = await place.up('r1', given()).catch((one: unknown) => one)
      expect(error).toBeInstanceOf(Error)
      expect(error).not.toBeInstanceOf(ModelError)
      expect(log.mock.calls.join(' ')).toContain(name)
      await place.rest('r1')
      await place.down('r1')
      expect([...containers]).toEqual([[name, { ...theirs }]])
      const acted = asked.filter(({ args }) =>
        /^(stop|rm|kill|start|exec)$/.test(args[0]!),
      )
      expect(acted).toEqual([])
    },
  )

  it('one that has our label but is another run’s is another’s too', async () => {
    const { place, containers } = make()
    containers.set('mfa-pi-r1-agent', {
      state: 'running',
      run: 'r9',
      ours: true,
      exitCode: 0,
      whole: true,
    })
    await expect(place.up('r1', given())).rejects.toThrow('name')
    expect(containers.get('mfa-pi-r1-agent')!.state).toBe('running')
  })

  it('each stop, start, kill and removal is by the id of one we saw has our label', async () => {
    const { place, asked, inside } = make()
    await place.up('r1', given())
    inside.ends = false
    const pipe = place.run('r1', ['pi'])
    pipe.end()
    await pipe.closed
    await place.up('r1', given())
    await place.rest('r1')
    await place.up('r1', given())
    await place.down('r1')
    const acted = asked.filter(({ args }) => /^(stop|rm|kill|start)$/.test(args[0]!))
    expect(new Set(acted.map(({ args }) => args[0]))).toEqual(
      new Set(['stop', 'rm', 'kill', 'start']),
    )
    for (const { args } of acted)
      expect(
        args
          .filter((one) => one.includes('mfa-pi-'))
          .every((one) => one.startsWith('id-')),
        args.join(' '),
      ).toBe(true)
  })
})

describe('Docker away', () => {
  const away = (args: string[]): Said | null =>
    args[0] === 'version' || args[0] === 'ps'
      ? { code: 1, out: '', why: 'Cannot connect to the Docker daemon' }
      : null
  const wanted = { code: 'MODEL_UNREACHABLE', fallback: null }

  it('is the wait the round already has, tried again by itself; the log has the true cause, without the key', async () => {
    const { place, log } = make(away)
    const error = await place.up('r1', given()).catch((one: unknown) => one)
    expect(error).toBeInstanceOf(ModelError)
    expect(error).toMatchObject(wanted)
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]![0]).toMatch(/Docker does not answer/)
    expect(log.mock.calls[0]![0]).not.toContain(KEY)
  })

  it('no image is the same, and the log says how to make it', async () => {
    const { place, log } = make((args) =>
      args[0] === 'run'
        ? { code: 125, out: '', why: 'docker: No such image: manifest-app-pi:1.10.0' }
        : null,
    )
    await expect(place.up('r1', given())).rejects.toMatchObject(wanted)
    expect(log.mock.calls[0]![0]).toMatch(/scripts\/pi-image\.sh/)
  })

  it('in the middle of a leg: what is asked next says so', async () => {
    let gone = false
    const { place } = make((args) =>
      !gone ? null : { code: 1, out: '', why: `Cannot connect ${args[0]}` },
    )
    await place.up('r1', given())
    await place.there('r1')
    gone = true
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
    await expect(
      place.put('r1', [{ path: 'a.js', bytes: Buffer.from('a') }]),
    ).rejects.toMatchObject(wanted)
  })

  it('and back, with the containers stopped: the same, since the next up starts them', async () => {
    const { place, containers } = make()
    await place.up('r1', given())
    containers.get('mfa-pi-r1-agent')!.state = 'exited'
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
  })

  it.each(['mongo', 'proxy'])('the same when only the %s has stopped', async (part) => {
    const { place, containers } = make()
    await place.up('r1', given())
    await place.there('r1')
    containers.get(`mfa-pi-r1-${part}`)!.state = 'exited'
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
    containers.delete(`mfa-pi-r1-${part}`)
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
  })

  it('gives the place back, so that the next may have it', async () => {
    let gone = true
    const { place } = make((args) => (gone ? away(args) : null))
    for (const run of ['r1', 'r2', 'r3'])
      await place.up(run, given()).catch(() => undefined)
    gone = false
    expect(await place.up('r4', given())).toBe('new')
  })
})

describe('at most two at once', () => {
  it('a third waits until one rests, or goes', async () => {
    const { place } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    let third: string | null = null
    const waiting = place.up('r3', given()).then((said) => (third = said))
    await wait(300)
    expect(third).toBeNull()
    await place.rest('r1')
    await waiting
    expect(third).toBe('new')
    const fourth = place.up('r1', given())
    await place.down('r2')
    expect(await fourth).toBe('as-it-was')
  })

  it('one that rests as it is asked for again waits for a place like any other', async () => {
    const { place } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    const resting = place.rest('r1')
    let again: string | null = null
    const third = place.up('r3', given())
    const first = place.up('r1', given()).then((said) => (again = said))
    await resting
    await wait(500)
    // Two at most: whichever of the two came first has the place, and the other waits.
    const said = await Promise.race([third, wait(50).then(() => null)])
    expect([said, again].filter((one) => one !== null)).toHaveLength(1)
    await place.rest(said === null ? 'r1' : 'r3')
    await Promise.all([first, third])
  })

  it('one that has its place does not wait for another', async () => {
    const { place } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    expect(await place.up('r1', given())).toBe('as-it-was')
  })

  it('Stop while it waits: it gives up at once, has made nothing, and holds nobody up', async () => {
    const { place, asked } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    let stopped = false
    const waiting = place.up('r3', given({ stopped: () => stopped }))
    const behind = place.up('r4', given())
    await wait(50)
    stopped = true
    const from = Date.now()
    expect(await waiting).toBe('stopped')
    expect(Date.now() - from).toBeLessThan(1_000)
    expect(of(asked, 'mfa-pi-r3')).toEqual([])
    await place.rest('r2')
    expect(await behind).toBe('new')
  })

  it('Stop while its containers are made: nothing is left running, and the next begins afresh', async () => {
    let stopped = false
    const { place, containers } = make((args) => {
      if (args.includes('/opt/manifest-pi/closed-network')) stopped = true
      return null
    })
    expect(await place.up('r1', given({ stopped: () => stopped }))).toBe('stopped')
    expect([...containers.values()].some(({ state }) => state === 'running')).toBe(false)
    expect(await place.up('r1', given())).toBe('new')
  })
})

describe('a program, both ways', () => {
  it('is started in the workspace as pi’s user, with a mark of ours, and is given lines', async () => {
    const { place, programs } = make()
    await place.up('r1', given())
    const pipe = place.run('r1', ['cat', '-'])
    const { args } = programs[0]!
    const mark = args.find((one) => one.startsWith('MFA_PI_PROGRAM='))!
    expect(mark).toMatch(/=other\.[0-9a-f-]{36}$/)
    expect(args).toEqual([
      'exec',
      '-i',
      '--user',
      'agent',
      '-w',
      '/workspace',
      '-e',
      mark,
      'id-mfa-pi-r1-agent',
      'cat',
      '-',
    ])
    pipe.write('{"a":1}')
    expect(programs[0]!.written).toEqual(['{"a":1}\n'])
    programs[0]!.go(3)
    expect(await pipe.closed).toBe(3)
  })

  it('pi’s own ends what is left of the last pi first', async () => {
    const { place, programs } = make()
    await place.up('r1', given())
    place.run('r1', ['pi', '--mode', 'rpc'])
    const { args } = programs[0]!
    const mark = args.find((one) => one.startsWith('MFA_PI_PROGRAM='))!.split('=')[1]!
    expect(mark).toMatch(/^pi\./)
    expect(args.slice(args.indexOf('id-mfa-pi-r1-agent') + 1)).toEqual([
      'sh',
      '-c',
      'node /opt/manifest-pi/ended.mjs pi. "$0" && exec "$@"',
      mark,
      'pi',
      '--mode',
      'rpc',
    ])
  })

  it('end: its input closes; what does not go by itself is ended inside, by its mark', async () => {
    const { place, programs, asked } = make()
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi', '--mode', 'rpc'])
    const from = Date.now()
    pipe.end()
    pipe.end()
    expect(await pipe.closed).toBe(137)
    expect(Date.now() - from).toBeLessThan(3_000)
    const mark = programs[0]!.args
      .find((one) => one.startsWith('MFA_PI_PROGRAM='))!
      .split('=')[1]!
    expect(programs[0]!.written).toEqual(['<end>'])
    expect(of(asked, 'ended.mjs')).toEqual([
      [
        'exec',
        '--user',
        'agent',
        '-w',
        '/',
        'id-mfa-pi-r1-agent',
        'node',
        '/opt/manifest-pi/ended.mjs',
        mark,
      ],
    ])
  })

  it('end: one that went by itself is looked for all the same, since what it started may be there', async () => {
    const { place, programs, asked } = make()
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi'])
    pipe.end()
    programs[0]!.go(0)
    expect(await pipe.closed).toBe(0)
    expect(of(asked, 'ended.mjs')).toHaveLength(1)
  })

  it('end: when it cannot be seen to be gone, the container is stopped, and all in it', async () => {
    const { place, containers, say } = make((args) =>
      args.includes('/opt/manifest-pi/ended.mjs') ? say(1) : null,
    )
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi'])
    pipe.end()
    await pipe.closed
    expect(containers.get('mfa-pi-r1-agent')!.state).toBe('exited')
  })

  it('end: one that says it is gone and is not takes the container with it', async () => {
    const { place, containers, inside } = make()
    await place.up('r1', given())
    // Without our mark, and without a parent that has it, it is not found: its own exec tells.
    inside.ends = false
    const pipe = place.run('r1', ['bash'])
    const from = Date.now()
    pipe.end()
    await pipe.closed
    expect(containers.get('mfa-pi-r1-agent')!.state).toBe('exited')
    expect(Date.now() - from).toBeLessThan(5_000)
  })

  it('in a run that is not up there is none', async () => {
    const { place } = make()
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
    await place.up('r1', given())
    await place.rest('r1')
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
  })
})

describe('files put in', () => {
  it('each by the user its folder belongs to, on standard input', async () => {
    const { place, asked } = make()
    await place.up('r1', given())
    asked.length = 0
    await place.put('r1', [
      { path: 'a/b.js', bytes: Buffer.from('b') },
      { path: '/workspace/c.js', bytes: Buffer.from('c') },
      { path: '/job/brief.md', bytes: Buffer.from('j') },
      { path: '/home/agent/.pi/agent/skills/x/SKILL.md', bytes: Buffer.from('s') },
    ])
    const line = (path: string, text: string) =>
      `${JSON.stringify({ path, bytes: Buffer.from(text).toString('base64') })}\n`
    const exec = (user: string, folder: string) =>
      ['exec', '-i', '--user', user, '-w', '/', 'id-mfa-pi-r1-agent'].concat(
        'node',
        '/opt/manifest-pi/files.mjs',
        'put',
        folder,
      )
    expect(asked).toEqual([
      { args: exec('root', '/job'), input: `${line('/job/brief.md', 'j')}{"end":1}\n` },
      {
        args: exec('agent', '/workspace'),
        input: `${line('/workspace/a/b.js', 'b')}${line('/workspace/c.js', 'c')}{"end":2}\n`,
      },
      {
        args: exec('agent', '/home/agent/.pi/agent'),
        input: `${line('/home/agent/.pi/agent/skills/x/SKILL.md', 's')}{"end":1}\n`,
      },
    ])
  })

  it.each([
    '/etc/passwd',
    '/opt/manifest-pi/proxy.mjs',
    '/job',
    '/job/../etc/x',
    '../x',
    'a/../../x',
    '/home/agent/.bashrc',
    '/jobs/x',
    'a\nb',
    '',
    'a//b',
  ])('nowhere else: %j', async (path) => {
    const { place, asked } = make()
    await place.up('r1', given())
    asked.length = 0
    await expect(place.put('r1', [{ path, bytes: Buffer.from('x') }])).rejects.toThrow(
      'not a place',
    )
    expect(asked).toEqual([])
  })
})

describe('what the proxy says', () => {
  const heard: ModelHeard = {
    model: 'default-chat-large',
    costUsd: null,
    fallback: false,
    firstWordMs: 900,
    longestQuietMs: 20,
    status: 200,
  }

  it('comes to whoever listens to that run, from every proxy it has, until they stop', async () => {
    const { place, proxies } = make()
    const on = vi.fn()
    const other = vi.fn()
    const stop = place.heard('r1', on)
    place.heard('r2', other)
    await place.up('r1', given())
    proxies[0]!.line(JSON.stringify(heard))
    proxies[0]!.line('no line of ours')
    proxies[0]!.line('{"model":1}')
    await vi.waitFor(() => expect(on).toHaveBeenCalledTimes(1))
    expect(on).toHaveBeenCalledWith(heard)
    await place.up('r1', given())
    proxies[1]!.line(JSON.stringify(heard))
    await vi.waitFor(() => expect(on).toHaveBeenCalledTimes(2))
    stop()
    proxies[1]!.line(JSON.stringify(heard))
    await wait(20)
    expect(on).toHaveBeenCalledTimes(2)
    expect(other).not.toHaveBeenCalled()
  })
})

describe('the sweep', () => {
  it('takes each set nobody keeps, by its label, and names them', async () => {
    const { place, asked, containers } = make()
    await place.up('r1', given())
    await place.up('r2', given())
    containers.set('mfa-pi-odd', {
      state: 'running',
      run: '',
      ours: true,
      exitCode: 0,
      whole: false,
    })
    asked.length = 0
    expect(await place.sweep((run) => run === 'r2')).toMatchObject({ gone: ['r1'] })
    expect([...containers.keys()]).toEqual([
      'mfa-pi-r2-agent',
      'mfa-pi-r2-mongo',
      'mfa-pi-r2-proxy',
      'mfa-pi-odd',
    ])
    expect(asked[0]!.args).toContain('label=manifest-app.builder=pi')
    expect(await place.up('r3', given())).toBe('new')
  })
  it('one that cannot be removed does not keep the others: it is said, and tried again the next time', async () => {
    let failing = true
    const { place, log, say } = make((args) =>
      failing && args[0] === 'rm' && args.at(-1) === 'id-mfa-pi-r1-agent'
        ? say(1, '', 'busy')
        : null,
    )
    await place.up('r1', given())
    await place.up('r2', given())
    expect(await place.sweep(() => false)).toEqual({ gone: ['r2'], left: ['r1'] })
    expect(log.mock.calls.join(' ')).toMatch(/r1/)
    failing = false
    expect(await place.sweep(() => false)).toMatchObject({ gone: ['r1'] })
  })
})
