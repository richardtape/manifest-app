import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import type { Said } from './docker.js'
import { DATABASE } from './images.js'
import { MIRROR } from './kit/mirror.mjs'
import { TODAY } from './kit/room.env.mjs'
import { dockerPlace } from './place.js'
import { given, KEY, make, of } from './place.testing.js'
import { imageOf, KIT_HERE } from './pretend-docker.testing.js'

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
        .concat(SAFE, '--user', 'agent')
        .concat('-e', 'NPM_CONFIG_REGISTRY=http://host.docker.internal:7108/')
        .concat(imageOf(KIT_HERE), 'sleep', 'infinity'),
      ['run', '--rm', '--pull', 'never', '--name', 'mfa-pi-r1-rules', ...LABELS]
        .concat('--memory', '64m', '--pids-limit', '32', SAFE, '--cap-add', 'NET_ADMIN')
        .concat('--user', 'root', '--read-only', '--network', 'container:mfa-pi-r1-agent')
        .concat(
          imageOf(KIT_HERE),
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
        .concat(imageOf(KIT_HERE), 'node', '/opt/manifest-pi/proxy.mjs'),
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

  it('where things are is written before pi’s folder is made by it, at each up, and is root’s', async () => {
    const { place, asked } = make()
    for (const is of ['new', 'as-it-was']) {
      asked.length = 0
      expect(await place.up('r1', given())).toBe(is)
      const at = asked.findIndex(({ input }) => input?.includes('/job/room.json'))
      const { args, input } = asked[at]!
      expect(args.join(' ')).toMatch(/ --user root .*files\.mjs put \/job$/)
      const { bytes } = JSON.parse(input!.split('\n')[0]!) as { bytes: string }
      expect(JSON.parse(Buffer.from(bytes, 'base64').toString())).toEqual(TODAY)
      expect(asked[at + 1]!.args.at(-1)).toBe('/opt/manifest-pi/fresh.mjs')
      await place.rest('r1')
    }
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
      kit: () => ({ hash: KIT_HERE, image: imageOf(KIT_HERE) }),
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

  it('made before pi’s conversations had a folder of their own: made anew, and our log says what went', async () => {
    let before = false
    const { place, asked, log, say, containers } = make((args) =>
      before && args.join(' ').includes('/job/whole') ? say(0, 'before\n') : null,
    )
    await place.up('r1', given())
    await place.rest('r1')
    containers.get('mfa-pi-r1-agent')!.kit = 'an-older-kit'
    asked.length = 0
    before = true
    expect(await place.up('r1', given())).toBe('new')
    expect(of(asked, 'rm -f -v id-mfa-pi-r1-agent')).toHaveLength(1)
    expect(log.mock.calls).toEqual([[expect.stringMatching(/r1[^]*made anew/)]])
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
        kit: KIT_HERE,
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
